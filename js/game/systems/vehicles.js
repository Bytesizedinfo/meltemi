// Vehicles: the cars, their handling model on the fixed step, their interpolated views with lamps by the clock, R to
// put the played car back on the road, and the scripted driver that laps the test loop in the first car under ?auto.
// Lena's supermini stands at the start; Nico's small 4x4 is parked at the kerb further along (left out under ?auto).
// Publishes: ctx.cars [{ spec, body, sim, view, prev, cur, ip, iq }] (one array for the game: add with ctx.addCar),
//   ctx.addCar(spec, x, z, yaw), ctx.resetCar(car), ctx.snapCar(car) (after moving its body by hand),
//   ctx.focusCar() (the played lead's car, else the first: what the HUD, ?auto and __game.car follow)
// Reads: ctx.lead() for who is at the controls and ctx.driverOf(car) for the lamps (systems/leads.js).
// A system that drives other cars sets car.sim.input in its own step (listed after this one, which sets every car
// without a driver to parked); the handling model then runs for all of them in physics().
import * as THREE from 'three';
import { supermini, jimny } from '../../sim/vehicle/specs.js';
import { Vehicle } from '../../sim/vehicle/vehicle.js';
import { Driver } from '../../sim/driver.js';
import { createVehicleBody } from '../../phys/vehicle_body.js';
import { createCarVisual } from '../../render/car.js';

const PARKED = { throttle: 0, brake: 1, steer: 0, handbrake: 1 };

export function create(ctx) {
  const { RAPIER, world, isl, scene, start, auto, down } = ctx;
  const cars = [];
  const addCar = (spec, x, z, yaw) => {
    const body = createVehicleBody(RAPIER, world, spec, { x, y: isl.height(x, z) + spec.cgHeight + 0.05, z }, yaw, (px, pz) => isl.groundSurface(px, pz));
    const c = { spec, body, sim: new Vehicle(spec, body), view: createCarVisual(scene, spec), prev: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, cur: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, ip: new THREE.Vector3(), iq: new THREE.Quaternion() };
    c.sim.input = PARKED; cars.push(c); return c;
  };
  addCar(supermini(), start.x, start.z, start.yaw);
  const jimnyAt = ctx.alongRoad(40, 1.9);   // Nico's 4x4 at the kerb (he waits on the pavement, systems/leads.js)
  if (!auto) addCar(jimny(), jimnyAt.x, jimnyAt.z, jimnyAt.yaw);
  const read = (c) => { const t = c.body.rb.translation(), r = c.body.rb.rotation(); c.cur.p.set(t.x, t.y, t.z); c.cur.q.set(r.x, r.y, r.z, r.w); };
  const snap = (c) => { read(c); c.prev.p.copy(c.cur.p); c.prev.q.copy(c.cur.q); };
  cars.forEach(snap);

  function reset(c) {
    const p = c.body.rb.translation(); let best = null;
    for (const r of isl.roads) for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], d = Math.hypot(a.x - p.x, a.z - p.z); if (!best || d < best.d) best = { d, a, b: r.pts[i + 1] }; }
    const yaw = Math.atan2(-(best.b.z - best.a.z), best.b.x - best.a.x);
    c.body.rb.setTranslation({ x: best.a.x, y: best.a.y + c.spec.cgHeight + 0.3, z: best.a.z }, true); c.body.rb.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    c.body.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); c.body.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of c.sim.wheels) { w.omega = 0; w.slip.kappa = w.slip.tanAlpha = 0; } c.sim.gear = 1; snap(c);
  }
  // the car the camera and HUD follow: the active lead's, else the first
  const focusCar = () => ctx.lead().car || cars[0];
  const STILL = { x: 0, y: 0, z: 0 };
  const autoDriver = new Driver(ctx.testLoop), fwd = new THREE.Vector3();

  ctx.cars = cars; ctx.addCar = addCar; ctx.resetCar = reset; ctx.snapCar = snap; ctx.focusCar = focusCar;
  ctx.onKey('KeyR', () => { const c = ctx.lead().car; if (c) reset(c); });
  ctx.expose({ cars, driver: autoDriver, get car() { return focusCar().sim; }, get body() { return focusCar().body; }, reset: () => reset(focusCar()) });

  return {
    step() {
      const L = ctx.lead();
      for (const c of cars) {
        if (auto && c === cars[0]) { fwd.set(1, 0, 0).applyQuaternion(c.cur.q); const hl = Math.hypot(fwd.x, fwd.z) || 1, v = c.body.rb.linvel(), p = c.cur.p;
          c.sim.input = autoDriver.control({ x: p.x, z: p.z, hx: fwd.x / hl, hz: fwd.z / hl, v: Math.hypot(v.x, v.z), wheelbase: c.spec.wheelbase, maxSteer: c.sim.maxSteer(Math.abs(c.sim.vf)) }); }
        else if (L.car === c) c.sim.input = { throttle: down('KeyW', 'ArrowUp') ? 1 : 0, brake: down('KeyS', 'ArrowDown') ? 1 : 0, steer: (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0), handbrake: down('Space') ? 1 : 0 };
        else c.sim.input = PARKED;   // nobody at the controls (or the lead in it is not the one being played): brakes on
      }
    },
    // The ground's colliders follow the played lead (systems/world.js). A car standing where none is loaded hangs where it
    // is (no gravity, no handling step) until the ground is back; it used to fall through and be put back on the nearest
    // road point, in the middle of the street. A car whose body is switched off (a police car parked away) costs nothing
    physics(dt) {
      const played = ctx.lead().car;
      for (const c of cars) {
        const rb = c.body.rb; if (!rb.isEnabled()) continue;
        const t = rb.translation(), hang = c !== played && !ctx.terrain.has(t.x, t.z);   // never the played lead's car: the ground is built under it
        if (hang !== !!c.hung) { c.hung = hang; rb.setGravityScale(hang ? 0 : 1, true); if (hang) { rb.setLinvel(STILL, true); rb.setAngvel(STILL, true); } }
        if (!hang) c.sim.step(dt);
      }
    },
    post() { for (const c of cars) { c.prev.p.copy(c.cur.p); c.prev.q.copy(c.cur.q); read(c); if (c.cur.p.y < isl.height(c.cur.p.x, c.cur.p.z) - 5 || c.cur.p.y < -20) reset(c); } },
    frame(dt, a) {
      for (const c of cars) { c.ip.lerpVectors(c.prev.p, c.cur.p, a); c.iq.slerpQuaternions(c.prev.q, c.cur.q, a); c.view.update(c.ip, c.iq, c.sim); }
      // lamps on at dusk in the cars somebody drives (the shell has just set the sky by the clock on these frames)
      if (ctx.frames % 10 === 0) for (const c of cars) c.view.setNight(ctx.env.night, !!ctx.driverOf(c) || (auto && c === cars[0]));
    },
    stats: () => ({ laps: autoDriver.laps, kmh: +focusCar().sim.kmh().toFixed(1) }),
    save: () => ({ cars: cars.map((c) => { const t = c.body.rb.translation(), r = c.body.rb.rotation(); return { x: t.x, y: t.y - c.spec.cgHeight, z: t.z, q: [r.x, r.y, r.z, r.w] }; }) }),
    load(data) {
      if (!data.cars) return;
      data.cars.forEach((s, i) => { const c = cars[i]; if (!c) return; c.body.rb.setTranslation({ x: s.x, y: s.y + 0.3, z: s.z }, true); c.body.rb.setRotation({ x: s.q[0], y: s.q[1], z: s.q[2], w: s.q[3] }, true); c.body.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); c.body.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); snap(c); });
    },
  };
}
