// Rides: scooters and boats the leads can ride (and AI riders and helmsmen can pilot). The models are js/sim/vehicle/
// twowheel.js (a 125 cc step-through) and js/sim/boat.js (the gozzi, the coast guard RHIB, the poachers' fast boat), the
// pilots js/sim/pilot.js, the bodies and the harbour's solids js/phys/ride_body.js, the look js/render/rides.js.
// At the old jetty's root stands Nico's hire hut with its rack of four scooters, and three hire gozzi lie at the jetty
// (the San Gennaro among them); the coast guard RHIB lies at the lee mole, the fast boat Meltemi off the cold stores.
// A lead takes a ride with E (leads.js asks ctx.rideNear and ctx.mount), leaves it with E (scooters: stopped; boats: at
// a landing, moored there); a parked traffic scooter taken with E is reported as a theft. Tab leaves the other lead's
// ride where it is: a scooter on its stand, a boat moored or drifting slowly at sea. A scooter low-sides or throws its
// rider in a crash: the rider falls through ctx.fight.fall and the scooter slides and lies on its side.
// ?norides leaves it all out (performance comparisons); ?ridegrip=0.6 stands in for the weather's wet grip (review shots).
// Publishes: ctx.rides [{ id, kind: 'scooter' | 'boat', spec, sim, body, view, rider (a lead, an AI { look, walker },
//   or null), colour, name, pos { x, y, z }, ip { x, y, z, yaw, pitch, roll } (interpolated), plan, event, eventSpeed }],
//   ctx.rideOf(lead), ctx.mountOf(lead) -> { kind: 'car' | 'scooter' | 'boat' | null, colour, id },
//   ctx.addRide(spec | 'scooter' | 'gozzo' | 'sangennaro' | 'rhib' | 'fast', x, z, yaw) -> ride, ctx.pilot(ride, plan)
//   (plan { route: [[x, z], ...] } | { chase: target } | { flee: from } | null; target: a ride, a car, a lead or any
//   { x, z }; the pilot runs in this system's step), ctx.focusRide(), ctx.seaZone(x, z) -> { zone, kn },
//   ctx.rideNear(lead) -> { ride | traffic, d } | null, ctx.mount(lead, near), ctx.dismount(lead) -> bool
// Reads: ctx.leads, ctx.lead() (systems/leads.js: created after this one, read from the first step), ctx.cars, ctx.traffic
//   (near, take, restore), ctx.crowd (near), ctx.dressing (surfaceAt), ctx.fight (fall, carSeverity), ctx.police
//   (crime), ctx.weather (gripFactor(surface), sea { hs, dir, period }: optional, absent until the weather package).
// Saves: rides { list: [{ kind, spec, x, z, yaw, colour, fallen?, moored?, taken?, name? }], riding: [index per lead],
//   taken: [{ x, z }] (traffic scooters taken, found again by place) }
import { TwoWheel, scooterSpec, surfaceEnv } from '../../sim/vehicle/twowheel.js';
import { Boat, boatSpec, seaZones } from '../../sim/boat.js';
import { createPilot } from '../../sim/pilot.js';
import { createRideBody, createRideSolids, packRide, unpackRide, SEA, LAND } from '../../phys/ride_body.js';
import { createRidesView, riderPose, putRider } from '../../render/rides.js';
import { loadCharacter } from '../../render/characters.js';
import { createWalker } from '../foot.js';
import { DRESSING } from '../../../data/dressing.js';
import { surfaceAt } from '../../sim/world/dressing.js';
import { shoalDepth } from '../../sim/world/places.js';

const SEA0 = { hs: 0.3, dir: 0, period: 4 };
const FAR = 260, DRAW = 900, DRAW_S = 350;   // rides idle beyond FAR m (city-block distance) of the player sleep; none drawn beyond DRAW m of the camera
const HIRE_PAINTS = [0x5f93bf, 0xe6dcc0, 0xc4553f, 0x9ccab3];
const AI_CAST = ['m20', 'm07', 'm11', 'm09'];
const COLOUR_NAMES = [[0x5f93bf, 'light blue'], [0x8fb9c9, 'pale blue'], [0x9ccab3, 'pale green'], [0xe6dcc0, 'cream'], [0xc4553f, 'red'], [0xe1b64c, 'yellow'], [0xefebe3, 'white'], [0x8ea47d, 'green'], [0xd98c6c, 'orange'], [0x2f6f73, 'teal']];
const colourName = (c) => { let best = 'grey', bd = Infinity; for (const [h, n] of COLOUR_NAMES) { const d = Math.abs(((h >> 16) & 255) - ((c >> 16) & 255)) + Math.abs(((h >> 8) & 255) - ((c >> 8) & 255)) + Math.abs((h & 255) - (c & 255)); if (d < bd) { bd = d; best = n; } } return best; };
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export async function create(ctx) {
  const { q, RAPIER, world, isl, scene, down } = ctx;
  if (q.has('norides')) {
    ctx.rides = []; ctx.rideOf = () => null; ctx.focusRide = () => null; ctx.addRide = () => null; ctx.pilot = () => {}; ctx.seaZone = () => ({ zone: 'park', kn: 10 });
    ctx.mountOf = (L) => ({ kind: L && L.car ? 'car' : null, colour: null, id: L && L.car ? ctx.cars.indexOf(L.car) : null }); ctx.rideNear = () => null; ctx.mount = () => {}; ctx.dismount = () => false;
    return {};
  }
  const D = DRESSING, hire = D.hire || { rack: [], berths: [] };
  const RV = createRidesView(scene), kit = RV.kit;
  // the hire berths' dressing boats are already gone from the bake; nothing else is skipped
  const solids = createRideSolids(D), zones = seaZones(isl);
  const depth = (x, z) => Math.min(-isl.height(x, z), shoalDepth(D, x, z));   // the island's seabed, or a shoal's rocks above it
  const rides = [];
  // the ground a rider stands on or a scooter stands at: the island, or the set dressing's deck or steps above it
  const standY = (x, z) => { const h = isl.height(x, z), s = q.has('nodress') ? null : surfaceAt(D, x, z); return s !== null && s > h ? s : h; };
  const H = { d: 0, nx: 0, nz: 0 };

  // ---- adding rides ----
  function addRide(spec, x, z, yaw, opts = {}) {
    if (typeof spec === 'string') spec = spec === 'scooter' ? scooterSpec() : boatSpec(spec);
    const kind = spec.kind === 'scooter' ? 'scooter' : 'boat', id = rides.length;
    const y = kind === 'scooter' ? standY(x, z) : 0;
    const sim = kind === 'scooter' ? new TwoWheel(spec, x, z, yaw) : new Boat(spec, x, z, yaw);
    if (kind === 'scooter') sim.ridden = false;
    const body = createRideBody(RAPIER, world, kind, spec, x, y, z, yaw);
    const bt = kind === 'boat' ? { kind: spec.kind === 'gozzo' ? 'gozzo' : 'open', L: spec.L, B: spec.B, hull: opts.hull || (spec.kind === 'rhib' ? '#c9ccce' : spec.kind === 'fast' ? '#1f4f7a' : '#f1ede2'), accent: opts.accent || (spec.kind === 'rhib' ? '#e0661c' : spec.kind === 'fast' ? '#e9e6dc' : '#2f6f9a'), tubes: spec.kind === 'rhib' ? '#3a3e42' : null, jockey: spec.kind !== 'gozzo', tiller: spec.kind === 'gozzo' } : null;
    const R = { id, kind, spec, sim, body, view: kind === 'scooter' ? RV.addScooter() : RV.addBoat(bt), rider: null, colour: opts.colour ?? (kind === 'scooter' ? kit.paintAt(x, z) : 0xffffff), name: opts.name || null, home: opts.home || null,
      pos: { x, y, z }, prev: { x, y, z, yaw, pitch: 0, roll: 0 }, cur: { x, y, z, yaw, pitch: 0, roll: 0 }, ip: { x, y, z, yaw, pitch: 0, roll: 0 },
      plan: null, pilot: null, tgt: { x: 0, z: 0, vx: 0, vz: 0 }, me: { x, z, yaw, v: 0, spec }, input: kind === 'scooter' ? { throttle: 0, brake: 0, steer: 0 } : { throttle: 0, steer: 0 },
      event: 0, eventSpeed: 0, wake: kind === 'boat' ? rides.filter((r) => r.kind === 'boat').length : -1, spin: 0, taken: null, hitT: 0, dyn: kind === 'scooter' };
    if (kind === 'boat') sim.moored = !!opts.moored;
    rides.push(R); return R;
  }
  // Nico's hire rack, the three hire gozzi, the coast guard RHIB at the lee mole, the fast boat off the cold stores
  hire.rack.forEach((p, i) => addRide('scooter', p.x, p.z, p.yaw, { colour: HIRE_PAINTS[i % 4], home: { rack: i } }));
  // (the San Gennaro has the berth nearest the jetty's head, so she leaves and comes back without passing the others)
  const GOZZI = [['gozzo', 'Concetta', '#f3efe6', '#27607a'], ['sangennaro', 'Stella Maris', '#dfe7ea', '#b5362c'], ['sangennaro', 'San Gennaro', '#f1ede2', '#2f6f9a']];
  hire.berths.forEach((b, i) => { const g = GOZZI[i % 3]; addRide(g[0], b.x, b.z, b.yaw, { name: g[1], hull: g[2], accent: g[3], moored: true, home: { berth: i } }); });
  const seaSpot = (x0, z0, need, clear) => { for (let r = 0; r <= 40; r += 2) for (let a = 0; a < 6.28; a += r ? 0.5 / Math.max(1, r / 6) : 7) { const x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r; if (depth(x, z) >= need && !solids.solid(x, z, clear, H, SEA)) return { x, z }; } return { x: x0, z: z0 }; };
  const lee = D.decks.find((d) => d.kind === 'leemole');
  if (lee) { const sp = boatSpec('rhib'), a = Math.min(lee.L - 8, 26), cand = [-1, 1].map((sd) => ({ x: lee.x + lee.ux * a - lee.uz * sd * (lee.W / 2 + sp.B / 2 + 0.5), z: lee.z + lee.uz * a + lee.ux * sd * (lee.W / 2 + sp.B / 2 + 0.5) }));
    const p = cand.sort((u, v) => Math.hypot(u.x - 238, u.z + 782) - Math.hypot(v.x - 238, v.z + 782))[0];
    addRide('rhib', p.x, p.z, Math.atan2(-lee.uz, lee.ux), { name: 'coast guard RHIB', moored: true }); }   // bow toward the mole's head
  { const p = seaSpot(296, -828, 2.5, 4.5); addRide('meltemi', p.x, p.z, Math.PI / 2, { name: 'Meltemi', moored: true }); }   // off the cold stores, bow to the harbour mouth
  for (const R of rides) if (R.kind === 'boat') { R.sim.step(1 / 60, { sea: SEA0, t: 0 }); R.body.place(R.sim.x, R.sim.heave, R.sim.z, R.sim.yaw); }

  // ---- AI riders and helmsmen (our own characters, with a walker for when they fall) ----
  let castI = 0;
  async function aiRider(R) {
    const id = AI_CAST[castI++ % AI_CAST.length], look = await loadCharacter(id);
    look.root.traverse((o) => o.layers.set(1)); scene.add(look.root);
    const walker = createWalker(RAPIER, world, { x: R.pos.x, y: R.pos.y + 2, z: R.pos.z, sex: 'm' }); walker.setEnabled(false);
    const who = { look, walker, ai: true, pose: null }; who.pose = await riderPose(look, poseKind(R), seatOf(R)); return who;
  }
  const poseKind = (R) => (R.kind === 'scooter' ? 'scooter' : R.spec.kind === 'gozzo' ? 'gozzo' : 'console');
  // where a rider sits or stands, and reaches, in the ride's own frame (x forward, y up, z right)
  function seatOf(R) {
    if (R.kind === 'scooter') { const [sx, sy] = kit.seat, [gx, gy, gz] = kit.grips, [fx, fy, fz] = kit.floor; return { pelvis: [sx, sy + 0.09, 0], hands: [[gx, gy, -gz], [gx, gy, gz]], feet: [[fx, fy + 0.085, -fz], [fx, fy + 0.085, fz]], lean: 0.3 }; }
    const L = R.spec.L, fy = 0.08;
    if (R.spec.kind === 'gozzo') { const sh = 0.56 + R.spec.B * 0.06 + 0.08 + 0.12; return { stand: [-L / 2 + 1.2, fy, -0.45], hands: [null, [-L / 2 + 1.36, sh + 0.03, -0.02]], feet: null, lean: 0.14 }; }   // (the tiller's grip, js/render/dressing.js)
    const cz = 0.02 * L; return { pelvis: [cz - 0.6, fy + 0.86, 0], hands: [[cz - 0.32, fy + 0.98, -0.16], [cz - 0.32, fy + 0.98, 0.16]], feet: [[cz - 0.42, fy + 0.09, -0.3], [cz - 0.42, fy + 0.09, 0.3]], lean: 0.18, astride: true };
  }
  // the leads' poses, solved in the background once their characters are loaded (one per lead and kind)
  const leadPoses = new Map();
  const poseOf = (look, R) => {
    let m = leadPoses.get(look); if (!m) { m = {}; leadPoses.set(look, m); }
    const k = R.kind === 'scooter' ? 'scooter' : R.spec.kind === 'gozzo' ? 'gozzo' : 'console', p = m[k];
    if (p === undefined) { m[k] = null; riderPose(look, k, seatOf(R)).then((v) => { m[k] = v; }).catch((e) => console.warn('rides: pose', e)); return null; }
    return p;
  };

  // ---- mounting ----
  const travelBuf = [];
  function rideNear(L) {
    if (!L || L.car || L.ride) return null;
    const f = L.walker.feet(); let best = null, bd = Infinity;
    for (const R of rides) {
      if (R.rider || R.retired) continue;
      if (R.kind === 'scooter') { const d = Math.hypot(R.pos.x - f.x, R.pos.z - f.z); if (d < 1.7 && d < bd && Math.abs(R.sim.v) < 0.5) { bd = d; best = R; } }
      else { const s = R.sim, c = Math.cos(s.yaw), sn = Math.sin(s.yaw), dx = f.x - s.x, dz = f.z - s.z, a = dx * c - dz * sn, cc = dx * sn + dz * c;
        const da = Math.max(0, Math.abs(a) - R.spec.L / 2), dc = Math.max(0, Math.abs(cc) - R.spec.B / 2), d = Math.hypot(da, dc);
        if (d < 2.2 && d < bd && s.speed < 1.2) { bd = d; best = R; } }
    }
    if (best) return { ride: best, d: bd };
    // a parked traffic scooter within reach
    if (ctx.traffic && ctx.traffic.near && ctx.traffic.take) { const n = ctx.traffic.near(f.x, f.z, 1.8, travelBuf); let tb = null, td = Infinity; for (let i = 0; i < n; i++) { const o = travelBuf[i]; if (o.parked && o.kind === 'scooter') { const d = Math.hypot(o.x - f.x, o.z - f.z); if (d < td) { td = d; tb = o; } } } if (tb) return { traffic: { id: tb.id, x: tb.x, y: tb.y, z: tb.z, yaw: tb.yaw }, d: td }; }
    return null;
  }
  function mount(L, near) {
    let R = near.ride;
    if (!R && near.traffic) {
      const t = ctx.traffic.take(near.traffic.id); if (!t) return false;
      R = addRide('scooter', t.x, t.z, t.yaw, { colour: kit.paintAt(t.x, t.z) }); R.taken = { x: Math.round(t.x * 100) / 100, z: Math.round(t.z * 100) / 100, id: t.id };
      if (ctx.police && typeof ctx.police.crime === 'function') { try { ctx.police.crime({ kind: 'theft_vehicle', x: t.x, z: t.z, severity: 0.5, vehicle: { kind: 'scooter', colour: colourName(R.colour), plate: null }, by: L.name }); } catch (e) { console.warn('rides: police.crime', e); } }
    }
    if (!R || R.rider) return false;
    if (R.kind === 'scooter' && R.sim.fallen) R.sim.upright();   // picked up
    R.rider = L; L.ride = R; L.walker.setEnabled(false); L.look.root.visible = true; R.plan = null; R.pilot = null;
    if (R.kind === 'scooter') R.sim.ridden = true;
    poseOf(L.look, R); if (ctx.cam) ctx.cam.init = false;
    return true;
  }
  // stand a lead off a ride: beside a scooter (left), onto a landing beside a boat; false when there is nowhere to step
  function landing(R) {
    const s = R.sim, fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw), rx = -fz, rz = fx;
    for (const along of [0, -0.3, 0.3, -0.42, 0.42]) for (const sd of [-1, 1]) for (const out of [1.0, 1.6, 2.3]) {
      const x = s.x + fx * along * R.spec.L + rx * sd * (R.spec.B / 2 + out), z = s.z + fz * along * R.spec.L + rz * sd * (R.spec.B / 2 + out), y = standY(x, z);
      if (y > 0.4) return { x, y, z, yaw: Math.atan2(rx * sd, rz * sd) };
    }
    return null;
  }
  function dismount(L, force = false) {
    const R = L.ride; if (!R) return false;
    let at;
    if (R.kind === 'scooter') {
      if (!force && Math.abs(R.sim.v) > 1.5) return false;
      const s = R.sim, side = force ? s.fallSide || 1 : -1, rx = Math.sin(s.yaw), rz = Math.cos(s.yaw), x = R.pos.x + rx * side * 0.85, z = R.pos.z + rz * side * 0.85;
      at = { x, y: standY(x, z), z, yaw: Math.atan2(rx * side, rz * side) }; s.ridden = false; s.input.throttle = s.input.brake = s.input.steer = 0;
    } else {
      if (!force && R.sim.speed > 1.2) return false;
      // within a few metres of a free hire berth: warped in on the lines and tied up there, the lead stepping onto the
      // jetty; anywhere else, a landing within a stride of the side
      let berth = null, bd = 8; for (const b of hire.berths) { const d = Math.hypot(b.x - R.sim.x, b.z - R.sim.z); if (d < bd && !rides.some((o) => o !== R && o.kind === 'boat' && Math.hypot(o.sim.x - b.x, o.sim.z - b.z) < 2)) { bd = d; berth = b; } }
      if (berth) { R.sim.x = berth.x; R.sim.z = berth.z; R.sim.yaw = berth.yaw; R.body.place(berth.x, R.sim.heave, berth.z, berth.yaw); snap(R); at = { x: berth.step.x, y: berth.step.y, z: berth.step.z, yaw: R.sim.yaw }; }   // (a walker facing yaw looks along (sin, cos): the boat's starboard, the jetty)
      else { at = landing(R); if (!at) return false; }
      R.sim.moored = true; R.sim.u = R.sim.sv = R.sim.r = 0;
    }
    L.walker.place(at.x, at.y, at.z, at.yaw); L.walker.setEnabled(true); L.prev = L.walker.feet(); L.cur = { ...L.prev };
    R.rider = null; L.ride = null; if (ctx.cam) ctx.cam.init = false;
    // a taken traffic scooter left back in its own bay goes back to the traffic
    if (R.taken && R.kind === 'scooter' && Math.hypot(R.pos.x - R.taken.x, R.pos.z - R.taken.z) < 1.2 && ctx.traffic && ctx.traffic.restore) { ctx.traffic.restore(R.taken.id); R.retired = true; R.body.setEnabled(false); }
    return true;
  }

  // ---- piloting ----
  function pilot(R, plan) {
    if (!R) return;
    if (!plan) { R.plan = null; R.pilot = null; return; }
    let p = plan;
    if (plan.chase) { R.chaseOf = plan.chase; p = { ...plan, chase: R.tgt }; } else if (plan.flee) { R.chaseOf = plan.flee; p = { ...plan, flee: R.tgt }; } else R.chaseOf = null;
    R.plan = plan; R.pilot = createPilot(R.kind, p, R.kind === 'scooter' ? { roads: isl.roads } : { depth, draft: R.spec.draft, limit: (x, z) => (plan.chase && plan.hurry ? 99 : zones.at(x, z).kn) });   // a chaser in a hurry ignores the speed zones (systems/setpieces.js)
    if (R.kind === 'boat') R.sim.moored = false; else R.sim.ridden = true;
    if (!R.rider) { R.rider = { pending: true }; aiRider(R).then((who) => { if (R.rider && R.rider.pending) R.rider = who; else { scene.remove(who.look.root); who.walker.free(); } }).catch((e) => { console.warn('rides: AI rider', e); R.rider = null; }); }
  }
  // where a chased (or fled) target is and how it moves: a ride, a car, a lead, or a point
  function track(R) {
    const T = R.chaseOf, o = R.tgt; if (!T) return;
    if (T.sim && T.pos) { o.x = T.pos.x; o.z = T.pos.z; const s = T.sim; if (T.kind === 'scooter') { o.vx = Math.cos(s.yaw) * s.v; o.vz = -Math.sin(s.yaw) * s.v; } else { o.vx = Math.cos(s.yaw) * s.u; o.vz = -Math.sin(s.yaw) * s.u; } }
    else if (T.cur && T.cur.p && T.body) { o.x = T.cur.p.x; o.z = T.cur.p.z; const v = T.body.rb.linvel(); o.vx = v.x; o.vz = v.z; }
    else if (T.walker) { const p = T.ride ? T.ride.pos : T.car ? T.car.cur.p : T.cur; o.x = p.x; o.z = p.z; o.vx = T.cur && T.prev ? (T.cur.x - T.prev.x) / ctx.DT : 0; o.vz = T.cur && T.prev ? (T.cur.z - T.prev.z) / ctx.DT : 0; }
    else { o.x = T.x; o.z = T.z; o.vx = T.vx || 0; o.vz = T.vz || 0; }
  }

  // ---- the riders' falls ----
  function crash(R) {
    const s = R.sim, who = R.rider, sev = ctx.fight && ctx.fight.carSeverity ? ctx.fight.carSeverity(Math.max(s.v, 4)) : 0.6, dir = { x: s.slideX, z: s.slideZ };
    if (!who || who.pending) return;
    if (who.walker && !who.ai) { dismount(who, true); if (ctx.fight && typeof ctx.fight.fall === 'function') ctx.fight.fall(who, dir, sev); }
    else if (who.ai) {
      R.lostPlan = R.plan; R.lostT = 0; R.rider = null; R.plan = null; R.pilot = null; const p = R.pos, side = s.fallSide || 1, x = p.x + Math.sin(s.yaw) * side * 0.9, z = p.z + Math.cos(s.yaw) * side * 0.9;
      who.walker.place(x, standY(x, z), z, 0); who.walker.setEnabled(true); R.lostRider = who;
      if (ctx.fight && typeof ctx.fight.fall === 'function') ctx.fight.fall(who, dir, sev);
    }
  }
  // people in the scooter's way: they fall (ctx.fight), the scooter loses what it gives them, the police hear of it
  const crowdBuf = [], hitUid = new Int32Array(16).fill(-1), hitT = new Float32Array(16); let hitI = 0;
  function hitPeople(R) {
    const s = R.sim; if (!ctx.crowd || !ctx.crowd.near || Math.abs(s.v) < 2.5 || s.fallen) return;
    const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw), n = ctx.crowd.near(R.pos.x + fx * 0.6, R.pos.z + fz * 0.6, 1.1, crowdBuf);
    for (let i = 0; i < n; i++) {
      const p = crowdBuf[i]; if (!p) continue; let recent = false; for (let k = 0; k < 16; k++) if (hitUid[k] === p.uid && ctx.simTime - hitT[k] < 20) recent = true; if (recent) continue;   // once: not again while they are down
      hitUid[hitI] = p.uid; hitT[hitI] = ctx.simTime; hitI = (hitI + 1) % 16;
      if (ctx.fight && ctx.fight.fall) ctx.fight.fall({ crowd: p.uid }, { x: fx, z: fz }, ctx.fight.carSeverity(Math.abs(s.v)));
      if (R.rider && R.rider.walker && !R.rider.ai && ctx.police && ctx.police.crime) { try { ctx.police.crime({ kind: 'hit_person', x: p.x, z: p.z, severity: Math.min(1, Math.abs(s.v) / 14), injury: Math.abs(s.v) > 5, victim: p.uid }); } catch (e) { console.warn('rides: police.crime', e); } }
      const dv = Math.abs(s.v) * 0.3; s.v *= 0.7; R.lastHit = { kind: 'person', dv: +dv.toFixed(2), t: +ctx.simTime.toFixed(2) }; if (s.hit(dv)) crash(R);
    }
  }

  // someone on foot (a lead or an islander) in the scooter's path within the next few metres (an AI rider stops)
  const aheadBuf = [];
  function personAhead(R) {
    const s = R.sim, fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw), reach = 2 + Math.max(0, s.v) * 1.2;
    if (ctx.leads) for (const L of ctx.leads) { if (L.car || L.ride || !L.cur) continue; const dx = L.cur.x - R.pos.x, dz = L.cur.z - R.pos.z, a = dx * fx + dz * fz; if (a > 0.5 && a < reach && Math.abs(-dx * fz + dz * fx) < 1.0) return true; }
    if (!ctx.crowd || !ctx.crowd.near) return false;
    const n = ctx.crowd.near(R.pos.x + fx * reach / 2, R.pos.z + fz * reach / 2, reach / 2 + 1, aheadBuf);
    for (let i = 0; i < n; i++) { const p = aheadBuf[i]; if (!p) continue; const dx = p.x - R.pos.x, dz = p.z - R.pos.z, a = dx * fx + dz * fz, c = Math.abs(-dx * fz + dz * fx); if (a > 0.5 && a < reach && c < 1.0) return true; }
    return false;
  }

  // an AI rider thrown off: once the fall has played (about 6 s), back to the scooter on foot and on with the ride; if the
  // scooter is gone (taken, or far) or it takes too long, they walk off and are let go
  const LOST_IN = { fx: 0, fz: 0, run: false };
  function lostRider(R, dt) {
    const who = R.lostRider; R.lostT += dt; if (R.lostT < 6) return;
    const f = who.walker.feet(), dx = R.pos.x - f.x, dz = R.pos.z - f.z, d = Math.hypot(dx, dz);
    if (R.rider || d > 30 || R.lostT > 40) {   // let go: out of the scene
      if (R.lostT > 46 || R.rider) { scene.remove(who.look.root); who.walker.free(); R.lostRider = null; return; }
      LOST_IN.fx = -dx / (d || 1); LOST_IN.fz = -dz / (d || 1); who.walker.step(dt, LOST_IN); return;
    }
    if (d < 1.3 && !R.sim.v) {   // back on: the scooter picked up, the plan taken up again
      who.walker.setEnabled(false); R.sim.upright(); R.lostRider = null; R.rider = who; pilot(R, R.lostPlan); R.lostPlan = null; return;
    }
    LOST_IN.fx = dx / d; LOST_IN.fz = dz / d; who.walker.step(dt, LOST_IN);
  }

  // ---- interpolation ----
  const readCur = (R) => {
    const c = R.cur;
    if (R.kind === 'scooter') { const s = R.sim; c.x = R.pos.x; c.y = R.pos.y; c.z = R.pos.z; c.yaw = s.yaw; c.roll = s.lean; c.pitch = R.pitch || 0; }
    else { const s = R.sim; c.x = s.x; c.y = s.heave; c.z = s.z; c.yaw = s.yaw; c.pitch = s.pitch; c.roll = s.roll; R.pos.x = s.x; R.pos.y = s.heave; R.pos.z = s.z; }
  };
  const snap = (R) => { readCur(R); Object.assign(R.prev, R.cur); Object.assign(R.ip, R.cur); };
  rides.forEach(snap);

  // ---- publish ----
  const focusRide = () => (ctx.lead ? ctx.lead().ride || null : null);
  ctx.rides = rides; ctx.addRide = (spec, x, z, yaw, opts) => { const R = addRide(spec, x, z, yaw, opts); snap(R); return R; }; ctx.pilot = pilot; ctx.focusRide = focusRide;
  ctx.rideOf = (L) => (L && L.ride) || null; ctx.seaZone = (x, z) => zones.at(x, z);
  ctx.mountOf = (L) => { if (!L) return { kind: null, colour: null, id: null }; if (L.car) return { kind: 'car', colour: (L.car.spec.look && L.car.spec.look.paint) ?? null, id: ctx.cars.indexOf(L.car) }; if (L.ride) return { kind: L.ride.kind, colour: L.ride.colour, id: L.ride.id }; return { kind: null, colour: null, id: null }; };
  ctx.rideNear = rideNear; ctx.mount = mount; ctx.dismount = (L) => dismount(L);
  // for set pieces (systems/setpieces.js): put a ride at a checkpoint; end a pilot and send its AI rider home
  ctx.placeRide = (R, x, z, yaw) => { unpackRide(R, { x, z, yaw, moored: true }); R.event = 0; const y = R.kind === 'scooter' ? standY(x, z) : R.sim.heave; if (R.kind === 'scooter') { R.pos.y = y; R.sim.ridden = false; } R.pos.x = x; R.pos.z = z; R.body.place(x, y, z, yaw); snap(R); };
  ctx.unpilot = (R) => { if (!R) return; const who = R.rider; pilot(R, null); if (who && who.ai) { R.rider = null; scene.remove(who.look.root); who.walker.free(); } else if (who && who.pending) R.rider = null; };
  ctx.expose({ rides, ridesView: RV, rideNear: () => rideNear(ctx.lead()), mountRide: () => { const n = rideNear(ctx.lead()); return n ? mount(ctx.lead(), n) : false; }, dismountRide: () => dismount(ctx.lead()), seaZone: (x, z) => ({ ...zones.at(x, z) }), pilotRide: pilot });

  // ---- step: inputs, pilots, the models; physics: the bodies; post: read back, collisions ----
  // the other boats are solid to a boat too (their hulls as boxes)
  let selfB = null;
  const hulls = (x, z, r, o) => {
    let best = 0;
    for (const R of rides) {
      if (R.kind !== 'boat' || R === selfB || R.retired) continue;
      const s = R.sim, c = Math.cos(s.yaw), sn = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z, a = dx * c - dz * sn, cc = dx * sn + dz * c, ha = R.spec.L / 2, hc = R.spec.B / 2;
      if (Math.abs(a) > ha + r || Math.abs(cc) > hc + r) continue;
      const qa = Math.max(-ha, Math.min(ha, a)), qc = Math.max(-hc, Math.min(hc, cc)); let na, nc, d;
      if (qa !== a || qc !== cc) { const ea = a - qa, ec = cc - qc, l = Math.hypot(ea, ec); if (l >= r) continue; na = ea / l; nc = ec / l; d = r - l; } else { const pa = ha - Math.abs(a), pc = hc - Math.abs(cc); if (pa < pc) { na = Math.sign(a) || 1; nc = 0; d = pa + r; } else { na = 0; nc = Math.sign(cc) || 1; d = pc + r; } }
      if (d > best) { best = d; o.d = d; o.nx = na * c + nc * sn; o.nz = -na * sn + nc * c; }
    }
    return best > 0;
  };
  const envS = { mu: 0.85, crr: 0.012, grade: 0, wet: false }, envB = { depth, solid: (x, z, r, o) => solids.solid(x, z, r, o, SEA) || hulls(x, z, r, o), sea: { hs: 0.3, dir: 0, period: 4 }, t: 0 };
  const shelter = (x, z) => { const d = Math.hypot(x - 205, z + 855); return d < 120 ? 0.35 : d > 220 ? 1 : 0.35 + 0.65 * (d - 120) / 100; };
  const pending = [];   // taken traffic scooters to find again after a load
  const gripTest = +(q.get('ridegrip') || 1) || 1;   // ?ridegrip=0.6: the grip the weather would give, before the weather exists (review shots)
  const times = new Float32Array(600); let ti = 0, tn = 0;
  let pendingT = 0;
  return {
    step(dt) {
      const t0 = performance.now(), L = ctx.lead ? ctx.lead() : null, w = ctx.weather, sea = (w && w.sea) || SEA0, pp = ctx.player ? ctx.player() : rides[0].pos;
      if (pending.length && ctx.traffic && ctx.traffic.near && ++pendingT < 600) for (let i = pending.length - 1; i >= 0; i--) { const p = pending[i], n = ctx.traffic.near(p.x, p.z, 0.8, travelBuf); for (let k = 0; k < n; k++) { const o = travelBuf[k]; if (o.parked && o.kind === 'scooter') { ctx.traffic.take(o.id); const R = rides.find((r) => r.taken && Math.hypot(r.taken.x - p.x, r.taken.z - p.z) < 0.8); if (R) R.taken.id = o.id; pending.splice(i, 1); break; } } }
      envB.t = ctx.simTime;
      for (const R of rides) {
        if (R.retired) continue;
        // nobody near and nobody aboard: its body is switched off and its model left alone (a boat lies still)
        const idle = !R.rider && !R.pilot && (R.kind === 'boat' ? R.sim.moored || R.sim.speed < 0.05 : !R.sim.fallen && R.sim.v === 0);
        const far = idle && Math.abs(R.pos.x - pp.x) + Math.abs(R.pos.z - pp.z) > FAR;
        if (far !== !!R.asleep) { R.asleep = far; R.body.setEnabled(!far); if (!far) R.body.place(R.pos.x, R.kind === 'boat' ? R.sim.heave : R.pos.y, R.pos.z, R.sim.yaw); }
        if (far) continue;
        if (R.kind === 'scooter') { const dyn = !idle; if (dyn !== !!R.dyn) { R.dyn = dyn; R.body.setDynamic(dyn); } }
        const s = R.sim, who = R.rider, played = who && who === L && !ctx.auto;
        if (R.kind === 'scooter') {
          const inp = R.input;
          if (played) { inp.throttle = down('KeyW', 'ArrowUp') ? 1 : 0; inp.brake = down('KeyS', 'ArrowDown') || down('Space') ? 1 : 0; inp.steer = 0.9 * ((down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0)); }   // a key held asks for 90 % of the lean cap, short of the scrape
          else if (R.pilot && who && !who.pending) { R.pilot.control(s, inp); if (R.plan.route && personAhead(R)) { inp.throttle = 0; inp.brake = 1; } }   // AI riders on a route give way to people
          else if (R.pilot) { inp.throttle = 0; inp.brake = 1; inp.steer = 0; }
          else { inp.throttle = 0; inp.brake = who ? 1 : 0; inp.steer = 0; }
          if (R.pilot) track(R);
          s.input = inp;
          if (!who && !s.fallen && s.v === 0) {   // standing on its stand: nothing to do unless a car runs into it
            for (const c of ctx.cars) { const p = c.cur.p, dx = R.pos.x - p.x, dz = R.pos.z - p.z; if (Math.abs(dx) + Math.abs(dz) > c.spec.body.length / 2 + 2) continue;
              const q = c.cur.q, fx = 1 - 2 * (q.y * q.y + q.z * q.z), fz = 2 * (q.x * q.z - q.w * q.y), fl = Math.hypot(fx, fz) || 1, a = (dx * fx + dz * fz) / fl, cc = (-dx * fz + dz * fx) / fl;   // the car's own x (forward) in the world
              if (Math.abs(a) > c.spec.body.length / 2 + 0.5 || Math.abs(cc) > c.spec.body.width / 2 + 0.45) continue;   // its body within half a metre of the scooter
              const v = c.body.rb.linvel(); if (s.knock(v.x, v.z)) { R.lastHit = { kind: 'knocked', t: +ctx.simTime.toFixed(2) }; break; } }
            continue;
          }
          const surf = isl.groundSurface(R.pos.x, R.pos.z), onDeck = R.pos.y > isl.height(R.pos.x, R.pos.z) + 0.05;
          surfaceEnv(onDeck ? 'cobble' : surf, w && w.gripFactor ? w.gripFactor(onDeck ? 'cobble' : surf) : gripTest, envS); envS.grade = R.grade || 0;
          s.step(dt, envS);
          if (s.event && who) { R.lastHit = { kind: s.event === 1 ? 'lowside' : 'thrown', t: +ctx.simTime.toFixed(2), lean: +s.lean.toFixed(2), mu: +envS.mu.toFixed(2), v: +s.v.toFixed(2) }; crash(R); }
          hitPeople(R);
        } else {
          if (!who && s.moored && !R.pilot) { R.bob = true; continue; }   // tied up, nobody aboard: it only bobs (frame)
          R.bob = false;
          const inp = R.input, me = R.me;
          if (played) { inp.throttle = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0); inp.steer = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0); if (inp.throttle) s.moored = false; }
          else if (R.pilot && who && !who.pending) { track(R); me.x = s.x; me.z = s.z; me.yaw = s.yaw; me.v = s.u; me.aground = s.aground; R.pilot.control(me, inp); }
          else { inp.throttle = 0; inp.steer = 0; }
          s.input = inp;
          const sh = shelter(s.x, s.z); envB.sea.hs = sea.hs * sh; envB.sea.dir = sea.dir; envB.sea.period = sea.period;
          selfB = R; s.step(dt, envB); selfB = null;
          // left at sea (nobody at the helm, or a lead who is not being played): it drifts slowly with the sea
          if ((!who || (!played && !R.pilot)) && !s.moored && s.speed < 0.3) { s.x += Math.cos(sea.dir) * 0.06 * dt; s.z += Math.sin(sea.dir) * 0.06 * dt; }
          if (s.event) { R.event = s.event; R.eventSpeed = s.eventSpeed; }
          R.body.follow(s.x, s.heave, s.z, s.yaw);
        }
      }
      for (const R of rides) if (R.lostRider) lostRider(R, dt);
      times[ti] = performance.now() - t0; ti = (ti + 1) % 600; tn = Math.min(600, tn + 1);
    },
    physics(dt) {
      for (const R of rides) {
        if (R.kind !== 'scooter' || R.retired || R.asleep) continue;
        const s = R.sim;
        if (!R.dyn) continue;   // standing: a kinematic obstacle where it is
        const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw), hw = s.spec.wheelbase / 2;
        const yf = R.body.ground(R.pos.x + fx * hw, R.pos.z + fz * hw, R.pos.y), yr = R.body.ground(R.pos.x - fx * hw, R.pos.z - fz * hw, R.pos.y);
        const gy = yf !== null && yr !== null ? (yf + yr) / 2 : yf ?? yr;
        if (yf !== null && yr !== null) { R.grade = (yf - yr) / (2 * hw); R.pitch = Math.atan(R.grade); }
        if (s.fallen) R.body.drive(s.slideX * s.v, s.slideZ * s.v, s.spin, gy, dt);
        else R.body.drive(fx * s.v, fz * s.v, s.omega, gy, dt);
      }
    },
    post(dt) {
      const t0 = performance.now();
      for (const R of rides) {
        if (R.retired || R.asleep || R.bob) continue;
        Object.assign(R.prev, R.cur);
        if (R.kind === 'scooter' && R.dyn) {
          const s = R.sim, b = R.body.read(R.bodyRead || (R.bodyRead = {}));
          const cx = s.fallen ? s.slideX * s.v : Math.cos(s.yaw) * s.v, cz = s.fallen ? s.slideZ * s.v : -Math.sin(s.yaw) * s.v;
          R.pos.x = b.x; R.pos.y = b.y; R.pos.z = b.z; s.x = b.x; s.z = b.z;
          if (!s.fallen) s.yaw = b.yaw;
          // the quay's edge and the stepped passages: walls for rides
          for (let k = 0; k < 2; k++) { const fx = Math.cos(s.yaw) * k * 0.7, fz = -Math.sin(s.yaw) * k * 0.7;
            if (solids.solid(s.x + fx, s.z + fz, 0.45, H, LAND)) { s.x += H.nx * H.d; s.z += H.nz * H.d; R.pos.x = s.x; R.pos.z = s.z; R.body.place(s.x, R.pos.y, s.z, s.yaw); const vn = -(cx * H.nx + cz * H.nz); if (vn > 0) { R.lastHit = { kind: 'solid', dv: +vn.toFixed(2), t: +ctx.simTime.toFixed(2) }; if (s.fallen) s.v = 0; else { s.v *= 0.2; if (s.hit(vn) && R.rider) crash(R); } } } }
          // what the physics did to the speed (a car, a wall, a person on foot in the way)
          const lost = Math.hypot(cx - b.vx, cz - b.vz);
          if (lost > 0.8 && Math.hypot(cx, cz) > 0.5 && !s.fallen) { R.lastHit = { kind: 'body', dv: +lost.toFixed(2), t: +ctx.simTime.toFixed(2), x: +b.x.toFixed(1), z: +b.z.toFixed(1) }; const along = b.vx * Math.cos(s.yaw) - b.vz * Math.sin(s.yaw); if (R.rider) { if (s.hit(lost) && R.rider) crash(R); } s.v = Math.abs(along) < Math.abs(s.v) ? along : s.v; }
          if (!R.rider && !s.fallen && Math.hypot(b.vx, b.vz) > 2) { s.v = Math.hypot(b.vx, b.vz); s.fall(1); s.slideX = b.vx / s.v; s.slideZ = b.vz / s.v; }   // knocked over where it stood
        }
        readCur(R);
        // a lead riding: their own position follows the ride (the traffic, the crowd and the police read it)
        if (R.rider && R.rider.walker && !R.rider.ai && R.rider.cur) { const L = R.rider; L.prev.x = L.cur.x; L.prev.y = L.cur.y; L.prev.z = L.cur.z; L.cur.x = R.pos.x; L.cur.y = R.pos.y; L.cur.z = R.pos.z; }
      }
      times[(ti + 599) % 600] += performance.now() - t0;
    },
    frame(dt, a) {
      RV.begin();
      let nearS = false; const now = ctx.simTime, cam = ctx.camera.position, night = ctx.env ? ctx.env.night : 0, w0 = ctx.weather, bobK = ((w0 && w0.sea) || SEA0).hs / 0.3;
      for (const R of rides) {
        const dcam = Math.abs(R.pos.x - cam.x) + Math.abs(R.pos.z - cam.z);
        if (R.retired || dcam > (R.kind === 'scooter' ? DRAW_S : DRAW)) continue;   // (a scooter is a speck beyond DRAW_S; a boat is lost in the sea's haze beyond DRAW)
        if (R.kind === 'scooter' && dcam < 90) nearS = true;
        const p = R.prev, c = R.cur, ip = R.ip;
        ip.x = p.x + (c.x - p.x) * a; ip.y = p.y + (c.y - p.y) * a; ip.z = p.z + (c.z - p.z) * a; ip.yaw = p.yaw + wrap(c.yaw - p.yaw) * a; ip.pitch = p.pitch + (c.pitch - p.pitch) * a; ip.roll = p.roll + (c.roll - p.roll) * a;
        const who = R.rider;
        if (R.kind === 'scooter') {
          const s = R.sim; R.spin += s.v * dt;
          RV.scooter(R.view, ip.x, ip.y, ip.z, ip.yaw, ip.pitch, ip.roll, R.spin, s.fallen ? 0 : s.steerA, R.colour, who && !who.pending && !s.fallen ? (night > 0.3 ? 1.4 : 0.6) : 0, s.input.brake > 0.1);
          if (who && !who.pending) { const pose = who.ai ? who.pose : poseOf(who.look, R); if (pose) { putRider(who.look, pose, ip.x, ip.y, ip.z, ip.yaw, ip.pitch, ip.roll); RV.helmet(who.look, who.ai ? 0x3a3f45 : who.name === 'Lena' ? 0xe9e7e1 : 0x17191b); who.look.root.visible = true; } else who.look.root.visible = false; }
        } else {
          const s = R.sim;
          const dc = Math.abs(ip.x - cam.x) + Math.abs(ip.z - cam.z); R.far = R.far ? dc > 45 : dc > 52;
          // tied up: the slow bob of the moored boats (the dressing's), scaled by the sea and the harbour's shelter
          if (R.bob && dcam > 160 && R.view.vis) { RV.boat(R.view, ip.x, ip.y, ip.z, ip.yaw, ip.pitch, ip.roll, true, 0); continue; }   // far: still, as it was
          if (R.bob) { const k = bobK * shelter(ip.x, ip.z), t = ctx.simTime, ph = R.id * 1.7; ip.y = k * 0.035 * Math.sin(t * 1.1 + ph); ip.pitch = k * 0.012 * Math.sin(t * 0.9 + ph * 1.3); ip.roll = k * 0.02 * Math.sin(t * 0.7 + ph * 2); }
          RV.boat(R.view, ip.x, ip.y, ip.z, ip.yaw, ip.pitch, ip.roll, R.far && !who, !s.moored && night > 0.2 ? 1 : 0);
          if (R.wake >= 0) RV.wake(R.wake, ip.x, ip.z, ip.yaw, Math.abs(s.u), R.spec.B, R.spec.L * 0.48, now, s.spray, R.spec.L);
          if (who && !who.pending) { const pose = who.ai ? who.pose : poseOf(who.look, R); if (pose) { putRider(who.look, pose, ip.x, ip.y, ip.z, ip.yaw, ip.pitch, ip.roll); who.look.root.visible = true; } else who.look.root.visible = false; }
        }
      }
      for (const R of rides) if (R.lostRider && R.lostT >= 6) { const who = R.lostRider, f = who.walker.feet(), st = who.walker.state, lk = who.look;
        lk.root.position.set(f.x, f.y, f.z); lk.root.rotation.set(0, st.yaw, 0); lk.play(st.speed > 0.15 ? 'walk' : 'idle', 0.25); lk.update(dt); }
      RV.shadows(nearS); RV.end(night, ctx.camera);
    },
    stats: () => { const a = Array.from(times.subarray(0, tn)).sort((x, y) => x - y); return { rides: rides.length, ridesActive: rides.filter((R) => R.rider || (R.kind === 'boat' ? !R.sim.moored : R.sim.v !== 0)).length, ridesStepP95: tn ? +a[Math.floor(0.95 * (tn - 1))].toFixed(3) : 0, ...RV.stats() }; },
    save: () => ({ rides: { list: rides.filter((R) => !R.retired).map(packRide), riding: (ctx.leads || []).map((L) => (L.ride ? rides.filter((R) => !R.retired).indexOf(L.ride) : -1)), taken: rides.filter((R) => R.taken && !R.retired).map((R) => ({ x: R.taken.x, z: R.taken.z })) } }),
    load(data) {
      const S = data.rides; if (!S || !Array.isArray(S.list)) return;
      S.list.forEach((rec, i) => {
        let R = rides[i];
        if (!R || R.kind !== rec.kind || (R.spec.id || R.spec.kind) !== rec.spec) R = addRide(rec.spec === 'scooter' ? 'scooter' : rec.spec, rec.x, rec.z, rec.yaw, { colour: rec.colour, name: rec.name });
        unpackRide(R, rec);
        let y = R.pos.y; if (R.kind === 'scooter') { y = standY(rec.x, rec.z); R.pos.x = rec.x; R.pos.y = y; R.pos.z = rec.z; R.sim.ridden = false; }
        R.body.place(rec.x, R.kind === 'scooter' ? y : R.sim.heave, rec.z, rec.yaw); snap(R);
      });
      for (const t of S.taken || []) pending.push({ x: t.x, z: t.z });
      (S.riding || []).forEach((idx, i) => { const L = ctx.leads && ctx.leads[i], R = rides[idx]; if (!L || idx < 0 || !R || R.rider) return; L.car = null; R.rider = L; L.ride = R; if (R.kind === 'scooter') R.sim.ridden = true; L.walker.setEnabled(false); L.look.root.visible = true; });
    },
  };
}
