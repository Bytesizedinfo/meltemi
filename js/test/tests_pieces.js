// Set-piece tests (js/sim/missions/pieces.js): each rule (the view cone, the line of sight past shelves and desks, the
// fill time, the chase's catch and restart, the tail's band, the carry's pace), a Node bot that plays m01 and m02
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
  tailRoute, makePath, pathAt, lunchOpen, missionHour, waitHour, tailHour, createRunner } from '../sim/missions/pieces.js';
import { chooser } from './story_bots.js';

const DT = 1 / 30;
const ARCHIVE = DRESSING.rooms.archive, BACK = DRESSING.rooms.townhall_back;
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
// a stub hook for the engine's bot: the real piece rules with a good or a bad player
function stubHook(want, seen) {
  return (b, tries) => {
    const k = b.stub, w = want[k] === 'retry' ? (tries === 0 ? 'bad' : 'good') : want[k];
    let r;
    if (k === 'archive_unseen') r = playArchive(w === 'good');
    else if (k === 'lunch_break') r = playLunch(w === 'good');
    else if (k === 'carry') r = playCarry();
    else if (k === 'lane_chase') r = playChase(w === 'good' ? 0 : 8);
    else if (k === 'tail_ciro') r = w === 'good' ? playTail(30) : playTail(30, 200);
    else return Object.keys(b.out).find((x) => b.out[x] !== 'retry');
    (seen[k] = seen[k] || []).push(r.o);
    return r.o;
  };
}

const ALL_PARAMS = ['sp_cone', 'sp_eye_h', 'sp_body_h', 'sp_low_h', 'sp_fill', 'sp_drain', 'archive_wait', 'archive_look', 'lunch_hours', 'lunch_first', 'lunch_gap', 'lunch_look', 'lunch_cue',
  'registry_hold', 'cabinet_reach', 'lunch_fine', 'carry_pace', 'carry_stretch', 'carry_rest', 'float_len', 'float_w', 'shoulder_h', 'carry_watch_r', 'carry_watch_t', 'carry_watch_sev',
  'chase_time', 'chase_unseen', 'chase_margin', 'chase_lead', 'chase_reach', 'tail_near', 'tail_far', 'tail_grace', 'tail_dusk'];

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
      return { pass: m1 === 5.5 && m2 === 9 && wh === 19.5 && other === null && res.pieces.length === 5, info: res };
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
];
export const PIECE_PARAMS = ALL_PARAMS;
