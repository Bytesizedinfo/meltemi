// Vehicle tests: the tyre curves against the research report's table, and the full car (Rapier body + vehicle model)
// against published figures for the reference supermini.
import { pv } from '../sim/params.js';
import { lateral, longitudinal, lateralPeakMu } from '../sim/vehicle/tyre.js';
import { supermini, jimny } from '../sim/vehicle/specs.js';
import { Vehicle } from '../sim/vehicle/vehicle.js';
import { createVehicleBody } from '../phys/vehicle_body.js';
import { near, within, rapier } from './util.js';

const DT = 1 / 60;

// flat ground or a slope (grade as rise over run, tilted about the z axis so +x goes uphill)
function makeWorld(R, grade = 0, surface = 'asphalt') {
  const world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = DT;
  const ang = Math.atan(grade), q = { x: 0, y: 0, z: Math.sin(ang / 2), w: Math.cos(ang / 2) };
  const g = world.createRigidBody(R.RigidBodyDesc.fixed().setRotation(q));
  const col = world.createCollider(R.ColliderDesc.cuboid(4000, 1, 400).setTranslation(0, -1, 0), g); col.surface = surface;
  return world;
}
function makeCar(R, world, opts = {}) {
  const spec = opts.spec || supermini(), body = createVehicleBody(R, world, spec, { x: opts.x ?? 0, y: (opts.y ?? 0) + spec.cgHeight + 0.02, z: 0 }, opts.yaw ?? 0, opts.surfaceAt);
  return new Vehicle(spec, body);
}
function run(world, car, seconds, control) {
  const n = Math.round(seconds / DT); let t = 0;
  for (let i = 0; i < n; i++) { if (control && control(car, t) === false) break; car.step(DT); world.step(); t += DT; }
  return t;
}
const pos = (car) => car.body.rb.translation();
const settle = (world, car) => { car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }; run(world, car, 2); car.input.handbrake = 0; };

export const TESTS_VEHICLE = [
  {
    name: 'tyre_lateral_table', tag: 'S', covers: [],
    run() {
      // research report table: load (kN) -> peak friction, slip angle at peak (deg)
      const rows = [[2, 0.951, 7.3], [3, 0.921, 7.7], [4, 0.891, 8.6], [5, 0.861, 9.7], [6, 0.831, 10.9], [8, 0.771, 13.4]], out = [];
      let ok = true;
      for (const [kN, mu, aPk] of rows) {
        let best = 0, bestA = 0;
        for (let a = 0; a <= 25; a += 0.02) { const f = lateral(a * Math.PI / 180, kN * 1000); if (f > best) { best = f; bestA = a; } }
        const m = best / (kN * 1000); out.push([kN, +m.toFixed(3), +bestA.toFixed(1)]);
        if (!near(m, mu, 0.005) || !near(bestA, aPk, 0.4) || !near(lateralPeakMu(kN * 1000), mu, 0.005)) ok = false;
      }
      return { pass: ok, info: { loadKn_mu_peakDeg: out } };
    },
  },
  {
    name: 'tyre_longitudinal_peak', tag: 'S', covers: [],
    run() {
      // Edy dry set peaks at 0.18 slip (derived in the research report); at 4 kN the peak equals the load
      let best = 0, bestK = 0; for (let k = 0; k <= 1; k += 0.001) { const f = longitudinal(k, 4000); if (f > best) { best = f; bestK = k; } }
      return { pass: near(bestK, 0.18, 0.02) && near(best / 4000, 1.0, 0.01), info: { peakSlip: +bestK.toFixed(3), mu: +(best / 4000).toFixed(3) } };
    },
  },
  {
    name: 'car_rest_height', tag: 'F', covers: ['susp_freq_f', 'susp_freq_r', 'susp_zeta', 'panda_cg_h', 'panda_track'],
    async run() {
      const R = await rapier(), world = makeWorld(R), car = makeCar(R, world); settle(world, car); car.input.handbrake = 1; run(world, car, 3);
      const y = pos(car).y, v = car.body.state().v;
      // settles to its ride height (centre of mass at cgHeight) without bouncing
      return { pass: near(y, car.spec.cgHeight, 0.03) && Math.hypot(v.x, v.y, v.z) < 0.01, info: { cgY: +y.toFixed(3), target: car.spec.cgHeight, speed: +Math.hypot(v.x, v.y, v.z).toFixed(4) } };
    },
  },
  {
    name: 'car_accel_0_100', tag: 'S', covers: ['shift_time', 'panda_0_100', 'panda_power', 'panda_torque', 'panda_kmh_per_krpm', 'panda_mass', 'drive_eff', 'engine_inertia', 'wheel_inertia', 'panda_tyre_r', 'panda_wheelbase', 'panda_front', 'tyre_relax_len'],
    async run() {
      const R = await rapier(), world = makeWorld(R), car = makeCar(R, world); settle(world, car);
      car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
      const t = run(world, car, 30, (c) => c.kmh() < 100);
      const claim = pv('panda_0_100');
      return { pass: within(t, claim * 0.9, claim * 1.1), info: { seconds: +t.toFixed(2), claim, tolerance: '10 %', gear: car.gear } };
    },
  },
  {
    name: 'car_top_speed', tag: 'S', covers: ['panda_vmax', 'panda_cd', 'panda_area', 'crr_asphalt'],
    async run() {
      const R = await rapier(), world = makeWorld(R), car = makeCar(R, world, { x: -3800 }); settle(world, car);
      car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
      let last = 0, plateau = 0;
      run(world, car, 140, (c, t) => { if (t % 2 < DT) { if (Math.abs(c.kmh() - last) < 0.2) plateau++; else plateau = 0; last = c.kmh(); } return plateau < 3 && pos(c).x < 3900; });
      const claim = pv('panda_vmax'), v = car.kmh();
      return { pass: within(v, claim * 0.94, claim * 1.06), info: { kmh: +v.toFixed(1), claim, tolerance: '6 %', gear: car.gear, rpm: Math.round(car.rpm) } };
    },
  },
  {
    name: 'car_brake_100_0', tag: 'S', covers: ['fmvss135_stop', 'abs_slip', 'brake_front', 'mu_asphalt_dry'],
    async run() {
      const R = await rapier(), world = makeWorld(R), car = makeCar(R, world, { x: -3800 }); settle(world, car);
      car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
      run(world, car, 40, (c) => c.kmh() < 101);
      car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 0 };
      const x0 = pos(car).x; let tStop = 0;
      run(world, car, 10, (c, t) => { tStop = t; return c.vf > 0.05; });
      const dist = pos(car).x - x0, floor = (100 / 3.6) ** 2 / (2 * pv('mu_asphalt_dry') * pv('panda_grip_x') * pv('g'));
      // legal limit 70 m; physics floor v^2 / (2 mu g) with the tyres' dry grip (ABS keeps it close to that)
      return { pass: dist < pv('fmvss135_stop') && dist > floor * 0.95 && dist < floor * 1.25, info: { metres: +dist.toFixed(1), seconds: +tStop.toFixed(2), legalMax: pv('fmvss135_stop'), muFloor: +floor.toFixed(1) } };
    },
  },
  {
    name: 'car_skidpad', tag: 'S', covers: ['mu_asphalt_dry', 'steer_assist_grip', 'steer_lock', 'steer_rate', 'steer_min_deg', 'yaw_inertia_k', 'pitch_yaw_ratio', 'roll_k'],
    async run() {
      // hold a 40 m circle with a steering controller while speed rises slowly; record the highest steady lateral g
      const R = await rapier(), world = makeWorld(R), car = makeCar(R, world); settle(world, car);
      const r0 = 40, cx = 0, cz = r0, L = car.spec.wheelbase; let best = 0, lost = false;
      run(world, car, 120, (c, t) => {
        const p = pos(c), v = c.body.rb.linvel(), dist = Math.hypot(p.x - cx, p.z - cz), err = dist - r0;
        const sp = Math.hypot(v.x, v.z), aLat = sp * sp / r0 / pv('g');
        if (t > 8 && Math.abs(err) < 1.5) best = Math.max(best, aLat);
        if (t > 8 && Math.abs(err) > 6) { lost = true; return false; }
        // pure pursuit on the circle, looking 6 m ahead
        const ld = 6, phi = Math.atan2(p.z - cz, p.x - cx) + ld / r0, tx = cx + r0 * Math.cos(phi) - p.x, tz = cz + r0 * Math.sin(phi) - p.z;
        const q = c.body.rb.rotation(), hx = 1 - 2 * (q.y * q.y + q.z * q.z), hz = 2 * (q.x * q.z - q.w * q.y);
        const alpha = Math.atan2(hx * tz - hz * tx, hx * tx + hz * tz), delta = Math.atan(2 * L * Math.sin(alpha) / ld);
        c.input.steer = Math.max(-1, Math.min(1, delta / c.maxSteer(Math.abs(c.vf))));
        c.input.throttle = Math.min(0.9, 0.1 + t * 0.005); c.input.brake = 0;
      });
      // dry tarmac, Panda-class tyres: about 0.75 to 0.9 g
      return { pass: within(best, 0.72, 0.95), info: { maxLateralG: +best.toFixed(3), leftCircle: lost } };
    },
  },
  {
    name: 'car_hold_on_slope', tag: 'S', covers: ['crr_cobble', 'crr_earth', 'crr_grass', 'crr_sand', 'mu_cobble_dry', 'mu_sand', 'mu_earth_dry', 'mu_grass_dry', 'mu_asphalt_wet'],
    async run() {
      // 12 % grade, handbrake on, no other input: must not creep
      const R = await rapier(), world = makeWorld(R, 0.12), car = makeCar(R, world, { y: 0 });
      car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }; run(world, car, 3);
      car.input = { throttle: 0, brake: 0, steer: 0, handbrake: 1 }; const p0 = { ...pos(car) }; run(world, car, 10);
      const p1 = pos(car), drift = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      return { pass: drift < 0.02, info: { driftMetres: +drift.toFixed(4), grade: '12 %' } };
    },
  },
  {
    name: 'car_hill_hold', tag: 'F', covers: ['hill_hold_brake', 'hill_hold_speed'],
    async run() {
      // 12 % grade, every control released: hill-hold keeps the car in place; it still pulls away under throttle
      const R = await rapier(), world = makeWorld(R, 0.12), car = makeCar(R, world, { y: 0 });
      car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }; run(world, car, 2);     // parked on the handbrake
      car.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 }; const p0 = { ...pos(car) }; run(world, car, 6);
      const p1 = { ...pos(car) }, drift = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 }; run(world, car, 3);
      const climbed = pos(car).x - p1.x;
      return { pass: drift < 0.05 && climbed > 3, info: { driftMetres: +drift.toFixed(3), climbedIn3s: +climbed.toFixed(1), grade: '12 %' } };
    },
  },
  {
    name: 'car_creep_to_stop', tag: 'F', covers: [],
    async run() {
      // roll at walking pace, brake gently: the car must stop, and once the body's pitch rebound has settled (1.5 s,
      // real cars rock too) it must stay still: no shudder, no creep
      const R = await rapier(), world = makeWorld(R), car = makeCar(R, world); settle(world, car);
      car.input = { throttle: 0.15, brake: 0, steer: 0, handbrake: 0 }; run(world, car, 30, (c) => c.vf < 1.2);
      car.input = { throttle: 0, brake: 0.25, steer: 0, handbrake: 0, allowReverse: false };
      let tStop = -1, maxAfter = 0, x0 = 0;
      run(world, car, 8, (c, t) => {
        if (tStop < 0 && Math.abs(c.vf) < 0.01) tStop = t;
        if (tStop >= 0 && t > tStop + 1.5) { if (!x0) x0 = pos(c).x; maxAfter = Math.max(maxAfter, Math.abs(c.vf)); }
      });
      const drift = Math.abs(pos(car).x - x0);
      return { pass: tStop >= 0 && maxAfter < 0.01 && drift < 0.005, info: { stoppedAfter: +tStop.toFixed(2), maxSpeedOnceSettled: +maxAfter.toFixed(4), driftMetres: +drift.toFixed(4) } };
    },
  },
  {
    name: 'car_deterministic', tag: 'F', covers: [],
    async run() {
      const R = await rapier(), once = () => { const world = makeWorld(R), car = makeCar(R, world); settle(world, car); run(world, car, 6, (c, t) => { c.input = { throttle: 1, brake: 0, steer: Math.sin(t), handbrake: 0 }; }); const p = pos(car); world.free(); return [p.x, p.y, p.z]; };
      const a = once(), b = once();
      return { pass: a.every((v, i) => v === b[i]), info: { a: a.map(v => +v.toFixed(5)), b: b.map(v => +v.toFixed(5)) } };
    },
  },
  {
    name: 'car_brake_measured', tag: 'S', covers: ['panda_brake_100', 'panda_grip_x'],
    async run() {
      // the TCS test: full stops from 100 km/h on dry tarmac, mean 38.6 m
      const d = await stopFrom100(supermini()), ref = pv('panda_brake_100');
      return { pass: Math.abs(d - ref) < ref * 0.04, info: { metres: +d.toFixed(1), measured: ref, tolerance: '4 %' } };
    },
  },
  {
    name: 'jimny_brake_100_0', tag: 'S', covers: ['jimny_brake_100', 'jimny_grip_x', 'brake_front_rwd', 'jimny_mass'],
    async run() {
      // ADAC: 44.0 m from 100 km/h on Bridgestone Dueler H/T tyres, worse than any car AMS tested that year
      const d = await stopFrom100(jimny()), ref = pv('jimny_brake_100'), panda = pv('panda_brake_100');
      return { pass: Math.abs(d - ref) < ref * 0.04 && d > panda, info: { metres: +d.toFixed(1), measured: ref, pandaMeasured: panda, tolerance: '4 %' } };
    },
  },
  {
    name: 'jimny_gearing_130', tag: 'S', covers: ['jimny_rpm_130', 'jimny_gears', 'jimny_final', 'jimny_tyre_r', 'jimny_reverse'],
    async run() {
      // ADAC measured 4,200 rpm at 130 km/h in 5th: drive at 130 in 5th and read the engine
      const R = await rapier(), world = makeWorld(R), car = makeCar(R, world, { x: -3800, spec: jimny() }); settle(world, car);
      car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 }; run(world, car, 60, (c) => c.kmh() < 130);
      car.gear = 5; car.input = { throttle: 0.6, brake: 0, steer: 0, handbrake: 0 }; run(world, car, 2);
      const rpm = car.rpm * 130 / car.kmh(), ref = pv('jimny_rpm_130'), rev = pv('jimny_reverse') * pv('jimny_final');
      return { pass: Math.abs(rpm - ref) < ref * 0.02 && Math.abs(car.spec.reverse - rev) < 1e-9, info: { rpmAt130: Math.round(rpm), measured: ref, overallReverse: +rev.toFixed(2) } };
    },
  },
  {
    name: 'jimny_accel_and_top_speed', tag: 'S', covers: ['jimny_0_100', 'jimny_vmax', 'jimny_power', 'jimny_torque', 'jimny_cd', 'jimny_area', 'jimny_wheelbase', 'jimny_front', 'jimny_cg_h', 'jimny_track'],
    async run() {
      const R = await rapier(), world = makeWorld(R), car = makeCar(R, world, { x: -3800, spec: jimny() }); settle(world, car);
      car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
      const t100 = run(world, car, 40, (c) => c.kmh() < 100);
      let last = 0, plateau = 0;
      run(world, car, 140, (c, t) => { if (t % 2 < DT) { if (Math.abs(c.kmh() - last) < 0.2) plateau++; else plateau = 0; last = c.kmh(); } return plateau < 3 && pos(c).x < 3900; });
      const v = car.kmh(), c100 = pv('jimny_0_100'), cv = pv('jimny_vmax');
      return { pass: within(t100, c100 * 0.9, c100 * 1.1) && within(v, cv * 0.94, cv * 1.06), info: { seconds0to100: +t100.toFixed(2), measured: c100, kmh: +v.toFixed(1), claim: cv, gear: car.gear, rpm: Math.round(car.rpm) } };
    },
  },
  {
    name: 'jimny_lane_change_roll', tag: 'S', covers: ['jimny_moose_pass', 'jimny_grip_y', 'jimny_steer_lock', 'jimny_susp_f', 'jimny_susp_r'],
    async run() {
      // km77's moose test: the Jimny passed at 68 km/h with heavy roll and a lifted inside rear wheel. Run an
      // ISO 3888-2-shaped double lane change (3.35 m to the left and back) at that entry speed, coasting, with a
      // pursuit steering controller. The cone accuracy depends on the driver (a smooth centre line through the gates
      // would need about 3 g), so the test asserts what the source reports: the Jimny gets through upright and
      // straightens out while its lightest wheel nearly lifts; the Panda, lower and stiffer, keeps more load
      const pass1 = async (spec) => {
        const R = await rapier(), world = makeWorld(R), car = makeCar(R, world, { x: -300, spec }); settle(world, car);
        car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 }; run(world, car, 40, (c) => c.kmh() < pv('jimny_moose_pass'));
        const zc = (x) => { const r = (a, b, u) => a + (b - a) * (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;
          return x < 12 ? 0 : x < 25.5 ? r(0, -3.35, (x - 12) / 13.5) : x < 36.5 ? -3.35 : x < 49 ? r(-3.35, 0, (x - 36.5) / 12.5) : 0; };
        const x0 = pos(car).x; let minLoad = 1, worstErr = 0, minUp = 1, endYaw = 0;
        const static0 = car.wheels.map((w) => w.Fz);
        run(world, car, 8, (c) => {
          const p = pos(c), q = c.body.rb.rotation(), x = p.x - x0, v = c.body.rb.linvel(), sp = Math.hypot(v.x, v.z);
          const la = Math.max(6, sp * 0.45), tx = x + la, tz = zc(tx), hx = 1 - 2 * (q.y * q.y + q.z * q.z), hz = 2 * (q.x * q.z - q.w * q.y), hl = Math.hypot(hx, hz);
          const dx = tx - x, dz = tz - p.z, cross = (hx / hl) * dz - (hz / hl) * dx, curv = 2 * cross / (dx * dx + dz * dz);
          c.input = { throttle: 0, brake: 0, steer: Math.max(-1, Math.min(1, Math.atan(curv * spec.wheelbase) / c.maxSteer(Math.abs(c.vf)))), handbrake: 0 };
          if (x > 5 && x < 61) { worstErr = Math.max(worstErr, Math.abs(p.z - zc(x))); c.wheels.forEach((w, i) => { minLoad = Math.min(minLoad, (w.contact ? w.Fz : 0) / static0[i]); }); minUp = Math.min(minUp, 1 - 2 * (q.x * q.x + q.z * q.z)); }
          endYaw = Math.atan2(hz, hx) * 180 / Math.PI;
          return x < 70;
        });
        world.free(); return { minLoad, worstErr, minUp, endYaw };
      };
      const j = await pass1(jimny()), p = await pass1(supermini());
      return { pass: j.minUp > 0.8 && Math.abs(j.endYaw) < 20 && j.worstErr < 4 && j.minLoad < 0.25 && p.minLoad > j.minLoad + 0.04,
        info: { kmh: pv('jimny_moose_pass'), jimnyLightestWheel: +j.minLoad.toFixed(2), jimnyUpright: +j.minUp.toFixed(3), jimnyEndHeadingDeg: +j.endYaw.toFixed(1), jimnyPathErrorM: +j.worstErr.toFixed(2), pandaLightestWheel: +p.minLoad.toFixed(2), pandaPathErrorM: +p.worstErr.toFixed(2) } };
    },
  },
];

async function stopFrom100(spec) {
  const R = await rapier(), world = makeWorld(R), car = makeCar(R, world, { x: -3800, spec }); settle(world, car);
  car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 }; run(world, car, 40, (c) => c.kmh() < 100);
  car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 0 };
  const x0 = pos(car).x; run(world, car, 10, (c) => c.vf > 0.05); const d = pos(car).x - x0; world.free(); return d;
}
