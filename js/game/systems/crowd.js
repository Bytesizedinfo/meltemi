// The islanders: people in the streets around the player (js/sim/peds/peds.js) drawn in two tiers (js/render/crowd.js),
// with capsules for the nearest few so the player on foot cannot walk through them. The crowd is regenerated, not
// saved. ?nocrowd leaves it out (performance comparisons); ?crowdcap=N people at most; ?crowdnear=N skinned characters
// at most (0: all batched); ?crowdnearr=m distance in metres for the skinned tier; ?crowdlod=m distance beyond which
// the batched tier draws the reduced meshes.
// Publishes: ctx.crowd { near(x, z, r, out) -> n: out[0..n-1] = { x, z, vx, vz, r, inRoad, uid, fx, fz } (no
//   allocation: the objects are the crowd's own and stay valid until the next step; uid a person's own id, (fx, fz)
//   the way they face), person(uid) -> that record or null once they have gone (the police's witnesses), hits[0..nHits()-1]
//   (people a vehicle touched in the last step: { uid, x, z (the push, unit), speed }), alarm(x, z,
//   radius, severity 0..1, kind 'crash' | 'fight' | 'danger'), count(), stats(), hold(uid) -> { av: avatar id, x, y,
//   z, yaw } | null and release(uid, x, z, yaw) (the fight system takes a person over for a fight or a fall) }
//   People a vehicle touches fall and get up through ctx.fight.fall (systems/fight.js) when that is there.
// Reads: ctx.player(), ctx.leads, ctx.lead() (systems/leads.js), ctx.cars (systems/vehicles.js), ctx.traffic.near
//   (the traffic package, optional), ctx.dressing.seats, .obstacles, .paths and .surfaceAt (the set-dressing package,
//   optional: people walk on its promenade and walkways, at the heights of its decks),
//   ctx.camera, ctx.clock, ctx.DATE, ctx.weather.walk (systems/weather.js, optional: handed to the simulation as env.outK).
import * as THREE from 'three';
import { createPeds } from '../../sim/peds/peds.js';
import { hashStr } from '../../sim/rng.js';
import { createCrowd } from '../../render/crowd.js';
import { GROUP_CHARACTER } from '../foot.js';

// the cast: Rocketbox townspeople of all ages and both sexes, two children; police and the leads are not in it
const CAST = ['f01', 'f02', 'f04', 'f05', 'f11', 'f14', 'f17', 'f13', 'm01', 'm03', 'm07', 'm09', 'm11', 'm13', 'm20', 'mc01'];
const CAPSULES = 6, CAPSULE_R = 4;   // capsules for the people within 4 m of the player on foot, at most six

export async function create(ctx) {
  let festK = 1;   // a feast day's factor on how many are out (ctx.crowd.festival)
  const { q, RAPIER, world, isl, buildings, camera, scene, renderer, DT } = ctx;
  if (q.has('nocrowd')) return {};
  const look = await createCrowd(scene, { renderer, cast: CAST, nearSlots: q.has('crowdnear') ? +q.get('crowdnear') : 10, nearIn: q.has('crowdnearr') ? +q.get('crowdnearr') : undefined, lodFar: q.has('crowdlod') ? +q.get('crowdlod') : undefined, shadowNear: 4, say: ctx.say });
  if (!look) return {};   // nothing could be loaded (logged): the game runs on without islanders
  const dress = ctx.dressing;
  const peds = createPeds({ isl, buildings, cast: look.cast, seed: hashStr(ctx.DATE.join('-')) & 0xffff, cap: q.has('crowdcap') ? +q.get('crowdcap') : null, paths: dress && dress.paths, surfaceAt: dress && dress.surfaceAt });
  if (dress) { if (dress.seats) peds.setSeats(dress.seats); if (dress.obstacles) peds.setObstacles(dress.obstacles); }
  look.warmUp(true);

  // ---- what the crowd sees each step: the player, the leads on foot, the cars (the player's and the traffic) ----
  const leadsBuf = [0, 1].map(() => ({ x: 0, z: 0, vx: 0, vz: 0 }));
  const VMAX = 64, vehBuf = Array.from({ length: VMAX }, () => ({ x: 0, z: 0, dx: 1, dz: 0, speed: 0, length: 4, width: 1.7, isCar: true })), tBuf = [];
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), tv = new THREE.Vector3();
  const env = { clock: 0, summer: true, player: { x: 0, z: 0, vx: 0, vz: 0 }, leads: leadsBuf, nLeads: 0, vehicles: vehBuf, nVehicles: 0, nMoving: 0,
    visible: (x, y, z) => { tv.set(x, y, z); const d = tv.distanceTo(camera.position); return d < 140 && frustum.containsPoint(tv); } };
  const month = ctx.DATE[1]; env.summer = month >= 6 && month <= 9;
  const NOT_CAR = /scooter|moto|bike|three|ape|bus|truck/i;
  function readTraffic(px, pz, k0) {
    const T = ctx.traffic; if (!T || typeof T.near !== 'function') return k0;
    let n = T.near(px, pz, 120, tBuf); if (typeof n !== 'number') n = tBuf.length;
    let k = k0; env.nMoving = -1;
    for (let i = 0; i < n && k < VMAX; i++) {
      const v = tBuf[i], o = vehBuf[k]; if (!v) continue;
      if (v.parked && env.nMoving < 0) env.nMoving = k;   // the traffic lists its moving vehicles first, then the parked
      o.x = v.x ?? (v.p && v.p.x) ?? 0; o.z = v.z ?? (v.p && v.p.z) ?? 0;
      // heading: a unit vector if given, else an angle in the cars' frame (forward = (cos h, -sin h), as ctx.start.yaw)
      if (v.dx !== undefined && v.dz !== undefined) { o.dx = v.dx; o.dz = v.dz; }
      else if (v.hx !== undefined && v.hz !== undefined) { o.dx = v.hx; o.dz = v.hz; }
      else { const h = v.heading ?? v.yaw ?? 0; o.dx = Math.cos(h); o.dz = -Math.sin(h); }
      const l = Math.hypot(o.dx, o.dz) || 1; o.dx /= l; o.dz /= l;
      o.speed = Math.abs(v.speed ?? v.v ?? 0); if ((v.speed ?? 0) < 0) { o.dx = -o.dx; o.dz = -o.dz; }
      o.length = v.length ?? v.len ?? 4; o.width = v.width ?? 1.7; o.isCar = !NOT_CAR.test(v.kind || '');
      k++;
    }
    return k;
  }
  function fillEnv() {
    const pp = ctx.player(); env.clock = ctx.clock; env.player.x = pp.x; env.player.z = pp.z;
    env.outK = (ctx.weather ? ctx.weather.walk : 1) * festK; env.summer = ctx.DATE[1] >= 6 && ctx.DATE[1] <= 9;   // rain keeps people in (systems/weather.js: the share still out walking); the season follows the calendar
    env.nLeads = 0;
    for (const L of ctx.leads) { if (L.car || (ctx.interior && ctx.interior(L))) continue; const o = leadsBuf[env.nLeads++]; o.x = L.cur.x; o.z = L.cur.z; o.vx = (L.cur.x - L.prev.x) / DT; o.vz = (L.cur.z - L.prev.z) / DT; }
    let k = 0;
    for (const c of ctx.cars) {
      if (k >= VMAX) break; const o = vehBuf[k++], qq = c.cur.q, p = c.cur.p;
      let fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y); const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
      const vf = c.sim.vf || 0; o.x = p.x; o.z = p.z; o.dx = vf < 0 ? -fx : fx; o.dz = vf < 0 ? -fz : fz; o.speed = Math.abs(vf); o.length = c.spec.body.length; o.width = c.spec.body.width; o.isCar = true;
    }
    env.nVehicles = readTraffic(env.player.x, env.player.z, k); if (env.nMoving < 0) env.nMoving = env.nVehicles;
  }

  // ---- capsules (characters group) for the people nearest the player on foot. Their solver groups match nothing:
  // the walker's character controller is stopped by them, but a car's body is not (it would stop dead on a kinematic
  // post); what a car does to a person is the crowd's own rule (pushed clear and staggering) ----
  const capsules = [];
  for (let i = 0; i < CAPSULES; i++) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -400 - i * 3, 0));
    const col = world.createCollider(RAPIER.ColliderDesc.capsule(0.62, 0.25).setCollisionGroups((GROUP_CHARACTER << 16) | 0xffff).setSolverGroups((GROUP_CHARACTER << 16) | 0x0000), body);
    col.setEnabled(false); capsules.push({ body, col, person: -1 });
  }
  const pick = new Int16Array(CAPSULES), pickD = new Float64Array(CAPSULES), at = { x: 0, y: 0, z: 0 };
  function placeCapsules() {
    const L = ctx.lead(), on = !L.car && !(ctx.interior && ctx.interior()); let n = 0;
    if (on) {
      const fx = L.cur.x, fz = L.cur.z;
      for (const p of peds.people) {
        if (!p.active || p.held) continue; const d = Math.hypot(p.x - fx, p.z - fz); if (d > CAPSULE_R) continue;
        if (n < CAPSULES) { pick[n] = p.i; pickD[n++] = d; continue; }
        let w = 0; for (let k = 1; k < n; k++) if (pickD[k] > pickD[w]) w = k; if (d < pickD[w]) { pick[w] = p.i; pickD[w] = d; }
      }
    }
    for (let k = 0; k < CAPSULES; k++) {
      const cp = capsules[k];
      if (k < n) { const p = peds.people[pick[k]]; if (cp.person < 0) cp.col.setEnabled(true); cp.person = p.i; at.x = p.x; at.y = p.y + 0.87; at.z = p.z; cp.body.setNextKinematicTranslation(at); }
      else if (cp.person >= 0) { cp.person = -1; cp.col.setEnabled(false); }
    }
  }

  const stepMs = new Float64Array(600); let stepN = 0, frameN = 0;
  const pct = (a, n, f) => { const s = Array.from(a.subarray(0, Math.min(n, a.length))).sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(f * s.length))].toFixed(3) : null; };
  const HOLD = { av: '', x: 0, y: 0, z: 0, yaw: 0 };
  ctx.crowd = {
    festival(k) { festK = k > 0 ? k : 1; },   // a feast day brings more people out (systems/setpieces.js)
    near: (x, z, r, out) => peds.near(x, z, r, out),
    person: (uid) => peds.byUid(uid),
    hits: peds.hits, nHits: () => peds.nHits,   // people a vehicle touched in the last step: { uid, x, z (the push), speed } (the police)
    alarm: (x, z, radius, severity, kind) => peds.alarm(x, z, radius, severity, kind),
    count: () => peds.count(),
    stats: () => peds.stats(),
    hold: (uid) => { const h = peds.hold(uid); if (!h) return null; HOLD.av = look.cast[h.av].id; HOLD.x = h.x; HOLD.y = h.y; HOLD.z = h.z; HOLD.yaw = h.yaw; return HOLD; },
    release: (uid, x, z, yaw) => peds.release(uid, x, z, yaw),
    pause: (uid, secs, fx, fz) => peds.pause(uid, secs, fx, fz),   // stands and waits (a fare who hailed the taxi: systems/economy.js)
  };
  ctx.expose({ crowd: peds, crowdLook: look });

  return {
    step(dt) {
      const t0 = performance.now();
      fillEnv(); peds.step(dt, env); placeCapsules();
      // touched by a car: a fall and getting up (the fight system) where the crowd alone shows a stagger
      if (ctx.fight && peds.nHits) for (let k = 0; k < peds.nHits; k++) { const h = peds.hits[k]; ctx.fight.fall({ crowd: h.uid }, h, ctx.fight.carSeverity(h.speed)); }
      stepMs[stepN++ % stepMs.length] = performance.now() - t0;
    },
    frame(dt, alpha) {
      frameN++;
      if (frameN === 3) look.warmUp(false);   // the first two frames show every character far below the island (shaders)
      pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
      look.update(peds.people, camera, alpha, dt);
    },
    stats() { const s = peds.stats(); return { crowd: s.people, crowdTarget: s.target, crowdRadius: s.radius, ...look.stats(), crowdStepMs: { p50: pct(stepMs, stepN, 0.5), p95: pct(stepMs, stepN, 0.95) } }; },
  };
}
