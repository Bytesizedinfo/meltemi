// Set-piece tests (js/sim/missions/pieces.js, missions 1 to 12): each rule (the view cone, the line of sight past shelves and desks, the
// fill time, the chase's catch and restart, the tail's band, the carry's pace; m05/m06: the lane fight with the real fight
// model, the search with the real police model, the delivery's deadline, the grove's blockers and looks), a Node bot that plays m01 and m02
// through the engine with the real piece rules to both outcomes of each piece, and save and load in the middle of a
// piece. The rooms and the cliff stair are the baked ones (data/dressing.js).
import { pv } from '../sim/params.js';
import '../game/foot.js';                // run_speed, walk_speed_m (the leads' walkers)
import '../sim/world/places.js';         // pl_misteri
import '../sim/peds/peds.js';            // philpot2020
import '../sim/peds/schedule.js';        // italia_hours
import '../sim/social/relations.js';     // hall1966
import { DRESSING } from '../../data/dressing.js';
import { createState, snapshot, restore } from '../sim/social/state.js';
import { begin, pending, complete, playMission, playScene } from '../sim/missions/engine.js';
import { missionById } from '../sim/missions/defs.js';
import { PIECES, boxesOf, inCone, clearLine, sees, fillStep, createArchive, createLunch, createCarry, createChase, createTail, carryRoute, chasePath,
  tailRoute, makePath, pathAt, lunchOpen, missionHour, waitHour, tailHour, createRunner, createColdStore, createEscape, boatStations, scooterRoute, boatHit,
  toninoRoute, createTailFoot, meetingPlan, meetingTalk, createRecord, createLaneFight, searchPlan, createSearch, createDelivery, deliveryRoute, grovePlan, createGrove,
  caveRoute, createToCave, chaseRoute, chaseStart, meltemiPace, meltemiDies, createBoatChase, ferryLift, createFerryRace, ferryRoute, ferryPlan, ferryAt, createPortCheck, topSpeed,
  sagraOn, sagraEvening, sagraCrowdK, createBreakwaterFight, paradeRow, sceneWait, createStormRoads, gustAt, walkDrift, carSideForce, createFire, firePlan, createProcession, procLayout,
  createGale, galePlan } from '../sim/missions/pieces.js';
import { PRESETS, windDir } from '../sim/weather.js';
import { surfaceAt } from '../sim/world/dressing.js';
import '../sim/dialogue.js';            // talk_reach
import { Boat, boatSpec } from '../sim/boat.js';
import { createPilot } from '../sim/pilot.js';
import { shoalDepth } from '../sim/world/places.js';
import { createFight, ST, fighterSpec } from '../sim/fight.js';
import { createPolice } from '../sim/police/brain.js';
import { matchScore } from '../sim/police/knowledge.js';
import { rel } from '../sim/social/state.js';
import { buildIsland } from '../sim/world/island.js';
import { ISLAND } from '../../data/island.js';
import { chooser } from './story_bots.js';
import '../sim/boat.js';                 // hire_top_kn, coast_kn
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { createOcclusion } from '../sim/police/knowledge.js';
import { SCENES } from '../../data/dialogue/index.js';

const DT = 1 / 30;
const ARCHIVE = DRESSING.rooms.archive, BACK = DRESSING.rooms.townhall_back, CELLA = DRESSING.rooms.cella3, WALL = DRESSING.places.corricella_wall.stand;
const near = (a, b, e) => Math.abs(a - b) <= e;

// ---- scripted players ----
// archive, good: hide behind the low row, at the spot along it that the watcher cannot see now or in the next 2 s
function archiveBot(good) {
  return (piece) => {
    const plan = piece.plan, row = plan.row, inw = plan.inw, L = { x: plan.door.x, z: plan.door.z, moving: false };
    const spotZ = row.z + inw * (row.d / 2 + 0.35), spots = [];
    for (let x = row.x0 + 0.2; x <= row.x1 - 0.2 + 1e-6; x += 0.1) spots.push(x);
    let goal = null, k = 0;
    return (dt) => {
      if (!good) return L;
      if (k++ % 3 === 0) {   // choose ten times a second
        const fut = piece.ahead(2.0, 0.2); let best = null, bs = Infinity;
        for (const x of spots) {
          let n = 0; const P = { x, z: spotZ, moving: false };
          for (const w of [piece.watcher, ...fut]) if (sees({ ...w, on: w.on !== false && (piece.phase === 'round' || w.on) }, P, plan.boxes)) n++;
          const s = n * 10 + Math.abs(x - L.x); if (s < bs) { bs = s; best = x; }
        }
        goal = best;
      }
      const behind = (L.z - row.z) * inw > 0;
      const tx = behind ? goal : (Math.abs(L.x - (row.x0 - 0.45)) < Math.abs(L.x - (row.x1 + 0.45)) ? row.x0 - 0.45 : row.x1 + 0.45), tz = behind ? spotZ : row.z + inw * 0.6;
      const dx = tx - L.x, dz = tz - L.z, d = Math.hypot(dx, dz), step = pv('run_speed') * dt;
      if (d < 0.05) { L.moving = false; return L; }
      L.moving = true; const f = Math.min(1, step / d); L.x += dx * f; L.z += dz * f; return L;
    };
  };
}
// lunch, good: hold E at the cabinet, out of the door's view (beside the door) whenever the usher is due; bad: hold E throughout
function lunchBot(good) {
  return (piece) => {
    const plan = piece.plan, L = { x: plan.door.x, z: plan.door.z, moving: false }, hide = { x: plan.usher.x + 1.2 * (plan.usher.x < 0 ? 1 : -1), z: plan.usher.z - plan.inw * 0.1 };
    return (dt) => {
      const away = good && (piece.cue || piece.usher.on), g = away ? hide : plan.stand;
      const dx = g.x - L.x, dz = g.z - L.z, d = Math.hypot(dx, dz), step = pv('run_speed') * dt;
      if (d < 0.05) L.moving = false; else { L.moving = true; const f = Math.min(1, step / d); L.x += dx * f; L.z += dz * f; }
      return { L, e: !away && d < 0.3 };
    };
  };
}
function playArchive(good) {
  const piece = createArchive(ARCHIVE), bot = archiveBot(good)(piece);
  for (let t = 0; t < 120; t += DT) { const o = piece.step(DT, bot(DT)); if (o) return { o, t, piece }; }
  return { o: null };
}
function playLunch(good) {
  const piece = createLunch(BACK), bot = lunchBot(good)(piece);
  for (let t = 0; t < 120; t += DT) { const b = bot(DT), o = piece.step(DT, b.L, b.e); if (o) return { o, t, piece }; }
  return { o: null };
}
function playCarry() {
  const piece = createCarry(carryRoute()); let walked = 0, t = 0;
  for (; t < 900; t += DT) { const s0 = piece.s; const o = piece.step(DT, true); if (piece.moving) walked += piece.s - s0; if (piece.cut) piece.takeCut(); if (o) return { o, t, walked, piece }; }
  return { o: null };
}
// chase: Nico runs the stair's line at the run speed, `delay` seconds late; seen while within 40 m (a stand-in for the buildings)
function playChase(delay) {
  const path = chasePath(DRESSING.steps), piece = createChase(path), N = { x: 0, y: 0, z: 0, yaw: 0 }, P2 = { ...path, k: 0 };
  let sN = 0;
  for (let t = 0; t < 120; t += DT) {
    if (t > delay) sN = Math.min(path.L, sN + pv('run_speed') * DT);
    pathAt(P2, sN, N);
    const o = piece.step(DT, N, Math.hypot(N.x - piece.lena.x, N.z - piece.lena.z) < 40);
    if (o) return { o, t, piece };
  }
  return { o: null };
}
// tail: Ciro at 8 m/s along the route; Nico `gap` metres behind him on the route, stopping at `stopAt` metres if given
function playTail(gap, stopAt = Infinity) {
  const route = makePath(tailRoute(DRESSING.places.aldo_house)), C2 = { ...route, k: 0 }, N2 = { ...route, k: 0 }, piece = createTail(), c = {}, n = {};
  let s = 0;
  for (let t = 0; t < 300; t += DT) {
    s = Math.min(route.L, s + 8 * DT); pathAt(C2, s, c); pathAt(N2, Math.min(stopAt, Math.max(0, s - gap)), n);
    const o = piece.step(DT, Math.hypot(c.x - n.x, c.z - n.z), s >= route.L);
    if (o) return { o, t, piece };
  }
  return { o: null };
}
// ---- missions 3 and 4 ----
const KN = 1852 / 3600, wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const moveTo = (L, g, v, dt) => { const dx = g.x - L.x, dz = g.z - L.z, d = Math.hypot(dx, dz); if (d < 0.05) { L.moving = false; return true; } L.moving = true; const f = Math.min(1, v * dt / d); L.x += dx * f; L.z += dz * f; return d < 0.3; };
// cold store, good: the tubs, the band, the ledger (the scene plays there and its choices cost the clock), out by the
// ice hatch; bad: stays by the door until the clock runs out and loses the fight at the hatch
function playCold(good, S = null, choose = null) {
  const piece = createColdStore(CELLA), plan = piece.plan, L = { x: plan.door.x, z: plan.door.z, moving: false }, order = ['tubs', 'band', 'ledger'];
  let cost = 0, scene = null, ledgerAt = -1;
  for (let t = 0; t < 400; t += DT) {
    let exit = null, e = false;
    if (good) { const k = order.find((x) => !piece.done[x]), there = moveTo(L, k ? plan.spots[k] : plan.hatch, pv('walk_speed_m'), DT); e = there && !!k; if (!k && there) exit = 'hatch'; }
    const left0 = piece.left, o = piece.step(DT, L, e, exit, piece.phase === 'fight' && piece.fightT > 10 ? 'lost' : null);
    if (piece.scene) { piece.scene = false; ledgerAt = piece.left; if (S) scene = playScene(S, 'm03_inside', (ev, r) => choose(ev, r, S)); cost = piece.cost(S ? S.flags : {}); }
    if (o) return { o, t, piece, cost, scene, ledgerAt, left0 };
  }
  return { o: null, piece };
}
// escape: the lead goes for the end at `v`; the chaser (16 m off the start, out after esc_wait) at its own speed straight
// for the lead (boat: 'o Russo inside the coastal limit) or along the way behind them (scooter: the van from 20 m back)
function playEscape(kind, how) {
  const crash = how === 'crash', slow = how === 'slow';
  if (kind === 'boat') {
    const st = boatStations(DRESSING), path = makePath([[st.start.x, st.start.z], [st.mouth.x, st.mouth.z], [st.rhib.x, st.rhib.z]]), P2 = { ...path, k: 0 }, piece = createEscape('boat', st.rhib);
    const L = { x: st.start.x, z: st.start.z }, C = { x: st.start.x + 16, z: st.start.z }, v = (slow ? 1.5 : pv('hire_top_kn')) * KN; let s = 0;
    for (let t = 0; t < 400; t += DT) {
      s = Math.min(path.L, s + v * DT); pathAt(P2, s, L);
      if (piece.go) moveTo(C, L, pv('coast_kn') * KN, DT);
      const o = piece.step(DT, L, piece.go ? C : null, crash && t > 4 && boatHit(1, v));
      if (o) return { o, t, piece, routeM: path.L };
    }
    return { o: null, piece };
  }
  const path = makePath(scooterRoute(DRESSING.hire.rack[0])), P2 = { ...path, k: 0 }, P3 = { ...path, k: 0 }, end = pathAt({ ...path, k: 0 }, path.L, {}), piece = createEscape('scooter', end);
  const L = {}, C = {}, v = slow ? 6 : 15; let s = 0, sv = -20;
  for (let t = 0; t < 400; t += DT) {
    s = Math.min(path.L, s + v * DT); pathAt(P2, s, L);
    if (piece.go) sv = Math.min(s - 2, sv + pv('esc_van_v') * DT);   // (on their tail: it does not pass them)
    pathAt(P3, Math.max(0, sv), C);
    const o = piece.step(DT, L, piece.go ? C : null, crash && t > 4);
    if (o) return { o, t, piece, routeM: path.L };
  }
  return { o: null, piece };
}
// the tail: the town's real footprints round the way (the lines of sight and where a person can stand)
const TOWNB = unpackTown(TOWN).filter((b) => b.x > 730 && b.x < 970 && b.z > -610 && b.z < -430), OCC = createOcclusion(TOWNB);
const clearT = (ax, az, bx, bz) => OCC.clear(ax, az, bx, bz);
const insideB = (x, z, m = 0.4) => TOWNB.some((b) => { const c = Math.cos(b.yaw || 0), sn = Math.sin(b.yaw || 0), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * sn) < b.w / 2 + m && Math.abs(dx * sn + dz * c) < b.d / 2 + m; });
// good: tt_start behind him along the way; when he slows for a corner, into the nearest place he will not see from it
// (a doorway, round a corner); bad: 20 m behind, in the open; still: stays at the start
function playTailFoot(how) {
  const route = toninoRoute(WALL), piece = createTailFoot(route), NP = { ...route.path, k: 0 }, WP = { ...route.path, k: 0 }, N = { x: piece.checkpoint.x, z: piece.checkpoint.z, moving: false }, at = {}, w = { x: 0, z: 0, yaw: 0, on: true };
  let hide = null, hides = 0;
  for (let t = 0; t < 900; t += DT) {
    if (piece.cut) { piece.takeCut(); N.x = piece.checkpoint.x; N.z = piece.checkpoint.z; hide = null; }
    if (how === 'good' && (piece.cue || piece.phase === 'look')) {
      if (!hide) {
        pathAt(WP, route.looks[piece.li], w); w.yaw = wrapA(w.yaw + Math.PI); let bd = Infinity;
        for (let r = 1; r <= 14; r++) for (let a = 0; a < 24; a++) {
          const x = N.x + Math.sin(a * Math.PI / 12) * r, z = N.z + Math.cos(a * Math.PI / 12) * r;
          if (insideB(x, z) || (inCone(w, x, z) && clearT(w.x, w.z, x, z)) || !clearT(N.x, N.z, x, z) || Math.hypot(x - w.x, z - w.z) > pv('tt_lost') - 5) continue;
          if (r < bd) { bd = r; hide = { x, z }; }
        }
        if (!hide) hide = { x: N.x, z: N.z }; else hides++;
      }
      moveTo(N, hide, pv('run_speed'), DT);
    } else if (how !== 'still') { hide = null; pathAt(NP, Math.max(0, piece.s - (how === 'good' ? pv('tt_start') : 20)), at); moveTo(N, at, pv('run_speed'), DT); }
    const o = piece.step(DT, N, clearT);
    if (o) return { o, t, piece, hides };
    if (how === 'still' && piece.restarts) return { o: 'cut', t, piece };
  }
  return { o: null, piece };
}
// record: full: within earshot 7 m behind them from before the talk, E held throughout, on the side his next glance will
// not look at; late: starts rec_late + 2 s into the talk; broken: lets go halfway
function playRecord(how) {
  const plan = meetingPlan(WALL), talk = meetingTalk(), piece = createRecord(plan, talk), C = plan.centre, b = plan.back, sd = plan.side;
  const spots = [-1, 1].map((k) => ({ x: C.x + b.x * 7 + sd.x * 4 * k, z: C.z + b.z * 7 + sd.z * 4 * k }));
  const L = { x: C.x + b.x * 30, z: C.z + b.z * 30, moving: false }, w = { x: plan.tonino.x, z: plan.tonino.z, yaw: 0, on: true };
  for (let t = 0; t < 200; t += DT) {
    w.yaw = piece.watcher.yaw; const safe = spots.find((p) => !inCone(w, p.x, p.z)) || spots[0];
    moveTo(L, safe, pv('walk_speed_m') * 1.5, DT);
    const T = piece.t - pv('rec_wait'), e = how === 'late' ? T > pv('rec_late') + 2 : how === 'broken' ? T > -1 && T < talk / 2 : T > -1;
    const o = piece.step(DT, L, e, clearT);
    if (o) return { o, t, piece, talk };
  }
  return { o: null, piece };
}
// the scenes' choices for the bots: m03's plan (by sea or by road) and the ledger (photograph, take, tip the tubs)
function m03Chooser(boat, ledger) {
  const base = chooser('warm');
  return (e, r, S) => {
    const pick = (re) => e.options.find((o) => re.test(o.text));
    const o = r.id === 'm03_quay' && e.node === 'g' ? pick(boat ? /By sea/ : /By road/) : r.id === 'm03_inside' && e.node === 'k' ? pick(ledger) : null;
    return o ? o.pos : base(e, r, S);
  };
}

// ---- missions 5 and 6 ----
const LETS = DRESSING.places.lets, TERESA = DRESSING.places.teresa_house, VILLA = DRESSING.places.valli_villa, COLD = DRESSING.places.cold_stores;
const DT60 = 1 / 60;
// the lane fight with the real fight model (js/sim/fight.js): Nico punches on a script ('punch'), stands still ('stand')
// or keeps his guard up ('block'); Bebè fights back and moves as the model asks
function playLaneFight(how, seed = 3, make = createLaneFight) {   // (make: m09's breakwater rule, which climbs out after a loss)
  const F = createFight({ seed, bystanders: 0 }), p = F.add({ side: 'player', who: 'Nico', x: 0, z: 0, yaw: 0 }), n = F.add({ side: 'npc', x: 0, z: 1.0, yaw: Math.PI, target: p.i, fightback: true, fighter: fighterSpec('bebe') });
  p.target = n.i; const piece = make(); let next = 0.5, k = 0, soakAt = null;
  for (let t = 0; t < 120; t += DT60) {
    if (how === 'punch' && t >= next && (p.state === ST.guard || p.state === ST.block)) { F.press(p, k++ % 3 === 2 ? 'heavy' : 'light'); next = t + 0.55; }
    p.blockHeld = how === 'block';
    if (n.state === ST.guard || n.state === ST.block || n.state === ST.flee || n.state === ST.yield) { n.x += n.mx * 1.3 * DT60; n.z += n.mz * 1.3 * DT60; }
    p.yaw = Math.atan2(n.x - p.x, n.z - p.z); if (n.state !== ST.flee) n.yaw = Math.atan2(p.x - n.x, p.z - n.z);
    F.step(DT60);
    const o = piece.step(DT60, n.knockdowns > 0, p.knockdowns > 0);
    if (soakAt === null && piece.phase === 'soak') soakAt = +t.toFixed(1);
    if (o) return { o, t: +t.toFixed(1), soakAt, bebeDowns: n.knockdowns, nicoDowns: p.knockdowns, piece };
  }
  return { o: null, piece };
}
// the search with the real police model (js/sim/police/brain.js) on a mock world at the real places: open ground (every
// line clear: the strictest case for "no unit in sight"), people round the lane, daylight; the station's units come from
// Centro. 'escape': the aprons into the bin, then to Teresa's door; 'stay': stays in the lane in the aprons
function policeMock(clock = 12.3 * 60) {
  const W = { pl: { x: LETS.stand.x, z: LETS.stand.z, who: 'Lena', sex: 'f', outfit: 'teal', vkind: null, vcolour: null, plate: null, inCar: false, speed: 0, hidden: false }, clock, grap: null, cust: [] };
  const people = Array.from({ length: 8 }, (_, i) => ({ key: i + 1, x: LETS.stand.x + Math.cos(i * 0.8) * (4 + i), z: LETS.stand.z + Math.sin(i * 0.8) * (4 + i) }));
  W.adapter = {
    player(o) { Object.assign(o, W.pl); return o; }, los: () => true, lux: () => 20000,
    observers(px, pz, r, cb) { for (const q of people) if (Math.hypot(q.x - px, q.z - pz) <= r) cb(q.key, q.x, q.z, 0, 0); },
    personAt(k, o) { const q = people.find((p) => p.key === k); if (!q) return false; o.x = q.x; o.z = q.z; return true; },
    peopleNear: () => 3, roadAt: () => ({ limit: 30, width: 4 }), zoneName: () => 'Terra Alta',
    grapple(u, done) { W.grap = { done, t: 3 }; }, pullOut() {}, custody(res, ch) { W.cust.push({ res, ch }); },
  };
  W.P = createPolice({ seed: 5, adapter: W.adapter });
  W.step = (dt) => { W.clock += dt * 30 / 60; if (W.grap && (W.grap.t -= dt) <= 0) { const g = W.grap; W.grap = null; g.done('cuffed', false); } W.P.step(dt, W.clock); };
  return W;
}
function playSearch(how) {
  const W = policeMock(), P = W.P, plan = searchPlan(LETS, TERESA), piece = createSearch(plan), L = W.pl, a0 = P.lastArrest;
  for (let t = 0; t < 2; t += 0.1) W.step(0.1);
  P.crime({ kind: 'assault', x: plan.crime.x, z: plan.crime.z, severity: pv('search_sev'), report: true });
  let firstSeen = null;
  for (let t = 0; t < 900; t += 0.1) {
    let e = false;
    if (how === 'escape') { if (!piece.dropped) { e = moveTo(L, plan.bin, pv('walk_speed_m'), 0.1); } else moveTo(L, plan.home, pv('walk_speed_m'), 0.1); }
    L.speed = L.moving ? pv('walk_speed_m') : 0;
    W.step(0.1);
    let seen = P.eyesOn; for (const u of P.units) if (u.onDuty && u.mode !== 'off' && u.kind !== 'air' && Math.hypot(u.x - L.x, u.z - L.z) <= pv('sight_range')) seen = true;
    if (seen && firstSeen === null) firstSeen = +t.toFixed(1);
    const o = piece.step(0.1, L, e, seen, P.lastArrest !== a0);
    if (piece.drop) { piece.drop = false; P.setOutfit('Lena', 'brown'); L.outfit = 'brown'; }
    if (o) return { o, t: +t.toFixed(1), firstSeen, dropped: piece.dropped, custody: W.cust.length, events: P.events.map((x) => x.type).filter((x, i, a) => a.indexOf(x) === i).slice(0, 12) };
  }
  return { o: null, piece, events: P.events.map((x) => x.type).slice(-12) };
}
// the delivery: the way at a constant pace, the world's clock at dlv_rate from the hour the box is ready
function playDelivery(v) {
  const route = makePath(deliveryRoute(COLD, VILLA.park)), piece = createDelivery(), at = {}; let s = 0, clock = pv('dlv_ready') * 60;
  for (let t = 0; t < 3000; t += 0.1) {
    s = Math.min(route.L, s + v * 0.1); pathAt(route, s, at); clock += 0.1 * pv('dlv_rate') / 60;
    const o = piece.step(0.1, clock, Math.hypot(at.x - VILLA.park.x, at.z - VILLA.park.z) < pv('story_arrive'));
    if (o) return { o, t: +t.toFixed(1), clock: +clock.toFixed(1), routeM: Math.round(route.L) };
  }
  return { o: null };
}
// the grove: good: off the open middle to a spot hidden from the terrace beside one with a clear line to the table,
// moving only while nobody is about to look; still (crouched) there until the envelope, a step out, E held. open: walks
// down the middle to the table. hide: hides and never takes the photograph (the handover is missed)
const GROVE = grovePlan(DRESSING, VILLA), ISL = buildIsland(ISLAND);
const groveCells = (() => {
  const G = VILLA.garden, ux = VILLA.up.x, uz = VILLA.up.z, out = [];
  for (let u = 7; u <= G.l - 1; u += 0.5) for (let v = -G.w / 2 + 0.6; v <= G.w / 2 - 0.6; v += 0.5) {
    const x = G.x + ux * u + uz * v, z = G.z + uz * u - ux * v, y = ISL.height(x, z);
    if (GROVE.boxes.some((b) => b.k === 'tree' && Math.hypot(b.x - x, b.z - z) < 0.6)) continue;
    // (a spot counts when it holds 0.3 m round: a player does not stop to the centimetre)
    const ring = [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]], T = GROVE.table;
    const look = (moving) => ring.some(([a, b]) => GROVE.watchers.some((w) => sees({ ...w, yaw: GROVE.upYaw, on: true }, { x: x + a, y: ISL.height(x + a, z + b), z: z + b, moving }, GROVE.boxes)));
    const photo = ring.every(([a, b]) => Math.hypot(x + a - T.x, z + b - T.z) <= pv('grove_photo_r') && clearLine(x + a, z + b, ISL.height(x + a, z + b) + pv('sp_eye_h'), T.x, T.z, T.top, GROVE.boxes));
    out.push({ x, y, z, u, v, hidC: !look(false), hidS: !look(true), photo });
  }
  return out;
})();
function playGrove(how) {
  const piece = createGrove(GROVE), top = GROVE.top, L = { x: top.x, y: top.y, z: top.z, moving: false };
  let pair = null;
  for (const h of groveCells) { if (!h.hidC) continue; for (const p of groveCells) { const d = Math.hypot(p.x - h.x, p.z - h.z); if (!p.photo || d > 1.6) continue; const s = Math.hypot(h.x - top.x, h.z - top.z) + d * 3; if (!pair || s < pair.s) pair = { h, p, s }; } }
  for (let t = 0; t < 200; t += DT) {
    if (piece.cut) { if (how === 'hide') return { o: 'cut', t: +t.toFixed(1), piece, restarts: piece.restarts }; piece.takeCut(); L.x = top.x; L.z = top.z; }
    let e = false;
    const safe = piece.look < 0 && piece.cue < 0, ground = (q) => { L.y = ISL.height(q.x, q.z); };
    if (how === 'open') moveTo(L, piece.plan.table, pv('walk_speed_m'), DT);
    else if (pair) {
      const goal = piece.hand && how === 'good' ? pair.p : pair.h;
      if (safe || piece.hand) { const there = moveTo(L, goal, pv('walk_speed_m'), DT); e = there && piece.hand && how === 'good'; } else L.moving = false;
    }
    ground(L);
    const o = piece.step(DT, L, e);
    if (o) return { o, t: +t.toFixed(1), piece, pair: pair && { h: [+pair.h.u.toFixed(1), +pair.h.v.toFixed(1)], p: [+pair.p.u.toFixed(1), +pair.p.v.toFixed(1)] } };
  }
  return { o: null, piece };
}
// the scenes' choices: m05_bebe's timed choice (talk, fight, run)
function m05Chooser(how) {
  const base = chooser('warm');
  return (e, r, S) => { const re = { talked: /Talk him down/, fight: /Fight him/, run: /^Run/ }[how]; const o = r.id === 'm05_bebe' && re ? e.options.find((x) => re.test(x.text)) : null; return o ? o.pos : base(e, r, S); };
}
// a stub hook for the engine's bot: the real piece rules with a good or a bad player
function stubHook(want, seen, choose = null) {
  return (b, tries, S) => {
    const k = b.stub, w = Array.isArray(want[k]) ? want[k][Math.min(tries, want[k].length - 1)] : want[k] === 'retry' ? (tries === 0 ? 'bad' : 'good') : want[k];
    let r;
    if (k === 'lane_fight') r = playLaneFight(w);
    else if (k === 'breakwater_fight') r = playLaneFight(w, 3, createBreakwaterFight);
    else if (k === 'search') r = playSearch(w);
    else if (k === 'delivery_drive') r = playDelivery(w === 'late' ? 2.2 : 9);
    else if (k === 'grove') r = playGrove(w);
    else if (k === 'cold_store') r = playCold(w === 'good', S, choose);
    else if (k === 'escape') r = playEscape(S.flags.m03_plan_boat ? 'boat' : 'scooter', w);
    else if (k === 'tail_tonino') r = playTailFoot(w);
    else if (k === 'record') r = playRecord(w);
    else if (k === 'archive_unseen') r = playArchive(w === 'good');
    else if (k === 'lunch_break') r = playLunch(w === 'good');
    else if (k === 'carry') r = playCarry();
    else if (k === 'lane_chase') r = playChase(w === 'good' ? 0 : 8);
    else if (k === 'tail_ciro') r = w === 'good' ? playTail(30) : playTail(30, 200);
    else if (k === 'to_cave') r = w === 'bad' ? playToCave('capsize') : playToCave(S.flags.m07_with_davide ? 'davide' : 'alone');
    else if (k === 'boat_chase') r = playBoatChase(w === 'bad' ? 'crash' : w === 'lost' ? 'slow' : 'good', S.flags.m07_with_davide ? 'rhib' : 'gozzo');
    else if (k === 'ferry_race') r = playFerry(w === 'missed' ? 2.5 : 9, !!S.flags.m08_ramp_delayed);
    else if (k === 'port_check') r = playPortCheck(w);
    else if (k === 'storm_roads') r = playStorm();
    else if (k === 'fire') r = playFire(w === 'slow' ? 'slow' : S.flags.saved_ledgers ? 'hatch' : 'door');
    else if (k === 'gale') r = w === 'bad' ? playGale('capsize') : playGale('good', tries > 0);
    else if (k === 'procession') r = playProcession(w === 'leave' ? 'leave' : 'good');
    else return Object.keys(b.out).find((x) => b.out[x] !== 'retry');
    (seen[k] = seen[k] || []).push(r.o);
    return r.o;
  };
}

// ---- missions 7 and 8: the boats on the real hull model and pilots, over the island's seabed and the shoal ----
const SEA_CALM = { depth: () => 50, solid: () => false, sea: { hs: 0, dir: 0, period: 4 }, t: 0 };
const SEABED = (x, z) => Math.min(-ISL.height(x, z), shoalDepth(DRESSING, x, z)), SEA = { depth: SEABED, solid: () => false, sea: { hs: 0.3, dir: 0, period: 6 }, t: 0 };
const CAVE = DRESSING.places.punta_est_cave, SHOAL = DRESSING.shoals[0], KNOTS = 0.514444;
const boatMe = (b) => ({ x: b.x, z: b.z, yaw: b.yaw, v: b.u, spec: b.spec, aground: b.aground });
// the run to the cave: Davide's RHIB on its route pilot at cave_cruise; alone, Nico's 110 hp gozzo at its top speed on
// the same way (the player's helm); capsize: the gozzo driven at the shore until it grounds at speed
function playToCave(how) {
  const way = caveRoute(DRESSING), sp = boatSpec(how === 'davide' ? 'rhib' : 'gozzo'), [x0, z0] = way[0], b = new Boat(sp, x0, z0, Math.atan2(-(way[1][1] - z0), way[1][0] - x0));
  const speed = how === 'davide' ? pv('cave_cruise') : pv('gozzo_top_kn') * KNOTS, pilot = createPilot('boat', { route: way, speed }, { depth: SEABED, draft: sp.draft });
  const piece = createToCave(CAVE), inp = { throttle: 0, steer: 0 }, dt = 1 / 30; let channelAt = null;
  for (let t = 0; t < 900; t += dt) {
    if (how === 'capsize' && t > 20) { const w = Math.atan2(-(-900 - b.z), 470 - b.x); inp.throttle = 1; inp.steer = Math.max(-1, Math.min(1, wrapA(b.yaw - w) * 2)); } else pilot.control(boatMe(b), inp);
    b.input = inp; SEA.t = t; b.step(dt, SEA);
    const o = piece.step(dt, b, b.event > 0 && b.eventSpeed > pv('esc_hit_v'));
    if (piece.channel && channelAt === null) channelAt = +t.toFixed(1);
    if (o) return { o, t: +t.toFixed(1), channelAt, d: +piece.d.toFixed(1), at: [Math.round(b.x), Math.round(b.z)] };
  }
  return { o: null, at: [Math.round(b.x), Math.round(b.z)] };
}
// the chase: the Meltemi on her route pilot at meltemiPace of the pursuer's top speed, her engine dead off the shoal;
// the pursuer, Davide's RHIB (or Nico's gozzo), helmed by a chase pilot at full speed (good), held to a third of the
// throttle and then idling (slow: she gets away), or run aground at speed (crash)
function playBoatChase(how, kind = 'rhib') {
  const sp = boatSpec(kind), ms = boatSpec('meltemi'), way = chaseRoute(DRESSING), s0 = chaseStart(DRESSING), pace = meltemiPace(topSpeed(sp));
  const M = new Boat(ms, way[0][0], way[0][1], Math.atan2(-(way[1][1] - way[0][1]), way[1][0] - way[0][0])), P = new Boat(sp, s0.x, s0.z, s0.yaw);
  const mp = createPilot('boat', { route: way, speed: pace }, { depth: SEABED, draft: ms.draft }), tgt = { x: 0, z: 0, vx: 0, vz: 0 }, pp = createPilot('boat', { chase: tgt }, { depth: SEABED, draft: sp.draft });
  const piece = createBoatChase(), mi = { throttle: 0, steer: 0 }, pi = { throttle: 0, steer: 0 }, dt = 1 / 30; let dead = false, minGap = Infinity, deadAt = null;
  for (let t = 0; t < 600; t += dt) {
    if (!dead && meltemiDies(DRESSING, M.x, M.z)) { dead = true; deadAt = +t.toFixed(1); }
    if (dead) { mi.throttle = 0; mi.steer = 0; } else if (piece.go) mp.control(boatMe(M), mi); else { mi.throttle = 0; mi.steer = 0; }
    tgt.x = M.x; tgt.z = M.z; tgt.vx = Math.cos(M.yaw) * M.u; tgt.vz = -Math.sin(M.yaw) * M.u;
    pp.control(boatMe(P), pi); if (how === 'slow') pi.throttle = Math.min(pi.throttle, t < 20 ? 0.3 : 0.04);
    if (how === 'crash' && t > 15) { const w = Math.atan2(-(CAVE.face.z - P.z), CAVE.face.x - P.x); pi.throttle = 1; pi.steer = Math.max(-1, Math.min(1, wrapA(P.yaw - w) * 2)); }
    M.input = mi; P.input = pi; SEA.t = t; M.step(dt, SEA); P.step(dt, SEA);
    const o = piece.step(dt, P, M, dead, P.event > 0 && P.eventSpeed > pv('esc_hit_v')); minGap = Math.min(minGap, piece.gap);
    if (o) return { o, t: +t.toFixed(1), deadAt, gap: +piece.gap.toFixed(1), minGap: +minGap.toFixed(1), pace: +(pace / KNOTS).toFixed(1), mel: [Math.round(M.x), Math.round(M.z)], why: piece.why };
  }
  return { o: null, gap: piece.gap, deadAt };
}
// the ferry race: the way from Chiaia at a steady pace from the end of the call (13:24), the clock at ferry_rate
const FERRY_START = 13.4;
function playFerry(v, delayed = false) {
  const route = makePath(ferryRoute(DRESSING.places.chiaia_beach, DRESSING)), park = { x: route.x[route.n - 1], z: route.z[route.n - 1] }, piece = createFerryRace(), at = {}; let s = 0, clock = FERRY_START * 60;
  for (let t = 0; t < 3000; t += 0.1) {
    s = Math.min(route.L, s + v * 0.1); pathAt(route, s, at); clock += 0.1 * pv('ferry_rate') / 60;
    const o = piece.step(0.1, clock, Math.hypot(at.x - park.x, at.z - park.z) < pv('story_arrive'), delayed);
    if (o) return { o, t: +t.toFixed(1), clock: +clock.toFixed(1), routeM: Math.round(route.L) };
  }
  return { o: null };
}
// the port check: Lena walks from the quay along the mole to the ramp; held: a unit holds her for a while, then lets her go
function playPortCheck(how) {
  const P = createPortCheck(DRESSING.ferry), m = DRESSING.decks.find((d) => d.kind === 'mole'), L = { x: m.x - m.ux * 4, z: m.z - m.uz * 4 }, g = { x: DRESSING.ferry.x, z: DRESSING.ferry.z };
  for (let t = 0; t < 300; t += DT) {
    const held = how === 'held' && t > 10 && t < 40, released = how === 'held' && t >= 40;
    if (!held && !(how === 'held' && t >= 40)) moveTo(L, g, pv('walk_speed_m'), DT);
    const o = P.step(DT, L, held, released); if (o) return { o, t: +t.toFixed(1), wasHeld: P.wasHeld, d: +P.d.toFixed(1) };
  }
  return { o: null };
}
function m0910Chooser(pick) {   // m09's midnight walk, m10's answer to the offer (and for the rest the warm player)
  const base = chooser('warm'), RE = { jetty: /old jetty/, mole: /lee mole/, home: /home/, refuse: /^Refuse/, pretend: /^Pretend/, accept: /^Accept/ };
  return (e, r, S) => { for (const k of pick) { const o = e.options.find((x) => RE[k].test(x.text)); if (o) return o.pos; } return base(e, r, S); };
}
function m0708Chooser(pick) {
  const base = chooser('warm'), RE = { davide: /We go with you/, alone: /We go first/, channel: /Take him through it/, police: /Call the Marshal/, take: /Take the money/, watch: /Just photograph/ };
  return (e, r, S) => { for (const k of pick) { const o = e.options.find((x) => RE[k].test(x.text)); if (o) return o.pos; } return base(e, r, S); };
}

// ---- missions 11 and 12: the storm's wind, the fire in Cella 3, the gale off Punta Est, the procession ----
const STORM = PRESETS.storm(), WIND = windDir(STORM.from), WU = { x: Math.cos(WIND), z: Math.sin(WIND) };
const BOOTHS = DRESSING.places.ticket_booths, COLDS = DRESSING.places.cold_stores;
// storm_roads on foot from the ticket booths to the cold stores at the women's walking speed along the promenade, pushed
// downwind by the gusts and walking back to her line
function playStorm() {
  const prom = DRESSING.paths.find((p) => p.kind === 'promenade').pts, P = createStormRoads(COLDS), L = { x: BOOTHS.x, z: BOOTHS.z };
  const way = [[BOOTHS.x, BOOTHS.z], ...prom.filter((q) => q.x > BOOTHS.x && q.x < COLDS.x).map((q) => [q.x, q.z]), [COLDS.x, COLDS.z]], path = makePath(way), at = { x: 0, y: 0, z: 0, yaw: 0 };
  let s = 0, worst = 0, drift = 0;
  for (let t = 0; t < 600; t += DT) {
    s = Math.min(path.L, s + pv('walk_speed_f') * DT); pathAt(path, s, at);
    drift += walkDrift(P.U) * DT; drift *= Math.exp(-DT / 2);   // pushed off, and back to her line within a couple of seconds
    L.x = at.x + WU.x * drift; L.z = at.z + WU.z * drift; worst = Math.max(worst, drift);
    const o = P.step(DT, L, STORM.wind, STORM.gust); if (o) return { o, t: +t.toFixed(1), wayM: Math.round(path.L), worstDrift: +worst.toFixed(2) };
  }
  return { o: null };
}
// the fire from where the scene left Lena (by Tonino's crate) at the women's walking speed: out by the door, out by the
// ice hatch, or standing still (too slow)
function playFire(how) {
  const P = createFire(CELLA), pl = P.plan, L = { x: pl.tonino.x - 0.5, z: pl.tonino.z + 0.5 }, goal = how === 'hatch' ? pl.hatch : pl.door;
  for (let t = 0; t < 120; t += DT) {
    let exit = null;
    if (how !== 'slow') { if (moveTo(L, goal, pv('walk_speed_f'), DT)) exit = how === 'hatch' ? 'hatch' : 'door'; }
    const o = P.step(DT, exit); if (o) return { o, t: +t.toFixed(1), left: +P.left.toFixed(1), k: +P.k.toFixed(2), dim: +P.dim().toFixed(2), exit: P.exit };
  }
  return { o: null };
}
// the gale: Nico's gozzo on a route pilot at its top speed along the way (from the old jetty, or from the harbour mouth on
// a retry), then a chase pilot onto the Meltemi's bow; the Meltemi on her route pilot at gale_drift toward the rocks;
// the storm's sea. capsize: the gozzo driven at the cold stores' quay until it grounds at speed
function playGale(how, fromMouth = false) {
  const pl = galePlan(DRESSING), sea = { depth: SEABED, solid: () => false, sea: { hs: STORM.hs, dir: WIND, period: 8 }, t: 0 };
  const a = fromMouth ? pl.mouth : pl.start, sp = boatSpec('gozzo'), b = new Boat(sp, a.x, a.z, a.yaw), way = fromMouth ? pl.way.slice(2) : pl.way;
  const M = new Boat(boatSpec('meltemi'), pl.mel.x, pl.mel.z, pl.melYaw), mp = createPilot('boat', { route: [[pl.mel.x, pl.mel.z], [pl.hold.x, pl.hold.z]], speed: pv('gale_drift') }, { depth: SEABED, draft: M.spec.draft });
  const T = { x: 0, z: 0, vx: 0, vz: 0 }, route = createPilot('boat', { route: way, speed: pv('gozzo_top_kn') * KNOTS }, { depth: SEABED, draft: sp.draft }), chase = createPilot('boat', { chase: T, gap: pv('gale_reach') * 0.5 }, { depth: SEABED, draft: sp.draft });
  const P = createGale(pl), inp = { throttle: 0, steer: 0 }, minp = { throttle: 0, steer: 0 }, bow = { x: 0, z: 0 }; let near = false;
  for (let t = 0; t < 900; t += DT) {
    mp.control(boatMe(M), minp); M.input = minp; sea.t = t; M.step(DT, sea);
    const h = M.spec.L / 2; bow.x = M.x + Math.cos(M.yaw) * h; bow.z = M.z - Math.sin(M.yaw) * h; T.x = bow.x; T.z = bow.z; T.vx = Math.cos(M.yaw) * M.u; T.vz = -Math.sin(M.yaw) * M.u;
    if (how === 'capsize' && t > 2) { const w = Math.atan2(-(-770 - b.z), 300 - b.x); inp.throttle = 1; inp.steer = Math.max(-1, Math.min(1, wrapA(b.yaw - w) * 2)); }
    else { near = near || Math.hypot(b.x - bow.x, b.z - bow.z) < 250; (near ? chase : route).control(boatMe(b), inp); }
    b.input = inp; b.step(DT, sea);
    const o = P.step(DT, b, bow, b.event > 0 && b.eventSpeed > pv('esc_hit_v'));
    if (o) return { o, t: +t.toFixed(1), d: +P.d.toFixed(1), at: [Math.round(b.x), Math.round(b.z)], melDrift: +Math.hypot(M.x - pl.mel.x, M.z - pl.mel.z).toFixed(1), melOffRocks: Math.round(Math.hypot(M.x - DRESSING.places.punta_est_cave.face.x, M.z - DRESSING.places.punta_est_cave.face.z)), checkpoint: P.checkpoint === pl.mouth };
  }
  return { o: null, at: [Math.round(b.x), Math.round(b.z)] };
}
// the procession: Lena keeps to her place behind the chair at a walk (good); or at 20 s she walks 12 m off the route and
// stands there 15 s before coming back (leave); or she runs on ahead of the litter for 10 s (ahead). The fades between the
// stretches put her at her place (the game's cut)
function playProcession(how) {
  const P = createProcession(carryRoute()), L = { x: P.slot.x, z: P.slot.z }; let heldT = 0, sAtHold = null, sMovedHeld = 0, cuts = 0;
  for (let t = 0; t < 900; t += DT) {
    if (P.cut) { P.takeCut(); cuts++; L.x = P.slot.x; L.z = P.slot.z; }
    const away = how === 'leave' && t > 20 && t < 35, ahead = how === 'ahead' && t > 20 && t < 30;
    if (away) moveTo(L, { x: P.slot.x + Math.cos(P.slot.yaw) * 12, z: P.slot.z - Math.sin(P.slot.yaw) * 12 }, pv('walk_speed_f'), DT);
    else if (ahead) moveTo(L, { x: P.slot.x + Math.sin(P.slot.yaw) * 30, z: P.slot.z + Math.cos(P.slot.yaw) * 30 }, pv('run_speed'), DT);
    else moveTo(L, P.slot, pv('walk_speed_f'), DT);
    const s0 = P.s, o = P.step(DT, L);
    if (P.held) { heldT += DT; if (sAtHold === null) sAtHold = s0; sMovedHeld = Math.max(sMovedHeld, Math.abs(P.s - sAtHold)); } else sAtHold = null;
    if (o) return { o, t: +t.toFixed(1), heldS: +heldT.toFixed(1), movedWhileHeld: +sMovedHeld.toFixed(2), cuts, end: [Math.round(L.x), Math.round(L.z)] };
  }
  return { o: null };
}
function m1112Chooser(pick) {   // m11's choice in the fire, at the cliffs and at dawn; m12's at the jetty (and for the rest the warm player)
  const base = chooser('warm'), RE = { tonino: /^Get Tonino out/, ledgers: /^Save the ledgers/, both: /^Bebè, take him/, talk: /^Let Lena talk/, shoulder: /^Put your bow/,
    expose: /^Give it to Davide/, takeover: /^Take Tonino's chair/, kiss: /^Kiss him/, accept: /^Accept it/ };
  return (e, r, S) => { for (const k of pick) { const o = e.options.find((x) => RE[k].test(x.text)); if (o) return o.pos; } return base(e, r, S); };
}

const ALL_PARAMS = ['storm_crowd_k', 'air_rho', 'gust_len', 'gust_gap', 'gust_walk_u0', 'gust_walk_v', 'gust_car_cda', 'gust_lee', 'spray_r', 'fire_clock', 'fire_dim', 'proc_gap', 'proc_leave', 'chair_gap',
  'gale_off', 'gale_drift', 'gale_hold', 'gale_reach', 'sp_cone', 'sp_eye_h', 'sp_body_h', 'sp_low_h', 'sp_fill', 'sp_drain', 'archive_wait', 'archive_look', 'lunch_hours', 'lunch_first', 'lunch_gap', 'lunch_look', 'lunch_cue',
  'registry_hold', 'cabinet_reach', 'lunch_fine', 'carry_pace', 'carry_stretch', 'carry_rest', 'float_len', 'float_w', 'shoulder_h', 'carry_watch_r', 'carry_watch_t', 'carry_watch_sev',
  'chase_time', 'chase_unseen', 'chase_margin', 'chase_lead', 'chase_reach', 'tail_near', 'tail_far', 'tail_grace', 'tail_dusk',
  'cold_clock', 'cold_rate', 'cold_hold', 'cold_take', 'cold_tip', 'cold_fight_t', 'esc_wait', 'esc_catch_r', 'esc_catch_t', 'esc_hit_v', 'esc_end_r', 'esc_gap', 'esc_van_v',
  'tt_pace', 'tt_near', 'tt_far', 'tt_lost', 'tt_lost_t', 'tt_look', 'tt_cue', 'tt_start', 'feast_crowd_k', 'rec_ear', 'rec_line_s', 'rec_wait', 'rec_late', 'rec_glance_t', 'rec_glance_d', 'statue_h',
  'fight_time', 'drop_hold', 'home_reach', 'search_sev', 'dlv_ready', 'dlv_due', 'dlv_late', 'dlv_rate', 'grove_hand', 'grove_hand_d', 'grove_look1', 'grove_look2', 'grove_look3', 'grove_look_d', 'grove_cue', 'grove_photo_r', 'grove_tree_r',
  'cave_cruise', 'cave_r', 'cave_channel', 'bc_wait', 'bc_gap', 'bc_lost', 'bc_lost_t', 'bc_reach', 'bc_pace', 'bc_dies', 'ferry_lift', 'ferry_delay', 'ferry_rate', 'ferry_ramp_s', 'ferry_out_v', 'ferry_acc_s', 'ferry_gone', 'port_through',
  'sagra_from', 'sagra_to', 'sagra_dens', 'sagra_crowd_k', 'parade_gap', 'bw_soak'];

export const TESTS_PIECES = [
  {
    name: 'pieces_cone', tag: 'V', covers: ['sp_cone'],
    run() {
      const w = { x: 0, z: 0, yaw: 0, on: true }, half = pv('sp_cone') / 2, r = pv('witness_r');
      const a = (deg, d) => inCone(w, Math.sin(deg * Math.PI / 180) * d, Math.cos(deg * Math.PI / 180) * d);
      const res = { ahead: a(0, 5), justIn: a(half - 1, 4), justOut: a(half + 1, 4), side: a(90, 3), behind: a(180, 3), far: a(0, r + 1), inRange: a(0, r - 1) };
      return { pass: res.ahead && res.justIn && !res.justOut && !res.side && !res.behind && !res.far && res.inRange, info: res };
    },
  },
  {
    name: 'pieces_line_of_sight', tag: 'V', covers: ['sp_eye_h', 'sp_body_h', 'sp_low_h'],
    run() {
      const A = boxesOf(ARCHIVE.kit), B = boxesOf(BACK.kit), eye = pv('sp_eye_h');
      const row = A.filter((b) => b.k === 'shelf' && b.h < 2), rx = (Math.min(...row.map((b) => b.x - b.hw)) + Math.max(...row.map((b) => b.x + b.hw))) / 2 + 0.02, rz = row[0].z;   // the gap between its two shelves
      const res = {
        // across the low row (1.55 m) from the door-side aisle: hidden moving or still; along the open side aisle: seen
        rowMoving: clearLine(rx, rz - 0.9, eye, rx, rz + 0.6, pv('sp_body_h'), A), rowStill: clearLine(rx, rz - 0.9, eye, rx, rz + 0.6, pv('sp_low_h'), A),
        aisle: clearLine(2.1, -1.05, eye, 2.1, 0.7, pv('sp_body_h'), A),
        // the back room's desk (0.76 m) from the door: it hides a lead crouched right behind it, not one standing
        deskLow: clearLine(-1.42, 1.75, eye, -1.5, -1.15, pv('sp_low_h'), B), deskStanding: clearLine(-1.42, 1.75, eye, -1.5, -1.15, pv('sp_body_h'), B),
        // and sees() puts the cone and the line together
        seesOpen: sees({ x: 2.1, z: -1.05, yaw: 0, on: true }, { x: 2.1, z: 0.7, moving: true }, A), seesOff: sees({ x: 2.1, z: -1.05, yaw: 0, on: false }, { x: 2.1, z: 0.7, moving: true }, A),
      };
      return { pass: !res.rowMoving && !res.rowStill && res.aisle && !res.deskLow && res.deskStanding && res.seesOpen && !res.seesOff, info: res };
    },
  },
  {
    name: 'pieces_fill_time', tag: 'V', covers: ['sp_fill', 'sp_drain'],
    run() {
      const fillT = (d) => { let m = 0, t = 0; while (m < 1 && t < 60) { m = fillStep(m, true, d, DT); t += DT; } return t; };
      const t3 = fillT(3), t40 = fillT(40), half = fillStep(0, true, 3, pv('sp_fill') / 2);
      let m = 0.5, t = 0; while (m > 0 && t < 60) { m = fillStep(m, false, 3, DT); t += DT; }
      const res = { t3: +t3.toFixed(2), t40: +t40.toFixed(2), half: +half.toFixed(3), drainT: +t.toFixed(2) };
      // not at once: a full sp_fill at close range; twice as long at 40 m (identification half as good there); drains at sp_drain
      return { pass: near(t3, pv('sp_fill'), DT * 1.5) && near(t40, 2 * pv('sp_fill'), DT * 3) && near(half, 0.5, 0.02) && near(t, 0.5 / pv('sp_drain'), DT * 1.5) && t3 > 0.5, info: res };
    },
  },
  {
    name: 'pieces_archive_round', tag: 'F', covers: ['archive_wait', 'archive_look'],
    run() {
      const good = playArchive(true), bad = playArchive(false), plan = createArchive(ARCHIVE).plan;
      // the round ends back at the door, after the wait, the two looks and the walk at the men's walking speed
      let walk = 0; for (let i = 1; i < plan.pts.length; i++) walk += Math.hypot(plan.pts[i].x - plan.pts[i - 1].x, plan.pts[i].z - plan.pts[i - 1].z);
      const expect = pv('archive_wait') + pv('archive_look') * 2.67 + walk / pv('walk_speed_m');
      const res = { good: good.o, goodT: +(good.t || 0).toFixed(1), expect: +expect.toFixed(1), bad: bad.o, badT: +(bad.t || 0).toFixed(1) };
      return { pass: good.o === 'ok' && near(good.t, expect, 0.5) && bad.o === 'seen' && bad.t > pv('archive_wait'), info: res };
    },
  },
  {
    name: 'pieces_lunch', tag: 'F', covers: ['lunch_hours', 'lunch_first', 'lunch_gap', 'lunch_look', 'lunch_cue', 'registry_hold', 'cabinet_reach', 'lunch_fine'],
    run() {
      const good = playLunch(true), bad = playLunch(false), [h0, h1] = pv('lunch_hours');
      const res = { good: good.o, goodT: +(good.t || 0).toFixed(1), bad: bad.o, badT: +(bad.t || 0).toFixed(1), open: [lunchOpen(h0 * 60 - 1), lunchOpen(h0 * 60), lunchOpen(h1 * 60 - 1), lunchOpen(h1 * 60)], fine: pv('lunch_fine')[0] };
      // the good player dodges both looks (finishes after the second); the bad one is caught at the first
      const second = pv('lunch_first') + pv('lunch_gap');
      return { pass: good.o === 'ok' && good.t > second && bad.o === 'caught' && bad.t >= pv('lunch_first') && bad.t < pv('lunch_first') + pv('lunch_look') && res.open.join() === 'false,true,true,false' && res.fine === 103, info: res };
    },
  },
  {
    name: 'pieces_carry_pace', tag: 'F', covers: ['carry_pace', 'carry_stretch', 'carry_rest', 'float_len', 'float_w', 'shoulder_h', 'carry_watch_r', 'carry_watch_t', 'carry_watch_sev'],
    run() {
      const route = carryRoute(), r = playCarry(), P = createCarry(route);
      // without W the float stays; with W it moves at the pace
      for (let i = 0; i < 30; i++) P.step(DT, false);
      const still = P.s; for (let i = 0; i < 30; i++) P.step(DT, true);
      const rest = route.path.x.length && { x: pathAt(route.path, route.rest, {}).x, z: pathAt(route.path, route.rest, {}).z };
      const end = pathAt(route.path, route.path.L, {});
      const expectT = 3 * pv('carry_stretch') / pv('carry_pace') + pv('carry_rest');
      const res = { o: r.o, t: +(r.t || 0).toFixed(1), expectT: +expectT.toFixed(1), walked: +(r.walked || 0).toFixed(1), still, oneSecond: +P.s.toFixed(3), routeKm: +(route.path.L / 1000).toFixed(2), rest, end: [end.x, end.z],
        props: [pv('float_len'), pv('float_w'), pv('shoulder_h'), pv('carry_watch_r'), pv('carry_watch_t'), pv('carry_watch_sev')] };
      return { pass: r.o === 'ok' && near(r.t, expectT, 0.2) && near(r.walked, 3 * pv('carry_stretch'), 0.05) && still === 0 && near(P.s, pv('carry_pace'), 1e-6)
        && near(rest.x, 546, 0.5) && near(rest.z, -312, 0.5) && near(end.x, 112, 0.5) && near(end.z, -852, 0.5) && pv('float_len') < pv('pl_float_door') && pv('shoulder_h') < pv('sp_eye_h'), info: res };
    },
  },
  {
    name: 'pieces_chase', tag: 'F', covers: ['chase_time', 'chase_unseen', 'chase_margin', 'chase_lead', 'chase_reach'],
    run() {
      const path = chasePath(DRESSING.steps), clean = playChase(0), late = playChase(8);
      // the restart: out of sight for chase_unseen seconds puts her back at the start
      const P = createChase(path), far = { x: 0, y: 0, z: 0 }; let t = 0;
      while (!P.cut && t < 60) { P.step(DT, far, false); t += DT; }
      const cutAt = t; P.takeCut();
      const res = { pathM: +path.L.toFixed(1), rise: +(path.y[path.n - 1] - path.y[0]).toFixed(1), clean: clean.o, cleanT: +(clean.t || 0).toFixed(1), late: late.o, lateT: +(late.t || 0).toFixed(1),
        lenaV: +P.v.toFixed(2), cutAt: +cutAt.toFixed(2), afterCut: { t: P.t, s: P.s, restarts: P.restarts } };
      // a clean line from the start closes chase_lead - reach at the margin (a little sooner where the stair turns back on
      // itself and arm's reach crosses the corner); her run takes most of the 90 s
      const catchT = (pv('chase_lead') - pv('chase_reach')) / pv('chase_margin');
      return { pass: clean.o === 'caught' && clean.t < catchT + 1 && clean.t > catchT * 0.7 && clean.t < pv('chase_time') && late.o === 'stopped' && P.v === pv('run_speed') - pv('chase_margin')
        && near(cutAt, pv('chase_unseen'), DT * 1.5) && P.t === 0 && P.s === pv('chase_lead') && P.restarts === 1 && (path.L - pv('chase_lead')) / P.v < pv('chase_time') + 5, info: res };
    },
  },
  {
    name: 'pieces_tail_band', tag: 'F', covers: ['tail_near', 'tail_far', 'tail_grace', 'tail_dusk'],
    run() {
      const ok = playTail(30), close = playTail(5), far = playTail(30, 200), route = makePath(tailRoute(DRESSING.places.aldo_house));
      const short = createTail(); let o = null; for (let t = 0; t < pv('tail_grace') - 0.5; t += DT) o = o || short.step(DT, 100, false);   // a moment too far is forgiven
      const h = tailHour(2026, 4, 7), end = pathAt(route, route.L, {}), aldo = DRESSING.places.aldo_house;
      const res = { ok: ok.o, close: close.o, closeT: +(close.t || 0).toFixed(1), far: far.o, short: o, routeM: +route.L.toFixed(0), dusk: +h.toFixed(2), endToHouse: +Math.hypot(end.x - aldo.x, end.z - aldo.z).toFixed(1) };
      // Ciro leaves before the 19:30 collision, in the hour before sunset (Easter Tuesday sunset is about 19:35)
      return { pass: ok.o === 'ok' && close.o === 'lost' && near(close.t, pv('tail_grace'), 0.1) && far.o === 'lost' && o === null && h > 18.5 && h < 19.5 && res.endToHouse < 30, info: res };
    },
  },
  {
    name: 'pieces_mission_clock', tag: 'F',
    run() {
      const m1 = missionHour(missionById('m01')), m2 = missionHour(missionById('m02'));
      const collide = missionById('m02').beats.find((b) => b.scene === 'm02_collide'), wh = waitHour(collide), other = waitHour({ scene: 'm02_townhall' });
      const res = { m1, m2, wh, other, pieces: Object.keys(PIECES) };
      return { pass: m1 === 5.5 && m2 === 9 && wh === 19.5 && other === null && res.pieces.length === 22, info: res };
    },
  },
  {
    name: 'pieces_bot_m01_m02', tag: 'F',
    run() {
      // two runs: A plays every piece well after a failed first try where it can retry; B loses the chase and the tail
      const runs = {};
      for (const [k, want] of [['A', { archive_unseen: 'retry', lunch_break: 'retry', lane_chase: 'good', tail_ciro: 'good' }], ['B', { archive_unseen: 'good', lunch_break: 'good', lane_chase: 'bad', tail_ciro: 'bad' }]]) {
        const S = createState(), seen = {}, hooks = { choose: chooser('warm'), stub: stubHook(want, seen) };
        playMission(S, 'm01', hooks); const done1 = !!S.flags.m01_done, caught = !!S.flags.m01_chase_caught;
        playMission(S, 'm02', hooks);
        runs[k] = { seen, m01: done1, m02: !!S.flags.m02_done, caught };
      }
      const A = runs.A.seen, B = runs.B.seen;
      const pass = runs.A.m01 && runs.A.m02 && runs.B.m01 && runs.B.m02 && A.archive_unseen.join() === 'seen,ok' && A.lunch_break.join() === 'caught,ok' && A.carry.join() === 'ok'
        && A.lane_chase.join() === 'caught' && A.tail_ciro.join() === 'ok' && runs.A.caught && B.lane_chase.join() === 'stopped' && !runs.B.caught && B.tail_ciro.join() === 'lost'
        && B.archive_unseen.join() === 'ok' && B.lunch_break.join() === 'ok';
      return { pass, info: runs };
    },
  },
  {
    name: 'pieces_save_load_checkpoint', tag: 'F',
    run() {
      // m01 up to the archive piece; a save in the middle of Bebè's round; the load restarts the piece at the archive door
      const S = createState(); begin(S, 'm01');
      for (let g = 0; g < 10; g++) { const p = pending(S)[0]; if (!p || p.beat.stub) break; complete(S, p.ref, p.beat.scene ? playScene(S, p.beat.scene, () => 0) : 'ok'); }
      const p = pending(S)[0], runner = createRunner({ archive_unseen: (R) => createArchive(R) });
      runner.start('archive_unseen', p.ref, ARCHIVE);
      const hidden = { x: 0.4, z: 0.45, moving: false }; for (let t = 0; t < pv('archive_wait') + 3; t += DT) runner.step(DT, hidden);
      const mid = { phase: runner.piece.phase, t: +runner.piece.t.toFixed(1), watcherOn: runner.piece.watcher.on };
      const saved = JSON.parse(JSON.stringify({ story: snapshot(S), setpieces: runner.save() }));
      const S2 = restore(saved.story), r2 = createRunner({ archive_unseen: (R) => createArchive(R) }); r2.load(saved.setpieces);
      const p2 = pending(S2)[0], piece = r2.start(saved.setpieces.name, p2.ref, ARCHIVE), door = piece.plan.door;
      const res = { mid, ref: [p.ref, p2.ref], stub: p2.beat.stub, resumed: piece.resumed, after: { phase: piece.phase, t: piece.t, on: piece.watcher.on }, checkpoint: piece.checkpoint, door };
      return { pass: mid.phase === 'round' && mid.watcherOn && p.ref === p2.ref && p2.beat.stub === 'archive_unseen' && piece.resumed && piece.phase === 'wait' && piece.t === 0 && !piece.watcher.on
        && piece.checkpoint === door && near(door.z, ARCHIVE.doors[0].z + (ARCHIVE.doors[0].z < 0 ? 0.7 : -0.7), 1e-9), info: res };
    },
  },
  {
    name: 'pieces_cold_clock', tag: 'F', covers: ['cold_clock', 'cold_rate', 'cold_hold', 'cold_take', 'cold_tip', 'cold_fight_t'],
    run() {
      // the clock runs at cold_rate game seconds a real second; each spot takes cold_hold of E; the ledger's choices cost minutes
      const S = createState(), take = playCold(true, S, m03Chooser(true, /Take the whole/)), S2 = createState(), tip = playCold(true, S2, m03Chooser(true, /tip the tubs/)), none = playCold(true);
      const bad = playCold(false), full = pv('cold_clock') * 60;
      const P = createColdStore(CELLA); for (let i = 0; i < 30; i++) P.step(DT, { x: 0, z: 0 }, false, null, null);
      const oneSecond = full - P.left, out = createColdStore(CELLA); out.left = 0.01; out.step(DT, { x: 0, z: 0 }, false, null, null);
      let tq = 0, oq = null; while (!oq && tq < 120) { oq = out.step(DT, { x: 0, z: 0 }, false, null, null); tq += DT; }
      const won = createColdStore(CELLA); won.left = 0; won.step(DT, { x: 0, z: 0 }, false, null, null); const wonO = won.step(DT, { x: 0, z: 0 }, false, null, 'won');
      const res = { oneSecond: +oneSecond.toFixed(3), take: [take.o, take.cost, !!S.flags.ledger_taken, take.scene], tip: [tip.o, tip.cost, !!S2.flags.dumped_mussels], noneCost: none.cost,
        leftTake: +take.piece.left.toFixed(1), leftNone: +none.piece.left.toFixed(1), bad: [bad.o, bad.piece.phase, +bad.t.toFixed(1)], timeout: [oq, +tq.toFixed(1)], won: wonO, spots: take.piece.plan.spots };
      // the same walk with the ledger taken ends cold_take minutes shorter; the walk takes most of a real minute, well inside the clock
      return { pass: near(oneSecond, pv('cold_rate'), 0.01) && take.o === 'ok' && take.cost === pv('cold_take') && S.flags.ledger_taken && tip.cost === pv('cold_tip') && S2.flags.dumped_mussels
        && none.cost === 0 && near(none.piece.left - take.piece.left, pv('cold_take') * 60, pv('cold_rate') * DT * 3) && take.piece.n === 3 && take.t > 3 * pv('cold_hold') && take.piece.left > 0
        && bad.o === 'caught' && near(bad.t, full / pv('cold_rate') + 10, 0.2) && oq === 'caught' && near(tq, pv('cold_fight_t'), DT * 2) && wonO === 'ok', info: res };
    },
  },
  {
    name: 'pieces_escape', tag: 'F', covers: ['esc_wait', 'esc_catch_r', 'esc_catch_t', 'esc_hit_v', 'esc_end_r', 'esc_gap', 'esc_van_v'],
    run() {
      const bg = playEscape('boat', 'good'), bs = playEscape('boat', 'slow'), bc = playEscape('boat', 'crash'), sg = playEscape('scooter', 'good'), ss = playEscape('scooter', 'slow'), sc = playEscape('scooter', 'crash');
      const st = boatStations(DRESSING), route = scooterRoute(DRESSING.hire.rack[0]), last = route[route.length - 1], rack = DRESSING.hire.rack[0];
      const res = { boat: [bg.o, +(bg.t || 0).toFixed(1)], boatSlow: [bs.o, bs.piece.why], boatCrash: [bc.o, bc.piece.why], scooter: [sg.o, +(sg.t || 0).toFixed(1)], scooterSlow: [ss.o, ss.piece.why], scooterCrash: [sc.o, sc.piece.why],
        boatM: +(bg.routeM || 0).toFixed(0), scooterM: +(sg.routeM || 0).toFixed(0), hits: [boatHit(1, pv('esc_hit_v') + 0.1), boatHit(2, pv('esc_hit_v') - 0.1), boatHit(0, 9)], stations: st };
      // the mouth lies between the slip and the RHIB's station; the scooters start beside the hire rack and end at the abbey square
      return { pass: bg.o === 'ok' && bs.o === 'crashed' && bs.piece.why === 'caught' && bc.o === 'crashed' && bc.piece.why === 'crash' && sg.o === 'ok' && ss.o === 'crashed' && ss.piece.why === 'caught'
        && sc.o === 'crashed' && sc.piece.why === 'crash' && res.hits.join() === 'true,false,false' && bs.t > pv('esc_wait') && st.rhib.z < st.mouth.z && st.mouth.z < st.start.z
        && Math.hypot(route[0][0] - rack.x, route[0][1] - rack.z) < 20 && last[0] === 770 && last[1] === -560 && pv('esc_gap') > pv('esc_catch_r') && pv('esc_van_v') * 3.6 <= 65, info: res };
    },
  },
  {
    name: 'pieces_tail_lookback', tag: 'F', covers: ['tt_pace', 'tt_near', 'tt_far', 'tt_lost', 'tt_lost_t', 'tt_look', 'tt_cue', 'tt_start', 'feast_crowd_k'],
    run() {
      const route = toninoRoute(WALL), P = route.path, good = playTailFoot('good'), bad = playTailFoot('bad'), still = playTailFoot('still'); still.piece.takeCut();
      // the look-back rule at the first corner: behind him on the way (in the cone, a clear line): spotted; the same spot
      // behind a wall, or off to the side of the cone: not
      const corner = pathAt({ ...P, k: 0 }, route.looks[0], {}), back = pathAt({ ...P, k: 0 }, route.looks[0] - 20, {});
      const probe = (nico, clear) => { const T = createTailFoot(route); let o = null; for (let t = 0; t < 200 && !o; t += DT) { o = T.step(DT, nico, clear); if (T.phase === 'look') break; } if (!o) o = T.step(DT, nico, clear); return o; };
      const side = { x: corner.x + Math.cos(corner.yaw) * 20, z: corner.z - Math.sin(corner.yaw) * 20 };
      const res = { routeM: +P.L.toFixed(1), looks: route.looks.map((x) => +x.toFixed(1)), open: probe(back, () => true), walled: probe(back, () => false), side: probe(side, () => true),
        legsClear: [], good: [good.o, +(good.t || 0).toFixed(1), good.hides], bad: [bad.o, +(bad.t || 0).toFixed(1)], still: [still.o, +(still.t || 0).toFixed(1), still.piece.restarts, +still.piece.s.toFixed(1)] };
      for (let i = 1; i < P.n; i++) res.legsClear.push(OCC.clear(P.x[i - 1], P.z[i - 1], P.x[i], P.z[i]));
      // standing at the start he is over tt_lost away after (tt_lost - tt_start) / tt_pace s; tt_lost_t later it cuts back to the start
      const cutT = (pv('tt_lost') - pv('tt_start')) / pv('tt_pace') + pv('tt_lost_t');
      return { pass: res.open === 'spotted' && res.walled === null && res.side === null && res.legsClear.every(Boolean) && good.o === 'ok' && good.hides >= route.looks.length && bad.o === 'spotted'
        && still.o === 'cut' && near(still.t, cutT, 0.5) && near(still.piece.s, pv('tt_start'), 1e-6) && pv('tt_near') < pv('tt_start') && pv('tt_start') < pv('tt_far') && pv('tt_far') < pv('tt_lost')
        && pv('tt_lost') <= pv('witness_r') && pv('tt_cue') * pv('run_speed') > 4 && pv('feast_crowd_k') > 1, info: res };
    },
  },
  {
    name: 'pieces_record', tag: 'F', covers: ['rec_ear', 'rec_line_s', 'rec_wait', 'rec_late', 'rec_glance_t', 'rec_glance_d', 'statue_h'],
    run() {
      const full = playRecord('full'), late = playRecord('late'), broken = playRecord('broken'), lines = Object.values(SCENES.m04_meeting.nodes).filter((n) => n.line && n.who !== 'lena').length;
      const plan = meetingPlan(WALL), talk = meetingTalk();
      // standing still in a glance's cone while recording: seen, broken off
      const P = createRecord(plan, talk), spot = { x: plan.centre.x + plan.back.x * 6, z: plan.centre.z + plan.back.z * 6 }; let seen = false, o = null;
      for (let t = 0; t < 200 && !o; t += DT) { o = P.step(DT, spot, true, () => true); seen = seen || P.seen; }
      const res = { talk, lines, full: [full.o, +(full.t || 0).toFixed(1)], late: late.o, broken: broken.o, open: [o, seen], glances: Math.floor(talk / pv('rec_glance_t')) };
      // the talk ends rec_wait + its lines in; a recording from the start, dodging the glances, is the whole of it
      return { pass: talk === lines * pv('rec_line_s') && lines === 11 && full.o === 'full' && near(full.t, pv('rec_wait') + talk, DT * 2) && late.o === 'half' && broken.o === 'half' && o === 'half' && seen
        && res.glances >= 2 && pv('rec_ear') < pv('witness_r') && pv('statue_h') > pv('shoulder_h'), info: res };
    },
  },
  {
    name: 'pieces_bot_m03_m04', tag: 'F',
    run() {
      // m03 twice (by sea after a lost fight and a crash; by road after being caught), m04 twice (spotted; recorded)
      const runs = {};
      for (const [k, boat, ledger, want] of [['sea', true, /Take the whole/, { cold_store: 'retry', escape: ['crash', 'good'], tail_tonino: 'bad' }], ['road', false, /tip the tubs/, { cold_store: 'good', escape: ['slow', 'good'], tail_tonino: 'good', record: 'full' }]]) {
        const S = createState(), seen = {}, choose = m03Chooser(boat, ledger), hooks = { choose, stub: stubHook(want, seen, choose) };
        playMission(S, 'm03', hooks);
        const inside = S.log.filter((e) => e.scene === 'm03_inside' && e.kind === 'end').length, m03 = { done: !!S.flags.m03_done, boat: !!S.flags.m03_escaped_boat, scooter: !!S.flags.m03_escaped_scooter, inside, ledger: !!S.evidence.cold_ledger, photos: !!S.evidence.mussel_photos, patrol: S.log.some((e) => e.scene === 'm03_patrol') };
        playMission(S, 'm04', hooks);
        const m04 = { done: !!S.flags.m04_done, spotted: !!S.flags.m04_spotted, recorded: !!S.flags.m04_recorded, recording: !!S.evidence.feast_recording, meeting: S.log.some((e) => e.scene === 'm04_meeting'), spottedScene: S.log.some((e) => e.scene === 'm04_spotted') };
        runs[k] = { seen, m03, m04 };
      }
      const A = runs.sea, B = runs.road;
      const pass = A.m03.done && A.m03.boat && !A.m03.scooter && A.m03.inside === 1 && A.m03.ledger && A.m03.photos && A.m03.patrol && A.seen.cold_store.join() === 'caught,ok' && A.seen.escape.join() === 'crashed,ok'
        && B.m03.done && B.m03.scooter && !B.m03.boat && B.m03.inside === 1 && !B.m03.patrol && B.seen.cold_store.join() === 'ok' && B.seen.escape.join() === 'crashed,ok'
        && A.m04.done && A.m04.spotted && !A.m04.recorded && A.seen.tail_tonino.join() === 'spotted' && !A.seen.record && A.m04.spottedScene && !A.m04.meeting
        && B.m04.done && !B.m04.spotted && B.m04.recorded && B.m04.recording && B.seen.tail_tonino.join() === 'ok' && B.seen.record.join() === 'full' && B.m04.meeting && !B.m04.spottedScene;
      return { pass, info: runs };
    },
  },
  {
    name: 'pieces_save_load_m03_m04', tag: 'F',
    run() {
      // a save in the middle of each new piece: the load restarts it at its checkpoint (the clock full, the start, the first corner, before the talk)
      const route = toninoRoute(WALL), plan = meetingPlan(WALL), st = boatStations(DRESSING);
      const makers = { cold_store: () => createColdStore(CELLA), escape: () => createEscape('boat', st.rhib), tail_tonino: () => createTailFoot(route), record: () => createRecord(plan, meetingTalk()) };
      const mid = { cold_store: (p) => p.step(DT, p.plan.spots.tubs, true, null, null), escape: (p) => p.step(DT, st.start, null, false), tail_tonino: (p) => p.step(DT, p.checkpoint, () => false), record: (p) => p.step(DT, plan.centre, false, () => false) };
      const res = {};
      for (const name of Object.keys(makers)) {
        const r = createRunner(makers); r.start(name, '1');
        for (let i = 0; i < 600; i++) mid[name](r.piece);
        const before = JSON.stringify({ left: r.piece.left, t: r.piece.t, s: r.piece.s, held: r.piece.held });
        const saved = JSON.parse(JSON.stringify(r.save())), r2 = createRunner(makers); r2.load(saved); const p = r2.start(saved.name, saved.ref);
        res[name] = { saved, resumed: p.resumed, before, after: { left: p.left, t: p.t, s: p.s, li: p.li, n: p.n } };
      }
      const S = createState(); begin(S, 'm03');
      for (let g = 0; g < 10; g++) { const q = pending(S)[0]; if (!q || q.beat.stub) break; complete(S, q.ref, playScene(S, q.beat.scene, () => 0)); }
      const ref = pending(S)[0].ref, S2 = restore(JSON.parse(JSON.stringify(snapshot(S)))), ref2 = pending(S2)[0];
      const pass = Object.values(res).every((x) => x.resumed && x.saved.ref === '1') && res.cold_store.after.left === pv('cold_clock') * 60 && res.cold_store.after.n === 0
        && res.escape.after.t === 0 && res.tail_tonino.after.s === pv('tt_start') && res.tail_tonino.after.li === 0 && res.record.after.t === 0 && JSON.parse(res.cold_store.before).left < pv('cold_clock') * 60
        && ref2.ref === ref && ref2.beat.stub === 'cold_store';
      return { pass, info: res };
    },
  },
  {
    name: 'pieces_lane_fight', tag: 'F', covers: ['fight_time', 'bebe_power', 'bebe_gap', 'bebe_block', 'bebe_reach', 'bebe_speed'],
    run() {
      // the rule: Bebè down is won, Nico down is lost, nobody down within fight_time is lost; then two duels with the real
      // fight model and Bebè's own values (fighterSpec: he hits harder and oftener than an islander, blocks more, winds up
      // slower): Nico punching knocks Bebè down (won); Nico only standing his ground is knocked down well inside fight_time
      // (lost), which an islander's values never did (the loss was always the timer)
      const R = createLaneFight(), r1 = R.step(1, true, false), R2 = createLaneFight(), r2 = R2.step(1, false, true), R3 = createLaneFight(); let r3 = null, t3 = 0;
      for (; t3 < 200 && !r3; t3 += 0.5) r3 = R3.step(0.5, false, false);
      const won = playLaneFight('punch'), lost = playLaneFight('stand'), B = fighterSpec('bebe');
      let wins = 0, downs = 0; for (let sd = 1; sd <= 20; sd++) { if (playLaneFight('punch', sd).o === 'won') wins++; const l = playLaneFight('stand', sd); if (l.o === 'lost' && l.nicoDowns > 0 && l.t < pv('fight_time') / 2) downs++; }
      const spec = B.power === pv('bebe_power') && B.gap === pv('bebe_gap') && B.block === pv('bebe_block') && B.reach === pv('bebe_reach') && B.speed === pv('bebe_speed') && B.power > 1 && B.gap < pv('npc_attack_gap') && B.block > pv('npc_block') && B.speed < 1;
      const pass = r1 === 'won' && r2 === 'lost' && r3 === 'lost' && near(t3, pv('fight_time'), 0.6) && won.o === 'won' && won.bebeDowns > 0 && lost.o === 'lost' && lost.nicoDowns > 0 && lost.t < pv('fight_time') / 2 && !lost.bebeDowns
        && spec && wins >= 16 && downs >= 18;
      return { pass, info: { rule: [r1, r2, r3, t3], won: { o: won.o, t: won.t }, lost: { o: lost.o, t: lost.t, nicoDowns: lost.nicoDowns }, of20: { punchWins: wins, standDowns: downs }, bebe: B } };
    },
  },
  {
    name: 'pieces_search', tag: 'F', covers: ['drop_hold', 'home_reach', 'search_sev'],
    run() {
      // the description the police get carries the aprons' colour: once they are in the bin the match falls (the police
      // model's own matchScore); the bin and the door from the places; escaped (the aprons dropped, at Teresa's door with
      // no unit within sight range) and arrested (stays in the lane in the aprons) with the real police model
      const W = policeMock(), P = W.P; for (let t = 0; t < 2; t += 0.1) W.step(0.1);
      P.crime({ kind: 'assault', x: LETS.stand.x, z: LETS.stand.z, severity: pv('search_sev'), report: true });
      for (let t = 0; t < 300 && !P.status().searching; t += 0.1) W.step(0.1);
      const K = P.knowledge.profile, look = (outfit) => matchScore(K, { who: 'Lena', sex: 'f', outfit, vkind: null, vcolour: null, plate: null }, 25, 20000, P.record.identified);
      const inApron = look('teal'), dropped = look('brown');
      const plan = searchPlan(LETS, TERESA), S1 = createSearch(plan), b = plan.bin;
      let held = 0; while (!S1.dropped && held < 10) { S1.step(0.1, b, true, false, false); held += 0.1; }
      const atDoor = S1.step(0.1, { x: plan.home.x + 1, z: plan.home.z }, false, true, false), home = S1.step(0.1, { x: plan.home.x + 1, z: plan.home.z }, false, false, false);
      const esc = playSearch('escape'), arr = playSearch('stay');
      const pass = K.outfit === 'teal' && inApron > dropped && inApron >= pv('match_threshold') && dropped < pv('match_threshold') && near(held, pv('drop_hold'), 0.15) && atDoor === null && home === 'escaped'
        && esc.o === 'escaped' && esc.dropped && arr.o === 'arrested' && arr.custody === 1;
      return { pass, info: { profileOutfit: K.outfit, matchInAprons: +inApron.toFixed(2), matchDropped: +dropped.toFixed(2), threshold: pv('match_threshold'), held: +held.toFixed(1), escaped: esc, arrested: arr } };
    },
  },
  {
    name: 'pieces_delivery_deadline', tag: 'F', covers: ['dlv_ready', 'dlv_due', 'dlv_late', 'dlv_rate'],
    run() {
      // the rule (by 21:30 ok, after it late; nothing before arriving); the way from the cold stores by Via Roma and Via
      // Chiaia to the villa's stop; at dlv_rate a drive at a town pace is in by 21:00, a crawl is late
      const R = createDelivery(), rule = [R.step(1, 20.9 * 60, false), R.step(1, 20.9 * 60, true), R.step(1, 21.4 * 60, true), R.step(1, 21.6 * 60, true)];
      const way = deliveryRoute(COLD, VILLA.park), first = way[0], last = way[way.length - 1];
      const onTime = playDelivery(9), late = playDelivery(2.2), budget = (pv('dlv_due') - pv('dlv_ready')) * 3600 / pv('dlv_rate');
      const pass = rule.join() === ',ok,ok,late' && Math.hypot(first[0] - COLD.x, first[1] - COLD.z) < 30 && Math.hypot(last[0] - VILLA.park.x, last[1] - VILLA.park.z) < 1
        && onTime.o === 'ok' && onTime.clock <= pv('dlv_due') * 60 && late.o === 'late' && late.clock > pv('dlv_late') * 60 && budget > 180 && budget < 600;
      return { pass, info: { rule, wayM: onTime.routeM, budgetRealS: Math.round(budget), onTime, late } };
    },
  },
  {
    name: 'pieces_grove', tag: 'F', covers: ['grove_hand', 'grove_hand_d', 'grove_look1', 'grove_look2', 'grove_look3', 'grove_look_d', 'grove_cue', 'grove_photo_r', 'grove_tree_r'],
    run() {
      // the blockers: each lemon of the villa and the garden's and terrace's walls, tops above sea level; a lead crouched
      // close behind a trunk (on the line from a watcher) is hidden, the same lead standing in the open beside it is seen;
      // the looks only at the registered moments (cued grove_cue before), the handover window; the bots: photographed
      // ('ok'), seen walking down the open middle, and the window missed (from the top again)
      const B = GROVE.boxes, trees = B.filter((b) => b.k === 'tree'), walls = B.filter((b) => b.k === 'wall'), w0 = { ...GROVE.watchers[0], yaw: GROVE.upYaw, on: true };
      const tr = trees.slice().sort((a, b) => Math.hypot(a.x - w0.x, a.z - w0.z) - Math.hypot(b.x - w0.x, b.z - w0.z))[2], dx = tr.x - w0.x, dz = tr.z - w0.z, dl = Math.hypot(dx, dz);
      const bx = tr.x + dx / dl * 0.5, bz = tr.z + dz / dl * 0.5, by = ISL.height(bx, bz), ox = bx + dz / dl * 2.5, oz = bz - dx / dl * 2.5;
      const hidden = !sees(w0, { x: bx, y: by, z: bz, moving: false }, B), open = sees(w0, { x: ox, y: ISL.height(ox, oz), z: oz, moving: true }, B);
      const G = createGrove(GROVE), on = [], cues = [], hands = []; const still = { x: GROVE.top.x, y: GROVE.top.y, z: GROVE.top.z, moving: false };
      let cutAt = null;   // (the window missed: the cut; the schedule is read on past it)
      for (let t = 0; t < 60; t += 0.25) { G.step(0.25, still, false); if (G.cut) { if (cutAt === null) cutAt = G.t; G.cut = false; } if (G.look >= 0) on.push(+G.t.toFixed(2)); if (G.cue >= 0) cues.push(+G.t.toFixed(2)); if (G.hand) hands.push(+G.t.toFixed(2)); }
      const L = [pv('grove_look1'), pv('grove_look2'), pv('grove_look3')], d = pv('grove_look_d');
      const looksOk = on.every((t) => L.some((l) => t >= l && t < l + d + 1e-6)) && L.every((l) => on.some((t) => t >= l && t < l + d)) && cues.every((t) => L.some((l) => t >= l - pv('grove_cue') && t < l));
      const handOk = hands.length && near(hands[0], pv('grove_hand') + 0.25, 0.26) && near(hands[hands.length - 1], pv('grove_hand') + pv('grove_hand_d'), 0.26);
      const good = playGrove('good'), bad = playGrove('open'), miss = playGrove('hide');
      const pass = trees.length === VILLA.trees.length && walls.length >= 8 && hidden && open && looksOk && handOk && near(cutAt, pv('grove_hand') + pv('grove_hand_d'), 0.26) && good.o === 'ok' && good.t > pv('grove_hand') && bad.o === 'seen' && miss.o === 'cut';
      return { pass, info: { trees: trees.length, walls: walls.length, hidden, open, looks: [on[0], on[on.length - 1]], cutAt, hand: [hands[0], hands[hands.length - 1]], good: { o: good.o, t: good.t, pair: good.pair }, bad: { o: bad.o, t: bad.t }, miss: { o: miss.o, t: miss.t } } };
    },
  },
  {
    name: 'pieces_bot_m05_m06', tag: 'F',
    run() {
      // m05 three times: Bebè talked down (no fight, no search, the hideout); a fight won and the search escaped (after the
      // fight, the hideout); a fight lost and arrested (the old phone, the marshal); m06 twice: on time and photographed,
      // and late with the grove seen once
      const runs = {};
      for (const [k, how, want] of [['talked', 'talked', {}], ['won', 'fight', { lane_fight: 'punch', search: 'escape' }], ['lost', 'fight', { lane_fight: 'stand', search: 'stay' }]]) {
        const S = createState(), seen = {};
        if (how === 'talked') { rel(S, 'nico', 'bebe').w = 0.7; rel(S, 'bebe', 'nico').w = 0.7; }
        const choose = m05Chooser(how); playMission(S, 'm05', { choose, stub: stubHook(want, seen, choose) });
        const sc = (id) => S.log.some((e) => e.scene === id && e.kind === 'end');
        runs[k] = { seen, done: !!S.flags.m05_done, flags: ['m05_fight_won', 'm05_fight_lost', 'm05_escaped', 'm05_arrested'].filter((f) => S.flags[f]), after: sc('m05_after_fight'), lost: sc('m05_lost'), marshal: sc('m05_marshal'), hideout: sc('m05_hideout') };
      }
      for (const [k, want] of [['onTime', { delivery_drive: 'good', grove: 'good' }], ['late', { delivery_drive: 'late', grove: ['open', 'good'] }]]) {
        const S = createState(), seen = {}, choose = chooser('warm'); playMission(S, 'm06', { choose, stub: stubHook(want, seen, choose) });
        runs[k] = { seen, done: !!S.flags.m06_done, photos: !!S.evidence.clerk_photos, delivery: S.log.some((e) => e.scene === 'm06_delivery' && e.kind === 'end') };
      }
      const r = runs;
      const pass = r.talked.done && !r.talked.seen.lane_fight && !r.talked.seen.search && r.talked.hideout && !r.talked.flags.length
        && r.won.done && r.won.seen.lane_fight.join() === 'won' && r.won.seen.search.join() === 'escaped' && r.won.after && r.won.hideout && !r.won.marshal && r.won.flags.join() === 'm05_fight_won,m05_escaped'
        && r.lost.done && r.lost.seen.lane_fight.join() === 'lost' && r.lost.seen.search.join() === 'arrested' && r.lost.lost && r.lost.marshal && !r.lost.hideout && r.lost.flags.join() === 'm05_fight_lost,m05_arrested'
        && r.onTime.done && r.onTime.seen.delivery_drive.join() === 'ok' && r.onTime.seen.grove.join() === 'ok' && r.onTime.photos && r.onTime.delivery
        && r.late.done && r.late.seen.delivery_drive.join() === 'late' && r.late.seen.grove.join() === 'seen,ok' && r.late.photos;
      return { pass, info: runs };
    },
  },
  {
    name: 'pieces_save_load_m05_m06', tag: 'F',
    run() {
      // a save in the middle of each new piece: the load restarts it at its checkpoint (the fight's clock at 0, the aprons
      // back on, the drive's outcome open, the grove at the top before the first look)
      const plan = searchPlan(LETS, TERESA);
      const makers = { lane_fight: () => createLaneFight(), search: () => createSearch(plan), delivery_drive: () => createDelivery(), grove: () => createGrove(GROVE) };
      const mid = { lane_fight: (p) => p.step(DT, false, false), search: (p) => p.step(DT, plan.bin, true, false, false), delivery_drive: (p) => p.step(DT, 20.7 * 60, false), grove: (p) => p.step(DT, GROVE.top, false) };
      const res = {};
      for (const name of Object.keys(makers)) {
        const r = createRunner(makers); r.start(name, '1');
        for (let i = 0; i < 300; i++) mid[name](r.piece);
        const before = { t: +r.piece.t.toFixed(1), held: r.piece.held, dropped: r.piece.dropped };
        const saved = JSON.parse(JSON.stringify(r.save())), r2 = createRunner(makers); r2.load(saved); const p = r2.start(saved.name, saved.ref);
        res[name] = { saved, resumed: p.resumed, before, after: { t: p.t, held: p.held, dropped: p.dropped, meter: p.meter, cp: p.checkpoint } };
      }
      const S = createState(); begin(S, 'm05');
      for (let g = 0; g < 10; g++) { const q = pending(S)[0]; if (!q || q.beat.stub) break; complete(S, q.ref, playScene(S, q.beat.scene, (e, r) => m05Chooser('fight')(e, r, S))); }
      const ref = pending(S)[0].ref, S2 = restore(JSON.parse(JSON.stringify(snapshot(S)))), ref2 = pending(S2)[0];
      const pass = Object.values(res).every((x) => x.resumed && x.saved.ref === '1' && x.after.t === 0) && res.lane_fight.before.t > 4 && res.search.before.dropped && !res.search.after.dropped
        && res.search.after.cp === plan.start && res.grove.after.cp === GROVE.top && res.grove.after.meter === 0 && ref2.ref === ref && ref2.beat.stub === 'lane_fight';
      return { pass, info: res };
    },
  },
  {
    name: 'pieces_meltemi_hull', tag: 'S', covers: ['rib_ref', 'rib_ref_mass', 'meltemi_len', 'meltemi_beam', 'meltemi_hp', 'meltemi_mass', 'meltemi_draft'],
    run() {
      // the hull model on the sourced RIB (6 m, 110 hp, six aboard: about 30 kn) and the Meltemi's own spec: faster than the
      // RHIB and the gozzo, over the hump near the planing Froude number, and planing sooner than the RHIB
      const [rL, rHp, rKn] = pv('rib_ref'), run = (sp) => { const b = new Boat(sp); b.input = { throttle: 1, steer: 0 }; let tP = null, kP = null; for (let t = 0; t < 60; t += DT) { b.step(DT, SEA_CALM); if (tP === null && b.planing > 0.5) { tP = t; kP = b.knots; } } return { kn: +b.knots.toFixed(1), tP: tP && +tP.toFixed(2), kP: kP && +kP.toFixed(1) }; };
      const ref = run({ ...boatSpec('meltemi'), L: rL, B: 2.4, LWL: rL * 0.88, mass: pv('rib_ref_mass'), power: rHp * 745.7 }), mel = run(boatSpec('meltemi')), rhib = run(boatSpec('rhib')), goz = run(boatSpec('gozzo'));
      const fnKn = pv('plane_fn') * Math.sqrt(9.80665 * pv('meltemi_len') * 0.88) / KNOTS, top = topSpeed(boatSpec('meltemi')) / KNOTS;
      const pass = near(ref.kn, rKn, 4) && mel.kn >= 35 && mel.kn <= 45 && mel.kn > rhib.kn + 8 && mel.kn > goz.kn * 2 && near(mel.kP, fnKn, 1.5) && mel.tP < rhib.tP && near(top, mel.kn, 1.5);
      return { pass, info: { ribRef: ref, sourcedKn: rKn, meltemi: mel, rhib, gozzo: goz, planingFnKn: +fnKn.toFixed(1), topSpeedKn: +top.toFixed(1) } };
    },
  },
  {
    name: 'pieces_to_cave', tag: 'F', covers: ['cave_cruise', 'cave_r', 'cave_channel'],
    run() {
      // the way from the lee mole to the cave is open water (every 2 m of every leg at least 2 m deep over the island's
      // seabed and the shoal), starts beside the lee mole and ends at the cave's mouth; Davide's RHIB on its pilot and Nico's
      // gozzo get there within seven and a half minutes ('ok', through the back channel first); run at the shore, the gozzo grounds: 'capsized'
      const way = caveRoute(DRESSING); let shallow = Infinity, L = 0;
      for (let i = 0; i < way.length - 1; i++) { const [ax, az] = way[i], [bx, bz] = way[i + 1], l = Math.hypot(bx - ax, bz - az); L += l; for (let k = 0; k <= l; k += 2) shallow = Math.min(shallow, SEABED(ax + (bx - ax) * k / l, az + (bz - az) * k / l)); }
      const lee = DRESSING.decks.find((d) => d.kind === 'leemole'), dv = playToCave('davide'), al = playToCave('alone'), cp = playToCave('capsize'), end = way[way.length - 1];
      const pass = shallow >= 2 && Math.hypot(way[0][0] - lee.x, way[0][1] - lee.z) < 40 && end[0] === CAVE.x && end[1] === CAVE.z && dv.o === 'ok' && al.o === 'ok' && dv.channelAt !== null && dv.channelAt < dv.t
        && cp.o === 'capsized' && dv.t < 450 && al.t < 450;
      return { pass, info: { wayM: Math.round(L), shallowM: +shallow.toFixed(2), davide: dv, alone: al, capsize: cp } };
    },
  },
  {
    name: 'pieces_boat_chase', tag: 'F', covers: ['bc_wait', 'bc_gap', 'bc_lost', 'bc_lost_t', 'bc_reach', 'bc_pace', 'bc_dies'],
    run() {
      // the rule: caught only once she has stopped and the pursuer is within reach; lost after bc_lost_t over bc_lost; a
      // crash at once. The way round Punta Est to the shoal in open water; the bots on the real hull model: the RHIB at full
      // speed catches her on the shoal, Nico's gozzo too (her pace is set by the pursuer's top speed), a third of the
      // throttle and then idling loses her, a grounding at speed crashes
      const R = createBoatChase(), far = { x: 0, z: pv('bc_lost') + 10 }, o0 = { x: 0, z: 0 }, close = { x: 0, z: pv('bc_reach') - 1 };
      const rule = [R.step(1, close, o0, false, false)]; for (let t = 0; t < pv('bc_lost_t') - 1; t++) rule.push(R.step(1, far, o0, false, false)); rule.push(R.step(1, far, o0, false, false));
      const R2 = createBoatChase(), r2 = [R2.step(1, close, o0, true, false)], R3 = createBoatChase(), r3 = [R3.step(1, far, o0, false, true)];
      const way = chaseRoute(DRESSING); let shallow = Infinity; for (let i = 0; i < way.length - 2; i++) { const [ax, az] = way[i], [bx, bz] = way[i + 1], l = Math.hypot(bx - ax, bz - az); for (let k = 0; k <= l; k += 2) shallow = Math.min(shallow, SEABED(ax + (bx - ax) * k / l, az + (bz - az) * k / l)); }
      const good = playBoatChase('good'), goz = playBoatChase('good', 'gozzo'), slow = playBoatChase('slow'), crash = playBoatChase('crash'), st = chaseStart(DRESSING);
      const pass = rule[0] === null && rule[rule.length - 2] === null && rule[rule.length - 1] === 'lost' && r2[0] === 'caught' && r3[0] === 'crashed' && shallow >= 2 && SEABED(st.x, st.z) > 3
        && good.o === 'caught' && good.deadAt !== null && goz.o === 'caught' && slow.o === 'lost' && crash.o === 'crashed' && good.t > pv('bc_wait');
      return { pass, info: { rule: [rule[0], rule.length, rule[rule.length - 1]], shallowM: +shallow.toFixed(1), good, gozzo: goz, slow, crash } };
    },
  },
  {
    name: 'pieces_ferry_deadline', tag: 'F', covers: ['ferry_lift', 'ferry_delay', 'ferry_rate', 'ferry_ramp_s', 'ferry_out_v', 'ferry_acc_s', 'ferry_gone'],
    run() {
      // the ramp lifts at 14:10, 14:15 with the chain twisted; the delivery's rule against it (14:12: missed, made with the
      // delay; 14:16 missed either way); a drive at a town pace from 13:24 makes it, a crawl misses it; the ferry at the
      // ramp (stern at the mole's face, the ship over water deeper than 3 m) with her ramp down until the lift, the ramp up
      // ferry_ramp_s later, away through the harbour mouth and gone
      const lift = ferryLift(false), liftD = ferryLift(true), arr = (clock, d) => createFerryRace().step(1, clock, true, d);
      const rule = [arr(14.2 * 60, false), arr(14.2 * 60, true), arr(14.27 * 60, true), arr(14.13 * 60, false)];
      const made = playFerry(9), missed = playFerry(2.5), delayed = playFerry(5.5, true), plain = playFerry(5.5, false), budget = (pv('ferry_lift') - FERRY_START) * 3600 / pv('ferry_rate');
      const P = ferryPlan(DRESSING), o = {}, m = DRESSING.decks.find((d) => d.kind === 'mole'), face = Math.abs(-(P.stern.x - m.x) * m.uz + (P.stern.z - m.z) * m.ux) - m.W / 2;
      ferryAt(P, -5, o); const before = { ...o }; ferryAt(P, pv('ferry_ramp_s'), o); const up = { ...o }; ferryAt(P, 120, o); const away = { ...o }; ferryAt(P, 3600, o); const gone = { ...o };
      let deep = Infinity; for (const f of [-0.45, 0, 0.45]) deep = Math.min(deep, -ISL.height(P.berth.x + Math.cos(P.berth.yaw) * P.L * f, P.berth.z - Math.sin(P.berth.yaw) * P.L * f));
      const pass = lift === 14 * 60 + 10 && liftD === lift + 5 && rule.join() === 'missed,made,missed,made' && made.o === 'made' && missed.o === 'missed' && delayed.o === 'made' && plain.o === 'missed'
        && budget > 180 && budget < 420 && Math.abs(face) < 0.01 && before.ramp === 0 && !before.gone && before.x === P.berth.x && up.ramp === 1 && Math.hypot(away.x - P.berth.x, away.z - P.berth.z) > 30 && gone.gone && deep > 3;
      return { pass, info: { lift, liftD, rule, made, missed, delayed, plain, budgetRealS: Math.round(budget), berth: P.berth, deepM: +deep.toFixed(1), pathM: Math.round(P.path.L), away: [Math.round(away.x), Math.round(away.z)] } };
    },
  },
  {
    name: 'pieces_port_check', tag: 'F', covers: ['port_through'],
    run() {
      // not wanted: she walks along the mole through the check to the ramp; held by a unit: nothing while held, ok once let go
      const walk = playPortCheck('walk'), held = playPortCheck('held'), P = createPortCheck(DRESSING.ferry), still = [P.step(1, DRESSING.ferry, true, false), P.step(1, { x: 0, z: 0 }, false, false)];
      const pass = walk.o === 'ok' && !walk.wasHeld && held.o === 'ok' && held.wasHeld && held.t >= 40 && still.join() === ',';
      return { pass, info: { walk, held, still } };
    },
  },
  {
    name: 'pieces_bot_m07_m08', tag: 'F',
    run() {
      // m07 four times: with Davide (through the back channel) and alone, each caught and lost (a capsized first run to
      // the cave and a grounding in the chase retried once); m08 for each plan, made and missed
      const runs = {};
      for (const [k, pick, want] of [['davideCaught', ['davide', 'channel'], { to_cave: 'retry', boat_chase: 'good' }], ['davideLost', ['davide'], { to_cave: 'good', boat_chase: 'lost' }],
        ['aloneCaught', ['alone'], { to_cave: 'good', boat_chase: 'retry' }], ['aloneLost', ['alone'], { to_cave: 'good', boat_chase: 'lost' }]]) {
        const S = createState(), seen = {}, choose = m0708Chooser(pick); playMission(S, 'm07', { choose, stub: stubHook(want, seen, choose) });
        const sc = (id) => S.log.some((e) => e.scene === id && e.kind === 'end');
        runs[k] = { seen, done: !!S.flags.m07_done, davide: !!S.flags.m07_with_davide, rocks: sc('m07_rocks'), after: sc('m07_after') };
      }
      for (const plan of ['police', 'take', 'watch']) for (const how of ['made', 'missed']) {
        const S = createState(), seen = {}, choose = m0708Chooser([plan]); playMission(S, 'm08', { choose, stub: stubHook({ ferry_race: how, port_check: 'walk' }, seen, choose) });
        const sc = (id) => S.log.some((e) => e.scene === id && e.kind === 'end');
        runs[plan + '_' + how] = { seen, done: !!S.flags.m08_done, missedFlag: !!S.flags.m08_ferry_missed, missedScene: sc('m08_missed'), scenes: ['m08_search', 'm08_take', 'm08_watch'].filter(sc) };
      }
      const r = runs, m8 = ['police', 'take', 'watch'];
      const pass = r.davideCaught.done && r.davideCaught.seen.to_cave.join() === 'capsized,ok' && r.davideCaught.seen.boat_chase.join() === 'caught' && r.davideCaught.rocks && r.davideCaught.davide
        && r.davideLost.done && r.davideLost.seen.boat_chase.join() === 'lost' && !r.davideLost.rocks && r.aloneCaught.done && !r.aloneCaught.davide && r.aloneCaught.seen.boat_chase.join() === 'crashed,caught' && r.aloneCaught.rocks
        && r.aloneLost.done && r.aloneLost.seen.boat_chase.join() === 'lost' && !r.aloneLost.rocks
        && m8.every((p) => r[p + '_made'].done && r[p + '_made'].seen.ferry_race.join() === 'made' && r[p + '_made'].seen.port_check.join() === 'ok' && !r[p + '_made'].missedFlag && r[p + '_made'].scenes.length === 1)
        && m8.every((p) => r[p + '_missed'].done && r[p + '_missed'].seen.ferry_race.join() === 'missed' && !r[p + '_missed'].seen.port_check && r[p + '_missed'].missedFlag && r[p + '_missed'].missedScene);
      return { pass, info: runs };
    },
  },
  {
    name: 'pieces_save_load_m07_m08', tag: 'F',
    run() {
      // a save in the middle of each piece: the load restarts it at its checkpoint (the run's clock at 0, the chase's far
      // count and the race's outcome open, the check not held)
      const makers = { to_cave: () => createToCave(CAVE), boat_chase: () => createBoatChase(), ferry_race: () => createFerryRace(), port_check: () => createPortCheck(DRESSING.ferry) };
      const mid = { to_cave: (p) => p.step(DT, { x: 900, z: -900 }, false), boat_chase: (p) => p.step(DT, { x: 0, z: 400 }, { x: 0, z: 0 }, false, false), ferry_race: (p) => p.step(DT, 13.8 * 60, false, false), port_check: (p) => p.step(DT, { x: 0, z: 0 }, true, false) };
      const res = {};
      for (const name of Object.keys(makers)) {
        const r = createRunner(makers); r.start(name, '1');
        for (let i = 0; i < 300; i++) mid[name](r.piece);
        const before = { t: +r.piece.t.toFixed(1), far: r.piece.far, held: r.piece.held };
        const saved = JSON.parse(JSON.stringify(r.save())), r2 = createRunner(makers); r2.load(saved); const p = r2.start(saved.name, saved.ref);
        res[name] = { saved, resumed: p.resumed, before, after: { t: p.t, far: p.far, held: p.held } };
      }
      const S = createState(); begin(S, 'm07');
      for (let g = 0; g < 10; g++) { const q = pending(S)[0]; if (!q || q.beat.stub) break; complete(S, q.ref, playScene(S, q.beat.scene, (e, r) => m0708Chooser(['davide'])(e, r, S))); }
      const ref = pending(S)[0].ref, S2 = restore(JSON.parse(JSON.stringify(snapshot(S)))), ref2 = pending(S2)[0];
      const pass = Object.values(res).every((x) => x.resumed && x.saved.ref === '1' && x.after.t === 0 && x.before.t > 9) && res.boat_chase.before.far > 9 && res.boat_chase.after.far === 0
        && res.port_check.before.held && !res.port_check.after.held && ref2.ref === ref && ref2.beat.stub === 'to_cave';
      return { pass, info: res };
    },
  },
  {
    name: 'pieces_sagra_evening', tag: 'F', covers: ['sagra_from', 'sagra_to', 'sagra_dens', 'sagra_crowd_k'],
    run() {
      // the Sagra dressing is up on mission 9's day only; the crowd's festival factor is on through its evening (20:00 to
      // 01:00, past midnight) and on no other mission's; the factor stays under the sourced density ratio
      const H = [12, 19.9, 20, 21.5, 23.9, 0.2, 0.99, 1.0, 6];
      const m9 = H.map((h) => sagraEvening('m09', h * 60)), others = ['m04', 'm08', 'm10', null].some((id) => H.some((h) => sagraEvening(id, h * 60)));
      const [lo, hi] = pv('sagra_dens'), k = sagraCrowdK();
      const pass = m9.join() === 'false,false,true,true,true,true,true,false,false' && !others && sagraOn('m09') && !sagraOn('m10') && k > 1 && k <= hi / lo + 1e-9;
      return { pass, info: { m9, others, k, ratio: +(hi / lo).toFixed(2) } };
    },
  },
  {
    name: 'pieces_breakwater_fight', tag: 'F', covers: ['bw_soak'],
    run() {
      // the lane fight's rule; lost (Nico down, or nobody down within fight_time) first holds the outcome bw_soak seconds
      // while he climbs out of the harbour (phase 'soak'), then 'lost'; the real fight model with Bebè's values: punching wins, standing is knocked down
      const R = createBreakwaterFight(), r1 = R.step(1, true, false), R2 = createBreakwaterFight(); const r2 = R2.step(1, false, true), ph2 = R2.phase; let r2b = null, t2 = 0;
      for (; t2 < 20 && !r2b; t2 += 0.25) r2b = R2.step(0.25, false, false);
      const won = playLaneFight('punch', 3, createBreakwaterFight), lost = playLaneFight('stand', 3, createBreakwaterFight);
      const pass = r1 === 'won' && r2 === null && ph2 === 'soak' && r2b === 'lost' && near(t2, pv('bw_soak'), 0.3) && won.o === 'won' && won.bebeDowns > 0 && lost.o === 'lost'
        && lost.nicoDowns > 0 && lost.soakAt < pv('fight_time') / 2 && near(lost.t, lost.soakAt + pv('bw_soak'), 0.15);
      return { pass, info: { rule: [r1, r2, ph2, r2b, t2], won: { o: won.o, t: won.t }, lost: { o: lost.o, soakAt: lost.soakAt, t: lost.t } } };
    },
  },
  {
    name: 'pieces_parade_row', tag: 'F', covers: ['parade_gap'],
    run() {
      // the ten finalists side by side across the front of the stage (on its floor, inside its edges), facing the square;
      // Giulia's spot within talking reach of Nico's place in front of the stage
      const S = DRESSING.places.sagra_stage, g = S.stage, row = paradeRow(g), c = Math.cos(g.yaw), s = Math.sin(g.yaw), F = DRESSING.places.sagra_front.stand;
      const local = row.map((p) => { const dx = p.x - g.x, dz = p.z - g.z; return [dx * c - dz * s, dx * s + dz * c]; });
      const inside = local.every(([x, z]) => Math.abs(x) < g.w / 2 - 0.2 && Math.abs(z) < g.d / 2 - 0.2), gaps = row.slice(1).map((p, i) => Math.hypot(p.x - row[i].x, p.z - row[i].z));
      const onFloor = row.every((p) => p.y === g.y && surfaceAt(DRESSING, p.x, p.z, { m09: true }) === g.y && p.yaw === g.yaw), giulia = Math.hypot(row[6].x - F.x, row[6].z - F.z);
      const pass = row.length === 10 && inside && gaps.every((d) => near(d, pv('parade_gap'), 1e-6)) && onFloor && giulia < pv('talk_reach');
      return { pass, info: { inside, onFloor, giuliaToNico: +giulia.toFixed(2) } };
    },
  },
  {
    name: 'pieces_scene_wait', tag: 'F',
    run() {
      // what the "wait until" objective (Z) waits for: the parade at 21:30 that evening; the back step after midnight (the
      // next day from the evening, now just after midnight); Teresa's at 17:00; the bar at 06:00 the next morning; nothing
      // inside a scene's hours or for a scene that does not wait
      const w = (scene, h) => { const r = sceneWait({ scene }, h * 60); return r ? `${r.at / 60}${r.next ? '+' : ''}` : '-'; };
      const got = [w('m09_parade', 20.2), w('m09_parade', 21.7), w('m09_marisa_kiss', 22.7), w('m09_marisa_kiss', 0.1), w('m09_marisa_kiss', 0.7), w('m10_offer_lena', 9.6), w('m10_marisa', 21.5), w('m10_marisa', 6.2), w('m09_guard', 20), w('m02_collide', 15)];
      const h9 = missionHour(missionById('m09')), h10 = missionHour(missionById('m10'));   // (m09 starts at 20:00, not at its after-midnight scenes' hour)
      const pass = got.join() === '21.5,-,0.3+,0.3,-,17,6+,-,-,19.5' && h9 === 20 && h10 === 9;
      return { pass, info: { got, h9, h10 } };
    },
  },
  {
    name: 'pieces_bot_m09_m10', tag: 'F',
    run() {
      // m09: Bebè looks at the sea (Nico spared him in June), or the breakwater fight won or lost (lost: the contract photo
      // gone after the launch), each ending at the jetty, the mole or home; m10 for each tempted lead with each answer to
      // the offer (refuse, pretend, accept), through the real rules to the end of the mission
      const runs = {}, sc = (S, id) => S.log.some((e) => e.scene === id && e.kind === 'end');
      for (const [k, spared, fight, end] of [['looked_jetty', true, 'punch', 'jetty'], ['won_mole', false, 'punch', 'mole'], ['lost_home', false, 'stand', 'home'], ['lost_jetty', false, 'stand', 'jetty']]) {
        const S = createState(), seen = {}, choose = m0910Chooser([end]); if (spared) S.flags.nico_spared_bebe = true; S.flags.lena_davide_dinner = true;
        playMission(S, 'm09', { choose, stub: stubHook({ breakwater_fight: fight }, seen, choose) });
        runs[k] = { done: !!S.flags.m09_done, fight: (seen.breakwater_fight || []).join(), looked: !!S.flags.bebe_looked_away, contract: !!S.evidence.sale_contract, launch: sc(S, 'm09_launch'), jetty: sc(S, 'm09_jetty'), mole: sc(S, 'm09_mole') };
      }
      for (const lead of ['nico', 'lena']) for (const how of ['refuse', 'pretend', 'accept']) {
        const S = createState(); if (lead === 'nico') rel(S, 'tonino', 'nico').t = 0.7; const choose = m0910Chooser([how]);
        playMission(S, 'm10', { choose, stub: stubHook({}, {}, choose) });
        runs[`m10_${lead}_${how}`] = { done: !!S.flags.m10_done, tempted: S.flags.tempted_nico ? 'nico' : S.flags.tempted_lena ? 'lena' : '-', offer: sc(S, `m10_offer_${lead}`), tell: sc(S, `m10_tell_${lead}`), accepted: !!S.flags.offer_accepted, fake: !!S.lies.told[`${lead}_fake_accept`], marisa: sc(S, 'm10_marisa') };
      }
      const r = runs, m9 = (x, fight, contract, end) => x.done && x.fight === fight && x.contract === contract && x.launch && x.jetty === (end === 'jetty') && x.mole === (end === 'mole');
      const pass = m9(r.looked_jetty, '', true, 'jetty') && r.looked_jetty.looked && m9(r.won_mole, 'won', true, 'mole') && m9(r.lost_home, 'lost', false, 'home') && m9(r.lost_jetty, 'lost', false, 'jetty')
        && ['nico', 'lena'].every((l) => ['refuse', 'pretend', 'accept'].every((h) => { const x = r[`m10_${l}_${h}`]; return x.done && x.tempted === l && x.offer && x.tell && x.marisa && x.accepted === (h === 'accept') && x.fake === (h === 'pretend'); }));
      return { pass, info: runs };
    },
  },
  {
    name: 'pieces_save_load_m09', tag: 'F',
    run() {
      // a save in the middle of the breakwater fight, and in the middle of the climb out: the load restarts the fight at its
      // checkpoint (the clock at 0, no climb)
      const makers = { breakwater_fight: () => createBreakwaterFight() }, res = {};
      for (const [k, nicoDown] of [['fight', false], ['soak', true]]) {
        const r = createRunner(makers); r.start('breakwater_fight', '1'); for (let i = 0; i < 90; i++) r.step(DT, false, i === 45 && nicoDown);
        const before = { t: +r.piece.t.toFixed(1), phase: r.piece.phase }, saved = JSON.parse(JSON.stringify(r.save())), r2 = createRunner(makers); r2.load(saved); const p = r2.start(saved.name, saved.ref);
        res[k] = { before, resumed: p.resumed, after: { t: p.t, phase: p.phase } };
      }
      const pass = res.fight.resumed && res.fight.before.phase === 'fight' && res.fight.before.t > 2.9 && res.fight.after.t === 0 && res.soak.before.phase === 'soak' && res.soak.after.phase === 'fight' && res.soak.resumed;
      return { pass, info: res };
    },
  },
  {
    name: 'pieces_storm_gust', tag: 'V', covers: ['air_rho', 'gust_len', 'gust_gap', 'gust_walk_u0', 'gust_walk_v', 'gust_car_cda', 'gust_lee', 'spray_r', 'storm_crowd_k'],
    run() {
      // the forced storm (force 7 gusting 8): the quay wind between the mean and the gust, gusting a share of the time; a
      // walker drifts nothing below force 7, gust_walk_v at the top of force 8, a few tenths of a metre a second in the
      // storm's gusts and a little in its mean; the side force on a small car in a full gust is 1/2 rho CdA U^2 and its
      // sideways pull stays well under the grip of wet tyres (it is pushed, it does not slide); storm_roads arrives with
      // no fail on foot along the promenade; most of that walk is the open quay (no building within gust_lee upwind)
      let lo = Infinity, hi = 0, gusting = 0; const n = 3600;
      for (let i = 0; i < n; i++) { const u = gustAt(i * 0.1, STORM.wind, STORM.gust); lo = Math.min(lo, u); hi = Math.max(hi, u); if (u > (STORM.wind + STORM.gust) / 2) gusting++; }
      const bft = pv('wx_bft'), d0 = walkDrift(bft[0] - 0.01), dTop = walkDrift(bft[2]), dMean = walkDrift(STORM.wind), dGust = walkDrift(STORM.gust);
      const F = carSideForce(STORM.gust), m = 1094, aSide = F / m, F0 = 0.5 * 1.225 * pv('gust_car_cda') * STORM.gust ** 2;
      const walk = playStorm(), prom = DRESSING.paths.find((p) => p.kind === 'promenade').pts.filter((q) => q.x > BOOTHS.x && q.x < COLDS.x), r = pv('gust_lee');
      const open = prom.filter((q) => OCC.clear(q.x, q.z, q.x - WU.x * r, q.z - WU.z * r)).length / prom.length;
      const pass = near(lo, STORM.wind, 1e-9) && near(hi, STORM.gust, 0.05) && gusting / n > 0.08 && gusting / n < 0.4 && d0 === 0 && near(dTop, pv('gust_walk_v'), 1e-9)
        && dGust > 0.2 && dGust < 0.45 && dMean > 0.03 && dMean < dGust && near(F, F0, 1e-6) && aSide > 0.5 && aSide < 0.3 * 9.81 && walk.o === 'ok' && walk.worstDrift > 0.1 && walk.worstDrift < 2 && open > 0.5 && pv('spray_r') > r && pv('storm_crowd_k') * pv('wx_walk') < 0.5;
      return { pass, info: { storm: STORM, lo: +lo.toFixed(2), hi: +hi.toFixed(2), gustShare: +(gusting / n).toFixed(2), drift: { mean: +dMean.toFixed(3), gust: +dGust.toFixed(3), top: dTop }, carN: Math.round(F), carSideG: +(aSide / 9.81).toFixed(3), walk, openShare: +open.toFixed(2), promPts: prom.length } };
    },
  },
  {
    name: 'pieces_fire_clock', tag: 'F', covers: ['fire_clock', 'fire_dim'],
    run() {
      // the heater, Tonino's crate and Bebè's spot inside Cella 3's walls and clear of its furniture; out by the door or the
      // ice hatch in time ('ok', a few seconds' walk), standing still: 'slow' at fire_clock, the room's light down to fire_dim
      const pl = firePlan(CELLA), boxes = boxesOf(CELLA.kit), inside = (p) => Math.abs(p.x) < CELLA.w / 2 - 0.2 && Math.abs(p.z) < CELLA.d / 2 - 0.2;
      const free = (p) => !boxes.some((b) => Math.abs(p.x - b.x) < b.hw + 0.25 && Math.abs(p.z - b.z) < b.hd + 0.25);
      const door = playFire('door'), hatch = playFire('hatch'), slow = playFire('slow');
      const pass = [pl.heater, pl.tonino, pl.bebe].every(inside) && free(pl.tonino) && free(pl.bebe) && door.o === 'ok' && door.exit === 'door' && hatch.o === 'ok' && hatch.exit === 'hatch'
        && door.t < pv('fire_clock') / 2 && hatch.t < pv('fire_clock') / 2 && slow.o === 'slow' && near(slow.t, pv('fire_clock'), 0.05) && near(slow.dim, pv('fire_dim'), 0.01) && door.dim > slow.dim;
      return { pass, info: { plan: pl, door, hatch, slow } };
    },
  },
  {
    name: 'pieces_gale', tag: 'F', covers: ['gale_off', 'gale_drift', 'gale_hold', 'gale_reach'],
    run() {
      // the way from the old jetty through the harbour mouth round the north-east coast to the Meltemi is open water (every
      // 2 m of every leg at least 2 m deep); her start and hold are off the cave's rocks in deep water; in the storm's sea
      // Nico's gozzo reaches her bow from the jetty and from the mouth (a retry, sooner) while she drifts toward the rocks
      // at about gale_drift and stops gale_hold off them; driven at the shore it grounds: 'capsized', the checkpoint the mouth
      const pl = galePlan(DRESSING); let shallow = Infinity, L = 0;
      for (let i = 0; i < pl.way.length - 1; i++) { const [ax, az] = pl.way[i], [bx, bz] = pl.way[i + 1], l = Math.hypot(bx - ax, bz - az); L += l; for (let k = 0; k <= l; k += 2) shallow = Math.min(shallow, SEABED(ax + (bx - ax) * k / l, az + (bz - az) * k / l)); }
      let melLeg = Infinity; for (let k = 0; k <= 1; k += 0.01) melLeg = Math.min(melLeg, SEABED(pl.mel.x + (pl.hold.x - pl.mel.x) * k, pl.mel.z + (pl.hold.z - pl.mel.z) * k));
      const jetty = playGale('good'), mouth = playGale('good', true), cap = playGale('capsize');
      const drifted = pv('gale_off') - pv('gale_hold');
      const pass = shallow >= 2 && melLeg >= 3 && jetty.o === 'ok' && mouth.o === 'ok' && mouth.t < jetty.t && jetty.t < 600 && cap.o === 'capsized' && cap.checkpoint
        && jetty.melDrift > 0.5 * Math.min(drifted, pv('gale_drift') * jetty.t) && jetty.melDrift < drifted + 25 && jetty.melOffRocks > pv('gale_hold') - 25;
      return { pass, info: { wayM: Math.round(L), shallowM: +shallow.toFixed(2), melLegM: +melLeg.toFixed(1), jetty, mouth, capsize: cap } };
    },
  },
  {
    name: 'pieces_procession', tag: 'F', covers: ['proc_gap', 'proc_leave', 'chair_gap'],
    run() {
      // Lena in her place behind the chair: the litter goes at carry_pace and the procession arrives ('ok', through the
      // fades and the rest); 12 m off the route, or running on ahead of the litter, it waits (held, the litter still) and
      // goes on when she is back; her place is behind the chair's back bearer by proc_gap
      const good = playProcession('good'), leave = playProcession('leave'), ahead = playProcession('ahead'), lay = procLayout();
      const pass = good.o === 'ok' && good.heldS < 1 && good.cuts === 2 && leave.o === 'ok' && leave.heldS > 10 && leave.movedWhileHeld < 1e-6 && leave.t > good.t + 10
        && ahead.o === 'ok' && ahead.heldS > 3 && ahead.movedWhileHeld < 1e-6 && near(lay.lena - lay.chairB, pv('proc_gap'), 1e-9) && lay.chairF > pv('float_len') / 2;
      return { pass, info: { good, leave, ahead, layout: lay } };
    },
  },
  {
    name: 'pieces_scene_wait_m11_m12', tag: 'F',
    run() {
      // m11: Valli in the shelter at 14:00, the jetty at dawn the next day; m12: Tano's at 12:30 after the procession, the
      // jetty at 19:00, the mole at 20:00, Marisa's bar at 06:00 the next morning; the epilogue on Christmas Eve at 13:30
      const w = (scene, h) => { const r = sceneWait({ scene }, h * 60); return r ? `${r.at / 60}${r.next ? '+' : ''}` : '-'; };
      const got = [w('m11_valli', 11.8), w('m11_decide', 14.6), w('m11_decide', 6.6), w('m12_expose', 10.7), w('m12_takeover', 12.6), w('m12_jetty', 13.1), w('m12_davide', 19.8), w('m12_marisa', 20.9), w('m12_epilogue', 6.4), w('m11_port', 7)];
      const ep = missionById('m12').beats.find((b) => b.scene === 'm12_epilogue'), h11 = missionHour(missionById('m11')), h12 = missionHour(missionById('m12'));
      const pass = got.join() === '14,6.5+,-,12.5,-,19,20,6+,13.5,-' && ep.date === 'christmas' && h11 === 7 && h12 === 10;
      return { pass, info: { got, epilogue: ep.date, h11, h12 } };
    },
  },
  {
    name: 'pieces_bot_m11_m12', tag: 'F',
    run() {
      // m11 through the real rules: the cold store branch ('o Russo saved in July) with each choice in the fire (Tonino out,
      // the ledgers, both when Bebè was spared), the first fire too slow (a retry from the door inside); the cliffs branch
      // with Lena talking him in or Nico's bow on his, the first gale capsized (a retry from the harbour mouth); each with
      // either ending at dawn. Then m12: the procession (once left and waited for), expose or take over, each romance ending
      // that has a scene (together: the jetty and Christmas Eve; Davide at the mole; Marisa at the bar; friends at the
      // jetty), to the end of the story (no mission left, the date Christmas Eve)
      const runs = {}, sc = (S, id) => S.log.some((e) => e.scene === id && e.kind === 'end'), MIS = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10'];
      const setRel = (S, a, b, t, w, c) => { const r = rel(S, a, b); r.t = t; r.w = w; r.c = c; };
      const cases = [
        ['tonino_expose_together', true, false, 'tonino', 'expose', 'together'], ['ledgers_takeover_davide', true, false, 'ledgers', 'takeover', 'davide'],
        ['both_expose_marisa', true, true, 'both', 'expose', 'marisa'], ['talk_takeover_friends', false, false, 'talk', 'takeover', 'friends'], ['shoulder_expose_together', false, false, 'shoulder', 'expose', 'together'],
      ];
      for (const [k, russo, spared, how, end, love] of cases) {
        const S = createState(), seen = {}; for (const m of MIS) S.flags[m + '_done'] = 1;
        if (russo) S.flags.saved_russo = 1; if (spared) S.flags.nico_spared_bebe = 1;
        const choose = m1112Chooser([how, end, 'kiss', 'accept']), stub = stubHook({ fire: ['slow', 'good'], gale: ['bad', 'good'], procession: 'leave' }, seen, choose);
        playMission(S, 'm11', { choose, stub });
        const m11 = { done: !!S.flags.m11_done, branch: S.flags.m11_at_coldstore ? 'coldstore' : 'cliffs', tonino: !!S.flags.saved_tonino, ledgers: !!S.evidence.ledgers_saved, statement: !!S.evidence.russo_statement, ending: S.flags.ending_expose ? 'expose' : S.flags.ending_takeover ? 'takeover' : '-', valli: sc(S, 'm11_valli'), decide: sc(S, 'm11_decide') };
        if (love === 'together') { S.flags.lena_nico_kissed = 1; setRel(S, 'lena', 'nico', 0.8, 0.85, 0.5); setRel(S, 'nico', 'lena', 0.8, 0.85, 0.5); }
        if (love === 'davide') { S.flags.chose_davide = 1; setRel(S, 'lena', 'davide', 0.75, 0.8, 0.4); setRel(S, 'davide', 'lena', 0.75, 0.8, 0.4); }
        if (love === 'marisa') { S.flags.chose_marisa = 1; setRel(S, 'nico', 'marisa', 0.75, 0.8, 0.4); setRel(S, 'marisa', 'nico', 0.75, 0.8, 0.4); }
        playMission(S, 'm12', { choose, stub });
        const next = begin(S);
        runs[k] = { m11, seen, m12: { done: !!S.flags.m12_done, procession: sc(S, 'm12_procession'), expose: sc(S, 'm12_expose'), takeover: sc(S, 'm12_takeover'), jetty: sc(S, 'm12_jetty'), davide: sc(S, 'm12_davide'), marisa: sc(S, 'm12_marisa'), epilogue: sc(S, 'm12_epilogue'), together: !!S.flags.lena_nico_together }, over: next === null && S.m === null, date: S.date };
      }
      const r = runs, m11ok = (x, branch, tonino, ledgers, ending) => x.done && x.branch === branch && x.tonino === tonino && x.ledgers === ledgers && x.ending === ending && x.valli && x.decide;
      const m12ok = (x, end, love) => x.done && x.procession && x[end] && !x[end === 'expose' ? 'takeover' : 'expose'] && x.jetty && x.epilogue === (love === 'together') && x.together === (love === 'together') && x.davide === (love === 'davide') && x.marisa === (love === 'marisa');
      const pass = m11ok(r.tonino_expose_together.m11, 'coldstore', true, false, 'expose') && m11ok(r.ledgers_takeover_davide.m11, 'coldstore', false, true, 'takeover') && m11ok(r.both_expose_marisa.m11, 'coldstore', true, true, 'expose')
        && m11ok(r.talk_takeover_friends.m11, 'cliffs', false, true, 'takeover') && r.talk_takeover_friends.m11.statement && m11ok(r.shoulder_expose_together.m11, 'cliffs', false, true, 'expose') && !r.shoulder_expose_together.m11.statement
        && ['tonino_expose_together', 'ledgers_takeover_davide', 'both_expose_marisa'].every((k) => (r[k].seen.fire || []).join() === 'slow,ok' && (r[k].seen.storm_roads || []).join() === 'ok' && !r[k].seen.gale)
        && ['talk_takeover_friends', 'shoulder_expose_together'].every((k) => (r[k].seen.gale || []).join() === 'capsized,ok' && !r[k].seen.fire)
        && cases.every(([k, , , , end, love]) => m12ok(r[k].m12, end, love) && (r[k].seen.procession || []).join() === 'ok' && r[k].over && r[k].date === 'christmas');
      return { pass, info: runs };
    },
  },
  {
    name: 'pieces_save_load_m11_m12', tag: 'F',
    run() {
      // a save in the middle of each piece (the storm's walk, the fire, the gale, the procession): the load restarts it at its
      // checkpoint (the fire's clock full, the gale from the harbour mouth, the procession at the abbey square)
      const pl = galePlan(DRESSING), makers = { storm_roads: () => createStormRoads(COLDS), fire: () => createFire(CELLA), gale: () => createGale(pl), procession: () => createProcession(carryRoute()) }, res = {};
      const args = { storm_roads: [{ x: BOOTHS.x, z: BOOTHS.z }, STORM.wind, STORM.gust], fire: [null], gale: [{ x: pl.start.x, z: pl.start.z }, { x: pl.mel.x, z: pl.mel.z }, false], procession: [null] };
      for (const k of Object.keys(makers)) {
        const r = createRunner(makers); r.start(k, '1'); const p0 = r.piece;
        for (let i = 0; i < 300; i++) r.step(DT, ...(k === 'procession' ? [p0.slot] : args[k]));
        const before = { t: +(p0.t || 0).toFixed(1), s: +(p0.s || 0).toFixed(1) }, saved = JSON.parse(JSON.stringify(r.save())), r2 = createRunner(makers); r2.load(saved); const p = r2.start(saved.name, saved.ref);
        res[k] = { saved, resumed: p.resumed, before, after: { t: p.t || 0, s: p.s || 0, left: p.left !== undefined ? (typeof p.left === 'function' ? +p.left().toFixed(1) : p.left) : null }, cp: p.checkpoint || null };
      }
      const pass = Object.values(res).every((x) => x.resumed && x.after.t === 0 && x.after.s === 0) && res.fire.before.t > 9 && res.fire.after.left === pv('fire_clock') && res.procession.before.s > 5
        && res.gale.cp === pl.mouth && res.storm_roads.before.t > 9 && res.fire.cp && Number.isFinite(res.fire.cp.x);
      return { pass, info: res };
    },
  },
];
export const PIECE_PARAMS = ALL_PARAMS;
