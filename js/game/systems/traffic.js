// Traffic: the island's moving and parked vehicles (js/sim/traffic: lane graph, IDM drivers, junctions, parking, the
// live ring around the player), drawn as a batched fleet (js/render/fleet.js: moving vehicles written per frame, parked
// ones as static instances, full detail within about 28 m of the camera and low detail beyond), with kinematic
// colliders on the nearest so the player's car and the people on foot cannot pass through them. The traffic treats the
// player's cars, the leads on foot and the crowd's people in the road as leaders (it stops for them). Regenerated,
// never saved. ?notraffic leaves it out, ?farshadow=0 takes the far parked vehicles out of the sun's shadow
// (performance comparisons); ?fleetshow stands one of each kind in the lane nearest the start (review shots).
// Publishes: ctx.traffic { near(x, z, r, out) -> n (out filled with { x, y, z, yaw, hx, hz, speed, len, wid, length,
//   width, kind, parked, id }; pooled records, no allocation), laneAt(x, z) -> { id, road, name, oneWay, hx, hz, lat,
//   width, main, cls } or null (one reused object), connectors (where a lane's dead end is carried through to a street
//   over open ground: scenery should leave them clear), stats(), take(id) -> { x, y, z, yaw, kind, paint, id } | null
//   (a parked vehicle hidden for a rideable one in its place), restore(id) }
// Reads: ctx.cars (systems/vehicles.js), ctx.rides (systems/rides.js: ridden scooters, optional), ctx.player(), ctx.leads
//   (systems/leads.js), ctx.crowd.near (the crowd, optional),
//   ctx.camera, ctx.clock, ctx.DATE, ctx.env.night, ctx.buildings, ctx.weather.traffic (systems/weather.js, optional: the
//   rain's speed and volume multipliers, handed to the simulation as env.speedK and env.volumeK).
// Physics group: traffic colliders are members of TRAFFIC (0x0008) only, so wheel and foot rays (GROUND_ONLY) pass
// through them while car bodies and walkers still collide with them.
import * as THREE from 'three';
import { buildLanes } from '../../sim/traffic/lanes.js';
import { createTraffic, trafficMass, KIND_NAMES } from '../../sim/traffic/traffic.js';
import { idmAccel } from '../../sim/traffic/idm.js';
import { createFleet, createConnectorStrips } from '../../render/fleet.js';
import { hashStr } from '../../sim/rng.js';

export const GROUP_TRAFFIC = 0x0008;

// ?auto: the scripted loop (shell's lanePath) runs a quarter of the road's width right of the centre line and knows
// nothing of parked cars; where a kerb-parked car would clip a car on it, move the loop over (at most 1.7 m), eased
// along the path, so the scripted driver squeezes past as the traffic does
function keepLoopClear(loop, T) {
  const P = loop.pts, M = P.length, shift = new Float32Array(M), tmp = [];
  for (let i = 0; i < M; i++) {
    const a = P[(i - 1 + M) % M], b = P[(i + 1) % M], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, hx = (b.x - a.x) / l, hz = (b.z - a.z) / l, p = P[i];
    tmp.length = 0; T.parkedNear(p.x, p.z, 6, (c) => tmp.push(c));
    for (const c of tmp) {
      const dx = c.x - p.x, dz = c.z - p.z, along = dx * hx + dz * hz, right = dx * -hz + dz * hx;
      if (Math.abs(along) > c.len / 2 + 2.5 || right <= 0) continue;
      const need = 0.82 + 0.45 - (right - c.wid / 2);   // our half width plus clearance, less the room there is
      if (need > shift[i]) shift[i] = Math.min(1.7, need);   // up to the middle of a one-way street
    }
  }
  const sm = new Float32Array(M);
  for (let i = 0; i < M; i++) { let m = 0; for (let k = -8; k <= 8; k++) m = Math.max(m, shift[(i + k + M) % M] * (1 - Math.abs(k) / 9)); sm[i] = m; }
  for (let i = 0; i < M; i++) {
    if (!sm[i]) continue;
    const a = P[(i - 1 + M) % M], b = P[(i + 1) % M], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, hx = (b.x - a.x) / l, hz = (b.z - a.z) / l;
    P[i].x += hz * sm[i]; P[i].z -= hx * sm[i];   // to the left
  }
}
const COLLIDERS = 12;     // kinematic boxes on the nearest vehicles, moving or parked
const COLLIDE_R = 45;     // within this distance of the player
const OBST_MAX = 96;      // leaders handed to the simulation: the player's cars, the leads on foot, people in the road
const PARKED_R = 160;     // parked cars drawn within this distance of the camera
const MOVING_R = 300;     // moving ones within this (they are specks beyond)
const LOD_IN = 26, LOD_OUT = 30;   // full detail within LOD_IN of the camera, low detail beyond LOD_OUT (between: as it was)

export async function create(ctx) {
  const { q, RAPIER, world, isl, scene, camera } = ctx;
  if (q.has('notraffic')) { ctx.traffic = { near: (x, z, r, out) => { out.length = 0; return 0; }, laneAt: () => null, stats: () => ({}) }; return {}; }
  ctx.say('Building the traffic…', true);
  const tb0 = performance.now();
  const G = buildLanes(isl, { buildings: ctx.buildings });
  // under ?auto no double parking (the scripted driver does not overtake)
  const T = createTraffic(G, isl, { seed: (hashStr(ctx.DATE.join('-')) & 0xffff) || 1, buildings: ctx.buildings, max: 80, doubleParking: !ctx.auto });
  // no parked car where the leads' cars stand
  for (const c of ctx.cars) T.clearParking(c.cur.p.x, c.cur.p.z, 6);
  if (ctx.auto) keepLoopClear(ctx.testLoop, T);
  createConnectorStrips(scene, isl, G.connectors);   // the connectors paved like their lanes
  const tb1 = performance.now(), fleet = await createFleet(scene, {}), buildMs = [Math.round(tb1 - tb0), Math.round(performance.now() - tb1)];   // sim, then fleet (riders load in parallel with nothing else)
  if (q.get('farshadow') === '0') fleet.meshes[4].castShadow = false;   // (measurement: far parked vehicles without the sun's shadow)

  // ---- what the traffic sees: the player's cars, the leads on foot, the crowd's people in the road ----
  const ob = { n: 0, x: new Float32Array(OBST_MAX), z: new Float32Array(OBST_MAX), vx: new Float32Array(OBST_MAX), vz: new Float32Array(OBST_MAX), hx: new Float32Array(OBST_MAX), hz: new Float32Array(OBST_MAX), len: new Float32Array(OBST_MAX), wid: new Float32Array(OBST_MAX), car: new Uint8Array(OBST_MAX), id: new Int16Array(OBST_MAX) };
  const fw = new THREE.Vector3(), crowdBuf = [];
  const addOb = (x, z, vx, vz, hx, hz, len, wid, car, id = -1) => { if (ob.n >= OBST_MAX) return; const k = ob.n++; ob.x[k] = x; ob.z[k] = z; ob.vx[k] = vx; ob.vz[k] = vz; ob.hx[k] = hx; ob.hz[k] = hz; ob.len[k] = len; ob.wid[k] = wid; ob.car[k] = car ? 1 : 0; ob.id[k] = id; };
  function fillObstacles(px, pz) {
    ob.n = 0;
    for (let ci = 0; ci < ctx.cars.length; ci++) {
      const c = ctx.cars[ci], p = c.cur.p; if (Math.abs(p.x - px) > 150 || Math.abs(p.z - pz) > 150) continue;
      fw.set(1, 0, 0).applyQuaternion(c.cur.q); const l = Math.hypot(fw.x, fw.z) || 1, v = c.body.rb.linvel();
      addOb(p.x, p.z, v.x, v.z, fw.x / l, fw.z / l, c.spec.body.length, c.spec.body.width, true, ci);
    }
    // ridden or moving scooters (systems/rides.js) as vehicles their size; their riders are not people on foot
    if (ctx.rides) for (const R of ctx.rides) { if (R.kind !== 'scooter' || R.retired || (!R.rider && !R.sim.v)) continue; const p = R.pos; if (Math.abs(p.x - px) > 150 || Math.abs(p.z - pz) > 150) continue;
      const s = R.sim, hx = Math.cos(s.yaw), hz = -Math.sin(s.yaw), v = s.fallen ? 0 : s.v; addOb(p.x, p.z, hx * v, hz * v, hx, hz, s.spec.length, s.spec.width, true); }
    if (ctx.leads) for (const L of ctx.leads) { if (L.car || L.ride || !L.cur || (ctx.interior && ctx.interior(L))) continue; addOb(L.cur.x, L.cur.z, (L.cur.x - L.prev.x) / ctx.DT, (L.cur.z - L.prev.z) / ctx.DT, 1, 0, 0.6, 0.6, false); }
    const C = ctx.crowd;
    if (C && typeof C.near === 'function') {
      let n = C.near(px, pz, 110, crowdBuf); if (typeof n !== 'number') n = crowdBuf.length;
      for (let i = 0; i < n; i++) { const p = crowdBuf[i]; if (!p || p.inRoad === false) continue; const r = p.r || 0.3; addOb(p.x, p.z, p.vx || 0, p.vz || 0, 1, 0, 2 * r, 2 * r, false); }
    }
  }

  // ---- out of sight: outside the view, or far ----
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), tv = new THREE.Vector3();
  const visible = (x, y, z) => { const dx = x - camera.position.x, dz = z - camera.position.z, d2 = dx * dx + dz * dz; if (d2 > 450 * 450) return false; if (d2 < 30 * 30) return true; tv.set(x, y + 1, z); return frustum.containsPoint(tv); };
  const env = { x: 0, z: 0, date: ctx.DATE, minute: ctx.clock, visible, obst: ob, fill: true };

  // ---- kinematic colliders on the nearest vehicles ----
  const groups = (GROUP_TRAFFIC << 16) | 0xffff;
  const pool = [];
  for (let i = 0; i < COLLIDERS; i++) {
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -200 - i * 5, 0));
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(1.8, 0.7, 0.8).setCollisionGroups(groups).setFriction(0.6).setRestitution(0.1), rb);
    rb.setEnabled(false); pool.push({ rb, col, who: null, on: false, keep: false, fresh: false, dyn: false, dynT: 0, lx: 0, ly: 0, lz: 0, lyaw: 0 });
  }
  const cand = [], candD = [], fresh = [], half = { x: 0, y: 0, z: 0 }, pos = { x: 0, y: 0, z: 0 }, rot = { x: 0, y: 0, z: 0, w: 1 };
  const parkedCand = (c) => { if (c.on) cand.push(c); };
  function assignColliders(px, pz) {
    cand.length = 0; fresh.length = 0;
    for (const a of T.agents) if (a.active && Math.abs(a.x - px) < COLLIDE_R && Math.abs(a.z - pz) < COLLIDE_R) cand.push(a);
    T.parkedNear(px, pz, COLLIDE_R, parkedCand);
    candD.length = cand.length; for (let i = 0; i < cand.length; i++) { const c = cand[i]; candD[i] = (c.x - px) ** 2 + (c.z - pz) ** 2; }
    for (const p of pool) p.keep = !!p.dyn;   // a shoved car keeps its box
    // the nearest few keep their boxes; the newly near get free ones
    for (let k = 0; k < Math.min(COLLIDERS, cand.length); k++) {
      let bi = -1, bd = Infinity; for (let i = 0; i < cand.length; i++) if (candD[i] < bd) { bd = candD[i]; bi = i; }
      if (bi < 0) break; const c = cand[bi]; candD[bi] = Infinity;
      let slot = null; for (const p of pool) if (p.who === c) { slot = p; break; }
      if (slot) slot.keep = true; else fresh.push(c);
    }
    for (const c of fresh) { let slot = null; for (const p of pool) if (!p.keep) { slot = p; break; } if (!slot) break; slot.keep = true; slot.who = c; slot.fresh = true; }
    for (const p of pool) if (!p.keep) { if (p.on) { p.rb.setEnabled(false); p.on = false; } p.who = null; }
  }
  // the boxes follow their vehicles; a box whose vehicle has not moved is left alone (a parked car's box, once placed,
  // costs the physics nothing more), and one whose vehicle has gone is switched off at once
  function placeColliders() {
    for (const p of pool) {
      if (!p.keep || !p.who || p.dyn) continue;
      const c = p.who;
      if (c.active === false || c.on === false) { if (p.on) { p.rb.setEnabled(false); p.on = false; } p.who = null; p.keep = false; continue; }
      if (!p.fresh && p.on && c.x === p.lx && c.y === p.ly && c.z === p.lz && c.yaw === p.lyaw) continue;
      const h = T.dims[c.kind][2], yaw = c.yaw;
      half.x = c.len / 2; half.y = h / 2; half.z = c.wid / 2;
      pos.x = c.x; pos.y = c.y + h / 2 + 0.05; pos.z = c.z; rot.x = 0; rot.y = Math.sin(yaw / 2); rot.z = 0; rot.w = Math.cos(yaw / 2);
      if (p.fresh || !p.on) { p.col.setHalfExtents(half); p.rb.setTranslation(pos, true); p.rb.setRotation(rot, true); p.rb.setEnabled(true); p.on = true; p.fresh = false; }
      else { p.rb.setNextKinematicTranslation(pos); p.rb.setNextKinematicRotation(rot); }
      p.lx = c.x; p.ly = c.y; p.lz = c.z; p.lyaw = c.yaw;
    }
  }

  // ---- ?auto: the scripted driver (vehicles.js) follows traffic: its throttle and brake are limited by IDM against
  // the vehicle ahead on its path (this step runs after the vehicles' step and before the handling model) ----
  const nearBuf = [], aw = new THREE.Vector3(); let ai = 0;
  function followTraffic(c) {
    const P = ctx.testLoop.pts, M = P.length, p = c.cur.p, inp = c.sim.input; if (!inp) return;
    let best = ai, bd = Infinity; for (let k = -5; k < 40; k++) { const q = P[(((ai + k) % M) + M) % M], d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd) { bd = d; best = ai + k; } }
    ai = ((best % M) + M) % M;
    aw.set(1, 0, 0).applyQuaternion(c.cur.q); const hl = Math.hypot(aw.x, aw.z) || 1, hx = aw.x / hl, hz = aw.z / hl, lv = c.body.rb.linvel(), v = Math.max(0, lv.x * hx + lv.z * hz);
    const reach = Math.max(40, (v * v) / 4 + 25), half = c.spec.body.width / 2, len2 = c.spec.body.length / 2;
    const n = T.near(p.x, p.z, reach + 10, nearBuf);
    let gap = Infinity, vl = 0;
    for (let i = 0; i < n; i++) {
      const o = nearBuf[i], dx = o.x - p.x, dz = o.z - p.z; if (dx * hx + dz * hz < -2) continue;
      // nearest point of the path ahead
      let bq = Infinity, along = 0, dirx = hx, dirz = hz;
      for (let k = 0, s = 0; k < 60 && s < reach; k++) { const a = P[(ai + k) % M], b = P[(ai + k + 1) % M], d = (o.x - a.x) ** 2 + (o.z - a.z) ** 2; if (d < bq) { bq = d; along = s; const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; dirx = (b.x - a.x) / l; dirz = (b.z - a.z) / l; } s += Math.hypot(b.x - a.x, b.z - a.z); }
      const cr = Math.abs(o.hx * dirz - o.hz * dirx), side = o.wid / 2 * Math.sqrt(1 - cr * cr) + o.len / 2 * cr;
      if (Math.sqrt(bq) - side - half > 0.05) continue;   // beside the path, not on it
      const g = along - len2 - (o.len / 2) * Math.sqrt(1 - cr * cr) - o.wid / 2 * cr;
      if (g < gap) { gap = g; vl = o.speed * (o.hx * dirx + o.hz * dirz); }
    }
    if (gap === Infinity) return;
    const v0 = Math.max(1, inp.target || v), acc = idmAccel(v, v0, Math.max(0.1, gap), v - vl);
    if (acc < -0.3) { inp.throttle = 0; inp.brake = Math.max(inp.brake, Math.min(1, -acc / 8)); }
    else if (acc < 0.5) inp.throttle = Math.min(inp.throttle, 0.2);
  }

  // ---- a hit is not a wall: a traffic car struck by one of the player's cars faster than 5 km/h (closing speed)
  // becomes a dynamic body with its real mass for a few seconds, so momentum is exchanged and it is shoved and slides
  // with tyre-like friction; then it rejoins its lane if it is still on its line, or is left there as an obstruction ----
  let touching = false; const onContact = (m) => { if (m.numContacts() > 0) touching = true; };
  const HIT_V = 5 / 3.6, KIN = RAPIER.RigidBodyType.KinematicPositionBased, DYN = RAPIER.RigidBodyType.Dynamic;
  function checkHits() {
    for (const p of pool) {
      const a = p.who; if (!p.on || p.dyn || !a || a.active === undefined || !a.active) continue;   // moving traffic only
      for (const c of ctx.cars) {
        const cp = c.cur.p; if (Math.abs(cp.x - a.x) > 9 || Math.abs(cp.z - a.z) > 9) continue;
        const v = c.body.rb.linvel(), dx = a.x - cp.x, dz = a.z - cp.z, dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl, av = a.back ? -a.v : a.v;
        const closing = ((v.x - a.hx * av) * ux + (v.z - a.hz * av) * uz);
        // the player's car driving into it (not traffic brushing past a car that stands)
        if (closing < HIT_V || v.x * ux + v.z * uz < HIT_V) continue;
        // about to touch (within the next 0.1 s, the boxes projected on the line between them) or touching: turn the
        // struck car dynamic before the contact is solved, so the impact is shared rather than stopped dead
        aw.set(1, 0, 0).applyQuaternion(c.cur.q); const cl = Math.hypot(aw.x, aw.z) || 1, chx = aw.x / cl, chz = aw.z / cl;
        const ext = (hx, hz, L, W) => (L / 2) * Math.abs(hx * ux + hz * uz) + (W / 2) * Math.abs(-hz * ux + hx * uz);
        const gap = dl - ext(chx, chz, c.spec.body.length, c.spec.body.width) - ext(a.hx, a.hz, a.len, a.wid);
        touching = false; if (gap > 0.05) { if (gap > closing * 0.1 + 0.05) continue; } else { world.contactPair(c.body.rb.collider(0), p.col, onContact); if (!touching && gap > -0.3) continue; }
        T.hold(a); p.dyn = true; p.dynT = 0;
        p.rb.setBodyType(DYN, true); p.col.setMass(trafficMass(a.kind)); p.col.setFriction(0.9);
        p.rb.setEnabledRotations(false, true, false, true); p.rb.setLinearDamping(0.2); p.rb.setAngularDamping(2);
        p.rb.setLinvel({ x: a.hx * av, y: 0, z: a.hz * av }, true); p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        hits++; break;
      }
    }
  }
  let hits = 0, baysDone = false, bayCount = 0; const asg = { x: 1e9, z: 1e9, n: 0 };
  const anyShoved = () => { for (const p of pool) if (p.dyn) return true; return false; };
  function shoved(dt) {
    for (const p of pool) {
      if (!p.dyn) continue;
      const a = p.who, t = p.rb.translation(), q = p.rb.rotation(), v = p.rb.linvel(), h = T.dims[a.kind][2];
      p.dynT += dt;
      if (a.active) T.setPose(a, t.x, t.y - h / 2 - 0.05, t.z, 2 * Math.atan2(q.y, q.w));
      // a player's car still against it: it stays dynamic (a kinematic box taken back to its lane would kick the car)
      touching = false; for (const c of ctx.cars) world.contactPair(c.body.rb.collider(0), p.col, onContact);
      if (!a.active || (p.dynT > 1.5 && Math.hypot(v.x, v.z) < 0.3 && !touching) || p.dynT > 6) {
        p.rb.setBodyType(KIN, true); p.rb.setEnabledRotations(true, true, true, true); p.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        p.dyn = false;
        if (a.active && (touching || !T.recover(a))) { T.obstruct(a); p.who = null; p.rb.setEnabled(false); p.on = false; }
      }
    }
  }

  // ---- interface ----
  const LA = { id: 0, road: '', name: '', oneWay: false, hx: 1, hz: 0, lat: 0, width: 0, main: false, cls: '' };
  const near = (x, z, r, out) => { const n = T.near(x, z, r, out); for (let i = 0; i < n; i++) { const o = out[i]; o.length = o.len; o.width = o.wid; } return n; };
  ctx.traffic = {
    near,
    laneAt(x, z) { const l = G.laneAt(x, z); if (!l) return null; const s = l.seg; LA.id = s.id; LA.road = s.road.id; LA.name = s.road.name; LA.oneWay = s.oneWay; LA.hx = l.hx; LA.hz = l.hz; LA.lat = l.lat; LA.width = s.width; LA.main = s.main; LA.cls = s.cls; return LA; },
    stats: () => T.stats(),
    // a parked vehicle (near()'s id) taken away, for a rideable one in its place (js/game/systems/rides.js), and back
    take(id) { const c = T.take(-1 - id); if (!c) return null; SY.len = -1; return { x: c.x, y: c.y, z: c.z, yaw: c.yaw, kind: KIND_NAMES[c.kind], paint: c.paint, id }; },
    restore(id) { if (T.restore(-1 - id)) SY.len = -1; },
    connectors: G.connectors, graph: G, sim: T, colliders: pool, fleet, get show() { return show; }, get simTime() { return ctx.simTime; },   // (probes)
  };
  ctx.expose({ traffic: ctx.traffic });

  // ---- step timing (p95 over the last 600 steps) ----
  const times = new Float32Array(600); let ti = 0, tn = 0;
  const p95 = () => { if (!tn) return 0; const a = Array.from(times.subarray(0, tn)).sort((x, y) => x - y); return +a[Math.floor(0.95 * (tn - 1))].toFixed(3); };

  // ?fleetshow: one vehicle of each kind standing in the lane nearest the start, lamps as if driving (review shots)
  const show = q.has('fleetshow') ? (() => { const l = G.laneAt(ctx.start.x, ctx.start.z); if (!l) return null; const sg = l.seg; let i = 0; while (i < sg.n - 2 && sg.s[i] < l.s + 6) i++; return { x: sg.x, z: sg.z, y: sg.y, n: sg.n, i }; })() : null;
  let nightNow = 0;
  // where this system's time goes (worst and over-5-ms counts, for the soak's stats)
  const PT = { step: [0, 0], coll: [0, 0], frame: [0, 0], sync: [0, 0] }, tim = (a, ms) => { if (ms > a[0]) a[0] = ms; if (ms > 5) a[1]++; };
  // parked vehicles are static instances: synced when the camera has moved 2 m, when the parked set has changed, or
  // twice a second (vehicles appearing or leaving out of sight), never written per frame
  const SY = { x: 1e9, y: 0, z: 1e9, len: -1, age: 0 };
  const syncParked = (c) => { if (!c.on) return; const d = Math.hypot(c.x - SY.x, c.y - SY.y, c.z - SY.z), was = fleet.isFar(c); fleet.parked(c, was === null ? d > (LOD_IN + LOD_OUT) / 2 : was ? d > LOD_IN : d > LOD_OUT); };
  return {
    step(dt) {
      const ts0 = performance.now();
      const pp = ctx.player(); env.x = pp.x; env.z = pp.z; env.minute = ctx.clock;
      if (ctx.weather) { env.speedK = ctx.weather.traffic.speed; env.volumeK = ctx.weather.traffic.volume; }
      if (ctx.story && ctx.story.quiet && ctx.story.quiet()) env.volumeK = 0; else if (!ctx.weather) env.volumeK = 1;   // streets closed to new traffic in a procession window   // rain: slower and fewer (systems/weather.js)
      pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
      fillObstacles(pp.x, pp.z);
      const t0 = performance.now();
      T.step(dt, env); env.fill = false;
      times[ti] = performance.now() - t0; ti = (ti + 1) % times.length; tn = Math.min(tn + 1, times.length);
      // the set-dressing's marked bays (created after this system; absent under ?nodress), filled once they appear
      // A bay whose vehicle would stand in the straight run-out ahead of the player's start (60 m, the car's width and
      // a margin) is left empty, so driving straight off the start does not end in a parked van (a game rule, not data)
      if (!baysDone && ctx.dressing && ctx.dressing.bays) {
        baysDone = true; const S = ctx.start, D = T.dims;
        bayCount = T.addBays(ctx.dressing.bays.filter((b) => {
          const dx = b.x - S.x, dz = b.z - S.z, ahead = dx * S.fwd.x + dz * S.fwd.z, side = dx * S.right.x + dz * S.right.z;
          const d = D[b.kind === 'scooter' ? 4 : 2], c = Math.abs(Math.cos(b.yaw || 0) * S.fwd.x - Math.sin(b.yaw || 0) * S.fwd.z), half = (d[0] * Math.sqrt(Math.max(0, 1 - c * c)) + d[1] * c) / 2;
          return !(ahead > 0 && ahead < 60 && Math.abs(side) - half < 1.3);
        }));
      }
      if (ctx.auto) followTraffic(ctx.cars[0]);
      // which vehicles have boxes: chosen again when the player has moved 1.5 m, every sixth step, or while a struck
      // car is being shoved; the boxes follow their vehicles every step
      const tc0 = performance.now();
      if (Math.abs(pp.x - asg.x) + Math.abs(pp.z - asg.z) > 1.5 || ++asg.n >= 6 || anyShoved()) { asg.x = pp.x; asg.z = pp.z; asg.n = 0; assignColliders(pp.x, pp.z); }
      placeColliders(); checkHits();
      tim(PT.step, performance.now() - ts0); tim(PT.coll, performance.now() - tc0);
    },
    post(dt) { shoved(dt); },
    frame(dt, alpha) {
      const tf0 = performance.now();
      if (ctx.frames % 10 === 0) nightNow = ctx.env.night;
      const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
      fleet.begin();
      for (const a of T.agents) {
        if (!a.active) continue;
        const x = a.px + (a.x - a.px) * alpha, z = a.pz + (a.z - a.pz) * alpha, y = a.py + (a.y - a.py) * alpha;
        if (Math.abs(x - cx) > MOVING_R || Math.abs(z - cz) > MOVING_R) continue;
        const d = Math.hypot(x - cx, y - cy, z - cz); a.far = a.far ? d > LOD_IN : d > LOD_OUT;
        let dy = a.yaw - a.pyaw; if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
        fleet.moving(a.kind, x, y, z, a.pyaw + dy * alpha, a.ppitch + (a.pitch - a.ppitch) * alpha, a.paint, a.spin, a.brake, a.helmet, a.rider, a.back, a.far);
      }
      if (Math.abs(cx - SY.x) + Math.abs(cz - SY.z) > 2 || T.parked.length !== SY.len || ++SY.age >= 15) {
        SY.x = cx; SY.y = cy; SY.z = cz; SY.len = T.parked.length; SY.age = 0;
        const tp0 = performance.now(); fleet.parkedBegin(); T.parkedNear(cx, cz, PARKED_R, syncParked); fleet.parkedEnd(); tim(PT.sync, performance.now() - tp0);
      }
      // ?fleetshow: one of each kind in the lane, a scooter with its rider, and one standing on the kerb beside it
      if (show) {
        for (let k = 0; k < 5; k++) { const i = Math.min(show.n - 2, show.i + 4 * k), x = show.x[i], z = show.z[i], hx = show.x[i + 1] - x, hz = show.z[i + 1] - z; fleet.moving(k, x, show.y[i], z, Math.atan2(-hz, hx), 0, [0x2d5f8a, 0xe9e7e1, 0x8c2f2a, 0x5b6b48, 0xd9a441][k], ctx.simTime * 3, k === 2, k === 4, 0, false, false); }
        const i = Math.min(show.n - 2, show.i + 22), x = show.x[i], z = show.z[i], hx = show.x[i + 1] - x, hz = show.z[i + 1] - z, l = Math.hypot(hx, hz) || 1;
        fleet.still(4, x - hz / l * 1.2, show.y[i], z + hx / l * 1.2, Math.atan2(-hz, hx) + 0.35, 0, 0x5f93bf);
      }
      fleet.end(nightNow);
      tim(PT.frame, performance.now() - tf0);
    },
    stats: () => { const s = T.stats(), f = fleet.stats(); return { trafficBuildMs: buildMs, trafficMoving: s.moving, trafficParked: f.parkedNear + f.parkedFar, trafficParkedNear: f.parkedNear, trafficInstances: f.instances, trafficColliders: pool.filter((p) => p.on).length, trafficHits: hits, trafficBays: bayCount, trafficStepP95: p95(), trafficRingKm: s.ringKm, trafficTimes: Object.fromEntries(Object.entries(PT).map(([k, v]) => [k, [+v[0].toFixed(1), v[1]]])) }; },
  };
}
