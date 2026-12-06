// The two playable leads, Lena and Nico: their walkers (js/game/foot.js) and looks, walking relative to the view,
// E to get in or out of a car or onto a ride (a scooter or a boat: systems/rides.js), Tab to switch. Lena starts in her
// car (on foot beside it with ?foot); Nico waits on the pavement further along the road, near his 4x4.
// Publishes: ctx.leads [{ name, look, car, ride, walker, prev, cur }] (car: the car they drive; ride: the scooter or
//   boat they ride, posed and drawn by systems/rides.js), ctx.active (index of the played lead), ctx.lead() (the played
//   lead), ctx.player() (their position: their car's or ride's when on one), ctx.driverOf(car), ctx.carNear(lead) (a
//   car whose driver's door is within 2 m), ctx.toggleCar() (E)
// Reads: ctx.cars (systems/vehicles.js), ctx.cam (systems/camera.js: walking is relative to cam.yaw), ctx.rideNear,
//   ctx.mount, ctx.dismount (systems/rides.js, optional).
import * as THREE from 'three';
import { loadCharacter } from '../../render/characters.js';
import { createWalker } from '../foot.js';
import { pv } from '../../sim/params.js';

const STILL = { fx: 0, fz: 0, run: false };
const FALLEN = 15;   // m below the ground at which a lead on foot is taken to have fallen through it (decks and steps stand well within this of the ground under them)

export async function create(ctx) {
  const { RAPIER, world, isl, scene, camera, start, q, auto, down, cars } = ctx, cr = start.right;
  const nicoAt = ctx.alongRoad(28, 5.5);   // Nico on the pavement; his 4x4 at the kerb
  ctx.say('Loading Lena and Nico…', true);
  const [lenaLook, nicoLook] = await Promise.all([loadCharacter('f07'), loadCharacter('m08')]);
  const ground = (x, z) => isl.height(x, z);
  const leads = [
    { name: 'Lena', look: lenaLook, car: q.has('foot') ? null : cars[0], ride: null, walker: createWalker(RAPIER, world, { x: start.x - cr.x * 2.2, y: ground(start.x - cr.x * 2.2, start.z - cr.z * 2.2), z: start.z - cr.z * 2.2, sex: 'f' }) },
    { name: 'Nico', look: nicoLook, car: null, ride: null, walker: createWalker(RAPIER, world, { x: nicoAt.x, y: ground(nicoAt.x, nicoAt.z), z: nicoAt.z, yaw: Math.atan2(-Math.cos(nicoAt.yaw), Math.sin(nicoAt.yaw)), sex: 'm' }) },
  ];
  for (const L of leads) {
    L.look.root.traverse((o) => o.layers.set(1)); scene.add(L.look.root);
    L.prev = L.walker.feet(); L.cur = { ...L.prev };
    if (L.car) { L.walker.setEnabled(false); L.look.root.visible = false; }
  }
  ctx.leads = leads; ctx.active = 0;
  const lead = () => leads[ctx.active];
  const driverOf = (c) => leads.find((L) => L.car === c);

  // the driver's door of a car, beside the front seat on the left
  const doorPoint = (c) => { const t = c.body.rb.translation(), r = c.body.rb.rotation(), v = new THREE.Vector3(0.15, 0, -(c.spec.body.width / 2 + 0.55)).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)); return { x: t.x + v.x, z: t.z + v.z }; };
  const doorDist = (L, c) => { const f = L.walker.feet(), d = doorPoint(c); return Math.hypot(f.x - d.x, f.z - d.z); };
  const carNear = (L) => { if (ctx.interior && ctx.interior(L)) return null; const f = L.walker.feet(); let best = null, bd = 2.0; for (const c of cars) { const d = doorPoint(c), dist = Math.hypot(f.x - d.x, f.z - d.z); if (dist < bd) { bd = dist; best = c; } } return best; };
  function toggleCar() {
    const L = lead();
    // rides: off one, or onto the nearest of a car's door and a ride within reach
    if (L.ride) { if (ctx.dismount) ctx.dismount(L); return; }
    if (!L.car && ctx.rideNear) { const n = ctx.rideNear(L), c = carNear(L); if (n && (!c || driverOf(c) || n.d < doorDist(L, c))) { ctx.mount(L, n); return; } }
    if (L.car) {
      const c = L.car; if (Math.abs(c.sim.vf) > 1.5) return;   // stop first
      const d = doorPoint(c), t = c.body.rb.translation();
      L.walker.place(d.x, ground(d.x, d.z), d.z, Math.atan2(d.x - t.x, d.z - t.z)); L.walker.setEnabled(true);   // facing away from the car
      L.prev = L.walker.feet(); L.cur = { ...L.prev }; L.look.root.visible = true; L.car = null;
    } else { const c = carNear(L); if (c && !driverOf(c)) { L.car = c; L.walker.setEnabled(false); L.look.root.visible = false; } }
    ctx.cam.init = false;
  }

  ctx.lead = lead; ctx.driverOf = driverOf; ctx.carNear = carNear; ctx.toggleCar = toggleCar;
  // the played lead's position (their car's when driving): streaming follows it
  ctx.player = () => (lead().car ? lead().car.cur.p : lead().ride ? lead().ride.pos : lead().cur);
  const busy = () => !!(ctx.dialogue && ctx.dialogue.busy());   // in a conversation or on the phone (systems/dialogue.js)
  ctx.onKey('KeyE', () => { if (!busy()) toggleCar(); });
  ctx.onKey('Tab', () => { if ((ctx.police && ctx.police.blocksSwitch && ctx.police.blocksSwitch()) || busy()) return; ctx.active = 1 - ctx.active; ctx.cam.init = false; if (!lead().car && !lead().ride) ctx.cam.yaw = lead().walker.state.yaw; });   // the view starts behind the lead
  ctx.expose({ leads, toggleCar, get active() { return ctx.active; } });

  return {
    // walking: W S A D relative to where the camera looks
    step(dt) {
      const L = lead();
      for (const W of leads) {
        if (W.car || W.ride) continue;
        // the ground's colliders follow the played lead (systems/world.js): the other lead, where none is loaded, stands
        // where they are instead of falling through the island (they used to, for as long as the player was away)
        if (W !== L && !ctx.terrain.has(W.cur.x, W.cur.z)) continue;
        let input = STILL;
        if (W === L && !auto) {
          const f = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0), s = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
          const dx = Math.sin(ctx.cam.yaw), dz = Math.cos(ctx.cam.yaw), rx = -dz, rz = dx;
          input = { fx: dx * f + rx * s, fz: dz * f + rz * s, run: down('ShiftLeft', 'ShiftRight') && !(ctx.story && ctx.story.quiet && ctx.story.quiet()) };
        }
        W.walker.step(dt, input);
      }
    },
    post() {
      for (const W of leads) if (!W.car && !W.ride) {
        W.prev = W.cur; W.cur = W.walker.feet();
        // a lead far below the ground (a save made while one was falling, a gap in the colliders) is stood back on it
        if (W.cur.y < isl.height(W.cur.x, W.cur.z) - FALLEN && !(ctx.interior && ctx.interior(W))) { const dk = ctx.dressing ? ctx.dressing.surfaceAt(W.cur.x, W.cur.z) : null; W.walker.place(W.cur.x, Math.max(ground(W.cur.x, W.cur.z), dk === null ? -1e9 : dk) + 0.05, W.cur.z); W.prev = W.walker.feet(); W.cur = { ...W.prev }; }   // on a deck (a mole, the promenade) where one covers the place
      }
    },
    // the people: interpolated feet, facing, and a clip chosen by speed and played at the matching rate
    frame(dt, a) {
      const L = lead();
      for (const W of leads) {
        if (W.car || W.ride) continue;
        const lk = W.look, st = W.walker.state, sp = st.speed;
        lk.root.position.set(W.prev.x + (W.cur.x - W.prev.x) * a, W.prev.y + (W.cur.y - W.prev.y) * a, W.prev.z + (W.cur.z - W.prev.z) * a); lk.root.rotation.y = st.yaw;
        const clip = sp < 0.15 ? (W.piecePose || 'idle') : sp < (W.walker.walk + pv('run_speed')) / 2 ? 'walk' : 'run';
        lk.play(clip, 0.25); const act = lk.actions[clip]; if (act && lk.speeds[clip] > 0) act.timeScale = Math.max(0.5, Math.min(1.6, sp / lk.speeds[clip]));
        if (W === L || lk.root.position.distanceToSquared(camera.position) < 3600) lk.update(dt);
      }
    },
    save: () => ({ active: ctx.active, leads: leads.map((L) => { const f = L.car ? L.car.body.rb.translation() : L.ride ? L.ride.pos : L.walker.feet(); return { car: L.car ? cars.indexOf(L.car) : null, x: f.x, y: L.car || L.ride ? isl.height(f.x, f.z) : f.y, z: f.z, yaw: L.walker.state.yaw }; }) }),
    load(data) {
      ctx.active = data.active ? 1 : 0;
      if (!data.leads) return;
      data.leads.forEach((s, i) => { const L = leads[i]; if (!L) return; L.car = s.car !== null && cars[s.car] ? cars[s.car] : null; L.walker.place(s.x, s.y, s.z, s.yaw); L.walker.setEnabled(!L.car && !L.ride); L.look.root.visible = !L.car; L.prev = L.walker.feet(); L.cur = { ...L.prev }; });
    },
  };
}
