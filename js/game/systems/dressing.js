// Set dressing: the harbour works at Marina Grande (a zoned promenade with parking bays, lamps and kiosks, quay walls,
// ferry mole with its ramp area, booths and shelter, breakwater and its lights, lee mole, old jetty), moored boats,
// stepped passages, laundry, pots, bougainvillea, quay trees, benches and cafe furniture. Placed by
// js/sim/world/dressing.js (baked in data/dressing.js), drawn by js/render/dressing.js, colliders from
// js/phys/dressing.js streamed round the player. ?nodress leaves it all out (performance comparisons).
// Publishes: ctx.dressing {
//   seats      [{ x, y, z, yaw, kind: 'cafe' | 'bench' }]  where a person sits (y the seat), facing (sin yaw, cos yaw)
//   paths      [{ kind: 'steps' | 'promenade' | 'mole' | 'jetty' | 'breakwater', width, pts: [{ x, y, z }] }]
//   obstacles  [{ x, z, r } | { x, z, hx, hz, yaw }]  circles, and boxes turned by yaw like a building (half sizes along
//              their own x and z); boxes with edge: true line the water's edge, boat: true are moored boats
//   ferry      { x, z, y, yaw, w, l }  the ramp area on the ferry mole (missions put a checkpoint there)
//   bays       [{ x, z, y, yaw, kind: 'car' | 'scooter', w, l }]  painted parking bays on the promenade (traffic parks
//              its fleet there); yaw as for cars: a vehicle parked nose-in faces (cos yaw, -sin yaw)
//   stops      [{ x, z, y, yaw, kind: 'bus' | 'taxi', w, l }]  the minibus lay-by and taxi bays near the ferry mole
//   lights     [{ x, y, z, h, lux, cls, kind: 'promenade' | 'deck', pool }]  the lamps this module stands on the quay,
//              jetty and moles (y the ground, h the mounting height, cls the EN 13201 class; emissive lanterns only,
//              no lights: the lighting builds its lamp map from these; pool true where this module draws the pool)
//   harbourLights [{ x, y, z, color: 'G' | 'R', period, flash }]  the harbour's navigation lights (focal height y)
//   surfaceAt(x, z)  the walkable height of a deck, step or raised floor there, else null (it scans: set-up and once-a-
//              second plans, not per frame; a floor of a mission's day counts on that day only)
//   event(name, on)  a mission's day (name 'm09', systems/setpieces.js): the things placed for it (ev: the Sagra stage,
//              chairs, bulbs, barriers, Valli's launch) drawn, collided and stood on, what they stand over (off) gone
//   events     { name: true } the days on now
// }   (all empty under ?nodress)
// Publishes ctx.places (js/sim/world/places.js placeIndex over the baked D.places and D.rooms, also under ?nodress):
//   get(id) -> { x, y, z, yaw, kind, label, stand: { x, y, z, yaw }, entries? } for every FEATURES id, room(id),
//   rooms, list, floorAt(x, z), roomAt(x, y, z), nearest(x, z, r), toLocal, toWorld
// Reads: ctx.traffic.connectors (systems/traffic.js: nothing of ours stands within 1 m of their driven paths),
// ctx.player() (systems/leads.js) for the colliders, ctx.camera and ctx.env.night each frame, ctx.weather.parasols (systems/
// weather.js, optional: the cafes close their parasols in rain or wind).
import { DRESSING } from '../../../data/dressing.js';
import { surfaceAt, clearOfPaths } from '../../sim/world/dressing.js';
import { placeIndex } from '../../sim/world/places.js';
import { createDressing } from '../../render/dressing.js';
import { createDressingColliders } from '../../phys/dressing.js';

export function create(ctx) {
  ctx.places = placeIndex(DRESSING.places, DRESSING.rooms); ctx.expose({ places: ctx.places });
  if (ctx.q.has('nodress')) { ctx.dressing = { seats: [], paths: [], obstacles: [], ferry: null, bays: [], stops: [], lights: [], harbourLights: [], surfaceAt: () => null, event() {}, events: {} }; ctx.expose({ dressing: ctx.dressing }); return {}; }
  // nothing of ours on a car's path: the traffic's connectors (laid after the bake) keep a metre's clearance
  const { D, removed } = clearOfPaths(DRESSING, ctx.traffic && ctx.traffic.connectors, 1.0), dr = createDressing(ctx.scene, D), colliders = createDressingColliders(ctx.RAPIER, ctx.world, D, 1);
  const p0 = ctx.player(); colliders.update(p0.x, p0.z);
  const events = {};
  ctx.dressing = { seats: D.seats, paths: D.paths, obstacles: D.obstacles, ferry: D.ferry, bays: D.bays, stops: D.stops, lights: D.lamps, harbourLights: D.lights, surfaceAt: (x, z) => surfaceAt(D, x, z, events), events,
    event(name, on) { if (!!events[name] === !!on) return; if (on) events[name] = true; else delete events[name]; dr.event(name, on); colliders.event(name, on); const p = ctx.player(); colliders.update(p.x, p.z); } };
  ctx.expose({ dressing: ctx.dressing, dressingView: dr, dressingCleared: removed });
  // ?dressoff=quay,pave,conc,props,boats,leaves,shadows hides parts (performance probes)
  const off = (ctx.q.get('dressoff') || '').split(',');
  for (const [name, B] of Object.entries(dr.batches)) { if (off.includes(name)) B.bm.visible = false; if (off.includes('shadows')) B.bm.castShadow = false; }
  if (off.includes('leaves')) dr.leaves.visible = false; if (off.includes('shadows')) dr.leaves.castShadow = false;
  let warmed = false;
  return {
    step() { const p = ctx.player(); colliders.update(p.x, p.z); },
    // the night-only glows stay in the scene for the shell's shader compile, then follow the dark
    frame(dt) { if (!warmed && ctx.frames > 2) { dr.warmed(); warmed = true; } dr.update(ctx.camera, ctx.env.night, dt, ctx.weather ? ctx.weather.parasols : 0); },   // parasols close in rain or wind (systems/weather.js)
    stats: () => ({ ...dr.stats(), dressColliders: colliders.count() }),
  };
}
