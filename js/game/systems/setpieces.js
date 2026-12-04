// Set pieces: the runner that plays the missions' set pieces in the world in place of their stubs (the rules are
// js/sim/missions/pieces.js; the other missions' stubs are still skipped by systems/story.js). One piece at a time:
// story.js offers the played lead's pending stub; a piece starts itself where and when its lead can play it (with a
// fade to its checkpoint), runs with its own objective and timer in the objective chip, and hands its outcome back to
// story.js, which completes the beat or retries it (a retry fades the lead back to the checkpoint). m01: the archive
// (Lena unseen while Bebè walks his round), the carry (the Garden float down to the harbour at procession pace, W held),
// the chase (Lena up the cliff stair to the Corricella parapet). m02: the town hall's back room at lunch (E held at the
// registry while the usher looks in twice; caught: escorted out, a fine owed on the police record, again next lunch),
// the tail (Ciro's scooter, piloted, from the quay up Via Roma; the distance band in the chip). Starting a mission sets
// the calendar and the clock to its first hour; a scene that waits for its hour (m02's collision at 19:30) shows a
// "wait until" objective, and Z skips the clock to it (with a fade).
// Publishes: ctx.setpieces { has(stub), offer(ref, beat) -> outcome | null, began(mission), holds(beat) -> bool,
//   running() -> stub | null }
// Reads: ctx.story, ctx.leads, ctx.active, ctx.places, ctx.interior and ctx.interiors (systems/interiors.js), ctx.cast
//   (place, hide, release, ready), ctx.crowd.alarm (onlookers), ctx.addRide, ctx.pilot, ctx.rides, ctx.dismount
//   (systems/rides.js), ctx.police.brain.record (the fine), ctx.ui, ctx.cam, ctx.calendar, ctx.clock, ctx.DATE, ctx.isl,
//   ctx.buildings, ctx.down, ctx.onKey, ctx.player().
// ?piecedemo=<stub> (with ?mission=m02 for m02's) plays the beats before it, switches lead, sets the clock to the hour of
// the scene after it and starts it (the carry then walks itself): review shots and profiles.
// Saves: setpieces { name, ref } while a piece runs: the load restarts it at its checkpoint.
// Draws: the float (one merged mesh, layer 1, in the scene only during the carry: a draw and its shadow); nothing else
// of its own (Bebè, the usher and the carriers are the cast's; Ciro's scooter and rider are the rides').
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createArchive, createLunch, createCarry, createChase, createTail, carryRoute, chasePath, tailRoute, makePath, lunchOpen, lunchHours, missionHour,
  waitHour, tailHour, createRunner, pathAt } from '../../sim/missions/pieces.js';
import { createOcclusion } from '../../sim/police/knowledge.js';
import { missionDay } from '../../sim/missions/defs.js';
import { placeName, placeOf } from '../../sim/missions/engine.js';
import { pv } from '../../sim/params.js';
import { DRESSING } from '../../../data/dressing.js';
import { SCENES } from '../../../data/dialogue/index.js';

const FADE = 0.45;   // s each way: presentation (as the doors' fade, systems/interiors.js)
const CIRO = "Ciro's scooter", CIRO_PAINT = 0x8fb9c9;
const CARRIERS = ['ciro', 'carrier', 'crew'];             // with Nico, under the Garden's poles
const SLOTS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];       // [side, end] of each carrier; Nico's is the first (back left)
const STRETCH = ['The Garden: off the abbey square', 'The Garden: down the Salita to the rest', 'The Garden: into the harbour piazza'];
const hhmm = (min) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export function create(ctx) {
  const { q, scene } = ctx;
  if (q.has('nostory') || !ctx.story) return {};
  const story = ctx.story, leads = ctx.leads, L0 = leads[0], L1 = leads[1];
  const objective = (t, l) => { if (ctx.ui) ctx.ui.objective(t, l); };
  const waypoint = (p) => { if (ctx.ui && ctx.ui.waypoint) ctx.ui.waypoint('mission', p); };

  // ---- the chip's labels, made once ----
  const bar = (k, n) => '▮'.repeat(k) + '▯'.repeat(n - k);
  const SEEN = Array.from({ length: 9 }, (_, k) => (k ? 'seen ' + bar(k, 8) : 'unseen'));
  const HOLD = Array.from({ length: 9 }, (_, k) => 'E ' + bar(k, 8));
  const TIME = Array.from({ length: 241 }, (_, s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  const time = (s) => TIME[Math.max(0, Math.min(240, Math.ceil(s)))];
  const BAND = (() => { const F = pv('tail_far') * 1.25, n = Math.round(pv('tail_near') / F * 10), f = Math.round(pv('tail_far') / F * 10);
    return Array.from({ length: 11 }, (_, k) => 'close ' + Array.from({ length: 11 }, (_, i) => (i === k ? '●' : i < n || i > f ? '·' : '━')).join('') + ' far'); })();

  // ---- the fade (DOM, no draw calls) ----
  const fadeEl = document.createElement('div');
  fadeEl.style.cssText = `position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity ${FADE}s ease`;
  document.body.insertBefore(fadeEl, document.getElementById('hud') || null);
  let fadeT = 0, fadeFn = null, fadeOut = 0;
  const fading = () => fadeT > 0 || fadeOut > 0;
  function fadeThen(fn) { if (fadeT > 0) return false; fadeT = FADE; fadeFn = fn; fadeEl.style.opacity = '1'; return true; }
  function fadeStep(dt) {
    if (fadeT > 0) { fadeT -= dt; if (fadeT <= 0) { const f = fadeFn; fadeFn = null; if (f) f(); fadeEl.style.opacity = '0'; fadeOut = FADE; } }
    else if (fadeOut > 0) fadeOut -= dt;
  }

  // ---- helpers ----
  const onFoot = (L) => !L.car && !L.ride;
  const putLead = (L, x, y, z, yaw, speed) => { L.walker.place(x, y, z, yaw); L.walker.state.speed = speed; };
  function freeLead(L, i) {   // on foot, out of any car, ride or room
    if (L.ride && ctx.dismount) ctx.dismount(L);
    if (L.car) { L.car = null; L.walker.setEnabled(true); L.look.root.visible = true; }
    if (ctx.interior && ctx.interior(L) && ctx.interiors) ctx.interiors.leave(i);
  }
  const near = (L, f) => { const at = story.placeOf(f), p = L.car ? L.car.cur.p : L.ride ? L.ride.pos : L.cur; return !!at && Math.hypot(at.x - p.x, at.z - p.z) < pv('story_arrive'); };
  const view = (yaw) => { ctx.cam.init = false; ctx.cam.yaw = yaw; };
  const stream = (x, z) => { if (ctx.streamAt) ctx.streamAt(x, z); };   // a teleport: the colliders and scenery there before anyone stands on them
  const tmpL = { x: 0, z: 0 }, tmpW = { x: 0, z: 0 }, inp = { x: 0, z: 0, moving: false }, wp = { x: 0, z: 0 };
  let note = null, noteT = 0;

  // ================= m01 archive_unseen: Lena behind the shelves while Bebè walks his round =================
  const archive = {
    lead: 0, teleports: true, R: null, shown: false,
    make() { this.R = ctx.places.room('archive'); return createArchive(this.R); },
    ready() { return !!(ctx.interiors && ctx.places.room('archive')) && (ctx.interior(L0) === 'archive' || (onFoot(L0) && near(L0, 'workshop'))); },
    begin(P) {
      ctx.cast.ready('bebe'); ctx.cast.hide('bebe'); this.shown = false;
      fadeThen(() => { freeLead(L0, 0); stream(this.R.x, this.R.z); ctx.interiors.enter('archive', 0, 0); const c = P.checkpoint; ctx.interiors.put(c.x, c.z, c.yaw, 0); });
    },
    tick(dt, P) {
      const R = this.R; if (ctx.interior(L0) !== 'archive') return 'abort';
      ctx.places.toLocal(R, L0.cur.x, L0.cur.z, tmpL); inp.x = tmpL.x; inp.z = tmpL.z; inp.moving = L0.walker.state.speed > 0.3;
      const o = P.step(dt, inp), w = P.watcher;
      if (w.on) { ctx.places.toWorld(R, w.x, w.z, tmpW); ctx.cast.place('bebe', tmpW.x, tmpW.z, R.yaw + w.yaw, w.moving ? 'walk' : 'idle'); this.shown = true; }
      else if (this.shown) { ctx.cast.hide('bebe'); this.shown = false; }
      return o;
    },
    end() { ctx.cast.release('bebe'); },
    hud(P) {
      if (P.phase === 'wait') objective('Footsteps on the stairs: get behind the low shelves', time(pv('archive_wait') - P.t));
      else objective("Stay out of Bebè's sight until he goes", SEEN[Math.round(P.meter * 8)]);
      waypoint(null);
    },
  };

  // ================= m02 lunch_break: the registry in the town hall's back room =================
  let nextLunch = -1;   // after being caught: the day (year * 400 + day of the year) of the next lunch
  const dayNo = () => (ctx.calendar ? ctx.calendar.y * 400 + ctx.calendar.doy : 0);
  const lunch = {
    lead: 0, teleports: true, R: null, usherAt: 0,
    make() { this.R = ctx.places.room('townhall_back'); return createLunch(this.R); },
    open: () => lunchOpen(ctx.clock) && dayNo() >= nextLunch,
    ready() { return !!(ctx.interiors && ctx.places.room('townhall_back')) && this.open() && (ctx.interior(L0) === 'townhall_back' || (onFoot(L0) && near(L0, 'town_hall'))); },
    wait() {
      if (this.open()) return false;
      const [h0, h1] = lunchHours(), c = ctx.clock, next = dayNo() < nextLunch || c >= h0 * 60;
      waitUntil = h0 * 60; waitNext = next;
      objective(`${note && ctx.simTime < noteT ? note + ' ' : ''}The office is at lunch ${hhmm(h0 * 60)}-${hhmm(h1 * 60)}${next ? ' tomorrow' : ''} (now ${hhmm(c)})`, 'Z: wait');
      return true;
    },
    begin(P) {
      ctx.cast.ready('vendor'); ctx.cast.hide('vendor'); this.usherAt = 0;
      fadeThen(() => { freeLead(L0, 0); stream(this.R.x, this.R.z); ctx.interiors.enter('townhall_back', 0, 0); const c = P.checkpoint; ctx.interiors.put(c.x, c.z, c.yaw, 0); });
    },
    tick(dt, P) {
      const R = this.R; if (ctx.interior(L0) !== 'townhall_back') return 'abort';
      if (!lunchOpen(ctx.clock)) return 'caught';   // the office is back from lunch
      ctx.places.toLocal(R, L0.cur.x, L0.cur.z, tmpL); inp.x = tmpL.x; inp.z = tmpL.z; inp.moving = L0.walker.state.speed > 0.3;
      const o = P.step(dt, inp, ctx.down('KeyE')), u = P.usher, want = u.on ? 2 : P.cue ? 1 : 0;
      // heard in the corridor (behind the door), then in the doorway looking in
      if (want) { const s = want === 2 ? u : P.plan.outside; ctx.places.toWorld(R, s.x, s.z, tmpW); ctx.cast.place('vendor', tmpW.x, tmpW.z, R.yaw + s.yaw, 'idle'); }
      else if (this.usherAt) ctx.cast.hide('vendor');
      this.usherAt = want;
      return o;
    },
    end(o) {
      ctx.cast.release('vendor');
      if (o !== 'caught') return;
      nextLunch = dayNo() + 1;
      const fine = pv('lunch_fine')[0], rec = ctx.police && ctx.police.brain && ctx.police.brain.record;
      if (rec) rec.finesOwed += fine;   // owed, not charged
      note = `Escorted out: a €${fine} fine.`; noteT = ctx.simTime + 20;
      fadeThen(() => { if (ctx.interior(L0) === 'townhall_back') ctx.interiors.leave(0); });
    },
    hud(P) {
      if (P.cue) objective('Footsteps in the corridor: out of sight of the door', SEEN[Math.round(P.meter * 8)]);
      else if (P.usher.on) objective('The usher is looking in', SEEN[Math.round(P.meter * 8)]);
      else objective(P.at ? 'Hold E: the registry' : 'The registry cabinet, while the office is at lunch', HOLD[Math.min(8, Math.floor(P.held / pv('registry_hold') * 8))]);
      waypoint(null);
    },
  };

  // ================= m01 carry: the Garden float from the abbey square down to the harbour piazza =================
  let route = null, floatMesh = null;
  const at = { x: 0, y: 0, z: 0, yaw: 0 };
  function buildFloat() {   // one merged mesh with vertex colours: poles, base, cloth, the garden (a mound, an olive, a rock), the bread
    const L = pv('float_len'), W = pv('float_w'), parts = [], c = new THREE.Color();
    const add = (g, hex, x, y, z) => { g = g.index ? g.toNonIndexed() : g; g.translate(x, y, z); c.setHex(hex); const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); parts.push(g); };
    for (const sd of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.08, L + 2.1), 0x5b3e25, sd * (W / 2 - 0.15), 0, 0);
    add(new THREE.BoxGeometry(W, 0.1, L), 0x6e4b2d, 0, 0.09, 0);
    add(new THREE.BoxGeometry(W + 0.03, 0.34, L + 0.03), 0x2f8f9a, 0, -0.08, 0);   // the turquoise cloth round the base
    add(new THREE.BoxGeometry(W + 0.05, 0.05, L + 0.05), 0xefe9dc, 0, 0.1, 0);     // its white hem
    const mound = new THREE.ConeGeometry(Math.min(W, L) * 0.48, 0.32, 9); mound.scale(1, 1, L / W); add(mound, 0x55703d, 0, 0.3, 0);
    add(new THREE.CylinderGeometry(0.045, 0.07, 0.85, 6), 0x5a4632, 0.25, 0.7, 0.35);
    const crown = new THREE.IcosahedronGeometry(0.42, 1); crown.scale(1.2, 0.8, 1.1); add(crown, 0x7f8c60, 0.25, 1.18, 0.35);
    add(new THREE.DodecahedronGeometry(0.22, 0), 0x9a958a, -0.32, 0.36, -0.4);
    for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.17, 0.07, 0.1), 0xd5a868, (i - 2) * 0.26, 0.18, L / 2 - 0.12);   // the bread for the children
    const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    m.castShadow = true; m.receiveShadow = true; m.layers.set(1); m.rotation.order = 'YXZ';
    return m;
  }
  floatMesh = buildFloat();
  floatMesh.position.set(0, -1000, 0); scene.add(floatMesh);   // compiled with everything else at start, then out of the scene
  let warm = true;
  function placeCarry(P) {
    pathAt(route.path, P.s, at);
    const lw = pv('float_w') / 2 - 0.15, ll = pv('float_len') / 2 + 0.45, c = Math.cos(at.yaw), s = Math.sin(at.yaw), pose = P.moving ? 'walk_slow' : 'idle';
    let yF = 0, yB = 0;
    for (let i = 0; i < 4; i++) {
      const side = SLOTS[i][0] * lw, end = SLOTS[i][1] * ll, x = at.x + s * end + c * side, z = at.z + c * end - s * side;
      if (i === 0) { yB = ctx.isl.height(x, z); putLead(L1, x, yB, z, at.yaw, P.moving ? pv('carry_pace') : 0); }
      else { ctx.cast.place(CARRIERS[i - 1], x, z, at.yaw, pose); if (i === 2) yF = ctx.isl.height(x, z); }
    }
    floatMesh.position.set(at.x, (yF + yB) / 2 + pv('shoulder_h'), at.z); floatMesh.rotation.set(Math.atan2(yB - yF, 2 * ll), at.yaw, 0);
  }
  const carry = {
    lead: 1, teleports: true, watchT: 0,
    make() { if (!route) route = carryRoute(); return createCarry(route); },
    ready: () => true,
    begin(P) { for (const id of CARRIERS) ctx.cast.ready(id); this.watchT = 0; fadeThen(() => { freeLead(L1, 1); placeCarry(P); stream(at.x, at.z); if (!floatMesh.parent) scene.add(floatMesh); view(at.yaw); }); },
    tick(dt, P) {
      if (P.cut) { fadeThen(() => { P.takeCut(); placeCarry(P); stream(at.x, at.z); view(at.yaw); }); return null; }
      const o = P.step(dt, ctx.down('KeyW', 'ArrowUp') || demoW);
      placeCarry(P);
      if (P.moving && (this.watchT -= dt) <= 0 && ctx.crowd && ctx.crowd.alarm) { this.watchT = pv('carry_watch_t'); ctx.crowd.alarm(at.x, at.z, pv('carry_watch_r'), pv('carry_watch_sev'), 'crash'); }
      return o;
    },
    end() { if (floatMesh.parent) scene.remove(floatMesh); for (const id of CARRIERS) ctx.cast.release(id); L1.walker.state.speed = 0; },
    hud(P) {
      if (P.phase === 'rest') objective('The rest at the foot of the Salita', time(P.rest));
      else objective(P.moving ? STRETCH[P.i] : 'Hold W to keep the carriers\' pace', `${Math.max(0, Math.round(P.left()))} m`);
      wp.x = route.path.x[route.path.n - 1]; wp.z = route.path.z[route.path.n - 1]; waypoint(wp);
    },
  };

  // ================= m01 lane_chase: Lena up the cliff stair to the Corricella parapet =================
  let cpath = null, occ = null;
  const nico = { x: 0, y: 0, z: 0 };
  const chase = {
    lead: 1, teleports: true,
    make() { if (!cpath) cpath = chasePath(DRESSING.steps); return createChase(cpath); },
    ready: () => true,
    reset(P) { freeLead(L1, 1); freeLead(L0, 0); const c = P.checkpoint, l = P.lena; stream(c.x, c.z); putLead(L1, c.x, c.y, c.z, c.yaw, 0); putLead(L0, l.x, l.y, l.z, l.yaw, 0); view(c.yaw); },
    begin(P) { if (!occ) occ = createOcclusion(ctx.buildings); fadeThen(() => this.reset(P)); },
    tick(dt, P) {
      if (P.cut) { fadeThen(() => { P.takeCut(); this.reset(P); }); return null; }
      nico.x = L1.cur.x; nico.y = L1.cur.y; nico.z = L1.cur.z;
      const l = P.lena, seen = Math.hypot(nico.x - l.x, nico.z - l.z) < pv('witness_r') && occ.clear(nico.x, nico.z, l.x, l.z);
      const o = P.step(dt, nico, seen);
      putLead(L0, l.x, l.y, l.z, l.yaw, o ? 0 : l.speed);
      return o;
    },
    end() { L0.walker.state.speed = 0; },
    hud(P) {
      if (P.unseen > 3) objective('Lost sight of her', time(pv('chase_unseen') - P.unseen));
      else objective('Catch Lena in the stepped lanes', time(pv('chase_time') - P.t));
      waypoint(P.lena);
    },
  };

  // ================= m02 tail_ciro: Ciro's scooter from the quay up Via Roma =================
  let troute = null, ciro = null;
  const tail = {
    lead: 1, teleports: false, rolling: false, setT: 0,
    path() { if (!troute) troute = tailRoute(ctx.places.get('aldo_house')); return troute; },
    make() { this.path(); return createTail(); },
    hour() { const d = ctx.DATE; return tailHour(d[0], d[1], d[2]) * 60; },
    ready() { const r = this.path(), p = ctx.player(); return ctx.clock >= this.hour() && !onFoot(L1) && Math.hypot(p.x - r[0][0], p.z - r[0][1]) < pv('tail_far') * 0.75; },
    wait() {
      const r = this.path(), h = this.hour(); wp.x = r[0][0]; wp.z = r[0][1]; waypoint(wp);
      if (ctx.clock < h) { waitUntil = h; waitNext = false; objective(`Ciro leaves the quay at about ${hhmm(h)} (now ${hhmm(ctx.clock)})`, 'Z: wait'); return true; }
      const p = ctx.player();
      objective(onFoot(L1) ? 'Ciro is leaving the quay: take a scooter from the hire rack' : 'Wait for Ciro by the cold stores', Math.round(Math.hypot(p.x - wp.x, p.z - wp.z) / 10) * 10);
      return true;
    },
    begin() {
      const r = this.path(), yaw = Math.atan2(-(r[1][1] - r[0][1]), r[1][0] - r[0][0]);
      ciro = null; for (const R of ctx.rides || []) if (R.name === CIRO && !R.rider && Math.hypot(R.pos.x - r[0][0], R.pos.z - r[0][1]) < 15) ciro = R;
      if (!ciro && ctx.addRide) ciro = ctx.addRide('scooter', r[0][0], r[0][1], yaw, { name: CIRO, colour: CIRO_PAINT });
      this.rolling = false; this.setT = 2;
    },
    tick(dt, P) {
      if (!ciro) return 'lost';
      if (!this.rolling) { if ((this.setT -= dt) <= 0) { ctx.pilot(ciro, { route: troute }); this.rolling = true; } return null; }
      const who = ciro.rider; if (!who || who.pending) return null;   // his rider is still being dressed
      const p = ctx.player(), end = troute[troute.length - 1], gap = Math.hypot(p.x - ciro.pos.x, p.z - ciro.pos.z);
      const arrived = Math.hypot(ciro.pos.x - end[0], ciro.pos.z - end[1]) < 8 && Math.abs(ciro.sim.v || 0) < 0.6;
      return P.step(dt, gap, arrived);
    },
    end(o) {
      if (o !== 'ok' || !ciro) return;
      // parked at the clerk's house: the rider goes in (the cast's Ciro waits in the garden for the scene)
      const who = ciro.rider; ctx.pilot(ciro, null);
      if (who && who.ai) { ciro.rider = null; if (who.look) who.look.root.removeFromParent(); if (who.walker && who.walker.free) who.walker.free(); }
    },
    hud(P) {
      if (!this.rolling || !ciro || !ciro.rider || ciro.rider.pending) objective('Ciro is starting his scooter', '');
      else {
        const k = Math.max(0, Math.min(10, Math.round(P.gap / (pv('tail_far') * 1.25) * 10)));
        objective(P.near > 0 ? 'Too close: he will see you' : P.far > 0 ? 'Too far: you will lose him' : "Follow Ciro's scooter up Via Roma", BAND[k]);
      }
      if (ciro) waypoint(ciro.pos);
    },
  };

  // ================= the runner =================
  const HANDLERS = { archive_unseen: archive, lunch_break: lunch, carry, lane_chase: chase, tail_ciro: tail };
  const runner = createRunner(Object.fromEntries(Object.entries(HANDLERS).map(([k, h]) => [k, () => h.make()])));
  let H = null, ref = null, done = null, offered = null, offeredT = -1, waitUntil = null, waitNext = false;
  // in the stealth pieces a lead keeping still crouches (leads.js plays lead.piecePose in place of idle)
  const STEALTH = { archive_unseen: 1, lunch_break: 1 };
  function start(name, r) { const resumed = runner.resume; H = HANDLERS[name]; ref = r; runner.start(name, r); H.begin(runner.piece, resumed); if (STEALTH[name]) L0.piecePose = 'crouch'; }
  function finish(o) { const h = H, r = ref; H = null; ref = null; runner.stop(); L0.piecePose = null; h.end(o); if (o && o !== 'abort') done = { ref: r, outcome: o }; }
  const holds = (beat) => { const h = waitHour(beat); return h !== null && ctx.clock < h * 60; };

  ctx.setpieces = {
    has: (n) => !!HANDLERS[n],
    running: () => (H && runner.piece ? runner.piece.name : null),
    // systems/story.js: the played lead's pending stub that has a piece; null until the piece hands back its outcome
    offer(r, beat) {
      offered = beat; offeredT = ctx.simTime;
      if (done && done.ref === r) { const o = done.outcome; done = null; return o; }
      if (H) { if (ref === r) return null; finish('abort'); }
      const h = HANDLERS[beat.stub]; if (!h || fadeT > 0) return null;
      if (h.ready() || (runner.resume && h.teleports)) start(beat.stub, r);
      return null;
    },
    // a mission begins: the calendar to its day, the clock to its first hour (unless a URL switch set the time or the date)
    began(M) {
      if (q.has('time') || q.has('date') || ctx.auto || q.has('view')) return;
      const h = missionHour(M); if (h === null) return;
      const d = missionDay(M); if (ctx.calendar && ctx.calendar.set) ctx.calendar.set(d[0], d[1], d[2]);
      ctx.clock = h * 60;
    },
    holds,
  };
  ctx.expose({ setpieces: ctx.setpieces, get piece() { return runner.piece; }, get floatMesh() { return floatMesh; } });

  // ?piecedemo=<stub> (with ?mission= for m02's): the beats before it played out by the engine, the lead switched, the
  // clock at the hour of the scene that follows it (review shots, profiles); the carry then walks itself
  let demo = q.get('piecedemo') || null; const demoW = demo === 'carry';
  function runDemo() {
    const S = story; let p = null;
    for (let k = 0; k < 60; k++) { const list = S.pending(); p = list.find((x) => x.beat.stub === demo) || null; const o = list.find((x) => x.beat.stub !== demo); if (!o) break; S.complete(o.ref, o.beat.stub ? Object.keys(o.beat.out).find((n) => o.beat.out[n] !== 'retry') : 'ok'); }
    if (!p) { demo = null; return; }
    ctx.active = HANDLERS[demo].lead; ctx.cam.init = false;
    let h = null; const def = p.mission.beats, flat = []; for (const b of def) if (b.tracks) for (const l of Object.values(b.tracks)) flat.push(...l); else flat.push(b);
    const i = flat.indexOf(p.beat); for (let j = i + 1; j < flat.length && h === null; j++) { const s = flat[j].scene && SCENES[flat[j].scene]; if (s && s.when && s.when.hours) h = s.when.hours[0]; }
    if (demo === 'tail_ciro') h = tail.hour() / 60 + 0.05;
    if (h !== null) ctx.clock = h * 60;
    if (HANDLERS[demo].teleports && !H) start(demo, p.ref);   // straight to its checkpoint (the tail waits for Nico on a scooter)
    demo = null;
  }

  // Z: skip the clock to what the objective waits for (a fade, then the time)
  ctx.onKey('KeyZ', () => {
    if (waitUntil === null || H || fadeT > 0 || (ctx.dialogue && ctx.dialogue.busy && ctx.dialogue.busy())) return;
    const to = waitUntil, next = waitNext || to <= ctx.clock;
    fadeThen(() => { if (next && ctx.calendar) ctx.calendar.next(); ctx.clock = to; });
  });

  return {
    step(dt) {
      if (warm) { if (ctx.frames > 3) { warm = false; if (!H) scene.remove(floatMesh); } }
      if (demo && ctx.frames > 30) runDemo();
      if (!H && !fading()) return;   // nothing per step when no piece runs
      fadeStep(dt);
      if (!H) return;
      if (ctx.active !== H.lead) { finish('abort'); return; }   // switched lead: the piece starts again from its checkpoint
      if (fadeT > 0) return;                                     // the screen is going black: everything holds
      const o = H.tick(dt, runner.piece);
      if (o) finish(o);
    },
    hud() {
      if (!ctx.ui) return;
      if (H) { waitUntil = null; H.hud(runner.piece); return; }
      waitUntil = null;
      if (offered && ctx.simTime - offeredT < 0.6) { const h = HANDLERS[offered.stub]; if (h && h.wait && h.wait()) return; }
      // a scene beat that waits for its hour (m02's collision)
      const list = story.pending();
      for (let i = 0; i < list.length; i++) {
        const b = list[i].beat; if (!holds(b)) continue;
        waitUntil = waitHour(b) * 60; waitNext = false;
        const f = placeOf(b);
        objective(`Wait until ${hhmm(waitUntil)}${f ? ' at ' + placeName(f) : ''} (now ${hhmm(ctx.clock)})`, 'Z: wait');
        return;
      }
    },
    stats: () => ({ piece: H && runner.piece ? runner.piece.name : '-' }),
    save: () => ({ setpieces: runner.save() }),
    load(data) { if (H) finish('abort'); runner.load(data.setpieces || null); },
  };
}
