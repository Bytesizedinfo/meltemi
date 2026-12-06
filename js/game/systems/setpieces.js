// Set pieces: the runner that plays the missions' set pieces in the world in place of their stubs (the rules are
// js/sim/missions/pieces.js; the other missions' stubs are still skipped by systems/story.js). One piece at a time:
// story.js offers the played lead's pending stub; a piece starts itself where and when its lead can play it (with a
// fade to its checkpoint), runs with its own objective and timer in the objective chip, and hands its outcome back to
// story.js, which completes the beat or retries it (a retry fades the lead back to the checkpoint). m01: the archive
// (Lena unseen while Bebè walks his round), the carry (the Garden float down to the harbour at procession pace, W held),
// the chase (Lena up the cliff stair to the Corricella parapet). m02: the town hall's back room at lunch (E held at the
// registry while the usher looks in twice; caught: escorted out, a fine owed on the police record, again next lunch),
// the tail (Ciro's scooter, piloted, from the quay up Via Roma; the distance band in the chip). m03: the cold store (Cella 3
// on an 11-minute clock that the world's clock keeps while it runs: three marked spots worked with E, the ledger playing
// m03_inside, whose choices cost minutes; out by the ice hatch, or a crewman at the hatch to fight), the escape (the San
// Gennaro out past the breakwater head with 'o Russo's boat piloted after it and the coast guard RHIB waiting there; or
// two scooters along Via Marina, Via Marina Est and up the Salita, Lena's piloted behind Nico's, Bebè's van after them
// on a chase driver). m04: the tail (Tonino on foot from the abbey square to the parapet, turning at corners; the
// crowd's festival hook raises the people out while it runs), the recording (E held behind the parapet through the
// meeting's talk, out of Tonino's glances), and the Archangel on his litter on the abbey steps while m04_feast plays
// (dress only). m05: the lane fight (Bebè, a fighter of the fight system handed to ctx.fight.start: down is won, Nico down
// or fight_time is lost), the search (the game cuts to Lena; a witness's call unless one is out for her; E at the marked
// bin drops the aprons through ctx.police.setOutfit; Teresa's door with no unit in sight, or the police model's arrest).
// m06: the delivery (Nico's 4x4 with the cool box from the cold stores to the villa's stop, the clock at dlv_rate, by
// 21:00 in the chip; after 21:30 late), the grove (the stealth rule outdoors on the slope: Valli and Aldo look up at
// registered moments; E held standing while the envelope crosses the table). m07: the run to the cave (Davide's RHIB on
// a route pilot, Z on to the back channel, Nico at the helm there with nico_shared_channel and H for the player; alone,
// Lena at the helm of Nico's Concetta; aground or capsized: back to the mole), the chase (the Meltemi on a route pilot
// at bc_pace of the pursuer's top speed round Punta Est to the Corricella shoal, where her engine dies; lost, caught,
// aground: back to the chase start); the Meltemi lies out of sight at her mooring by the cave except in m07's pieces and
// m03's escape. m08: the car ferry at the ramp on the day (one mesh: its stern ramp lifts at 14:10, or 14:15 with
// m08_ramp_delayed, then she pulls off and leaves), the race (the delivery's drive from Chiaia to the ferry mole against
// the lift), the port check (Lena on foot past an officer at the mole's root to the ramp; the police model checks her
// if she is wanted, and the piece waits until she is through or let go). m09: on the mission's day the dressing's Sagra
// things are up (ctx.dressing.event('m09'): the stage, chairs, bulbs, the breakwater's barriers, Valli's launch) and the
// crowd's festival factor (sagra_crowd_k) runs through the evening; the parade (Giulia and four islanders of the fight
// system's own on the stage, five more as one merged mesh); the breakwater fight (the lane fight's piece on the cap,
// Bebe between Nico and the launch; won: he sits against the crown wall; lost: Nico climbs out by the quay steps, no
// control for bw_soak). m11: storm_roads (Lena from the ticket booths to the cold stores, on foot or by car, in the gale
// story.js forces: the weather's wind gusts and pushes a walker downwind and a car sideways on the open quay, spray over
// the quay edges near the camera, a notice of cancelled sailings in a ticket booth's window on the day), the fire (Cella 3
// after m11_coldstore: flames and smoke as quads, the room darkening, out by the door or the ice hatch on fire_clock, with
// Tonino behind her if she got him out; too slow: a retry at the door inside), the gale (Nico's Concetta from the old jetty
// round the point to the Meltemi drifting toward the rocks on a pilot; at her bow: the leads ashore by the cave for
// m11_cliffs, then back to the old jetty; capsized or aground: a retry from the harbour mouth). m12: the procession (Lena
// behind the Archangel's litter and Assunta's chair, the carry's route at procession pace; out of her place it waits), the
// epilogue's date (the calendar jumps to Christmas Eve with a fade), the end (the chip's last line; the player free).
// m09 to m12 scenes in a room, a boat, a shelter, a terrace or backstage have their cast stood there by this module
// while pending (STAGED). Starting a mission sets
// the calendar and the clock to its first hour; a scene that waits for its hour (m02's collision at 19:30) shows a
// "wait until" objective, and Z skips the clock to it (with a fade).
// Publishes: ctx.setpieces { has(stub), offer(ref, beat) -> outcome | null, began(mission), holds(beat) -> bool,
//   running() -> stub | null }
// Reads: ctx.weather.wind (m11's gusts), ctx.calendar.set (the epilogue's date), ctx.story, ctx.leads, ctx.active, ctx.places, ctx.interior and ctx.interiors (systems/interiors.js; lampColour
//   when published), ctx.cast (place, hide, release, ready, look), ctx.crowd.alarm (onlookers) and .festival (when
//   published), ctx.addRide, ctx.pilot, ctx.rides, ctx.mount, ctx.dismount (systems/rides.js), ctx.addCar, ctx.snapCar
//   (systems/vehicles.js: the van), ctx.fight.spawn, .release and .start (when published; else the debug handle),
//   ctx.dialogue.play and .active, ctx.police.brain.record (the fine), ctx.ui, ctx.cam, ctx.calendar, ctx.clock,
//   ctx.timeScale (held at cold_rate in the cold store), ctx.DATE, ctx.isl, ctx.buildings, ctx.down, ctx.onKey, ctx.player().
// ?piecedemo=<stub> (with ?mission=m02 for m02's) plays the beats before it, switches lead, sets the clock to the hour of
// the scene after it and starts it (the carry then walks itself, the recording holds E): review shots and profiles;
// &plan=boat|scooter picks m03's escape; ?piecedemo=statue stands the Archangel on the abbey steps. m07: &plan=davide
// (and channel: Nico's back channel) rides with Davide; ?piecedemo=boat_chase&plan=auto lets the RHIB chase on a pilot
// (profiles).
// ?piecedemo=storm_roads|fire|gale|procession with ?mission=m11 or m12 (profiles); __game.face(yaw) turns the view as
// the mouse does and __game.placeRide(name, x, z, yaw) puts a boat somewhere (tools/play.py and review shots).
// Saves: setpieces { name, ref } while a piece runs: the load restarts it at its checkpoint.
// Draws: the float (one merged mesh, layer 1, in the scene only during the carry: a draw and its shadow), the cold
// store's spot rings (one instanced mesh, only while Lena is in Cella 3 or the search marks its bin), the cool box (one
// merged mesh in the back of Nico's 4x4 during the delivery: a draw and its shadow), the statue and its bearers (one merged mesh,
// only while m04_feast plays), Bebè's van (a car of systems/vehicles.js, hidden and its body off when no escape runs),
// the car ferry (one mesh with vertex colours, reflected, no shadow: 2 draws, in the scene only on m08's day until she
// has gone; js/render/dressing.js ferryGeometry); m11: the spray (one instanced mesh, a draw, only while storm_roads
// runs), the notice in the booth's window (a draw near it on m11's day), the fire's flames and smoke (two instanced meshes,
// two draws, only while the fire runs; js/render/interiors.js fireQuads, ROOM_DIM); m12: the litter with Assunta's chair
// (one merged mesh as m04's statue: a draw and its shadow, only while the procession's scene and piece run);
// nothing else of its own (the cast, the crewman, the boats, scooters and their AI riders are the other systems').
import * as THREE from 'three';
import { fighterSpec } from '../../sim/fight.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createArchive, createLunch, createCarry, createChase, createTail, carryRoute, chasePath, tailRoute, makePath, lunchOpen, lunchHours, missionHour,
  waitHour, tailHour, createRunner, pathAt, createColdStore, createEscape, boatStations, scooterRoute, boatHit, createChaseDriver, toninoRoute, createTailFoot,
  meetingPlan, meetingTalk, createRecord, createLaneFight, createBreakwaterFight, sagraOn, sagraEvening, sagraCrowdK, paradeRow, sceneWait, searchPlan, createSearch, createDelivery, deliveryRoute, grovePlan, createGrove,
  caveRoute, createToCave, chaseRoute, chaseStart, meltemiPace, meltemiDies, createBoatChase, ferryLift, createFerryRace, ferryRoute, ferryPlan, ferryAt, createPortCheck, topSpeed, makePath as wayPath,
  createStormRoads, walkDrift, carSideForce, createFire, firePlan, createProcession, procLayout, createGale, galePlan } from '../../sim/missions/pieces.js';
import { softDot, fireQuads, ROOM_DIM } from '../../render/interiors.js';
import { ferryGeometry, ferryRamp } from '../../render/dressing.js';
import { shoalDepth } from '../../sim/world/places.js';
import { createOcclusion } from '../../sim/police/knowledge.js';
import { missionDay, CAST_AV, STORY_DATES } from '../../sim/missions/defs.js';
import { routePath } from '../../sim/pilot.js';
import { unpackRide } from '../../phys/ride_body.js';
import { jimny } from '../../sim/vehicle/specs.js';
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
      if (w.on) { ctx.places.toWorld(R, w.x, w.z, tmpW); ctx.cast.place('bebe', tmpW.x, tmpW.z, R.yaw + w.yaw, w.moving ? 'walk' : 'idle'); if (!this.shown) indoor('bebe', 'archive'); this.shown = true; }
      else if (this.shown) { ctx.cast.hide('bebe'); this.shown = false; }
      return o;
    },
    end() { indoor('bebe', null); ctx.cast.release('bebe'); },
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
      if (want) { const s = want === 2 ? u : P.plan.outside; ctx.places.toWorld(R, s.x, s.z, tmpW); ctx.cast.place('vendor', tmpW.x, tmpW.z, R.yaw + s.yaw, 'idle'); if (!this.usherAt) indoor('vendor', 'townhall_back'); }
      else if (this.usherAt) ctx.cast.hide('vendor');
      this.usherAt = want;
      return o;
    },
    end(o) {
      indoor('vendor', null); ctx.cast.release('vendor');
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
  // a part of a merged mesh with vertex colours (start-up only)
  const partColour = new THREE.Color();
  const addPart = (parts, g, hex, x, y, z) => { g = g.index ? g.toNonIndexed() : g; g.translate(x, y, z); partColour.setHex(hex); const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set([partColour.r, partColour.g, partColour.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); parts.push(g); return g; };
  const mergedMesh = (parts) => { const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); m.castShadow = true; m.receiveShadow = true; m.layers.set(1); m.rotation.order = 'YXZ'; return m; };
  function buildFloat() {   // one merged mesh with vertex colours: poles, base, cloth, the garden (a mound, an olive, a rock), the bread
    const L = pv('float_len'), W = pv('float_w'), parts = [];
    const add = (g, hex, x, y, z) => addPart(parts, g, hex, x, y, z);
    for (const sd of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.08, L + 2.1), 0x5b3e25, sd * (W / 2 - 0.15), 0, 0);
    add(new THREE.BoxGeometry(W, 0.1, L), 0x6e4b2d, 0, 0.09, 0);
    add(new THREE.BoxGeometry(W + 0.03, 0.34, L + 0.03), 0x2f8f9a, 0, -0.08, 0);   // the turquoise cloth round the base
    add(new THREE.BoxGeometry(W + 0.05, 0.05, L + 0.05), 0xefe9dc, 0, 0.1, 0);     // its white hem
    const mound = new THREE.ConeGeometry(Math.min(W, L) * 0.48, 0.32, 9); mound.scale(1, 1, L / W); add(mound, 0x55703d, 0, 0.3, 0);
    add(new THREE.CylinderGeometry(0.045, 0.07, 0.85, 6), 0x5a4632, 0.25, 0.7, 0.35);
    const crown = new THREE.IcosahedronGeometry(0.42, 1); crown.scale(1.2, 0.8, 1.1); add(crown, 0x7f8c60, 0.25, 1.18, 0.35);
    add(new THREE.DodecahedronGeometry(0.22, 0), 0x9a958a, -0.32, 0.36, -0.4);
    for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.17, 0.07, 0.1), 0xd5a868, (i - 2) * 0.26, 0.18, L / 2 - 0.12);   // the bread for the children
    return mergedMesh(parts);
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

  // ---- shared by the m03 and m04 pieces ----
  const CLOCK = Array.from({ length: 721 }, (_, s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  const clock = (s) => CLOCK[Math.max(0, Math.min(720, Math.ceil(s)))];
  const occl = () => { if (!occ) occ = createOcclusion(ctx.buildings); return occ; };
  const clearFn = (ax, az, bx, bz) => occl().clear(ax, az, bx, bz);
  const LAMP_WHITE = [1, 1, 1];
  // the cast a piece stands in a room take its lamplight as the leads do (systems/interiors.js: an emissive fill through
  // their colour map); interiors publishes the fill for the leads only, so the same is done here for the pieces' cast
  const litMats = new Map();
  function indoor(id, room) {
    const look = ctx.cast && ctx.cast.look ? ctx.cast.look(id) : null; if (!look) return;
    const k = room ? Math.round((0.05 + 0.4 * (ctx.env ? ctx.env.night : 0)) * 50) / 50 : 0, L = room && ctx.interiors && ctx.interiors.lampColour ? ctx.interiors.lampColour(room) : LAMP_WHITE;
    lightLook(look, k, L);
  }
  function lightLook(look, k, L) {   // a fill of colour L at strength k on a character's own materials (0: back to their own)
    if (!look) return; let mats = litMats.get(look);
    if (!mats) {
      const set = new Set(); look.root.traverse((o) => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.emissive) set.add(m); });
      mats = [...set].map((m) => { if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.needsUpdate = true; } return { m, base: m.emissive.clone() }; }); litMats.set(look, mats);
    }
    for (const e of mats) { if (k) e.m.emissive.setRGB(L[0] * k, L[1] * k, L[2] * k); else e.m.emissive.copy(e.base); }
  }
  // a ride put at a checkpoint by hand (rides publishes no call for it): its model, its body, where it is drawn
  function placeRide(R, x, z, yaw) {
    if (ctx.placeRide) { ctx.placeRide(R, x, z, yaw); return; }
    unpackRide(R, { x, z, yaw, moored: true }); R.event = 0;
    const y = R.kind === 'scooter' ? ctx.isl.height(x, z) : R.sim.heave;
    if (R.kind === 'scooter') { R.pos.y = y; R.sim.ridden = false; }
    R.pos.x = x; R.pos.z = z; R.body.place(x, y, z, yaw);
  }
  // an AI rider a pilot dressed, sent home (rides publishes no call for it; as tail_ciro's end does)
  function unpilot(R) {
    if (!R) return; if (ctx.unpilot) { ctx.unpilot(R); return; } const who = R.rider; ctx.pilot(R, null);
    if (who && who.ai) { R.rider = null; if (who.look) who.look.root.removeFromParent(); if (who.walker && who.walker.free) who.walker.free(); }
    else if (who && who.pending) R.rider = null;
  }
  // a lead stowed out of sight aboard a boat someone else steers (Lena in the San Gennaro): no walker, not drawn
  const stow = (L, on) => { L.walker.setEnabled(!on); L.look.root.visible = !on; L.stowed = on; };
  const rideNamed = (name) => { for (const R of ctx.rides || []) if (R.name === name) return R; return null; };
  const fightStart = (P) => (ctx.fight && ctx.fight.start ? ctx.fight.start(P) : typeof window !== 'undefined' && window.__game && window.__game.fight && window.__game.fight.start ? window.__game.fight.start(P) : null);

  // ================= m03 cold_store: Cella 3 on the clock, out by the ice hatch =================
  // the marked spots: three rings on the floor, one instanced mesh (a draw while Lena is in the room)
  const marks = new THREE.InstancedMesh(new THREE.RingGeometry(0.24, 0.34, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85, depthWrite: false }), 3);
  marks.layers.set(2); marks.frustumCulled = false; marks.position.set(0, -1000, 0); scene.add(marks);
  const markO = new THREE.Object3D();
  const COLD_TASK = ['tubs', 'ledger', 'band'];
  const COLD_AT = { tubs: 'Hold E: photograph the date mussels', ledger: 'Hold E: the ledger', band: 'Hold E: the paper band off the notes' };
  const COLD_GO = { tubs: 'The tubs on the pallets', ledger: 'The ledger shelf by the door', band: 'The fish crates by the hatch' };
  let coldScale = null;
  const cold = {
    lead: 0, teleports: true, R: null, crewP: null, fought: false, spawning: false, sceneOn: false, hatchOut: null, shown: -1, settle: 0,
    make() { this.R = ctx.places.room('cella3'); const pl = ctx.places.get('cold_stores'); this.hatchOut = pl && pl.entries ? (pl.entries.find((e) => e.hatch) || {}).out : null; return createColdStore(this.R); },
    ready() { return !!(ctx.interiors && ctx.places.room('cella3')) && (ctx.interior(L0) === 'cella3' || (onFoot(L0) && near(L0, 'cold_stores'))); },
    begin(P) {
      this.crewP = null; this.fought = false; this.spawning = false; this.sceneOn = false; this.shown = -1; this.settle = 99;
      if (coldScale === null) { coldScale = ctx.timeScale; ctx.timeScale = pv('cold_rate'); }   // the world's clock keeps the piece's
      // on the quay at the door first, for a few steps: the colliders streamed round the player (the dressing's too) are
      // there before the room switches off what blocks it; then in
      fadeThen(() => {
        freeLead(L0, 0); freeLead(L1, 1); stream(this.R.x, this.R.z);
        const pl = ctx.places.get('cold_stores'), o = pl.entries[0].out; putLead(L0, o.x, o.y + 0.02, o.z, o.yaw, 0); putLead(L1, o.x + 0.8, o.y + 0.02, o.z, o.yaw, 0);
        this.settle = 4;
      });
    },
    goIn(P) {
      const c = P.checkpoint, n = P.plan.nico;
      ctx.interiors.enter('cella3', 0, 0); ctx.interiors.put(c.x, c.z, c.yaw, 0);
      ctx.interiors.enter('cella3', 1, 0); ctx.interiors.put(n.x, n.z, n.yaw, 1);   // Nico by the door: "You read, I watch the door"
      this.marks(P);
    },
    marks(P) {   // the rings on the spots still to do
      const R = this.R; let k = 0;
      for (let i = 0; i < COLD_TASK.length; i++) { const t = COLD_TASK[i], p = P.plan.spots[t]; ctx.places.toWorld(R, p.x, p.z, tmpW); markO.position.set(tmpW.x, R.y + 0.03, tmpW.z); markO.scale.setScalar(P.done[t] ? 0.0001 : 1); markO.updateMatrix(); marks.setMatrixAt(i, markO.matrix); if (!P.done[t]) k++; }
      marks.instanceMatrix.needsUpdate = true; marks.position.set(0, 0, 0); if (!marks.parent) scene.add(marks); this.shown = P.n;
    },
    tick(dt, P) {
      if (this.settle > 0) { if (--this.settle === 0) this.goIn(P); return null; }
      const R = this.R, inside = ctx.interior(L0) === 'cella3', busy = ctx.interiors.busy();
      let exit = null;
      if (!inside && !busy) { const h = this.hatchOut; exit = h && Math.hypot(L0.cur.x - h.x, L0.cur.z - h.z) < 4 ? 'hatch' : 'door'; }
      if (inside) { ctx.places.toLocal(R, L0.cur.x, L0.cur.z, tmpL); inp.x = tmpL.x; inp.z = tmpL.z; } else { inp.x = 99; inp.z = 99; }
      // the crewman at the hatch when the clock runs out
      let res = null;
      if (P.phase === 'fight') {
        if (!this.crewP && !this.spawning && ctx.fight && ctx.fight.spawn) {
          this.spawning = true; let x, z;
          if (inside) { ctx.places.toWorld(R, P.plan.hatch.x, P.plan.hatch.z, tmpW); x = tmpW.x; z = tmpW.z; } else { const y = L0.walker.state.yaw; x = L0.cur.x + Math.sin(y) * 2.2; z = L0.cur.z + Math.cos(y) * 2.2; }
          ctx.fight.spawn(CAST_AV.crew[0], x, z, Math.atan2(L0.cur.x - x, L0.cur.z - z)).then((C) => { this.spawning = false; if (runner.piece !== P) { ctx.fight.release(C); return; } this.crewP = C; fightStart(C); });
        }
        const C = this.crewP; if (C && C.mode === 'fight') this.fought = true;
        if (C && this.fought && C.mode !== 'fight') res = 'won';
      }
      const o = P.step(dt, inp, inside && ctx.down('KeyE'), exit, res);
      // the ledger: the scene plays (the clock waits), and its choices cost minutes
      if (P.scene && !this.sceneOn) {
        if (!ctx.dialogue) { P.scene = false; P.cost(story.state.flags); }
        else { this.sceneOn = true; P.paused = true; ctx.dialogue.play('m03_inside').then((out) => { this.sceneOn = false; if (runner.piece !== P) return; if (out === 'busy') return; P.scene = false; P.paused = false; P.cost(story.state.flags); }); }
      }
      if (P.n !== this.shown && inside) this.marks(P);
      if (!inside && marks.parent) scene.remove(marks);
      else if (inside && !marks.parent) this.marks(P);
      return o;
    },
    end(o) {
      if (coldScale !== null) { ctx.timeScale = coldScale; coldScale = null; }
      if (marks.parent) scene.remove(marks);
      if (this.crewP && ctx.fight) ctx.fight.release(this.crewP); this.crewP = null;
      if (o === 'ok') {   // Nico out by the hatch after her, onto the slip
        const h = this.hatchOut;
        if (ctx.interior(L1) === 'cella3') ctx.interiors.leave(1);
        if (h) { stream(h.x, h.z); putLead(L1, h.x + 1.2, ctx.isl.height(h.x + 1.2, h.z + 0.8), h.z + 0.8, h.yaw, 0); }
      }
    },
    hud(P) {
      const R = this.R;
      if (P.phase === 'fight') { objective(this.crewP ? 'A crewman at the hatch: J and K to fight him off' : 'The crew is back: someone at the hatch', time(pv('cold_fight_t') - P.fightT)); waypoint(null); return; }
      if (P.paused) { objective('Cella 3', clock(P.left)); waypoint(null); return; }
      if (ctx.interior(L0) !== 'cella3') { objective("The crew's van is on the quay: back in, out by the ice hatch", clock(P.left)); waypoint(this.hatchOut); return; }
      if (P.at) { objective(COLD_AT[P.at], HOLD[Math.min(8, Math.floor(P.held[P.at] / pv('cold_hold') * 8))]); waypoint(null); return; }
      let next = null; for (let i = 0; i < COLD_TASK.length; i++) if (!P.done[COLD_TASK[i]]) { next = COLD_TASK[i]; break; }
      const tgt = next ? P.plan.spots[next] : P.plan.hatch; ctx.places.toWorld(R, tgt.x, tgt.z, wp); waypoint(wp);
      objective(next ? `${COLD_GO[next]}${P.cost0 ? ` (−${P.cost0} min)` : ''}` : `Out through the ice hatch before the crew${P.cost0 ? ` (−${P.cost0} min)` : ''}`, clock(P.left));
    },
  };

  // ================= m03 escape: by sea in the San Gennaro, or by road on two scooters =================
  let vanCar = null, vanHome = null;
  const VAN = 'Bebè\'s van', vanIn = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }, vanMe = { x: 0, z: 0, hx: 1, hz: 0, v: 0, wheelbase: 2.25, maxSteer: 0.6 }, vanFwd = new THREE.Vector3(), leadP = { x: 0, z: 0 };
  function vanPlace(c, x, z, yaw, on) {
    const y = ctx.isl.height(x, z) + c.spec.cgHeight + 0.05, rb = c.body.rb;
    rb.setEnabled(on); rb.setTranslation({ x, y, z }, true); rb.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); rb.setLinvel({ x: 0, y: 0, z: 0 }, true); rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of c.sim.wheels) { w.omega = 0; w.slip.kappa = w.slip.tanAlpha = 0; } c.sim.gear = 1; if (ctx.snapCar) ctx.snapCar(c); c.view.root.visible = on;
  }
  // a lead's other car standing on a set piece's driven way (m08: her supermini stands on Via Marina's centre line by
  // the mole, on the race's last leg) goes to the nearest marked promenade bay clear of the way; WAY_CLEAR is two car
  // half-widths and a driver's margin either side of the line. No bays (?nodress): the car stays where it is
  const WAY_CLEAR = 4;
  function offWay(route, keep) {
    const bays = (ctx.dressing && ctx.dressing.bays) || [], cars = ctx.cars || [];
    const dWay = (x, z) => { let m = 1e9; for (let i = 1; i < route.length; i++) { const ax = route[i - 1][0], az = route[i - 1][1], bx = route[i][0] - ax, bz = route[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))); m = Math.min(m, Math.hypot(x - ax - bx * t, z - az - bz * t)); } return m; };
    for (const c of cars) {
      if (c === keep || c.police || !c.cur || !c.body.rb.isEnabled() || dWay(c.cur.p.x, c.cur.p.z) > WAY_CLEAR) continue;   // not the police's, not a car switched off (the van)
      let best = null, bd = 1e9;
      for (const b of bays) {
        if (b.kind !== 'car' || dWay(b.x, b.z) < WAY_CLEAR + 2 || cars.some((o) => o !== c && o.cur && Math.hypot(o.cur.p.x - b.x, o.cur.p.z - b.z) < 4)) continue;
        const d = Math.hypot(b.x - c.cur.p.x, b.z - c.cur.p.z); if (d < bd) { bd = d; best = b; }
      }
      if (!best) continue;
      if (L0.car === c) freeLead(L0, 0); if (L1.car === c) freeLead(L1, 1);
      if (ctx.traffic && ctx.traffic.sim && ctx.traffic.sim.clearParking) ctx.traffic.sim.clearParking(best.x, best.z, 3);
      vanPlace(c, best.x, best.z, best.yaw || 0, true);
    }
  }
  const escape = {
    lead: 1, teleports: true, kind: null, goal: null, st: null, SG: null, M: null, RH: null, homes: new Map(), A: null, B: null, rolling: false, route: null, drv: null, vanDir: null, vanAt: null,
    make() {
      if (demoPlan === 'boat' && !story.flag('m03_plan_boat')) story.setFlag('m03_plan_boat');   // (?piecedemo=escape&plan=boat: as if chosen on the quay)
      this.kind = story.flag('m03_plan_boat') && demoPlan !== 'scooter' ? 'boat' : 'scooter';
      if (this.kind === 'boat') { this.st = boatStations(DRESSING); this.goal = this.st.rhib; }
      else { const rack = DRESSING.hire.rack; this.route = scooterRoute(rack[0]); const e = this.route[this.route.length - 1]; this.goal = { x: e[0], z: e[1] }; }
      return createEscape(this.kind, this.goal);
    },
    ready: () => true,
    home(R) { if (R && !this.homes.has(R)) this.homes.set(R, R.name === MELTEMI && melHarbour ? melHarbour : { x: R.sim.x, z: R.sim.z, yaw: R.sim.yaw }); },   // (the Meltemi: off the cold stores, not her mooring out of sight)
    begin(P) {
      this.rolling = false; this.drv = null; this.lenaDown = 0;
      if (this.kind === 'boat') {
        this.SG = rideNamed('San Gennaro'); this.M = rideNamed('Meltemi'); this.RH = rideNamed('coast guard RHIB'); this.home(this.M); this.home(this.RH); this.home(this.SG);
        fadeThen(() => {
          freeLead(L1, 1); freeLead(L0, 0); unpilot(this.M); unpilot(this.RH);
          const s = this.st.start; stream(s.x, s.z);
          if (this.SG) { placeRide(this.SG, s.x, s.z, s.yaw); ctx.mount(L1, { ride: this.SG }); }
          if (this.M) { const h = this.homes.get(this.M); placeRide(this.M, h.x, h.z, h.yaw); }
          if (this.RH) placeRide(this.RH, this.st.rhib.x, this.st.rhib.z, this.st.rhib.yaw);
          stow(L0, true); L0.walker.place(s.x, 2, s.z, 0);
          view(Math.PI / 2 + s.yaw);
        });
      } else {
        const rack = DRESSING.hire.rack, r = this.route, yaw = Math.atan2(-(r[1][1] - r[0][1]), r[1][0] - r[0][0]);
        const pick = (p, not) => { let best = null, bd = 4; for (const R of ctx.rides || []) if (R.kind === 'scooter' && R !== not && !R.retired && (!R.rider || R.rider === L0 || R.rider === L1)) { const d = Math.hypot(R.pos.x - p.x, R.pos.z - p.z); if (d < bd) { bd = d; best = R; } } return best; };
        this.A = this.A && !this.A.retired ? this.A : pick(rack[0], null); this.B = this.B && !this.B.retired ? this.B : pick(rack[1], this.A);
        if (!this.A && ctx.addRide) this.A = ctx.addRide('scooter', rack[0].x, rack[0].z, rack[0].yaw);
        if (!this.B && ctx.addRide) this.B = ctx.addRide('scooter', rack[1].x, rack[1].z, rack[1].yaw);
        // the van waits on the quay by the cold stores, at the kerb of the way, until they are past it
        // (the point of the way nearest the cold stores' door, on the seaward kerb)
        const cs = ctx.places.get('cold_stores'); let k = 0, bd = Infinity, px = 0, pz = 0;
        for (let i = 0; i < r.length - 1; i++) { const ax = r[i][0], az = r[i][1], ex = r[i + 1][0] - ax, ez = r[i + 1][1] - az, t = Math.max(0, Math.min(1, ((cs.x - ax) * ex + (cs.z - az) * ez) / (ex * ex + ez * ez || 1))), qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(cs.x - qx, cs.z - qz); if (d < bd) { bd = d; k = i; px = qx; pz = qz; } }
        const dl = Math.hypot(r[k + 1][0] - r[k][0], r[k + 1][1] - r[k][1]) || 1, dx = (r[k + 1][0] - r[k][0]) / dl, dz = (r[k + 1][1] - r[k][1]) / dl, sd = (cs.x - px) * -dz + (cs.z - pz) * dx > 0 ? 1 : -1;
        const off = Math.max(3.5, Math.min(7, bd - 3));   // on the quay between the way and the door, clear of the lane
        this.vanDir = { x: dx, z: dz }; this.vanAt = { x: px - dz * off * sd, z: pz + dx * off * sd, k, off };
        fadeThen(() => {
          freeLead(L1, 1); freeLead(L0, 0); stream(r[0][0], r[0][1]);
          if (this.A) { placeRide(this.A, r[0][0], r[0][1], yaw); ctx.mount(L1, { ride: this.A }); }
          if (this.B) { placeRide(this.B, r[0][0] - Math.cos(yaw) * 5, r[0][1] + Math.sin(yaw) * 5, yaw); ctx.mount(L0, { ride: this.B }); ctx.pilot(this.B, { chase: L1, gap: pv('esc_gap') }); }
          if (!vanCar && ctx.addCar) { const sp = jimny(); sp.look = { ...sp.look, paint: '#e6e3da', plate: 'VS 311 MB' }; vanCar = ctx.addCar(sp, this.vanAt.x, this.vanAt.z, Math.atan2(-dz, dx)); vanCar.name = VAN; }
          if (vanCar) vanPlace(vanCar, this.vanAt.x, this.vanAt.z, Math.atan2(-dz, dx), true);
          view(Math.PI / 2 + yaw);
        });
      }
    },
    tick(dt, P) {
      if (this.kind === 'boat') {
        const SG = this.SG; if (!SG) return 'ok';
        let hit = L1.ride !== SG;
        if (SG.event) { hit = hit || boatHit(SG.event, SG.eventSpeed); SG.event = 0; }
        if (P.go && !this.rolling && this.M) { ctx.pilot(this.M, { chase: SG, hurry: true }); this.rolling = true; }
        const M = this.M, ch = this.rolling && M && M.rider && !M.rider.pending ? M.pos : null;
        return P.step(dt, SG.pos, ch, hit);
      }
      const A = this.A; if (!A) return 'ok';
      const hit = L1.ride !== A;
      if (hit) this.fell = { who: 'nico', A: A.lastHit || null };
      // Lena's pilot is the rides' (a fall at a hairpin is not the player's crash): she gets up and back on after a moment
      const B = this.B;
      if (B && L0.ride !== B) { this.lenaDown += dt; if (this.lenaDown > 3 && !L0.ride && !L0.car) { ctx.mount(L0, { ride: B }); if (L0.ride === B) ctx.pilot(B, { chase: L1, gap: pv('esc_gap') }); this.lenaDown = 0; } }
      else this.lenaDown = 0;
      const p = A.pos; leadP.x = p.x; leadP.z = p.z;
      // the van pulls out once they are both past it (Lena's scooter is the last), and drives the way after them
      const c = vanCar, last = this.B && L0.ride === this.B ? this.B.pos : p;
      if (c && !this.rolling && P.go && (last.x - this.vanAt.x) * this.vanDir.x + (last.z - this.vanAt.z) * this.vanDir.z > 8) {
        const r = this.route, pts = [[this.vanAt.x, this.vanAt.z]]; for (let i = this.vanAt.k + 1; i < r.length; i++) pts.push(r[i]);
        this.drv = createChaseDriver(routePath(pts, pv('esc_van_v'))); this.rolling = true;
      }
      let ch = null;
      if (c && this.rolling) {
        const q = c.cur.p; vanFwd.set(1, 0, 0).applyQuaternion(c.cur.q); const hl = Math.hypot(vanFwd.x, vanFwd.z) || 1, v = c.body.rb.linvel();
        vanMe.x = q.x; vanMe.z = q.z; vanMe.hx = vanFwd.x / hl; vanMe.hz = vanFwd.z / hl; vanMe.v = Math.hypot(v.x, v.z); vanMe.wheelbase = c.spec.wheelbase; vanMe.maxSteer = c.sim.maxSteer(vanMe.v);
        c.sim.input = this.drv.control(vanMe, vanIn); ch = q;
      }
      return P.step(dt, leadP, ch, hit);
    },
    end(o) {
      if (this.kind === 'boat') {
        unpilot(this.M); if (this.M) { const h = this.homes.get(this.M); placeRide(this.M, h.x, h.z, h.yaw); }
        stow(L0, false);
        if (o === 'ok') {   // stopped by the RHIB: both boats alongside the breakwater, the leads on its cap where Davide waits
          const bw = DRESSING.bw, st = (ctx.places.get('breakwater') || {}).stand || { x: 221, y: 2.5, z: -958 }, ix = -bw.sx, iz = -bw.sz, ux = -iz, uz = ix;
          fadeThen(() => {
            freeLead(L1, 1); stream(st.x, st.z);
            if (this.SG) placeRide(this.SG, st.x + ix * 9, st.z + iz * 9, Math.atan2(-uz, ux));
            if (this.RH) placeRide(this.RH, st.x + ix * 9 + ux * 12, st.z + iz * 9 + uz * 12, Math.atan2(-uz, ux));
            putLead(L0, st.x + ux * 1.5, st.y, st.z + uz * 1.5, Math.atan2(-ux, -uz), 0); L0.prev = L0.walker.feet(); L0.cur = { ...L0.prev };
            putLead(L1, st.x + ux * 3, st.y, st.z + uz * 3, Math.atan2(-ux, -uz), 0);
          });
        } else {
          if (this.RH) { const h = this.homes.get(this.RH); placeRide(this.RH, h.x, h.z, h.yaw); }
          const s = this.st.start; putLead(L0, s.x, ctx.isl.height(s.x, s.z), s.z, 0, 0);
        }
        return;
      }
      if (this.B) unpilot(this.B);
      if (vanCar) { vanCar.sim.input = vanIn; vanIn.throttle = 0; vanIn.brake = 1; vanIn.steer = 0; vanIn.handbrake = 1; if (o !== 'ok') vanPlace(vanCar, this.vanAt.x, this.vanAt.z, Math.atan2(-this.vanDir.z, this.vanDir.x), false); else fadeOff = true; }
    },
    hud(P) {
      const far = Math.round(P.d / 10) * 10;
      if (P.close > 0) objective(this.kind === 'boat' ? "'O Russo is alongside!" : 'The van is on your tail!', time(pv('esc_catch_t') - P.close));
      else if (!P.go || !this.rolling) objective(this.kind === 'boat' ? "Out past the breakwater head: 'o Russo is casting off" : 'Via Marina east and up the Salita: the van is on the quay', far + ' m');
      else objective(this.kind === 'boat' ? `'O Russo's boat, ${Math.round(P.gap)} m behind` : `Bebè's van, ${Math.round(P.gap)} m behind`, far + ' m');
      waypoint(this.goal);
    },
  };
  let fadeOff = false;   // the van, after an escape that got away: parked out of sight at the next fade

  // ================= m04 tail_tonino: Tonino on foot through the feast =================
  const TBAND = (() => { const F = pv('tt_lost') * 1.1, n = Math.round(pv('tt_near') / F * 10), f = Math.round(pv('tt_far') / F * 10);
    return Array.from({ length: 11 }, (_, k) => 'close ' + Array.from({ length: 11 }, (_, i) => (i === k ? '●' : i < n || i > f ? '·' : '━')).join('') + ' far'); })();
  let troute2 = null;
  const tailT = {
    lead: 1, teleports: true, cutting: false,
    make() { troute2 = toninoRoute((ctx.places.get('corricella_wall') || {}).stand); return createTailFoot(troute2); },
    ready: () => true,
    reset(P) { const c = P.checkpoint, T = P.tonino; freeLead(L1, 1); stream(c.x, c.z); putLead(L1, c.x, ctx.isl.height(c.x, c.z), c.z, c.yaw, 0); ctx.cast.place('tonino', T.x, T.z, T.yaw, 'walk'); view(c.yaw); },
    begin(P) { ctx.cast.ready('tonino'); occl(); if (ctx.crowd && ctx.crowd.festival) ctx.crowd.festival(pv('feast_crowd_k')); fadeThen(() => this.reset(P)); },
    tick(dt, P) {
      if (P.cut) { fadeThen(() => { P.takeCut(); this.reset(P); }); return null; }
      const o = P.step(dt, L1.cur, clearFn), T = P.tonino;
      ctx.cast.place('tonino', T.x, T.z, T.yaw, T.moving ? 'walk' : 'idle');
      return o;
    },
    end() { ctx.cast.release('tonino'); if (ctx.crowd && ctx.crowd.festival) ctx.crowd.festival(1); },
    hud(P) {
      const k = Math.max(0, Math.min(10, Math.round(P.gap / (pv('tt_lost') * 1.1) * 10)));
      if (P.phase === 'look') objective('He has turned round: stay out of his sight', TBAND[k]);
      else if (P.cue) objective('He is slowing at the corner: get out of sight', TBAND[k]);
      else if (P.far > 0) objective('Too far: you will lose him', time(pv('tt_lost_t') - P.far));
      else objective(P.gap < pv('tt_near') ? 'Too close: drop back' : 'Follow Tonino through the feast, 15-40 m behind', TBAND[k]);
      waypoint(P.tonino);
    },
  };

  // ================= m04 record: the meeting behind the abbey, recorded from behind the parapet =================
  const record = {
    lead: 0, teleports: true, plan: null, glance: false, start: null,
    make() {
      const wall = (ctx.places.get('corricella_wall') || {}).stand; this.plan = meetingPlan(wall);
      const r = toninoRoute(wall).path; this.start = { x: r.x[r.n - 2], z: r.z[r.n - 2], yaw: Math.atan2(wall.x - r.x[r.n - 2], wall.z - r.z[r.n - 2]) };
      return createRecord(this.plan, meetingTalk());
    },
    ready: () => true,
    place(P) { for (const s of this.plan.speakers) ctx.cast.place(s.id, s.x, s.z, s.id === 'tonino' && P.watcher.on ? P.watcher.yaw : s.yaw, 'idle'); this.glance = P.watcher.on; },
    begin(P) {
      for (const s of this.plan.speakers) ctx.cast.ready(s.id); occl();
      fadeThen(() => { freeLead(L0, 0); const c = this.start; stream(c.x, c.z); putLead(L0, c.x, ctx.isl.height(c.x, c.z), c.z, c.yaw, 0); this.place(P); view(c.yaw); });
    },
    tick(dt, P) {
      const o = P.step(dt, L0.cur, ctx.down('KeyE') || demoE, clearFn);
      if (P.watcher.on !== this.glance) this.place(P);
      return o;
    },
    end() { for (const s of this.plan.speakers) ctx.cast.release(s.id); },
    hud(P) {
      const T = P.t - pv('rec_wait');
      if (P.phase === 'wait') objective('They are coming to the parapet: get within earshot, out of sight', time(-T));
      else if (P.glance) objective('Tonino is looking round', P.seen ? 'seen' : '● REC');
      else if (P.cue) objective(`Tonino is about to look round over his ${P.side > 0 ? 'right' : 'left'} shoulder`, P.rec ? '● REC' : '');
      else if (P.rec) objective(P.started > pv('rec_late') ? 'Recording (the start is missed)' : 'Recording: keep E held', `● REC ${time(P.talkS - T)}`);
      else objective(!P.ear ? 'Closer: within earshot' : P.started >= 0 ? 'Recording broken off: hold E' : 'Hold E: record them', time(P.talkS - T));
      waypoint(this.plan.centre);
    },
  };

  // ================= m04_feast: the Archangel on his litter on the abbey steps (dress only) =================
  function buildStatue(chair) {   // one merged mesh: the litter on its poles, the statue, four bearers in white with red sashes (chair: m12's, with Assunta's chair behind)
    const L = pv('float_len'), W = pv('float_w'), H = pv('statue_h'), sh = pv('shoulder_h'), parts = [], add = (g, hex, x, y, z) => addPart(parts, g, hex, x, y, z);
    for (const sd of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.08, L + 2.1), 0x5b3e25, sd * (W / 2 - 0.15), sh, 0);
    add(new THREE.BoxGeometry(W, 0.12, L * 0.8), 0xb08a3c, 0, sh + 0.1, 0);                                 // the gilt base
    add(new THREE.BoxGeometry(W + 0.04, 0.3, L * 0.8 + 0.04), 0x8e1f24, 0, sh - 0.08, 0);                   // its red cloth
    add(new THREE.BoxGeometry(0.55, 0.3, 0.55), 0xc9a44a, 0, sh + 0.31, 0);                                 // the pedestal
    const b0 = sh + 0.46;
    add(new THREE.CylinderGeometry(0.17, 0.33, H * 0.62, 10), 0xe8e2d4, 0, b0 + H * 0.31, 0);             // the robe
    add(new THREE.CylinderGeometry(0.15, 0.17, H * 0.2, 10), 0xc23b2e, 0, b0 + H * 0.72, 0);              // the red mantle at the chest
    add(new THREE.SphereGeometry(0.11, 10, 8), 0xe2b48f, 0, b0 + H * 0.9, 0);                              // the head
    const halo = new THREE.TorusGeometry(0.17, 0.018, 6, 20); add(halo, 0xe3c15a, 0, b0 + H * 0.94, -0.08);
    for (const sd of [-1, 1]) { const wg = new THREE.BoxGeometry(0.06, H * 0.55, 0.42); wg.rotateZ(sd * 0.22); wg.rotateY(sd * 0.5); add(wg, 0xf2eee4, sd * 0.24, b0 + H * 0.66, -0.2); }   // the wings
    const arm = new THREE.BoxGeometry(0.07, 0.45, 0.07); arm.rotateZ(-0.5); add(arm, 0xe8e2d4, 0.25, b0 + H * 0.86, 0.04);        // a raised hand
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 5), 0xc9a44a, 0.36, b0 + H * 0.92, 0.04);           // the staff of the banner
    add(new THREE.BoxGeometry(0.02, 0.24, 0.3), 0xf2eee4, 0.36, b0 + H * 1.12, 0.2);                       // the banner
    const lw = W / 2 - 0.15, ll = L / 2 + 0.45;
    for (const [sd, en] of SLOTS) {   // the bearers, shoulders under the poles
      const x = sd * lw, z = en * ll;
      add(new THREE.CylinderGeometry(0.17, 0.24, sh - 0.12, 8), 0xf3f1ea, x, (sh - 0.12) / 2, z);        // the white tunic
      add(new THREE.BoxGeometry(0.36, 0.08, 0.26), 0xa3262b, x, sh * 0.62, z);                            // the sash
      add(new THREE.SphereGeometry(0.11, 9, 7), 0xc99a78, x, sh + 0.16, z);                               // the head beside the pole
    }
    if (chair) {   // Assunta's chair behind the litter on two poles, her grandsons fore and aft between them (procLayout)
      const P = procLayout(), zc = -P.chair;
      for (const sd of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.06, P.chairB - P.chairF + 0.5), 0x5b3e25, sd * 0.36, 0.8, zc);
      add(new THREE.BoxGeometry(0.54, 0.07, 0.5), 0x7a5232, 0, 0.44, zc);                  // the seat
      add(new THREE.BoxGeometry(0.5, 0.3, 0.46), 0x5e3f26, 0, 0.26, zc);                   // the box under it
      add(new THREE.BoxGeometry(0.54, 0.66, 0.06), 0x7a5232, 0, 0.8, zc - 0.25);           // the back
      for (const sd of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.22, 0.46), 0x7a5232, sd * 0.29, 0.58, zc);   // the arms, the poles through them
      for (const z of [-P.chairF, -P.chairB]) {   // the grandsons: dark trousers, white shirts
        add(new THREE.CylinderGeometry(0.15, 0.17, 0.85, 8), 0x2d3340, 0, 0.43, z);
        add(new THREE.CylinderGeometry(0.18, 0.16, 0.62, 8), 0xf1efe8, 0, 1.16, z);
        add(new THREE.SphereGeometry(0.11, 9, 7), 0xc99a78, 0, 1.58, z);
      }
    }
    return mergedMesh(parts);
  }
  const statueMesh = buildStatue();
  const procMesh = buildStatue(true);   // (m12's procession: the same cost as the feast's statue, never both in the scene)
  procMesh.position.set(0, -1000, 0); scene.add(procMesh);
  statueMesh.position.set(0, -1000, 0); scene.add(statueMesh);   // compiled with everything else at start
  function placeStatue() {
    const pl = ctx.places.get('abbey'); if (!pl) return false;
    // (the stand faces the church: the steps and the square lie behind it; the Archangel looks out over the square, to
    // one side of the door so the scene's cast keep their spot)
    const st = pl.stand, fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), x = st.x + fx * 1.5 + fz * 2.8, z = st.z + fz * 1.5 - fx * 2.8;
    statueMesh.position.set(x, ctx.isl.height(x, z), z); statueMesh.rotation.set(0, st.yaw + Math.PI, 0); return true;
  }
  let statueOn = false;
  function statueStep() {   // on the steps while the feast scene plays (and for ?piecedemo=statue)
    const want = demoStatue || (ctx.dialogue && ctx.dialogue.active() === 'm04_feast');
    if (want === statueOn) return; statueOn = want;
    if (want && placeStatue()) { if (!statueMesh.parent) scene.add(statueMesh); } else if (statueMesh.parent) scene.remove(statueMesh);
  }

  // ================= m05 lane_fight: Nico against Bebè in the lane under the laundry =================
  // Bebè waits in the lane (the cast) until he squares up: then a fighter of the fight system in his avatar, handed to
  // ctx.fight.start; the fight's bystanders, witnesses and police report are the fight system's. Bebè down: won; Nico down
  // or nobody down within fight_time: lost. A fight the bystanders broke up with nobody down starts again.
  const APRON = 'teal';                        // Titina's tabards and headscarves (the colour the witnesses give)
  const DOWN_HOLD = 1.2;                       // s a man lies down before the piece calls it (presentation)
  let outfits0 = null;
  function aprons(on) {   // the leads in Titina's aprons (m05), or back in their own clothes
    const Pc = ctx.police; if (!Pc || !Pc.setOutfit) return;
    if (!outfits0) { const o = (Pc.brain && Pc.brain.save ? Pc.brain.save().outfits : null) || {}; outfits0 = { Lena: o.Lena && o.Lena !== APRON ? o.Lena : 'brown', Nico: o.Nico && o.Nico !== APRON ? o.Nico : 'blue' }; }   // (a save made in the aprons keeps their colour: the police model's own clothes then)
    for (const who of ['Lena', 'Nico']) Pc.setOutfit(who, on ? APRON : outfits0[who]);
  }
  // the fight with a cast member, shared by m05's lane and m09's breakwater: place(h) stands Nico, Bebè (h.at) and Lena
  // at the piece's spots; opts goes to ctx.fight.start (the breakwater: no bystanders out there); aftermath(h, P, dt): what
  // follows the rule's 'lost' while the rule holds the outcome back (m09: the climb out of the harbour); done(o): after
  // fill: a colour the fighters take as an emissive fill after dark (the breakwater has no lamps: the launch's lights)
  function fightWith({ make, ready, place, aprons: apr = false, opts = null, aftermath = null, done = null, fill = null }) {
    let fillT = 0; const lit = (k) => { if (!fill) return; lightLook(L0.look, k, fill); lightLook(L1.look, k, fill); if (h.C) lightLook(h.C.look, k, fill); };
    const h = {
      lead: 1, teleports: true, C: null, spawning: false, started: false, settle: 0, bk: 0, nk: 0, k0: 0, sampleT: 0, againT: 0, downT: 0, after: false, at: { x: 0, z: 0, yaw: 0 },
      make, ready,
      begin(P) {
        fillT = 0; this.C = null; this.spawning = false; this.started = false; this.bk = 0; this.nk = 0; this.againT = 0; this.downT = 0; this.settle = 99; this.after = false;
        ctx.cast.ready('bebe'); if (apr) aprons(true);
        fadeThen(() => { freeLead(L1, 1); freeLead(L0, 0); place(this); view(L1.walker.state.yaw); this.settle = 6; });
      },
      tick(dt, P) {
        if (this.settle > 0) { this.settle--; return null; }
        if (fill && (fillT -= dt) <= 0) { fillT = 0.5; lit(Math.round((0.03 + 0.25 * (ctx.env ? ctx.env.night : 0)) * 50) / 50); }
        if (aftermath && P.phase === 'soak') return aftermath(this, P, dt);
        const F = ctx.fight; if (!F || !F.spawn || !F.start) return 'won';   // (?nofight: the stub's first outcome)
        if (!this.C) {
          if (!this.spawning) { this.spawning = true; const a = this.at;
            F.spawn(CAST_AV.bebe[0], a.x, a.z, a.yaw).then((C) => { this.spawning = false; if (runner.piece !== P) { F.release(C); return; } this.C = C; ctx.cast.hide('bebe'); if (F.start(C, { ...opts, fighter: fighterSpec('bebe') })) { this.started = true; this.k0 = F.stats().knockdowns; } }); }
          return null;
        }
        const C = this.C, f = C.f;
        if (f && f.knockdowns > this.bk) this.bk = f.knockdowns;
        if ((this.sampleT -= dt) <= 0) { this.sampleT = 0.25; this.nk = F.stats().knockdowns - this.k0 - this.bk; }   // Nico's: the fight's count less Bebè's (stats() makes an object: a few times a second)
        // a fight broken up with nobody down: Bebè squares up again
        if (!F.active() && !this.bk && this.nk <= 0) { if ((this.againT += dt) > 1.5 && F.start(C, opts)) { this.againT = 0; this.k0 = F.stats().knockdowns; } } else this.againT = 0;
        const down = this.bk > 0 || this.nk > 0; this.downT = down ? this.downT + dt : 0;
        return P.step(dt, this.bk > 0 && this.downT >= DOWN_HOLD, this.nk > 0 && this.downT >= DOWN_HOLD);
      },
      end(o) { lit(0); if (this.C && ctx.fight) ctx.fight.release(this.C); this.C = null; if (done) done(o, this); else ctx.cast.release('bebe'); },
      hud(P) {
        if (P.phase === 'soak') objective('Thrown in the harbour: climbing out by the steps', '');
        else if (!this.C) objective('Bebè squares up', ''); else objective(this.bk ? 'Bebè is down' : this.nk > 0 ? 'You are down' : 'Fight Bebè: J and K punch, Q blocks, Space dodges', time(pv('fight_time') - P.t));
        waypoint(null);
      },
    };
    return h;
  }
  const fightM5 = fightWith({
    make: () => createLaneFight(), ready: () => onFoot(L1) && near(L1, 'lets'), aprons: true,
    place(h) {
      const s = ctx.places.get('lets').stand, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw); stream(s.x, s.z);
      putLead(L1, s.x, s.y, s.z, s.yaw, 0);
      // Bebè 2.4 m off along the lane or out of the door, wherever the line from Nico is clear of the houses
      let bx = s.x + fx * 2.4, bz = s.z + fz * 2.4;
      for (const [ax, az] of [[fz, -fx], [-fz, fx], [fx, fz]]) { const x = s.x + ax * 2.4, z = s.z + az * 2.4; if (clearFn(s.x, s.z, x + ax * 0.6, z + az * 0.6)) { bx = x; bz = z; break; } }
      h.at.x = bx; h.at.z = bz; h.at.yaw = Math.atan2(s.x - bx, s.z - bz);
      L1.walker.state.yaw = Math.atan2(bx - s.x, bz - s.z); ctx.cast.place('bebe', bx, bz, h.at.yaw, 'idle');
      const ex = (bz - s.z) / 2.4, ez = -(bx - s.x) / 2.4, sd = clearFn(s.x, s.z, s.x + ex * 2.6, s.z + ez * 2.6) ? 1 : -1, lx = s.x + sd * ex * 2.0, lz = s.z + sd * ez * 2.0;
      putLead(L0, lx, ctx.isl.height(lx, lz), lz, Math.atan2(bx - lx, bz - lz), 0);   // Lena to one side, watching
    },
  });

  // ================= m09: the Sagra night =================
  // On mission 9's day the dressing's Sagra things are up (ctx.dressing.event: the stage, chairs, bulbs, barriers and
  // Valli's launch, in the dressing's batches) and through the evening the crowd is at its festival factor
  let sagraDay = false, sagraFest = false;
  function sagraStep() {
    const S = story.state, id = S && S.m ? S.m.id : null, day = sagraOn(id) && !q.has('nosagra');
    if (day !== sagraDay) { sagraDay = day; if (ctx.dressing && ctx.dressing.event) ctx.dressing.event('m09', day); }
    const fest = day && sagraEvening(id, ctx.clock);
    if (fest !== sagraFest) { sagraFest = fest; if (ctx.crowd && ctx.crowd.festival) ctx.crowd.festival(fest ? sagraCrowdK() : 1); }
  }
  // the breakwater's frame (js/sim/world/dressing.js D.bw): a point at a along it, c across (+c toward the crown wall and the sea)
  const BW = DRESSING.bw, bwL = Math.hypot(BW.pts[1][0] - BW.pts[0][0], BW.pts[1][1] - BW.pts[0][1]), bwU = [(BW.pts[1][0] - BW.pts[0][0]) / bwL, (BW.pts[1][1] - BW.pts[0][1]) / bwL];
  const bwAt = (a, c) => ({ x: BW.pts[0][0] + bwU[0] * a + BW.sx * c, z: BW.pts[0][1] + bwU[1] * a + BW.sz * c });
  const bwA = (x, z) => (x - BW.pts[0][0]) * bwU[0] + (z - BW.pts[0][1]) * bwU[1];
  const faceHead = Math.atan2(bwU[0], bwU[1]);   // a person facing along the breakwater toward its head
  // ---- m09 breakwater_fight: Bebè on the cap between Nico (from the root) and the launch; won: he sits down against the
  // crown wall; lost: a fade, Nico at the foot of the quay steps, walked up them (bw_soak, no control), then 'lost' ----
  let bebeSat = false;
  const fightM9 = fightWith({
    make: () => createBreakwaterFight(), ready: () => onFoot(L1) && near(L1, 'breakwater'), opts: { bystanders: 0 }, fill: [1.0, 0.85, 0.62],
    place(h) {
      const V = ctx.places.get('valli_launch'), aL = V && V.boat ? bwA(V.boat.x, V.boat.z) - V.boat.L / 2 : bwA(ctx.places.get('breakwater').x, ctx.places.get('breakwater').z) + 8;
      const b = bwAt(aL - 3, 0.2), n = bwAt(aL - 5.4, 0.2), l = bwAt(aL - 8.5, -0.8), y = BW.capY; stream(n.x, n.z);
      putLead(L1, n.x, y, n.z, faceHead, 0); h.at.x = b.x; h.at.z = b.z; h.at.yaw = faceHead + Math.PI;
      ctx.cast.place('bebe', b.x, b.z, h.at.yaw, 'idle'); putLead(L0, l.x, y, l.z, faceHead, 0);
    },
    aftermath(h, P, dt) {
      const st = ctx.places.get('bw_steps'); if (!st || !st.bottom) return P.step(dt, false, false);
      if (!h.after) {   // the moment he went in: a fade, then the foot of the steps (Bebè where he stood)
        h.after = true; if (h.C && ctx.fight) ctx.fight.release(h.C); h.C = null; ctx.cast.place('bebe', h.at.x, h.at.z, h.at.yaw, 'idle');
        fadeThen(() => { const B0 = st.bottom; stream(B0.x, B0.z); putLead(L1, B0.x, B0.y + 0.02, B0.z, faceHead, 0); view(faceHead); });
        return null;
      }
      const k = Math.min(1, P.soak / pv('bw_soak')), B0 = st.bottom, T = st.stand, x = B0.x + (T.x - B0.x) * k, z = B0.z + (T.z - B0.z) * k, y = B0.y + (T.y - B0.y) * Math.min(1, k * 1.15);
      putLead(L1, x, y + 0.02, z, faceHead, 1.1);
      return P.step(dt, false, false);
    },
    done(o, h) {
      if (o === 'won') { const c = bwAt(bwA(h.at.x, h.at.z), BW.capW / 2 - 0.45); ctx.cast.place('bebe', c.x, c.z, Math.atan2(-BW.sx, -BW.sz), 'crouch'); bebeSat = true; }
      else ctx.cast.release('bebe');
    },
  });

  // ---- scenes whose cast this module stands in their places (rooms, the launch's cockpit, backstage, the stage) while
  // the scene is pending or playing; the cast's own slots round a place's stand do not know rooms, boats or stages ----
  const tmpK = { x: 0, z: 0 };
  function stageLocal(lx, lz) { const S = ctx.places.get('sagra_stage'); if (!S || !S.stage) return null; const g = S.stage, c = Math.cos(g.yaw), s = Math.sin(g.yaw); return { x: g.x + lx * c + lz * s, z: g.z - lx * s + lz * c, yaw: g.yaw }; }
  function launchLocal(la, lc) { const V = ctx.places.get('valli_launch'); if (!V || !V.boat) return null; const a = bwA(V.boat.x, V.boat.z), cc = (V.boat.x - BW.pts[0][0]) * BW.sx + (V.boat.z - BW.pts[0][1]) * BW.sz; return bwAt(a + la, cc + lc); }
  const castAt = (id, p, yaw, pose = 'idle') => { if (!p) return; ctx.cast.ready(id); ctx.cast.place(id, p.x, p.z, yaw, pose); };
  const STAGED = {
    m09_marisa: { ids: ['marisa', 'giulia'], on() { const S = ctx.places.get('sagra_stage'); if (!S) return; const g = S.stage, zb = -g.d / 2 - pv('pl_backstage') / 2;
      castAt('marisa', stageLocal(-g.w / 2 + 2.2, zb), g.yaw + Math.PI / 2); castAt('giulia', stageLocal(-g.w / 2 + 1.1, zb - 0.1), g.yaw - Math.PI / 2); } },
    m09_parade: { ids: ['giulia', 'marisa'], on() { parade(true); const S = ctx.places.get('sagra_stage'); if (S) castAt('marisa', stageLocal(-0.7, S.stage.d / 2 + 1.0), S.stage.yaw + Math.PI); }, off() { parade(false); } },
    m09_launch: { ids: ['valli', 'aldo', 'tonino'], lamp: [1.0, 0.85, 0.62], on() { const L = pv('pl_launch_l'), fs = Math.atan2(-BW.sx, -BW.sz);   // round the cockpit's table on its cap side, within talking reach of the barriers
      castAt('valli', launchLocal(-0.25 * L - 0.75, 0.3), faceHead); castAt('aldo', launchLocal(-0.25 * L, 0.6), fs); castAt('tonino', launchLocal(-0.25 * L + 0.75, 0.3), faceHead + Math.PI); } },
    m09_marisa_kiss: { ids: ['marisa'], on() { const B = ctx.places.get('marisa_back'); if (B) castAt('marisa', B.stand, B.stand.yaw); } },
    m10_offer_nico: { ids: ['tonino'], on() { const T = ctx.places.get('tano_terrace'); if (!T) return; let best = null, bd = 3;   // at a terrace table
      for (const it of DRESSING.items) if (it.t === 'chair' && Math.abs(it.y - T.stand.y) < 0.05) { const d = Math.hypot(it.x - T.stand.x, it.z - T.stand.z); if (d < bd) { bd = d; best = it; } }
      if (best) castAt('tonino', best, best.yaw, 'sit_idle'); else castAt('tonino', T.stand, T.stand.yaw); } },
    m10_offer_lena: { ids: ['teresa', 'tonino'], room: 'teresa_kitchen', on() { const R = ctx.places.room('teresa_kitchen'); if (!R) return; const st = R.kit.find((k) => k.k === 'stove'), ch = R.kit.find((k) => k.k === 'chair');
      ctx.places.toWorld(R, st.x, st.z + 0.6, tmpK); castAt('teresa', tmpK, R.yaw); ctx.places.toWorld(R, ch.x, ch.z, tmpK); castAt('tonino', tmpK, R.yaw + ch.yaw, 'sit_idle');
      indoor('teresa', R.id); indoor('tonino', R.id); } },
    // m11: Valli on the passenger shelter's bench; Tonino on a crate in Cella 3 and Bebè by the heater with the can; the
    // cliffs' scene, after which the leads go back to the old jetty
    m11_valli: { ids: ['valli'], on() { const sh = DRESSING.items.find((i) => i.t === 'shelter'); if (!sh) return; let best = null, bd = 5;
      for (const s of DRESSING.seats) { const d = Math.hypot(s.x - sh.x, s.z - sh.z); if (s.kind === 'bench' && d < bd) { bd = d; best = s; } } if (best) castAt('valli', best, best.yaw, 'sit_idle'); } },
    m11_coldstore: { ids: ['tonino', 'bebe'], room: 'cella3', on() { const R = ctx.places.room('cella3'); if (!R) return; const pl = firePlan(R);
      ctx.places.toWorld(R, pl.tonino.x, pl.tonino.z, tmpK); castAt('tonino', tmpK, R.yaw + pl.tonino.yaw, 'sit_idle'); ctx.places.toWorld(R, pl.bebe.x, pl.bebe.z, tmpK); castAt('bebe', tmpK, R.yaw + pl.bebe.yaw);
      indoor('tonino', R.id); indoor('bebe', R.id); } },
    m11_cliffs: { ids: [], on() {}, off() { cliffsBack = true; } },
    // m12: the procession at the top of the abbey square (the litter, the chair, the priest, Teresa and Assunta); Tonino at
    // a table outside Tano's (expose) or at the terrace's table with Bebè behind him (take over)
    m12_procession: { ids: ['priest', 'teresa', 'assunta'], on() { if (!route) route = carryRoute(); if (!procMesh.parent) scene.add(procMesh); procPlace(0, false); }, off() { if (H !== proc && procMesh.parent) scene.remove(procMesh); } },
    m12_expose: { ids: ['tonino'], on() { const T = ctx.places.get('tano_bar'), up = ctx.places.get('tano_terrace'); if (!T) return; let best = null, bd = 14;
      for (const s of DRESSING.seats) { const d = Math.hypot(s.x - T.stand.x, s.z - T.stand.z); if (s.kind === 'cafe' && d < bd && !(up && Math.abs(s.y - up.stand.y) < 0.3)) { bd = d; best = s; } }
      if (best) castAt('tonino', best, best.yaw, 'sit_idle'); } },
    m12_epilogue: { ids: ['vendor'], on() { const F = ctx.places.get('fishmonger'); if (F) castAt('vendor', F.stand, F.stand.yaw); } },   // Christmas Eve at the quay's fish stall
    m12_takeover: { ids: ['tonino', 'bebe'], on() { const c = terraceChair(); if (!c) return; castAt('tonino', c, c.yaw, c.t === 'chair' ? 'sit_idle' : 'idle');
      castAt('bebe', { x: c.x - Math.sin(c.yaw) * 1.3, z: c.z - Math.cos(c.yaw) * 1.3 }, c.yaw); } },
  };
  function terraceChair() { const T = ctx.places.get('tano_terrace'); if (!T) return null; let best = null, bd = 3;
    for (const it of DRESSING.items) if (it.t === 'chair' && Math.abs(it.y - T.stand.y) < 0.05) { const d = Math.hypot(it.x - T.stand.x, it.z - T.stand.z); if (d < bd) { bd = d; best = it; } }
    return best || T.stand; }
  let stagedId = null, stageT = 0;
  function stagingStep(dt) {
    if ((stageT -= dt) > 0) return; stageT = 0.5;
    const playing = ctx.dialogue && ctx.dialogue.active ? ctx.dialogue.active() : null; let want = playing && STAGED[playing] ? playing : null;
    if (!want) for (const p of story.pending()) { const b = p.beat; if (b.scene && STAGED[b.scene]) { want = b.scene; break; } }
    if (want !== stagedId) {
      const was = stagedId && STAGED[stagedId]; stagedId = want;
      if (was) { if (was.off) was.off(); for (const id of was.ids) { if (was.room || was.lamp) indoor(id, null); ctx.cast.release(id); } }
      if (want) STAGED[want].on();
    }
    if (bebeSat && !(sagraDay && story.pending().some((p) => p.beat.scene === 'm09_launch'))) { bebeSat = false; ctx.cast.release('bebe'); }
    if (paradeOn) paradeLight();
    const st = stagedId && STAGED[stagedId];   // the cockpit's lamp on the signing's cast after dark
    if (st && st.lamp) { const k = Math.round((0.03 + 0.3 * (ctx.env ? ctx.env.night : 0)) * 50) / 50; for (const id of st.ids) lightLook(ctx.cast.look ? ctx.cast.look(id) : null, k, st.lamp); }
  }

  // ---- m09_parade: the ten finalists in a row on the stage: Giulia (the cast) seventh from the left as the square sees
  // them (by Nico in front), four islanders of the fight system's own characters (skinned) beside her, the five at the
  // ends one merged mesh of girls in silk (a draw and its shadow, in the scene only during the parade). The stage
  // lights are an emissive fill (no lights added) ----
  const PARADE_AV = ['f17', 'f01', 'f02', 'f04'], GIULIA_AT = 6, SKINNED_AT = [3, 4, 5, 7], BATCHED_AT = [0, 1, 2, 8, 9];
  const finMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), finFill = { value: 0 };   // the stage lights' fill: a glow of each part's own colour
  finMat.onBeforeCompile = (sh) => { sh.uniforms.uFill = finFill; sh.fragmentShader = 'uniform float uFill;' + String.fromCharCode(10) + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + String.fromCharCode(10) + '  totalEmissiveRadiance += vColor.rgb * uFill;'); };
  finMat.customProgramCacheKey = () => 'sagra-finalists';
  function buildFinalists() {   // five girls in silk and gold thread in the old cut, along local x at the batched spots
    const parts = [], g = pv('parade_gap'), add = (geo, hex, x, y, z) => addPart(parts, geo, hex, x, y, z), SILK = [0xa05cc0, 0xe8b830, 0xc0392b, 0x2f7fc0, 0xe9dcc0], SKIN = [0xe2b48f, 0xc99a78, 0xd9a882, 0xe8c09a, 0xb98a68], HAIR = [0x2a1d16, 0x4a2f1e, 0x1c1410, 0x6b4a2e, 0x2a1d16];
    BATCHED_AT.forEach((i, k) => { const x = (i - 4.5) * g, c = SILK[k];
      add(new THREE.CylinderGeometry(0.15, 0.31, 0.98, 12), c, x, 0.49, 0); add(new THREE.CylinderGeometry(0.315, 0.315, 0.05, 12), 0xd4a537, x, 0.04, 0);   // the skirt, its gold hem
      add(new THREE.CylinderGeometry(0.13, 0.15, 0.42, 10), c, x, 1.18, 0); add(new THREE.CylinderGeometry(0.152, 0.152, 0.06, 10), 0xd4a537, x, 0.99, 0);   // the bodice, the gold band
      for (const sd of [-1, 1]) { const arm = new THREE.CylinderGeometry(0.045, 0.04, 0.56, 6); arm.rotateZ(sd * 0.12); add(arm, c, x + sd * 0.19, 1.08, 0); add(new THREE.SphereGeometry(0.045, 6, 5), SKIN[k], x + sd * 0.22, 0.78, 0.01); }
      add(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 6), SKIN[k], x, 1.44, 0); add(new THREE.SphereGeometry(0.105, 12, 10), SKIN[k], x, 1.56, 0.005);
      const hair = new THREE.SphereGeometry(0.112, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6); add(hair, HAIR[k], x, 1.575, -0.012); add(new THREE.SphereGeometry(0.06, 8, 6), HAIR[k], x, 1.6, -0.11); });
    const m = new THREE.Mesh(mergeGeometries(parts), finMat); m.castShadow = true; m.receiveShadow = true; m.layers.set(1); return m;
  }
  const finMesh = buildFinalists(); finMesh.position.set(0, -1000, 0); scene.add(finMesh);   // compiled with everything else at start
  let paradeOn = false; const paradeOwn = [];
  function parade(on) {
    if (on === paradeOn) return; paradeOn = on; const F = ctx.fight;
    if (on) {
      const S = ctx.places.get('sagra_stage'); if (!S || !S.stage) return; const row = paradeRow(S.stage), y = S.stage.y;
      castAt('giulia', row[GIULIA_AT], row[GIULIA_AT].yaw);
      const p0 = row[0], p9 = row[9]; finMesh.position.set((p0.x + p9.x) / 2, y, (p0.z + p9.z) / 2); finMesh.rotation.set(0, S.stage.yaw, 0); scene.add(finMesh);
      // (an own character the fight system spawned walks off ('leave') unless it has something to do; a mode it does not
      // know keeps it where it was put, idle: ctx.fight publishes no call for that yet)
      if (F && F.spawn) SKINNED_AT.forEach((i, k) => F.spawn(PARADE_AV[k], row[i].x, row[i].z, row[i].yaw, { still: true }).then((C) => { if (!paradeOn) { F.release(C); return; } paradeOwn.push(C); }));
    } else {
      if (finMesh.parent) scene.remove(finMesh); indoor('giulia', null);
      for (const C of paradeOwn) { lightLook(C.look, 0, null); if (F) F.release(C); } paradeOwn.length = 0;
    }
  }
  const STAGE_LIGHT = [1.0, 0.86, 0.66];
  function paradeLight() {   // the stage lights' fill on the finalists after dark (twice a second)
    const n = ctx.env ? ctx.env.night : 0, k = Math.round((0.05 + 0.35 * n) * 50) / 50;
    finFill.value = 0.9 * k;
    for (const C of paradeOwn) lightLook(C.look, k, STAGE_LIGHT);
    const gl = ctx.cast.look ? ctx.cast.look('giulia') : null; if (gl) lightLook(gl, k, STAGE_LIGHT);
  }

  // ================= m05 search: Lena loses the search the fight's call started =================
  // The police model follows the played lead: the search for Nico is dropped when the game cuts to Lena, so the piece
  // reports the lane (an assault, a witness who calls) unless one is already out for her. E held at the marked bin drops
  // the aprons (ctx.police.setOutfit: the description's colour no longer matches); Teresa's door with no unit in sight:
  // escaped; an arrest by the police model: arrested (custody and the fine are the police system's).
  const search = {
    lead: 0, teleports: true, plan: null, settle: 0, arrest0: null, inSight: false, marked: false,
    make() { this.plan = searchPlan(ctx.places.get('lets'), ctx.places.get('teresa_house')); return createSearch(this.plan); },
    ready: () => onFoot(L0),
    begin(P) {
      this.settle = 99; this.marked = false; aprons(true);
      const B = ctx.police && ctx.police.brain; this.arrest0 = B ? B.lastArrest : null;
      fadeThen(() => {
        freeLead(L0, 0); const s = P.checkpoint, T = this.plan.bin || this.plan.home, yaw = Math.atan2(T.x - s.x, T.z - s.z); stream(s.x, s.z);
        putLead(L0, s.x, s.y, s.z, yaw, 0); view(yaw); this.settle = 8;   // facing up the lane toward the bin
      });
    },
    report() {   // a witness of the lane calls, unless the police are already out for her
      const Pc = ctx.police, B = Pc && Pc.brain; if (!Pc || !Pc.crime || !B) return;
      let out = B.played === 'Lena' && (B.search.on || B.chase.on);
      for (const c of B.crimes) if (c.who === 'Lena' && c.reported && !c.received && c.kind === 'assault') out = true;
      if (!out) Pc.crime({ kind: 'assault', x: this.plan.crime.x, z: this.plan.crime.z, severity: pv('search_sev'), report: true });
    },
    tick(dt, P) {
      if (this.settle > 0) { if (--this.settle === 0) this.report(); return null; }
      const B = ctx.police && ctx.police.brain, L = L0.cur; let seen = false;
      if (B) { seen = !!B.eyesOn; const r = pv('sight_range');
        for (let i = 0; i < B.units.length && !seen; i++) { const u = B.units[i]; if (!u.onDuty || u.mode === 'off' || u.kind === 'air') continue; if (Math.hypot(u.x - L.x, u.z - L.z) <= r && clearFn(u.x, u.z, L.x, L.z)) seen = true; } }
      this.inSight = seen;
      const o = P.step(dt, L, ctx.down('KeyE'), seen, !!B && B.lastArrest !== this.arrest0);
      if (P.drop) { P.drop = false; if (ctx.police && ctx.police.setOutfit) ctx.police.setOutfit('Lena', (outfits0 || {}).Lena || 'brown'); }
      const b = this.plan.bin;
      if (b && !P.dropped && !this.marked) { markO.position.set(b.x, b.y + 0.03, b.z); markO.scale.setScalar(1); markO.updateMatrix(); marks.setMatrixAt(0, markO.matrix); markO.scale.setScalar(0.0001); markO.updateMatrix(); marks.setMatrixAt(1, markO.matrix); marks.setMatrixAt(2, markO.matrix); marks.instanceMatrix.needsUpdate = true; marks.position.set(0, 0, 0); if (!marks.parent) scene.add(marks); this.marked = true; }
      else if (P.dropped && this.marked) { if (marks.parent) scene.remove(marks); this.marked = false; }
      return o;
    },
    end() { if (marks.parent) scene.remove(marks); this.marked = false; aprons(false); },
    hud(P) {
      if (this.settle > 0) { objective('A witness is calling the police', ''); waypoint(null); return; }
      if (!P.dropped) { objective(P.atBin ? 'Hold E: the aprons and headscarves into the bin' : 'The aprons give you away: into the marked bin', P.atBin ? HOLD[Math.min(8, Math.floor(P.held / pv('drop_hold') * 8))] : (this.inSight ? 'in sight' : '')); waypoint(this.plan.bin); return; }
      objective(this.inSight ? 'A patrol has you in sight: lose it' : "Lie low at Teresa's house", `${Math.round(P.home)} m`); waypoint(this.plan.home);
    },
  };

  // ================= m06 delivery_drive: the cool box in Nico's 4x4 from the cold stores to the villa by 21:00 =================
  // The box is ready at dlv_ready (Z waits for it); the piece puts Nico in his 4x4 at the kerb by the cold stores with the
  // box in the back, and holds the world's clock at dlv_rate while he drives (as the cold store does). At the villa's stop
  // on Via Chiaia (or its gate) by 21:30: ok; later: late (soft). The chip shows the game clock against 21:00.
  const coolBox = (() => { const parts = [];
    addPart(parts, new THREE.BoxGeometry(0.56, 0.34, 0.38), 0xe9eef0, 0, 0.17, 0); addPart(parts, new THREE.BoxGeometry(0.6, 0.06, 0.42), 0x2a6db0, 0, 0.37, 0);
    addPart(parts, new THREE.BoxGeometry(0.3, 0.03, 0.05), 0x2a6db0, 0, 0.415, 0); return mergedMesh(parts); })();
  coolBox.position.set(0, -1000, 0); scene.add(coolBox);   // compiled at start with the float (the same material), then out of the scene
  let dlvScale = null;
  const nicoCar = () => { for (const c of ctx.cars || []) if (c.spec && c.spec.name === 'small4x4') return c; return null; };   // his 4x4 (systems/vehicles.js)
  const delivery = {
    lead: 1, teleports: true, park: null, route: null, car: null, gate: null,
    make() {
      const V = ctx.places.get('valli_villa'), cs = ctx.places.get('cold_stores'); this.park = (V && V.park) || V; this.gate = V;
      this.route = deliveryRoute(cs, this.park); return createDelivery();
    },
    readyAt: () => pv('dlv_ready') * 60,
    ready() { return ctx.clock >= this.readyAt() && near(L1, 'cold_stores'); },
    wait() {
      const cs = ctx.places.get('cold_stores'), h = this.readyAt(); waypoint(cs);
      if (ctx.clock < h) { waitUntil = h; waitNext = false; objective(`Tano's cool box is ready at the cold stores at ${hhmm(h)} (now ${hhmm(ctx.clock)})`, 'Z: wait'); return true; }
      const p = ctx.player(); objective('Collect the cool box at the cold stores', `${Math.round(Math.hypot(p.x - cs.x, p.z - cs.z) / 10) * 10} m`); return true;
    },
    place() {   // Nico at the wheel at the kerb where the way starts, facing along it
      const r = this.route, c = this.car; if (!c) return;
      const dx = r[1][0] - r[0][0], dz = r[1][1] - r[0][1], yaw = Math.atan2(-dz, dx), x = r[0][0] + Math.sin(yaw) * 1.9, z = r[0][1] + Math.cos(yaw) * 1.9;
      stream(x, z); vanPlace(c, x, z, yaw, true); L1.car = c; L1.walker.setEnabled(false); L1.look.root.visible = false;
      if (!coolBox.parent || coolBox.parent !== c.view.root) { c.view.root.add(coolBox); }
      coolBox.position.set(-c.spec.body.length / 2 + 0.62, -c.spec.cgHeight + c.spec.body.groundClearance + 0.42, 0.15); coolBox.rotation.set(0, 0.1, 0);
      view(Math.atan2(dx, dz));
    },
    begin(P) {
      this.car = nicoCar(); if (dlvScale === null) { dlvScale = ctx.timeScale; ctx.timeScale = pv('dlv_rate'); }
      fadeThen(() => { freeLead(L1, 1); if (L0.car === this.car) freeLead(L0, 0); this.place(); });
    },
    tick(dt, P) {
      if (!this.car) return P.step(dt, ctx.clock, near(L1, 'valli_villa'));
      const p = L1.car ? L1.car.cur.p : L1.cur, a = pv('story_arrive'), V = this.gate, k = this.park;
      const arrived = Math.hypot(p.x - k.x, p.z - k.z) < a || (V && Math.hypot(p.x - V.x, p.z - V.z) < a);
      return P.step(dt, ctx.clock, arrived);
    },
    end() { if (dlvScale !== null) { ctx.timeScale = dlvScale; dlvScale = null; } if (coolBox.parent) coolBox.parent.remove(coolBox); },
    hud(P) {
      const left = P.due - ctx.clock;
      if (left > 0) objective('The cool box to the villa on Poggio Chiaia by 21:00', `${hhmm(ctx.clock)} · ${Math.ceil(left)} min`);
      else objective(ctx.clock <= P.late ? 'Late: they sit down to dinner at 21:30' : 'Too late for the dinner: deliver it anyway', hhmm(ctx.clock));
      waypoint(this.park);
    },
  };

  // ================= m06 grove: Lena in the lemon grove above the villa's terrace =================
  // From the top of the grove (the way in at the back of the garden) down through the trees; Valli and Aldo at the terrace
  // table look up at registered moments (a chair scrapes first); a lead keeping still crouches. While the envelope crosses
  // the table, E held standing within reach and with a clear line to the table photographs it. Seen: back to the top.
  const GNAME = ['Valli', 'Aldo'], ginp = { x: 0, y: 0, z: 0, moving: false };
  const grove = {
    lead: 0, teleports: true, V: null, look: -2,
    make() { this.V = ctx.places.get('valli_villa'); return createGrove(grovePlan(DRESSING, this.V)); },
    ready() { const V = ctx.places.get('valli_villa'); if (!V || !V.top || !onFoot(L0)) return false; const f = L0.cur; return near(L0, 'valli_villa') || Math.hypot(f.x - V.top.x, f.z - V.top.z) < pv('story_arrive'); },
    place(P) { for (const w of P.watchers) ctx.cast.place(w.id, w.x, w.z, w.yaw, w.on ? 'idle' : 'sit_idle'); this.look = P.look; },
    reset(P) { freeLead(L0, 0); const c = P.checkpoint; stream(c.x, c.z); putLead(L0, c.x, c.y, c.z, c.yaw, 0); this.place(P); view(c.yaw); },
    begin(P) { ctx.cast.ready('valli'); ctx.cast.ready('aldo'); this.look = -2; fadeThen(() => this.reset(P)); },
    tick(dt, P) {
      if (P.cut) { fadeThen(() => { P.takeCut(); this.reset(P); }); return null; }
      const e = ctx.down('KeyE') || demoE; L0.piecePose = e ? null : 'crouch';   // standing to take the photograph
      ginp.x = L0.cur.x; ginp.z = L0.cur.z; ginp.y = L0.cur.y; ginp.moving = L0.walker.state.speed > 0.3;
      const o = P.step(dt, ginp, e);
      if (P.look !== this.look) this.place(P);
      return o;
    },
    end() { ctx.cast.release('valli'); ctx.cast.release('aldo'); },
    hud(P) {
      const T = P.plan.table;
      if (P.hand) objective(!P.inRange ? 'The envelope! Closer to the table' : !P.clear ? 'The envelope! No clear view of the table' : 'Hold E: photograph the envelope', HOLD[Math.min(8, Math.floor(P.photo / pv('cold_hold') * 8))]);
      else if (P.look >= 0) objective(`${GNAME[P.look]} is looking up into the trees`, SEEN[Math.round(P.meter * 8)]);
      else if (P.cue >= 0) objective(`A chair scrapes: ${GNAME[P.cue]} is about to look up`, SEEN[Math.round(P.meter * 8)]);
      else if (P.handCue) objective('Valli reaches into his jacket: get the table in view', SEEN[Math.round(P.meter * 8)]);
      else objective('Down through the lemon trees, within sight of the table', time(pv('grove_hand') - P.t));
      wp.x = T.x; wp.z = T.z; waypoint(wp);
    },
  };

  // ================= the runner =================
  // ================= m07: the Meltemi (out of sight but in m07's pieces and m03's escape) =================
  // On the first step she goes from where the rides put her (off the cold stores: m03's escape brings her back there) to
  // her mooring round the cave's rock; after a piece she goes back there once the camera is 250 m away
  const MELTEMI = 'Meltemi', NICO_BOAT = 'Concetta', RHIB = 'coast guard RHIB';
  let melHarbour = null, melT = 0;
  function meltemiStep(dt) {
    if ((melT -= dt) > 0) return; melT = 1;
    const M = rideNamed(MELTEMI), C = ctx.places.get('punta_est_cave'), mo = C && C.mooring; if (!M || !mo) return;
    let first = false; if (!melHarbour) { first = true; melHarbour = Math.hypot(M.sim.x - mo.x, M.sim.z - mo.z) > 50 ? { x: M.sim.x, z: M.sim.z, yaw: M.sim.yaw } : { x: 296, z: -828, yaw: Math.PI / 2 }; }
    if ((H && (H === escape || H === toCave || H === chaseB)) || M.rider || M.pilot || Math.hypot(M.sim.x - mo.x, M.sim.z - mo.z) < 3) return;
    const S = story.state, m7 = S && S.m && S.m.id === 'm07', c = ctx.camera.position;
    if (!first && (m7 || Math.hypot(M.pos.x - c.x, M.pos.z - c.z) < 250)) return;
    placeRide(M, mo.x, mo.z, mo.yaw);
  }
  const homes = new Map(), home = (R) => { if (R && !homes.has(R)) homes.set(R, { x: R.sim.x, z: R.sim.z, yaw: R.sim.yaw }); };
  const sendHome = (R) => { const h = R && homes.get(R); if (h) placeRide(R, h.x, h.z, h.yaw); };
  // a lead off a boat at sea (rides' dismount wants a landing within a stride), stowed aboard or freed
  const offBoat = (L) => { const R = L.ride; if (R) { R.rider = null; L.ride = null; } };
  const unstow = (L, x, z, yaw) => { if (L.stowed || !L.walker.enabled) { stream(x, z); putLead(L, x, ctx.isl.height(x, z) + 0.05, z, yaw, 0); L.prev = L.walker.feet(); L.cur = { ...L.prev }; } stow(L, false); };
  const follow = (L, R) => { const p = R.pos; L.walker.place(p.x, 1.2, p.z, L.walker.state.yaw || 0); };   // a stowed lead's view and streaming follow the boat
  const yawTo = (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  // over the shoal faster than a bump at speed: aground (the rides' seabed is the island's alone; this is the shoal's share)
  const onShoal = (R) => shoalDepth(DRESSING, R.pos.x, R.pos.z) < R.spec.draft && Math.abs(R.sim.u) > pv('esc_hit_v');
  function meltemiAtMouth(M) { const C = ctx.places.get('punta_est_cave'); if (!M || !C) return; unpilot(M); placeRide(M, C.face.x + C.out.x * 6, C.face.z + C.out.z * 6, Math.atan2(-C.out.z, C.out.x)); }
  // the stand ashore beside a place, its boat moored alongside the stand's water
  function landAt(id, R, Rx, Rz, Ryaw, look) {   // (look: the point the leads and the view turn to)
    const P = ctx.places.get(id); if (!P) return; const st = { ...P.stand }; if (look) st.yaw = Math.atan2(look.x - st.x, look.z - st.z);
    offBoat(L0); offBoat(L1); stream(st.x, st.z);
    if (R) { unpilot(R); placeRide(R, Rx, Rz, Ryaw); }
    unstow(L0, st.x, st.z, st.yaw); unstow(L1, st.x + 1.4, st.z + 0.6, st.yaw);
    putLead(L0, st.x, st.y, st.z, st.yaw, 0); L0.prev = L0.walker.feet(); L0.cur = { ...L0.prev }; putLead(L1, st.x + 1.4, st.y, st.z + 0.6, st.yaw, 0); L1.prev = L1.walker.feet(); L1.cur = { ...L1.prev };
    L0.walker.setEnabled(true); L1.walker.setEnabled(true); L0.look.root.visible = L1.look.root.visible = true;
    if (look) view(st.yaw);
  }

  // ================= m07 to_cave: round the north-east coast to the Punta Est cave at dawn =================
  // With Davide (m07_with_davide): his RHIB from beside the lee mole on a route pilot at cave_cruise, the leads aboard
  // (stowed; Lena's view follows the boat), Z skips ahead to the back channel; with nico_shared_channel Nico takes the
  // helm there (piloted) and H gives it to the player. Alone (m07_alone): Lena at the helm of Nico's Concetta, Nico
  // aboard. Capsized or aground at speed: 'capsized' (back to the mole). Arrived: the leads ashore on the rocks beside the
  // cave (m07_cave's stand), their boat moored off the mouth; the Meltemi lies in the mouth from the start (loading)
  const toCave = {
    lead: 0, teleports: true, R: null, way: null, path: null, davide: false, helm: 'ai', settle: 0, skipAt: null, zWas: false, hWas: false,
    make() {
      this.way = caveRoute(DRESSING); this.path = wayPath(this.way);
      const sp = { x: 0, y: 0, z: 0, yaw: 0 }; pathAt(this.path, this.path.L - pv('cave_channel') - 60, sp); this.skipAt = { x: sp.x, z: sp.z, k: this.path.k };
      return createToCave(ctx.places.get('punta_est_cave'));
    },
    ready: () => true,
    begin() {
      if ((demoPlan === 'davide' || demoPlan === 'channel') && !story.flag('m07_with_davide')) story.setFlag('m07_with_davide');
      if (demoPlan === 'channel' && !story.flag('nico_shared_channel')) story.setFlag('nico_shared_channel');
      this.davide = story.flag('m07_with_davide'); this.R = rideNamed(this.davide ? RHIB : NICO_BOAT) || rideNamed('San Gennaro'); this.helm = 'ai'; this.settle = 0.6;
      const w = this.way, R = this.R, yaw = yawTo(w[0], w[1]); home(R);
      fadeThen(() => {
        offBoat(L0); offBoat(L1); freeLead(L0, 0); freeLead(L1, 1); stream(w[0][0], w[0][1]);
        meltemiAtMouth(rideNamed(MELTEMI));
        if (R) { unpilot(R); placeRide(R, w[0][0], w[0][1], yaw); }
        stow(L1, true); L1.walker.place(w[0][0], 2, w[0][1], 0);
        if (this.davide) { stow(L0, true); if (R) { follow(L0, R); ctx.pilot(R, { route: w, speed: pv('cave_cruise') }); } }
        else if (R) ctx.mount(L0, { ride: R });
        view(Math.PI / 2 + yaw);
      });
    },
    // the way from the nearest of its points on (the pilot looks a few metres ahead of where it starts)
    rest(x, z) { const w = this.way; let k = 0, bd = Infinity; for (let i = 0; i < w.length; i++) { const d = Math.hypot(w[i][0] - x, w[i][1] - z); if (d < bd) { bd = d; k = i; } } return [[x, z], ...w.slice(Math.min(k + 1, w.length - 1))]; },
    tick(dt, P) {
      const R = this.R; if (!R) return 'ok';
      if (this.settle > 0) { this.settle -= dt; R.event = 0; if (L0.stowed) follow(L0, R); return null; }
      let hit = onShoal(R); if (R.event) { hit = hit || boatHit(R.event, R.eventSpeed); R.event = 0; }
      if (L0.stowed) follow(L0, R);
      const z = ctx.down('KeyZ'), h = ctx.down('KeyH');
      // Z: on to the back channel (a passenger's run round the coast is long)
      if (this.davide && this.helm === 'ai' && z && !this.zWas && !P.channel && fadeT <= 0) {
        const s = this.skipAt, w = this.way, nx = w[Math.min(s.k + 1, w.length - 1)];
        fadeThen(() => { stream(s.x, s.z); placeRide(R, s.x, s.z, yawTo([s.x, s.z], nx)); ctx.pilot(R, { route: [[s.x, s.z], ...w.slice(s.k + 1)], speed: pv('cave_cruise') }); follow(L0, R); this.settle = 0.6; });
      }
      this.zWas = z;
      if (this.davide && P.channel && this.helm === 'ai' && story.flag('nico_shared_channel')) {   // Nico takes the helm through the back channel
        this.helm = 'nico'; const rest = this.rest(R.pos.x, R.pos.z); unpilot(R); stow(L1, false); ctx.mount(L1, { ride: R }); if (L1.ride === R) ctx.pilot(R, { route: rest, speed: pv('cave_cruise') * 0.6 });
      }
      if (this.helm === 'nico' && h && !this.hWas) {   // H: the player takes it from him
        this.helm = 'lena'; ctx.pilot(R, null); offBoat(L1); stow(L1, true); stow(L0, false); ctx.mount(L0, { ride: R });
      }
      this.hWas = h;
      return P.step(dt, L0.ride === R || L0.stowed ? R.pos : L0.cur, hit);   // (stepped ashore on the rocks by the mouth: there too)
    },
    end(o) {
      const R = this.R, C = ctx.places.get('punta_est_cave');
      if (o === 'ok' && C) {   // the boat moored a length along the shore from the mouth, the leads ashore on the rocks
        const tx = -C.out.z, tz = C.out.x, sd = (C.stand.x - C.face.x) * tx + (C.stand.z - C.face.z) * tz > 0 ? 1 : -1;
        fadeThen(() => landAt('punta_est_cave', R, C.x + tx * sd * 12, C.z + tz * sd * 12, Math.atan2(-C.out.z, C.out.x), C));
        return;
      }
      fadeThen(() => { if (R) { unpilot(R); offBoat(L0); offBoat(L1); sendHome(R); } const lee = ctx.places.get('lee_mole'); landAt('lee_mole', null); if (!lee) stow(L0, false); });
    },
    hud(P) {
      const far = Math.round(P.d / 10) * 10;
      if (this.helm === 'nico') objective("Nico has the helm through the back channel", 'H: take the helm · ' + far + ' m');
      else if (this.davide && this.helm === 'ai') objective(P.channel ? "Davide's RHIB: into the cave's mouth" : "Davide's RHIB round the north-east coast to Punta Est", P.channel ? far + ' m' : 'Z: on to Punta Est · ' + far + ' m');
      else objective("Round the north-east coast to the Punta Est cave", far + ' m');
      waypoint(P.goal);
    },
  };

  // ================= m07 boat_chase: the Meltemi round Punta Est to the Corricella shoal =================
  // Lena at the helm of their boat (the RHIB with Davide, the Concetta alone; Nico aboard) bc_gap out from the mouth; the
  // Meltemi casts off after bc_wait on a route pilot at bc_pace of the pursuer's top speed; bc_dies off the shoal her engine
  // dies (her pilot off, the helmsman aboard: she runs on onto it). Caught: ashore at the Corricella landing (m07_rocks),
  // the boat alongside it, the Meltemi on the shoal. Lost: she goes home, the leads to the lee mole. Grounded or capsized:
  // back to the chase start
  const tops = new Map(), topOf = (sp) => { if (!tops.has(sp.id)) tops.set(sp.id, topSpeed(sp)); return tops.get(sp.id); };
  const chaseB = {
    lead: 0, teleports: true, R: null, M: null, way: null, davide: false, dead: false, rolling: false, settle: 0, plan: null,
    make() { this.way = chaseRoute(DRESSING); return createBoatChase(); },
    ready: () => true,
    begin() {
      if ((demoPlan === 'davide' || demoPlan === 'channel' || demoPlan === 'auto') && !story.flag('m07_with_davide')) story.setFlag('m07_with_davide');
      this.davide = story.flag('m07_with_davide'); this.R = rideNamed(this.davide ? RHIB : NICO_BOAT) || rideNamed('San Gennaro'); this.M = rideNamed(MELTEMI);
      this.dead = false; this.rolling = false; this.settle = 0.6; home(this.R); this.auto = demoPlan === 'auto';   // (&plan=auto: the RHIB chases on a pilot, profiles)
      const s = chaseStart(DRESSING), w = this.way, R = this.R, M = this.M;
      this.plan = { route: w, speed: R ? meltemiPace(topOf(R.spec)) : 10 };
      fadeThen(() => {
        offBoat(L0); offBoat(L1); freeLead(L0, 0); freeLead(L1, 1); stream(s.x, s.z);
        if (M) { unpilot(M); placeRide(M, w[0][0], w[0][1], yawTo(w[0], w[1])); }
        if (R) { unpilot(R); placeRide(R, s.x, s.z, s.yaw); if (this.auto) { stow(L0, true); follow(L0, R); } else ctx.mount(L0, { ride: R }); }
        stow(L1, true); L1.walker.place(s.x, 2, s.z, 0);
        view(Math.PI / 2 + s.yaw);
      });
    },
    tick(dt, P) {
      const R = this.R, M = this.M; if (!R || !M) return 'caught';
      if (this.settle > 0) { this.settle -= dt; R.event = 0; return null; }
      let hit = (!this.auto && L0.ride !== R) || onShoal(R);   // (a bump alongside her is the chase, not a crash)
      if (R.event) { hit = hit || (boatHit(R.event, R.eventSpeed) && !(R.event === 2 && Math.hypot(R.pos.x - M.pos.x, R.pos.z - M.pos.z) < 14)); R.event = 0; }
      if (this.auto) follow(L0, R);
      if (P.go && !this.rolling) { ctx.pilot(M, this.plan); this.rolling = true; if (this.auto) ctx.pilot(R, { chase: M, hurry: true }); }
      if (this.rolling && !this.dead && meltemiDies(DRESSING, M.pos.x, M.pos.z)) { this.dead = true; ctx.pilot(M, null); }
      return P.step(dt, R.pos, M.pos, this.dead, hit);
    },
    end(o) {
      const R = this.R, M = this.M;
      if (o === 'caught') {   // ashore on the landing, the boat alongside it
        const Lc = ctx.places.get('corricella_landing'), d = DRESSING.decks.find((q) => q.kind === 'landing');
        const sh = DRESSING.shoals[0];
        fadeThen(() => {   // she lies on the shoal (her engine dead, her crew ashore for m07_rocks)
          if (M) { const dx = M.pos.x - sh.x, dz = M.pos.z - sh.z, dd = Math.hypot(dx, dz) || 1, k = Math.min(1, sh.r * 0.5 / dd); unpilot(M); placeRide(M, sh.x + dx * k, sh.z + dz * k, M.sim.yaw); }
          landAt('corricella_landing', R, d ? d.x + d.ux * (d.L + 4) : Lc.x + 6, d ? d.z + d.uz * (d.L + 4) : Lc.z, d ? Math.atan2(-d.uz, d.ux) : 0, sh);
        });
        return;
      }
      if (o === 'lost') { fadeThen(() => { if (M) { unpilot(M); const mo = ctx.places.get('punta_est_cave').mooring; placeRide(M, mo.x, mo.z, mo.yaw); } if (R) { offBoat(L0); unpilot(R); sendHome(R); } landAt('lee_mole', null); }); return; }
      fadeThen(() => { if (M) unpilot(M); offBoat(L0); if (R) unpilot(R); landAt('punta_est_cave', null); });   // crashed (the retry puts them back at the start) or switched away
    },
    hud(P) {
      if (!P.go || !this.rolling) objective('The Meltemi is casting off: after her', 'W: full ahead');
      else if (this.dead) objective('Her engine has died: she is on the shoal', Math.round(P.gap) + ' m');
      else if (P.far > 0) objective('The Meltemi is getting away!', `${Math.round(P.gap)} m · ${time(pv('bc_lost_t') - P.far)}`);
      else objective('After the Meltemi round Punta Est', Math.round(P.gap) + ' m');
      waypoint(this.M ? this.M.pos : null);
    },
  };

  // ================= m08: the car ferry at the ramp (one mesh, reflected, no shadow: 2 draws while she is there) =================
  // On the mission 8 day she lies stern-to at the ramp until the ramp lifts (14:10, or ferry_delay later with
  // m08_ramp_delayed), then raises it, pulls off and leaves through the harbour mouth (ferryAt, in real seconds from the lift)
  const FP = ferryPlan(DRESSING), FG = ferryGeometry(FP.L, FP.B);
  FG.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage); FG.geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  const ferryMesh = new THREE.Mesh(FG.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  ferryMesh.castShadow = false; ferryMesh.receiveShadow = true; ferryMesh.layers.set(0); ferryMesh.position.set(0, -1000, 0); scene.add(ferryMesh);   // compiled at start, then out of the scene
  ferryRamp(FG.geometry, FG.ramp, 0);
  const fAt = { x: 0, z: 0, yaw: 0, ramp: 0, gone: false };
  let ferryT = -1, ferryOn = false, rampShown = 0;
  function ferryStep(dt) {
    const S = story.state, m8 = !!(S && S.m && S.m.id === 'm08') && !q.has('noferry');
    if (!m8) { if (ferryOn) { scene.remove(ferryMesh); ferryOn = false; } ferryT = -1; return; }
    const lift = ferryLift(story.flag('m08_ramp_delayed'));
    if (ferryT === -1) { if (ctx.clock < lift) { ferryAt(FP, -1, fAt); } else ferryT = ctx.clock - lift > 3 ? Infinity : 0; }
    else if (ferryT !== Infinity) { ferryT += dt; ferryAt(FP, ferryT, fAt); if (fAt.gone) ferryT = Infinity; }
    if (ferryT === -1 && ctx.clock >= lift) ferryT = 0;
    const show = ferryT !== Infinity;
    if (show !== ferryOn) { if (show) scene.add(ferryMesh); else scene.remove(ferryMesh); ferryOn = show; }
    if (!show) return;
    ferryMesh.position.set(fAt.x, 0, fAt.z); ferryMesh.rotation.y = fAt.yaw;
    if (fAt.ramp !== rampShown) { rampShown = fAt.ramp; ferryRamp(FG.geometry, FG.ramp, rampShown); }
  }

  // ================= m08 ferry_race: Nico by car from Chiaia to the ferry ramp before it lifts =================
  // The delivery's drive: his 4x4 at the start of the way, the clock at ferry_rate while it runs, Lena aboard (stowed);
  // arrived on Via Marina by the mole's root (or on foot at the ramp): the deadline rule. Then both on foot at the mole
  let frScale = null;
  const ferryRace = {
    lead: 1, teleports: true, route: null, park: null, car: null,
    make() { this.route = ferryRoute(ctx.places.get('chiaia_beach'), DRESSING); const e = this.route[this.route.length - 1]; this.park = { x: e[0], z: e[1] }; return createFerryRace(); },
    ready: () => true,
    begin() {
      this.car = nicoCar(); if (frScale === null) { frScale = ctx.timeScale; ctx.timeScale = pv('ferry_rate'); }
      fadeThen(() => {
        freeLead(L1, 1); if (L0.car === this.car) freeLead(L0, 0); offWay(this.route, this.car);
        const r = this.route, c = this.car, dx = r[1][0] - r[0][0], dz = r[1][1] - r[0][1], yaw = Math.atan2(-dz, dx), x = r[0][0] + Math.sin(yaw) * 1.9, z = r[0][1] + Math.cos(yaw) * 1.9;
        stream(x, z); stow(L0, true); L0.walker.place(x, ctx.isl.height(x, z) + 1, z, 0);
        if (c) { vanPlace(c, x, z, yaw, true); L1.car = c; L1.walker.setEnabled(false); L1.look.root.visible = false; }
        view(Math.atan2(dx, dz));
      });
    },
    tick(dt, P) {
      const p = L1.car ? L1.car.cur.p : L1.cur, a = pv('story_arrive'), F = DRESSING.ferry;
      const arrived = Math.hypot(p.x - this.park.x, p.z - this.park.z) < a || Math.hypot(p.x - F.x, p.z - F.z) < a;
      return P.step(dt, ctx.clock, arrived, story.flag('m08_ramp_delayed'));
    },
    end(o) {
      if (frScale !== null) { ctx.timeScale = frScale; frScale = null; }
      const m = DRESSING.decks.find((d) => d.kind === 'mole'), F = DRESSING.ferry;
      fadeThen(() => {   // out of the car and along the mole: Lena by the ramp, Nico at the mole's root
        const c = L1.car; if (c) { freeLead(L1, 1); vanPlace(c, this.park.x, this.park.z, Math.atan2(-(m.z - this.park.z), m.x - this.park.x), true); }
        const lx = F.x - m.ux * 10, lz = F.z - m.uz * 10, nx = m.x + m.ux * 12, nz = m.z + m.uz * 12; stream(lx, lz);
        stow(L0, false); putLead(L0, lx, m.y + 0.05, lz, Math.atan2(m.ux, m.uz), 0); L0.prev = L0.walker.feet(); L0.cur = { ...L0.prev };
        const look = o === 'missed' && ferryOn ? Math.atan2(fAt.x - nx, fAt.z - nz) : Math.atan2(m.ux, m.uz);   // missed: they watch her go
        putLead(L1, nx, m.y + 0.05, nz, look, 0); L1.prev = L1.walker.feet(); L1.cur = { ...L1.prev }; if (o === 'missed') view(look);
      });
    },
    hud(P) {
      const left = P.lift - ctx.clock;
      if (left > 0) objective(`To the ferry ramp before it lifts at ${hhmm(P.lift)}`, `${hhmm(ctx.clock)} · ${Math.ceil(left)} min`);
      else objective('The ramp is up: the ferry is leaving', hhmm(ctx.clock));
      waypoint(this.park);
    },
  };

  // ================= m08 port_check: Lena on foot through the Carabinieri's check to the ramp =================
  // An officer stands at the check where the mole meets the quay; the police model checks whoever boards while the port
  // is watched (systems/police.js), and the piece only waits: through to the ramp, or let go after being held
  // (the checkpoint: Lena on foot at the mole's root, facing along it to the ramp)
  const portCheck = {
    lead: 0, teleports: true, rel0: null, held: false, heldT: 0,
    make() { return createPortCheck(DRESSING.ferry); },
    ready: () => true,
    begin() {
      this.rel0 = ctx.police ? ctx.police.lastRelease : null; this.held = false; this.heldT = 0;
      const m = DRESSING.decks.find((d) => d.kind === 'mole'), x = m.x + m.ux * 1.5, z = m.z + m.uz * 1.5, yaw = Math.atan2(m.ux, m.uz), y = (m.y0 !== undefined ? m.y0 : m.y) + 0.4;
      if (ctx.cast && ctx.cast.place) ctx.cast.place('officer', m.x + m.ux * 8 - m.uz * 3.5, m.z + m.uz * 8 + m.ux * 3.5, Math.atan2(-m.ux, -m.uz), 'idle');
      fadeThen(() => { freeLead(L0, 0); stow(L0, false); stream(x, z); putLead(L0, x, y, z, yaw, 0); L0.prev = L0.walker.feet(); L0.cur = { ...L0.prev }; view(yaw); });
    },
    tick(dt, P) {
      if ((this.heldT -= dt) <= 0) { this.heldT = 0.5; const B = ctx.police && ctx.police.brain, st = ctx.police ? ctx.police.status() : null; this.held = !!(st && st.pursuit) || !!(B && B.arrest && B.arrest.phase === 'grapple'); }
      return P.step(dt, L0.cur, this.held, !!ctx.police && ctx.police.lastRelease !== this.rel0);
    },
    end() { if (ctx.cast && ctx.cast.release) ctx.cast.release('officer'); },
    hud(P) { objective(P.held ? 'Held at the port check' : 'Through the Carabinieri check to the ramp', P.held ? '' : Math.round(P.d) + ' m'); waypoint(DRESSING.ferry); },
  };

  // ================= m11 storm_roads: across the harbour front to the cold stores in the gale =================
  // Lena on foot or in a car (her choice). The weather system's wind (the storm story.js forces for m11: ctx.weather.wind)
  // gusts (gustAt) and pushes her downwind on the open quay: on foot she drifts (walkDrift), a car takes the side force
  // across it (carSideForce) as impulses on its body; a building within gust_lee upwind is a lee. Spray blows over the
  // quay edges near the camera. No fail: arriving is 'ok'
  const windU = { x: 1, z: 0 }, J = { x: 0, y: 0, z: 0 }, carF = new THREE.Vector3();
  let pushU = 0, leeT = 0, inLee = false, canDrift = false;
  const windNow = () => { const w = ctx.weather && ctx.weather.wind; if (w) { windU.x = Math.cos(w.dir); windU.z = Math.sin(w.dir); } return w; };
  const groundOk = (x, z) => { const sf = ctx.dressing && ctx.dressing.surfaceAt ? ctx.dressing.surfaceAt(x, z) : null; return (sf !== null && sf !== undefined) || ctx.isl.height(x, z) > 0.3; };
  const storm = {
    lead: 0, teleports: false,
    make() { const C = story.placeOf('cold_stores'); return createStormRoads(C || ctx.places.get('cold_stores')); },
    ready: () => true,
    begin() { leeT = 0; inLee = false; pushU = 0; sprayOn(true); },
    tick(dt, P) {
      const w = windNow(), mean = w ? w.speed : 0, gust = w ? Math.max(mean, w.gust || mean) : 0, p = ctx.player(), o = P.step(dt, p, mean, gust);
      if ((leeT -= dt) <= 0) {   // twice a second: in a lee? room downwind to drift into (no wall, still the quay)?
        leeT = 0.5; const r = pv('gust_lee');
        inLee = !clearFn(p.x, p.z, p.x - windU.x * r, p.z - windU.z * r);
        canDrift = groundOk(p.x + windU.x * 1.5, p.z + windU.z * 1.5) && clearFn(p.x, p.z, p.x + windU.x * 1.5, p.z + windU.z * 1.5);
      }
      pushU = inLee || ctx.interior(L0) ? 0 : P.U;
      return o;
    },
    end() { pushU = 0; sprayOn(false); },
    hud(P) {
      objective(pushU && P.gusting ? 'A gust off the sea wall: hold your line' : inLee ? 'In the lee: on to the cold stores' : 'Across the harbour front to the cold stores in the gale', Math.round(P.d / 10) * 10 + ' m');
      waypoint(P.goal);
    },
  };
  function windPush(dt) {   // (physics: after every walker and car has decided its move)
    if (!pushU || ctx.active !== 0) return; const L = L0;
    if (L.car) {   // the side force across the car, from the wind's component across it
      const c = L.car; carF.set(1, 0, 0).applyQuaternion(c.cur.q); const rx = -carF.z, rz = carF.x, n = Math.hypot(rx, rz) || 1;
      const Uc = pushU * (windU.x * rx + windU.z * rz) / n, F = carSideForce(Uc) * dt; J.x = rx / n * F; J.y = 0; J.z = rz / n * F; c.body.applyImpulse(J);
      return;
    }
    if (L.ride || !canDrift || !L.walker.body || !L.walker.body.nextTranslation) return;
    const v = walkDrift(pushU) * dt; if (!v) return;
    const t = L.walker.body.nextTranslation(); J.x = t.x + windU.x * v; J.y = t.y; J.z = t.z + windU.z * v; L.walker.body.setNextKinematicTranslation(J);
  }
  // spray over the quay edges: one instanced mesh of soft additive quads (a draw, in the scene only while the piece
  // runs), blown in bursts from the emitters (every 6 m along the harbour's walks, where the deck or the quay meets the
  // sea) within spray_r of the camera
  const SOFT = softDot(), SPRAY_N = 56, sp = { x: new Float32Array(SPRAY_N), y: new Float32Array(SPRAY_N), z: new Float32Array(SPRAY_N), vx: new Float32Array(SPRAY_N), vy: new Float32Array(SPRAY_N), vz: new Float32Array(SPRAY_N), age: new Float32Array(SPRAY_N), life: new Float32Array(SPRAY_N), n: 0 };
  const sprayMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SOFT, color: 0xdfe7ea, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }), SPRAY_N);
  sprayMesh.layers.set(2); sprayMesh.frustumCulled = false; sprayMesh.renderOrder = 2; sprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const spC = new THREE.Color(), spM = new THREE.Matrix4(), spP = new THREE.Vector3(), spS = new THREE.Vector3();
  for (let i = 0; i < SPRAY_N; i++) { sprayMesh.setColorAt(i, spC.setRGB(0, 0, 0)); sprayMesh.setMatrixAt(i, spM.identity()); }
  sprayMesh.position.set(0, -1000, 0); scene.add(sprayMesh);   // compiled with everything else at start
  const EM = (() => {   // x, y, z, outward nx, nz of each emitter
    const a = [];
    for (const p of DRESSING.paths) {
      if (p.kind === 'steps') continue;
      for (let i = 0; i < p.pts.length - 1; i++) {
        const A = p.pts[i], B = p.pts[i + 1], L = Math.hypot(B.x - A.x, B.z - A.z); if (L < 0.5) continue;
        const ux = (B.x - A.x) / L, uz = (B.z - A.z) / L;
        for (let s = 0; s < L; s += 6) for (const sd of [-1, 1]) {
          const nx = -uz * sd, nz = ux * sd, x0 = A.x + ux * s, z0 = A.z + uz * s;
          for (let e = p.width / 2; e < 30; e += 1) { const x = x0 + nx * e, z = z0 + nz * e; if (!groundOk(x, z)) { if (e > p.width / 2 && ctx.isl.height(x + nx * 3, z + nz * 3) < -0.4) a.push(x - nx * 0.5, (A.y || 1.5) - 0.3, z - nz * 0.5, nx, nz); break; } }
        }
      }
    }
    return Float32Array.from(a);
  })();
  const nearEm = new Int32Array(Math.max(1, EM.length / 5)); let nearN = 0, nearT = 0, sprayT = 0, sprayIs = false;
  function sprayOn(on) { sprayIs = on; sp.n = 0; sprayMesh.count = 0; if (on) { sprayMesh.position.set(0, 0, 0); if (!sprayMesh.parent) scene.add(sprayMesh); } else if (sprayMesh.parent) scene.remove(sprayMesh); }
  function sprayStep(dt) {   // (step) bursts at emitters near the camera, more in the gusts
    if (!sprayIs) return; const c = ctx.camera.position;
    if ((nearT -= dt) <= 0) { nearT = 0.5; nearN = 0; const r = pv('spray_r'); for (let i = 0; i < EM.length; i += 5) if (Math.abs(EM[i] - c.x) < r && Math.abs(EM[i + 2] - c.z) < r && Math.hypot(EM[i] - c.x, EM[i + 2] - c.z) < r) nearEm[nearN++] = i; }
    if (!nearN || (sprayT -= dt) > 0) return;
    const w = ctx.weather && ctx.weather.wind, mean = w ? w.speed : 0, g = w ? Math.max(mean, w.gust || mean) : 1, k = Math.max(0, Math.min(1, (pushU || mean) / g));
    sprayT = 0.35 - 0.25 * k;
    const e = nearEm[Math.floor(Math.random() * nearN)];
    for (let j = 0; j < 4 && sp.n < SPRAY_N; j++) {
      const i = sp.n++, a = (Math.random() - 0.5) * 3;
      sp.x[i] = EM[e] - EM[e + 4] * a; sp.z[i] = EM[e + 2] + EM[e + 3] * a; sp.y[i] = EM[e + 1];
      sp.vx[i] = -EM[e + 3] * (1 + 2 * Math.random()) + windU.x * mean * 0.12; sp.vz[i] = -EM[e + 4] * (1 + 2 * Math.random()) + windU.z * mean * 0.12;
      sp.vy[i] = 3 + 3.5 * Math.random() * (0.5 + k); sp.age[i] = 0; sp.life[i] = 1.1 + 0.8 * Math.random();
    }
  }
  function sprayFrame(dt) {   // (frame) the quads rise, blow downwind and fall, camera-facing; dead ones swapped out
    if (!sprayIs) return; const q = ctx.camera.quaternion, w = ctx.weather && ctx.weather.wind, U = w ? w.speed : 0;
    for (let i = 0; i < sp.n; i++) {
      sp.age[i] += dt;
      if (sp.age[i] >= sp.life[i]) { const j = --sp.n; sp.x[i] = sp.x[j]; sp.y[i] = sp.y[j]; sp.z[i] = sp.z[j]; sp.vx[i] = sp.vx[j]; sp.vy[i] = sp.vy[j]; sp.vz[i] = sp.vz[j]; sp.age[i] = sp.age[j]; sp.life[i] = sp.life[j]; i--; continue; }
      sp.vx[i] += (windU.x * U * 0.3 - sp.vx[i]) * 0.8 * dt; sp.vz[i] += (windU.z * U * 0.3 - sp.vz[i]) * 0.8 * dt; sp.vy[i] -= 6 * dt;
      sp.x[i] += sp.vx[i] * dt; sp.y[i] += sp.vy[i] * dt; sp.z[i] += sp.vz[i] * dt;
      const f = sp.age[i] / sp.life[i], s = 0.9 + 3.2 * f, b = Math.sin(Math.PI * Math.min(1, f * 1.3)) * 0.38;
      spP.set(sp.x[i], sp.y[i], sp.z[i]); spS.set(s, s * 0.8, 1); spM.compose(spP, q, spS); sprayMesh.setMatrixAt(i, spM); sprayMesh.setColorAt(i, spC.setRGB(b, b, b));
    }
    sprayMesh.count = sp.n; sprayMesh.instanceMatrix.needsUpdate = true; if (sprayMesh.instanceColor) sprayMesh.instanceColor.needsUpdate = true;
  }
  // the ferries' notice in the first ticket booth's window on the storm's day (one mesh, its own canvas: a draw near it)
  const board = (() => {
    const bt = DRESSING.items.find((i) => i.t === 'booth'); if (!bt || typeof document === 'undefined') return null;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#b3261e'; g.fillRect(0, 0, 256, 30);
    g.fillStyle = '#ffffff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.fillText('AVVISO · NOTICE', 128, 22);
    g.fillStyle = '#1b252c'; g.font = 'bold 22px sans-serif'; g.fillText('CORSE SOPPRESSE', 128, 60); g.font = '16px sans-serif'; g.fillText('All sailings cancelled', 128, 84); g.fillText('mare forza 7-8 · sea force 7-8', 128, 108);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), new THREE.MeshBasicMaterial({ map: tex }));
    const fx = Math.sin(bt.yaw), fz = Math.cos(bt.yaw); m.position.set(bt.x + fx * 0.93, bt.y + 1.5, bt.z + fz * 0.93); m.rotation.y = bt.yaw; m.layers.set(2);
    m.userData.at = m.position.clone(); m.position.y -= 1000; scene.add(m); return m;
  })();
  let boardOn = false;
  function boardStep() {   // up on mission 11's day; the islanders mostly indoors (the crowd's factor, storm_crowd_k)
    const S = story.state, want = !!(S && S.m && S.m.id === 'm11');
    if (want === boardOn) return; boardOn = want;
    if (ctx.crowd && ctx.crowd.festival) ctx.crowd.festival(want ? pv('storm_crowd_k') : 1);
    if (!board) return; if (want) { board.position.copy(board.userData.at); scene.add(board); } else scene.remove(board);
  }

  // ================= m11 fire: Cella 3 burning after m11_coldstore's choice =================
  // The can by the heater caught in the scene; the room fills with smoke (its light dims through ROOM_DIM, the flames and
  // the smoke are two instanced meshes of soft quads: two draws, only while the piece runs) on fire_clock. Out by the door
  // or the ice hatch: 'ok', everyone on the quay (with saved_tonino alone, Tonino walks out behind Lena; Bebè took him
  // otherwise). Too slow: 'slow', a retry: a fade and the checkpoint at the door inside. No injuries shown
  const fireFx = fireQuads(SOFT);
  for (const m of [fireFx.flames, fireFx.smoke]) { m.position.set(0, -1000, 0); scene.add(m); }   // compiled at start
  const ton = { x: 0, z: 0, yaw: 0, moving: false };
  const fire = {
    lead: 0, teleports: true, R: null, hatchOut: null, tonino: false, settle: 0, litT: 0, t: 0,
    make() { this.R = ctx.places.room('cella3'); const pl = ctx.places.get('cold_stores'); this.hatchOut = pl && pl.entries ? (pl.entries.find((e) => e.hatch) || {}).out : null; return createFire(this.R); },
    ready() { return !!(ctx.interiors && ctx.places.room('cella3')) && (ctx.interior(L0) === 'cella3' || (onFoot(L0) && near(L0, 'cold_stores'))); },
    begin(P, resumed) {
      const S = story.state, tries = S.m && S.m.tries ? S.m.tries[P.ref] || 0 : 0;
      this.tonino = story.flag('saved_tonino') && !story.flag('saved_ledgers'); this.settle = 0; this.litT = 0; this.t = 0;
      ctx.cast.hide('bebe'); if (this.tonino) ctx.cast.ready('tonino'); else ctx.cast.hide('tonino');
      const R = this.R, T = P.plan.tonino; ctx.places.toWorld(R, T.x, T.z, tmpW); ton.x = tmpW.x; ton.z = tmpW.z; ton.yaw = R.yaw + T.yaw;
      for (const m of [fireFx.flames, fireFx.smoke]) { m.position.set(0, 0, 0); if (!m.parent) scene.add(m); }
      if (ctx.interior(L0) === 'cella3' && !resumed && !tries) return;   // where the scene left her
      fadeThen(() => {   // on the quay at the door for a few steps (the colliders streamed), then in at the door inside
        freeLead(L0, 0); freeLead(L1, 1); stream(R.x, R.z);
        const o = ctx.places.get('cold_stores').entries[0].out; putLead(L0, o.x, o.y + 0.02, o.z, o.yaw, 0); putLead(L1, o.x + 0.8, o.y + 0.02, o.z, o.yaw, 0);
        this.settle = 4;
      });
    },
    tick(dt, P) {
      if (this.settle > 0) { if (--this.settle === 0) { const c = P.checkpoint; ctx.interiors.enter('cella3', 0, 0); ctx.interiors.put(c.x, c.z, c.yaw, 0); ton.x = L0.cur.x; ton.z = L0.cur.z; } return null; }
      const inside = ctx.interior(L0) === 'cella3', busy = ctx.interiors.busy(); this.t += dt;
      let exit = null;
      if (!inside && !busy) { const h = this.hatchOut; exit = h && Math.hypot(L0.cur.x - h.x, L0.cur.z - h.z) < 4 ? 'hatch' : 'door'; }
      if (this.tonino && inside) {   // Tonino a step behind her and to one side (out of the view behind her), at his pace
        const y = L0.walker.state.yaw, gx = L0.cur.x - Math.sin(y) * 0.9 + Math.cos(y) * 0.7, gz = L0.cur.z - Math.cos(y) * 0.9 - Math.sin(y) * 0.7, dx = gx - ton.x, dz = gz - ton.z, d = Math.hypot(dx, dz), v = Math.min(d, 1.2 * dt);
        ton.moving = d > 0.15; if (ton.moving) { ton.x += dx / d * v; ton.z += dz / d * v; ton.yaw = Math.atan2(dx, dz); }
        ctx.cast.place('tonino', ton.x, ton.z, ton.yaw, ton.moving ? 'walk' : 'idle');
        if ((this.litT -= dt) <= 0) { this.litT = 1; indoor('tonino', 'cella3'); }
      }
      return P.step(dt, busy ? null : exit);
    },
    frame(P) { if (!this.R) return; fireFx.update(this.R, P.plan.heater, P.k, this.t, ctx.camera); ROOM_DIM.value = P.dim(); },
    end(o) {
      ROOM_DIM.value = 1; for (const m of [fireFx.flames, fireFx.smoke]) if (m.parent) scene.remove(m);
      indoor('tonino', null); ctx.cast.release('bebe');
      if (o === 'ok') {   // on the quay: Nico out after her, Tonino beside them
        const P = runner.piece, h = P && P.exit === 'hatch' ? this.hatchOut : ctx.places.get('cold_stores').entries[0].out;
        if (ctx.interior(L1) === 'cella3') ctx.interiors.leave(1);
        if (h) { stream(h.x, h.z); putLead(L1, h.x + 1.2, ctx.isl.height(h.x + 1.2, h.z + 0.8), h.z + 0.8, h.yaw, 0); if (this.tonino) { ctx.cast.place('tonino', h.x - 1.0, h.z + 1.1, h.yaw, 'idle'); toninoOut = ctx.simTime + 30; } }
        return;
      }
      ctx.cast.release('tonino');
    },
    hud(P) { objective(P.k < 0.2 ? 'The can has caught: out of Cella 3' : 'Out of the smoke: the door or the ice hatch', time(P.left)); waypoint(ctx.interior(L0) === 'cella3' ? null : this.hatchOut); },
  };
  let toninoOut = 0;   // (Tonino stays on the quay after the fire a while, then the cast takes him back)

  // ================= m12 procession: behind the Archangel and Assunta's chair down to the harbour =================
  // The Archangel on his litter with its four bearers (m04's merged mesh) with Assunta's chair on two poles carried by
  // her grandsons behind it, one merged mesh (a draw and its shadow, as m04's statue; in the scene only while the
  // scene and the piece need it); Don Salvatore walks ahead, Teresa beside the chair, Assunta sits in it (the cast).
  // The carry's route and stretches at procession pace, the fades between them; out of her place by proc_leave the
  // procession waits for her. ctx.story.quiet() holds the police, fights and sprinting
  const PROC_CAST = ['priest', 'teresa', 'assunta'], STRETCH_P = ['San Michele: off the abbey square', 'San Michele: down the Salita to the rest', 'San Michele: into the harbour piazza'];
  const PL = procLayout(), pAt = { x: 0, y: 0, z: 0, yaw: 0 };
  function procPlace(s, moving) {   // the litter's middle at s along the route, the chair and the cast behind and ahead
    pathAt(route.path, s, pAt); const fx = Math.sin(pAt.yaw), fz = Math.cos(pAt.yaw), ll = pv('float_len') / 2 + 0.45;
    const yF = ctx.isl.height(pAt.x + fx * ll, pAt.z + fz * ll), yB = ctx.isl.height(pAt.x - fx * PL.chairB, pAt.z - fz * PL.chairB), y0 = (yF * PL.chairB + yB * ll) / (ll + PL.chairB);
    procMesh.position.set(pAt.x, y0, pAt.z); procMesh.rotation.set(Math.atan2(yB - yF, ll + PL.chairB), pAt.yaw, 0);
    const pose = moving ? 'walk_slow' : 'idle';
    ctx.cast.place('priest', pAt.x + fx * (ll + 1.6), pAt.z + fz * (ll + 1.6), pAt.yaw, pose);
    ctx.cast.place('assunta', pAt.x - fx * PL.chair, pAt.z - fz * PL.chair, pAt.yaw, 'sit_idle');
    ctx.cast.place('teresa', pAt.x - fx * PL.chair + fz * 0.95, pAt.z - fz * PL.chair - fx * 0.95, pAt.yaw, pose);
  }
  const groundY = (x, z) => { const sf = ctx.dressing && ctx.dressing.surfaceAt ? ctx.dressing.surfaceAt(x, z) : null; return sf !== null && sf !== undefined ? sf : ctx.isl.height(x, z); };
  const proc = {
    lead: 0, teleports: true, watchT: 0,
    make() { if (!route) route = carryRoute(); return createProcession(route); },
    ready: () => true,
    put(P) { procPlace(P.s, false); const s = P.slot; stream(s.x, s.z); putLead(L0, s.x, groundY(s.x, s.z), s.z, s.yaw, 0); L0.prev = L0.walker.feet(); L0.cur = { ...L0.prev }; view(s.yaw); },
    begin(P) { for (const id of PROC_CAST) ctx.cast.ready(id); this.watchT = 0; fadeThen(() => { freeLead(L0, 0); if (!procMesh.parent) scene.add(procMesh); this.put(P); }); },
    tick(dt, P) {
      if (P.cut) { fadeThen(() => { P.takeCut(); this.put(P); }); return null; }
      const o = P.step(dt, L0.cur); procPlace(P.s, P.moving);
      if (P.moving && (this.watchT -= dt) <= 0 && ctx.crowd && ctx.crowd.alarm) { this.watchT = pv('carry_watch_t'); ctx.crowd.alarm(pAt.x, pAt.z, pv('carry_watch_r'), pv('carry_watch_sev'), 'crash'); }
      return o;
    },
    end() { if (procMesh.parent) scene.remove(procMesh); for (const id of PROC_CAST) ctx.cast.release(id); },
    hud(P) {
      if (P.phase === 'rest') objective('The rest at the foot of the Salita', time(P.rest));
      else objective(P.held ? 'Back to your place behind Nonna Assunta: the procession waits' : STRETCH_P[P.i], `${Math.max(0, Math.round(P.left()))} m`);
      if (P.held) waypoint(P.slot); else { wp.x = route.path.x[route.path.n - 1]; wp.z = route.path.z[route.path.n - 1]; waypoint(wp); }
    },
  };

  // ================= m11 gale: Nico's boat out of the harbour and round the point to the Meltemi =================
  // Nico at the helm of his Concetta from the old jetty (a retry: from the harbour mouth), Lena aboard (stowed, she talks
  // 'o Russo in); the Meltemi on a pilot drifting at gale_drift toward the rocks off Punta Est, holding gale_hold off
  // them; the sea is the storm's (the rides read ctx.weather.sea). At her bow: 'ok', the leads ashore on the rocks by the
  // cave with both boats in the mouth (m11_cliffs plays there); capsized or aground: 'capsized' (a retry)
  const bowAt = { x: 0, z: 0 };
  const gale = {
    lead: 1, teleports: true, R: null, M: null, plan: null, settle: 0,
    make() { this.plan = galePlan(DRESSING); return createGale(this.plan); },
    ready: () => true,
    begin(P, resumed) {
      const S = story.state, tries = S.m && S.m.tries ? S.m.tries[P.ref] || 0 : 0, pl = this.plan, a = tries || resumed ? pl.mouth : pl.start;
      this.R = rideNamed(NICO_BOAT) || rideNamed('San Gennaro'); this.M = rideNamed(MELTEMI); this.settle = 0.6; home(this.R);
      fadeThen(() => {
        const R = this.R, M = this.M;
        offBoat(L0); offBoat(L1); freeLead(L0, 0); freeLead(L1, 1); stream(a.x, a.z);
        if (M) { unpilot(M); placeRide(M, pl.mel.x, pl.mel.z, pl.melYaw); ctx.pilot(M, { route: [[pl.mel.x, pl.mel.z], [pl.hold.x, pl.hold.z]], speed: pv('gale_drift') }); }
        if (R) { unpilot(R); placeRide(R, a.x, a.z, a.yaw); }
        stow(L0, true); L0.walker.place(a.x, 2, a.z, 0);
        if (R) ctx.mount(L1, { ride: R });
        view(Math.PI / 2 + a.yaw);
      });
    },
    tick(dt, P) {
      const R = this.R, M = this.M; if (!R) return 'ok';
      if (this.settle > 0) { this.settle -= dt; R.event = 0; follow(L0, R); return null; }
      let hit = onShoal(R); if (R.event) { hit = hit || boatHit(R.event, R.eventSpeed); R.event = 0; }
      follow(L0, R);
      if (M) { const h = (M.spec.L || 8) / 2; bowAt.x = M.pos.x + Math.cos(M.sim.yaw) * h; bowAt.z = M.pos.z - Math.sin(M.sim.yaw) * h; } else { bowAt.x = this.plan.hold.x; bowAt.z = this.plan.hold.z; }
      return P.step(dt, L1.ride === R ? R.pos : L1.cur, bowAt, hit);
    },
    end(o) {
      const R = this.R, C = ctx.places.get('punta_est_cave');
      if (o === 'ok' && C) {   // both boats in the cave's mouth, the leads ashore on its rocks (as m07's run to the cave)
        const tx = -C.out.z, tz = C.out.x, sd = (C.stand.x - C.face.x) * tx + (C.stand.z - C.face.z) * tz > 0 ? 1 : -1;
        fadeThen(() => { meltemiAtMouth(this.M); landAt('punta_est_cave', R, C.x + tx * sd * 12, C.z + tz * sd * 12, Math.atan2(-C.out.z, C.out.x), C); });
        return;
      }
      if (this.M) unpilot(this.M);   // (a retry places her again)
    },
    hud(P) { objective(P.d < 150 ? "Alongside the Meltemi's bow" : 'Out of the harbour and round the point to the Meltemi', Math.round(P.d / 10) * 10 + ' m'); waypoint(bowAt.x ? bowAt : this.plan.mel); },
  };
  let cliffsBack = false;   // after m11_cliffs: back to the old jetty (a fade), the boats at their moorings

  const HANDLERS = { archive_unseen: archive, lunch_break: lunch, carry, lane_chase: chase, tail_ciro: tail, cold_store: cold, escape, tail_tonino: tailT, record, lane_fight: fightM5, breakwater_fight: fightM9, search, delivery_drive: delivery, grove,
    to_cave: toCave, boat_chase: chaseB, ferry_race: ferryRace, port_check: portCheck, storm_roads: storm, fire, gale, procession: proc };
  const runner = createRunner(Object.fromEntries(Object.entries(HANDLERS).map(([k, h]) => [k, () => h.make()])));
  let H = null, ref = null, done = null, offered = null, offeredT = -1, waitUntil = null, waitNext = false;
  // in the stealth pieces a lead keeping still crouches (leads.js plays lead.piecePose in place of idle)
  const STEALTH = { archive_unseen: 1, lunch_break: 1, grove: 1 };
  function start(name, r) { const resumed = runner.resume; H = HANDLERS[name]; ref = r; runner.start(name, r); H.begin(runner.piece, resumed); if (STEALTH[name]) L0.piecePose = 'crouch'; }
  function finish(o) { const h = H, r = ref; H = null; ref = null; runner.stop(); L0.piecePose = null; h.end(o); if (o && o !== 'abort') done = { ref: r, outcome: o }; }
  const holds = (beat) => !!sceneWait(beat, ctx.clock);
  // pieces that follow the other lead's scene at once: the game cuts to their lead (m05: Lena runs from the lane while
  // the police come; the search for Nico, if any, is dropped as on any switch of lead)
  const CUT_TO = { search: 1 };
  let cutLead = -1;

  ctx.setpieces = {
    ferry: () => (ferryOn ? fAt : null),   // systems/audio.js: the car ferry of m08 ({ x, z, yaw, ramp, gone }) while she is shown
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
  // (review shots and probes) a lead put at x, z facing yaw with the world streamed there first; the running piece ended
  ctx.expose({ goto(x, z, yaw = 0, i = ctx.active) { const L = leads[i]; freeLead(L, i); stream(x, z); const sf = ctx.dressing && ctx.dressing.surfaceAt ? ctx.dressing.surfaceAt(x, z) : null; putLead(L, x, sf !== null && sf !== undefined ? sf : ctx.isl.height(x, z), z, yaw, 0); if (i === ctx.active) view(yaw); },
    pieceEnd(o) { if (H) finish(o); }, face(yaw) { ctx.cam.yaw = yaw; }, placeRide(name, x, z, yaw) { const R = rideNamed(name); if (R) placeRide(R, x, z, yaw); return !!R; }, sceneCast: (id) => ({ pov: SCENES[id].pov, cast: SCENES[id].cast, at: story.placeOf(SCENES[id].where && SCENES[id].where.feature) }), get spray() { return { on: sprayIs, n: sp.n, near: nearN, em: EM.length / 5, board: boardOn }; }, get sagra() { return { day: sagraDay, fest: sagraFest, parade: paradeOn, own: paradeOwn.length, staged: stagedId }; } });
  ctx.expose({ setpieces: ctx.setpieces, get piece() { return runner.piece; }, get floatMesh() { return floatMesh; }, get statueMesh() { return statueMesh; },
    // (probes) the escape's way: the scooters' route, or the boat's start, the harbour mouth and the RHIB
    get escapeFell() { return escape.fell || null; },
    get deliveryWay() { return delivery.route; },   // (tools/play.py drives it with keys)
    get ferryWay() { return ferryRace.route; }, get ferryOn() { return ferryOn; }, get ferryAt() { return fAt; }, get caveWay() { return toCave.way; }, get chaseWay() { return chaseB.way; },
    get escapeWay() { const e = escape; return e.kind === 'boat' && e.st ? [[e.st.start.x, e.st.start.z], [e.st.mouth.x, e.st.mouth.z], [e.st.rhib.x, e.st.rhib.z]] : e.route; } });

  // ?piecedemo=<stub> (with ?mission= for m02's): the beats before it played out by the engine, the lead switched, the
  // clock at the hour of the scene that follows it (review shots, profiles); the carry then walks itself
  let demo = q.get('piecedemo') || null; const demoW = demo === 'carry', demoE = demo === 'record', demoStatue = demo === 'statue', demoPlan = q.get('plan');
  const DEMO_OUT = { m05_bebe: 'fight', m09_guard: 'fight' };   // (the scene whose outcome the demoed piece needs)
  if (demoStatue) demo = null;
  function runDemo() {
    const S = story; let p = null;
    for (let k = 0; k < 60; k++) { const list = S.pending(); p = list.find((x) => x.beat.stub === demo) || null; const o = list.find((x) => x.beat.stub !== demo); if (!o) break; S.complete(o.ref, o.beat.stub ? Object.keys(o.beat.out).find((n) => o.beat.out[n] !== 'retry') : DEMO_OUT[o.beat.scene] || 'ok'); }
    if (!p) { demo = null; return; }
    ctx.active = HANDLERS[demo].lead; ctx.cam.init = false;
    let h = null; const def = p.mission.beats, flat = []; for (const b of def) if (b.tracks) for (const l of Object.values(b.tracks)) flat.push(...l); else flat.push(b);
    const i = flat.indexOf(p.beat); for (let j = i + 1; j < flat.length && h === null; j++) { const s = flat[j].scene && SCENES[flat[j].scene]; if (s && s.when && s.when.hours) h = s.when.hours[0]; }
    if (demo === 'tail_ciro') h = tail.hour() / 60 + 0.05;
    if (demo === 'delivery_drive') h = pv('dlv_ready');
    if (demo === 'search') h = SCENES.m05_hideout.when.hours[0];
    if (demo === 'ferry_race') h = SCENES.m08_call.when.hours[1];
    if (h !== null) ctx.clock = h * 60;
    if (demo === 'storm_roads') { const B = ctx.places.get('ticket_booths'), C = ctx.places.get('cold_stores'), st = B.stand; freeLead(L0, 0); stream(st.x, st.z); putLead(L0, st.x, groundY(st.x, st.z), st.z, Math.atan2(C.x - st.x, C.z - st.z), 0); view(Math.atan2(C.x - st.x, C.z - st.z)); }   // (at the booths, where it begins)
    if (HANDLERS[demo].teleports && !H) start(demo, p.ref);   // straight to its checkpoint (the tail waits for Nico on a scooter)
    demo = null;
  }

  // a scene beat on another date (m12's epilogue on Christmas Eve): the calendar jumps there with a fade, the clock to the
  // scene's first hour
  let dateT = 0;
  function dateStep(dt) {
    if ((dateT -= dt) > 0 || H || fading() || !ctx.calendar || !ctx.calendar.set) return; dateT = 0.5;
    if (ctx.dialogue && ctx.dialogue.active && ctx.dialogue.active()) return;
    for (const p of story.pending()) {
      const b = p.beat, d = b.date && STORY_DATES[b.date]; if (!d) continue;
      const c = ctx.calendar; if (c.y === d[0] && c.m === d[1] && c.d === d[2]) return;
      const s = b.scene && SCENES[b.scene], h = s && s.when && s.when.hours ? s.when.hours[0] : null;
      fadeThen(() => { c.set(d[0], d[1], d[2]); if (h !== null) ctx.clock = h * 60; }); return;
    }
  }

  // Z: skip the clock to what the objective waits for (a fade, then the time)
  ctx.onKey('KeyZ', () => {
    if (waitUntil === null || H || fadeT > 0 || (ctx.dialogue && ctx.dialogue.busy && ctx.dialogue.busy())) return;
    const to = waitUntil, next = waitNext || to <= ctx.clock;
    fadeThen(() => { if (next && ctx.calendar) ctx.calendar.next(); ctx.clock = to; });
  });

  return {
    step(dt) {
      if (warm) { if (ctx.frames > 3) { warm = false; if (!H) scene.remove(floatMesh); if (!H) scene.remove(marks); scene.remove(statueMesh); scene.remove(coolBox); if (!ferryOn) scene.remove(ferryMesh); if (!paradeOn) scene.remove(finMesh); statueOn = false;
        if (!sprayIs) scene.remove(sprayMesh); if (H !== fire) { scene.remove(fireFx.flames); scene.remove(fireFx.smoke); } if (H !== proc && stagedId !== 'm12_procession') scene.remove(procMesh); if (board && !boardOn) scene.remove(board); } }
      if (cutLead >= 0 && !H && fadeT <= 0) { const k = cutLead; cutLead = -1; fadeThen(() => { ctx.active = k; ctx.cam.init = false; }); }
      if (demo && ctx.frames > 30) runDemo();
      statueStep(); meltemiStep(dt); ferryStep(dt); sagraStep(); stagingStep(dt); boardStep(); sprayStep(dt); dateStep(dt);
      if (toninoOut && ctx.simTime > toninoOut) { toninoOut = 0; ctx.cast.release('tonino'); }
      if (cliffsBack && !H && !fading()) { cliffsBack = false; const C = ctx.places.get('punta_est_cave'), p = ctx.player(); if (C && Math.hypot(p.x - C.x, p.z - C.z) < 400) fadeThen(() => { const R = rideNamed(NICO_BOAT); if (R) { unpilot(R); sendHome(R); } const M = rideNamed(MELTEMI); if (M) unpilot(M); landAt('old_jetty', null); }); }
      if (fadeOff && !H && vanCar) { const p = vanCar.cur.p, c = ctx.camera.position; if (Math.hypot(p.x - c.x, p.z - c.z) > 150) { fadeOff = false; vanPlace(vanCar, escape.vanAt.x, escape.vanAt.z, Math.atan2(-escape.vanDir.z, escape.vanDir.x), false); } }
      if (!H && !fading()) return;   // nothing per step when no piece runs (the statue's and the van's checks aside)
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
      if (story.state && !story.state.m && story.flag('m12_done')) { waitUntil = null; objective('The story is told. The island is yours.', ''); waypoint(null); return; }   // the end: free in the world
      waitUntil = null;
      if (offered && ctx.simTime - offeredT < 0.6) { const h = HANDLERS[offered.stub]; if (h && h.wait && h.wait()) return; }
      // a scene beat that waits for its hour (m02's collision)
      const list = story.pending();
      const B = ctx.police && ctx.police.brain, busy = (ctx.dialogue && ctx.dialogue.active && ctx.dialogue.active()) || (ctx.fight && ctx.fight.active && ctx.fight.active()) || (B && B.arrest && B.arrest.phase === 'grapple');
      if (!busy) for (let i = 0; i < list.length; i++) { const b = list[i].beat; if (b.stub && CUT_TO[b.stub] && b.lead) { const k = b.lead === 'lena' ? 0 : 1; if (k !== ctx.active && cutLead < 0) cutLead = k; break; } }
      for (let i = 0; i < list.length; i++) {
        const b = list[i].beat; if (!holds(b)) continue;
        const w = sceneWait(b, ctx.clock); waitUntil = w.at; waitNext = w.next;
        const f = placeOf(b);
        objective(`Wait until ${hhmm(waitUntil)}${f ? ' at ' + placeName(f) : ''} (now ${hhmm(ctx.clock)})`, 'Z: wait');
        return;
      }
    },
    physics(dt) { windPush(dt); },
    frame(dt) { sprayFrame(dt); if (H && H.frame && runner.piece) H.frame(runner.piece); },
    stats: () => ({ piece: H && runner.piece ? runner.piece.name : '-' }),
    save: () => ({ setpieces: runner.save() }),
    load(data) { if (H) finish('abort'); runner.load(data.setpieces || null); },
  };
}
