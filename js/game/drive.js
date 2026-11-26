// The game loop: island terrain with streamed physics, the town, sky and sea; two switchable leads, Lena and Nico,
// who walk (js/game/foot.js) or drive (the full handling model): Lena's supermini and Nico's small 4x4. Chase and
// on-foot cameras, HUD and a performance probe.
//   ?auto        the scripted driver laps the test loop in Lena's car (performance soak, scripted-play check)
//   ?scale=0.75  fixed render scale (otherwise the scale adapts to hold the frame time)
//   ?time=17:30  starting clock (local time, 15 July 2026)   ?timescale=30  game seconds per real second
//   ?notown      leave the buildings out (performance comparisons)   ?noflora  leave the plants out
//   ?cap=30      at most 30 frames a second (performance soak)
//   ?at=x,z,deg  start at (x, z) facing a compass heading (screenshots)
//   ?foot        start on foot beside the car
// Keys: W A S D or arrows drive or walk, Shift run, Space handbrake, E get in or out, Tab switch lead,
// R put the car back on the road; click to look around with the mouse.
import * as THREE from 'three';
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { supermini, jimny } from '../sim/vehicle/specs.js';
import { Vehicle } from '../sim/vehicle/vehicle.js';
import { Driver, lanePath } from '../sim/driver.js';
import { createTerrain } from '../phys/terrain.js';
import { createVehicleBody } from '../phys/vehicle_body.js';
import { createWorld } from '../render/world.js';
import { createEnv } from '../render/env.js';
import { createCarVisual } from '../render/car.js';
import { createTown } from '../render/town.js';
import { createFlora } from '../render/flora.js';
import { createLamps } from '../render/lamps.js';
import { placeLamps, lampLevel } from '../sim/world/lamps.js';
import { footprintIndex } from '../sim/world/flora.js';
import { createBuildingColliders } from '../phys/buildings.js';
import { loadCharacter } from '../render/characters.js';
import { createWalker } from './foot.js';
import { createAudio } from './audio.js';
import { save as saveGame, load as loadGame } from './save.js';
import { createMinimap } from '../ui/minimap.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { litWindowShare } from '../sim/daily.js';
import { pv } from '../sim/params.js';

const DT = 1 / 60;
const LOOP = ISLAND.testLoop;
const PARKED = { throttle: 0, brake: 1, steer: 0, handbrake: 1 };

export async function startDrive({ RAPIER, canvas, hud, say, q }) {
  const isl = buildIsland(ISLAND), auto = q.has('auto'), buildings = q.has('notown') ? [] : unpackTown(TOWN);
  // ---- physics ----
  const world = new RAPIER.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = DT;
  const terrain = createTerrain(RAPIER, world, isl, 1), path = lanePath(isl, LOOP, true);
  // ?at=x,z,heading: start at (x, z) facing a compass heading in degrees (0 = north, 90 = east)
  const at = q.get('at') ? q.get('at').split(',').map(Number) : null;
  const atStart = at && (() => { const h = ((at[2] || 0) * Math.PI) / 180; return { x: at[0], z: at[1], yaw: Math.atan2(Math.cos(h), Math.sin(h)) }; })();
  const start = auto ? (() => { const a = path.pts[0], b = path.pts[3]; return { x: a.x, z: a.z, yaw: Math.atan2(-(b.z - a.z), b.x - a.x) }; })() : atStart || isl.spawn;
  terrain.update(start.x, start.z, 99);
  const walls = createBuildingColliders(RAPIER, world, buildings, 1); walls.update(start.x, start.z);
  // car frame: +x forward, +z to the right; the driver's door is on the left (-z)
  const cf = { x: Math.cos(start.yaw), z: -Math.sin(start.yaw) }, cr = { x: -cf.z, z: cf.x };

  // ---- rendering ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.has('noaa'), powerPreference: 'high-performance' });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 9000);
  const env = createEnv({ renderer, scene, isl }), land = createWorld(scene, isl), town = createTown(scene, buildings), flora = q.has('noflora') ? null : createFlora(scene);
  const lampView = createLamps(scene, placeLamps(isl, footprintIndex(buildings)), isl);
  camera.layers.enable(1); camera.layers.enable(2); renderer.info.autoReset = false;
  land.update(start.x, start.z, true); town.update(start.x, start.z);

  // ---- the cars: Lena's supermini at the start; Nico's 4x4 parked further along, where he waits ----
  const cars = [];
  const addCar = (spec, x, z, yaw) => {
    const body = createVehicleBody(RAPIER, world, spec, { x, y: isl.height(x, z) + spec.cgHeight + 0.05, z }, yaw, (px, pz) => isl.groundSurface(px, pz));
    const c = { spec, body, sim: new Vehicle(spec, body), view: createCarVisual(scene, spec), prev: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, cur: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, ip: new THREE.Vector3(), iq: new THREE.Quaternion() };
    c.sim.input = PARKED; cars.push(c); return c;
  };
  addCar(supermini(), start.x, start.z, start.yaw);
  // a point `ahead` metres further along the road at the start, `off` metres right of its centre line
  const alongRoad = (ahead, off) => {
    const r0 = isl.road(start.x, start.z); if (!r0) return { x: start.x + cf.x * ahead + cr.x * off, z: start.z + cf.z * ahead + cr.z * off, yaw: start.yaw };
    const P = r0.road.pts, dir = r0.tangent.x * cf.x + r0.tangent.z * cf.z >= 0 ? 1 : -1, s1 = r0.s + dir * ahead;
    let k = P.findIndex((p) => p.s >= s1); if (k < 1) k = dir > 0 ? P.length - 1 : 1;
    const a = P[k - 1], b = P[k], tx = (b.x - a.x) * dir, tz = (b.z - a.z) * dir, L = Math.hypot(tx, tz) || 1;
    return { x: b.x - (tz / L) * off, z: b.z + (tx / L) * off, yaw: Math.atan2(-tz / L, tx / L) };
  };
  const nicoAt = alongRoad(28, 5.5), jimnyAt = alongRoad(40, 1.9);   // Nico on the pavement; his 4x4 at the kerb
  if (!auto) addCar(jimny(), jimnyAt.x, jimnyAt.z, jimnyAt.yaw);
  const read = (c) => { const t = c.body.rb.translation(), r = c.body.rb.rotation(); c.cur.p.set(t.x, t.y, t.z); c.cur.q.set(r.x, r.y, r.z, r.w); };
  const snap = (c) => { read(c); c.prev.p.copy(c.cur.p); c.prev.q.copy(c.cur.q); };
  cars.forEach(snap);

  // game clock
  const tq0 = (q.get('time') || '17:30').split(':'); let clock = (+tq0[0] || 0) * 60 + (+tq0[1] || 0); const timeScale = q.has('timescale') ? +q.get('timescale') : 30;
  const DATE = [2026, 7, 15]; env.setClock(...DATE, clock);
  let scale = q.has('scale') ? Math.min(1, Math.max(0.4, +q.get('scale'))) : 1; const adaptive = !q.has('scale');
  const resize = () => { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5) * scale); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); const v = new THREE.Vector2(); renderer.getDrawingBufferSize(v); env.resize(v.x, v.y); };
  addEventListener('resize', resize); resize();

  // ---- the two leads: Lena drives at the start; Nico waits further along the harbour front ----
  say('Loading Lena and Nico…', true);
  const [lenaLook, nicoLook] = await Promise.all([loadCharacter('f07'), loadCharacter('m08')]);
  const ground = (x, z) => isl.height(x, z);
  const leads = [
    { name: 'Lena', look: lenaLook, car: q.has('foot') ? null : cars[0], walker: createWalker(RAPIER, world, { x: start.x - cr.x * 2.2, y: ground(start.x - cr.x * 2.2, start.z - cr.z * 2.2), z: start.z - cr.z * 2.2, sex: 'f' }) },
    { name: 'Nico', look: nicoLook, car: null, walker: createWalker(RAPIER, world, { x: nicoAt.x, y: ground(nicoAt.x, nicoAt.z), z: nicoAt.z, yaw: Math.atan2(-Math.cos(nicoAt.yaw), Math.sin(nicoAt.yaw)), sex: 'm' }) },
  ];
  for (const L of leads) {
    L.look.root.traverse((o) => o.layers.set(1)); scene.add(L.look.root);
    L.prev = L.walker.feet(); L.cur = { ...L.prev };
    if (L.car) { L.walker.setEnabled(false); L.look.root.visible = false; }
  }
  let active = 0;
  const lead = () => leads[active];
  // ---- saved game: restore unless this is a scripted run, a chosen start, or ?fresh ----
  const restorable = !auto && !at && !q.has('foot') && !q.has('fresh') && !q.has('time');
  const saved = restorable ? loadGame() : null;
  if (saved) {
    clock = saved.clock; active = saved.active ? 1 : 0;
    saved.cars.forEach((s, i) => { const c = cars[i]; if (!c) return; c.body.rb.setTranslation({ x: s.x, y: s.y + 0.3, z: s.z }, true); c.body.rb.setRotation({ x: s.q[0], y: s.q[1], z: s.q[2], w: s.q[3] }, true); c.body.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); c.body.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); snap(c); });
    saved.leads.forEach((s, i) => { const L = leads[i]; if (!L) return; L.car = s.car !== null && cars[s.car] ? cars[s.car] : null; L.walker.place(s.x, s.y, s.z, s.yaw); L.walker.setEnabled(!L.car); L.look.root.visible = !L.car; L.prev = L.walker.feet(); L.cur = { ...L.prev }; });
    terrain.update(playerStart().x, playerStart().z, 99); walls.update(playerStart().x, playerStart().z); land.update(playerStart().x, playerStart().z, true);
  }
  function playerStart() { const L = leads[active]; return L.car ? L.car.body.rb.translation() : L.walker.feet(); }
  const snapshot = () => ({ clock, active, leads: leads.map((L) => { const f = L.car ? L.car.body.rb.translation() : L.walker.feet(); return { car: L.car ? cars.indexOf(L.car) : null, x: f.x, y: L.car ? isl.height(f.x, f.z) : f.y, z: f.z, yaw: L.walker.state.yaw }; }),
    cars: cars.map((c) => { const t = c.body.rb.translation(), r = c.body.rb.rotation(); return { x: t.x, y: t.y - c.spec.cgHeight, z: t.z, q: [r.x, r.y, r.z, r.w] }; }) });
  if (restorable) { setInterval(() => saveGame(snapshot()), 20000); addEventListener('pagehide', () => saveGame(snapshot())); document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(snapshot()); }); }
  const audio = createAudio(), minimap = hud.map ? createMinimap(hud.map, isl, buildings) : null;
  const driverOf = (c) => leads.find((L) => L.car === c);
  // the car the camera and HUD follow: the active lead's, else the first
  const focusCar = () => lead().car || cars[0];

  // ---- input ----
  const keys = new Set();
  let camYaw = 0, camPitch = 0.12, look = false, camInit = false;
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'KeyR' && lead().car) reset(lead().car);
    if (e.code === 'KeyE') toggleCar();
    if (e.code === 'KeyM') audio.toggleMute();
    if (e.code === 'Tab') { active = 1 - active; camInit = false; if (!lead().car) camYaw = lead().walker.state.yaw; }   // the view starts behind the lead
  });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  canvas.addEventListener('click', () => { if (canvas.requestPointerLock) canvas.requestPointerLock(); });
  document.addEventListener('pointerlockchange', () => { look = document.pointerLockElement === canvas; });
  addEventListener('mousemove', (e) => { if (!look) return; camYaw -= e.movementX * 0.0025; camPitch = Math.max(-0.35, Math.min(0.9, camPitch + e.movementY * 0.002)); });
  const down = (...c) => c.some((k) => keys.has(k));
  // the driver's door of a car, beside the front seat on the left
  const doorPoint = (c) => { const t = c.body.rb.translation(), r = c.body.rb.rotation(), v = new THREE.Vector3(0.15, 0, -(c.spec.body.width / 2 + 0.55)).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)); return { x: t.x + v.x, z: t.z + v.z }; };
  const carNear = (L) => { const f = L.walker.feet(); let best = null, bd = 2.0; for (const c of cars) { const d = doorPoint(c), dist = Math.hypot(f.x - d.x, f.z - d.z); if (dist < bd) { bd = dist; best = c; } } return best; };
  function toggleCar() {
    const L = lead();
    if (L.car) {
      const c = L.car; if (Math.abs(c.sim.vf) > 1.5) return;   // stop first
      const d = doorPoint(c), t = c.body.rb.translation();
      L.walker.place(d.x, ground(d.x, d.z), d.z, Math.atan2(d.x - t.x, d.z - t.z)); L.walker.setEnabled(true);   // facing away from the car
      L.prev = L.walker.feet(); L.cur = { ...L.prev }; L.look.root.visible = true; L.car = null;
    } else { const c = carNear(L); if (c && !driverOf(c)) { L.car = c; L.walker.setEnabled(false); L.look.root.visible = false; } }
    camInit = false;
  }
  function reset(c) {
    const p = c.body.rb.translation(); let best = null;
    for (const r of isl.roads) for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], d = Math.hypot(a.x - p.x, a.z - p.z); if (!best || d < best.d) best = { d, a, b: r.pts[i + 1] }; }
    const yaw = Math.atan2(-(best.b.z - best.a.z), best.b.x - best.a.x);
    c.body.rb.setTranslation({ x: best.a.x, y: best.a.y + c.spec.cgHeight + 0.3, z: best.a.z }, true); c.body.rb.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    c.body.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); c.body.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of c.sim.wheels) { w.omega = 0; w.slip.kappa = w.slip.tanAlpha = 0; } c.sim.gear = 1; snap(c);
  }

  // ---- fixed-step simulation with render interpolation ----
  const fwd = new THREE.Vector3(), camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), want = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let simTime = 0, maxBuilt = 0;
  const STILL = { fx: 0, fz: 0, run: false };
  const autoDriver = new Driver(path);
  // the active lead's position (their car's when driving) drives streaming
  const playerXZ = () => (lead().car ? lead().car.cur.p : lead().cur);
  function simStep() {
    const L = lead();
    for (const c of cars) {
      if (auto && c === cars[0]) { fwd.set(1, 0, 0).applyQuaternion(c.cur.q); const hl = Math.hypot(fwd.x, fwd.z) || 1, v = c.body.rb.linvel(), p = c.cur.p;
        c.sim.input = autoDriver.control({ x: p.x, z: p.z, hx: fwd.x / hl, hz: fwd.z / hl, v: Math.hypot(v.x, v.z), wheelbase: c.spec.wheelbase, maxSteer: c.sim.maxSteer(Math.abs(c.sim.vf)) }); }
      else if (L.car === c) c.sim.input = { throttle: down('KeyW', 'ArrowUp') ? 1 : 0, brake: down('KeyS', 'ArrowDown') ? 1 : 0, steer: (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0), handbrake: down('Space') ? 1 : 0 };
      else c.sim.input = PARKED;   // nobody at the controls (or the lead in it is not the one being played): brakes on
    }
    // walking: W S A D relative to where the camera looks
    for (const W of leads) {
      if (W.car) continue;
      let input = STILL;
      if (W === L && !auto) {
        const f = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0), s = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
        const dx = Math.sin(camYaw), dz = Math.cos(camYaw), rx = -dz, rz = dx;
        input = { fx: dx * f + rx * s, fz: dz * f + rz * s, run: down('ShiftLeft', 'ShiftRight') };
      }
      W.walker.step(DT, input);
    }
    const pp = playerXZ();
    // the physics takes each chunk's heights from the renderer's full-detail grid (built by the worker); it computes
    // one itself only if the ground under the player is missing
    maxBuilt = Math.max(maxBuilt, terrain.update(pp.x, pp.z, terrain.has(pp.x, pp.z) ? 0 : 1, (i, j) => land.heights(i, j))); walls.update(pp.x, pp.z);
    for (const c of cars) c.sim.step(DT);
    world.step(); simTime += DT;
    for (const c of cars) { c.prev.p.copy(c.cur.p); c.prev.q.copy(c.cur.q); read(c); if (c.cur.p.y < isl.height(c.cur.p.x, c.cur.p.z) - 5 || c.cur.p.y < -20) reset(c); }
    for (const W of leads) if (!W.car) { W.prev = W.cur; W.cur = W.walker.feet(); }
  }

  // ---- performance probe ----
  const N = 900, buf = { interval: [], cpu: [], sim: [], gpu: [], hitch: [] }, push = (k, v) => { const a = buf[k]; a.push(v); if (a.length > N) a.shift(); };
  const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); };
  const gl = renderer.getContext(), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'), pending = [];
  window.__perf = { reset() { for (const k in buf) buf[k].length = 0; }, raw: () => buf,
    summary() { const info = renderer.info.render, v = new THREE.Vector2(); renderer.getDrawingBufferSize(v); const o = { view: auto ? 'drive-auto' : 'drive', frames: buf.interval.length, draws: info.calls, tris: info.triangles, buffer: [v.x, v.y], scale: +scale.toFixed(2), gpuTimer: !!tq, laps: autoDriver.laps, kmh: +focusCar().sim.kmh().toFixed(1), worstBuildsPerStep: maxBuilt, ...town.stats(), ...(flora ? flora.stats() : {}), buildingChunks: walls.count(), programs: renderer.info.programs.length };
      for (const k of ['interval', 'cpu', 'sim', 'gpu']) o[k] = { p50: pct(buf[k], 0.5), p95: pct(buf[k], 0.95), p99: pct(buf[k], 0.99) }; o.worstFrame = buf.interval.length ? +Math.max(...buf.interval).toFixed(1) : null; o.cpuOver50 = buf.cpu.filter((c) => c > 50).length; return o; } };
  window.__game = { isl, driver: autoDriver, town, buildings, env, camera, renderer, scene, land, walls, terrain, leads, cars, toggleCar,
    get active() { return active; }, get car() { return focusCar().sim; }, get body() { return focusCar().body; }, reset: () => reset(focusCar()) };

  // ---- HUD ----
  const fmtClock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
  const keysText = { car: '<b>W A S D</b> drive &nbsp; <b>Space</b> handbrake &nbsp; <b>E</b> get out &nbsp; <b>Tab</b> switch &nbsp; <b>R</b> back to the road', foot: '<b>W A S D</b> walk &nbsp; <b>Shift</b> run &nbsp; <b>E</b> get in &nbsp; <b>Tab</b> switch &nbsp; <b>click</b> look around' };
  let hudMode = null;

  // ?cap=30 renders at most 30 frames a second (as a 60 Hz display does when a frame takes longer than 16.7 ms);
  // the performance soak uses it so that frame times measure the game's own cost and hitches, not the pacing jitter
  // of a GPU driven flat out with vsync off
  const cap = q.has('cap') ? 1000 / +q.get('cap') : 0;
  let last = performance.now(), acc = 0, frames = 0, ema = 16.7, scaleTimer = 0, due = 0;
  const feet = new THREE.Vector3();
  function frame(now) {
    requestAnimationFrame(frame);
    if (cap) { if (now < due - 4) return; due = Math.max(due + cap, now + cap * 0.5); }   // paced by a due time, so display ticks a little early still count
    const t0 = performance.now(), interval = now - last, dt = Math.min(0.1, interval / 1000); last = now; acc += dt;
    const ts = performance.now(); let steps = 0;
    while (acc >= DT && steps < 4) { simStep(); acc -= DT; steps++; }
    if (steps === 4) acc = 0;
    const simMs = performance.now() - ts, a = acc / DT, L = lead();
    for (const c of cars) { c.ip.lerpVectors(c.prev.p, c.cur.p, a); c.iq.slerpQuaternions(c.prev.q, c.cur.q, a); c.view.update(c.ip, c.iq, c.sim); }
    // the people: interpolated feet, facing, and a clip chosen by speed and played at the matching rate
    for (const W of leads) {
      if (W.car) continue;
      const lk = W.look, st = W.walker.state, sp = st.speed;
      lk.root.position.set(W.prev.x + (W.cur.x - W.prev.x) * a, W.prev.y + (W.cur.y - W.prev.y) * a, W.prev.z + (W.cur.z - W.prev.z) * a); lk.root.rotation.y = st.yaw;
      const clip = sp < 0.15 ? 'idle' : sp < (W.walker.walk + pv('run_speed')) / 2 ? 'walk' : 'run';
      lk.play(clip, 0.25); const act = lk.actions[clip]; if (act && lk.speeds[clip] > 0) act.timeScale = Math.max(0.5, Math.min(1.6, sp / lk.speeds[clip]));
      if (W === L || lk.root.position.distanceToSquared(camera.position) < 3600) lk.update(dt);
    }
    const C = L.car;
    if (C) {
      // chase camera: behind and above, eased; looks a little ahead of the car (further back for the taller 4x4)
      fwd.set(1, 0, 0).applyQuaternion(C.iq); fwd.y = 0; fwd.normalize();
      const back = C.sim.gear < 0 && C.sim.vf < -1 ? -1 : 1, tall = C.spec.body.height > 1.6 ? 0.5 : 0;
      want.copy(C.ip).addScaledVector(fwd, -(6.4 + tall) * back).add({ x: 0, y: 2.5 + tall, z: 0 });
      const gnd = isl.height(want.x, want.z) + 0.6; if (want.y < gnd) want.y = gnd;
      if (!camInit) { camPos.copy(want); camInit = true; } else camPos.lerp(want, 1 - Math.exp(-dt * 5));
      camTgt.copy(C.ip).addScaledVector(fwd, 3 * back).add({ x: 0, y: 1.0 + tall, z: 0 });
      camYaw = Math.atan2(fwd.x, fwd.z);   // on getting out, the view keeps the car's heading
    } else {
      // on foot: orbit behind the lead's shoulder; the mouse turns it, otherwise it settles behind the walking direction
      feet.copy(L.look.root.position);
      if (!look && L.walker.state.speed > 0.3) { const d = Math.atan2(Math.sin(L.walker.state.yaw - camYaw), Math.cos(L.walker.state.yaw - camYaw)); camYaw += d * Math.min(1, dt * 1.5); }
      const dist = 3.3, cy = Math.cos(camPitch);
      want.set(feet.x - Math.sin(camYaw) * dist * cy, feet.y + 1.65 + Math.sin(camPitch) * dist, feet.z - Math.cos(camYaw) * dist * cy);
      const gnd = isl.height(want.x, want.z) + 0.4; if (want.y < gnd) want.y = gnd;
      if (!camInit) { camPos.copy(want); camInit = true; } else camPos.lerp(want, 1 - Math.exp(-dt * 10));
      camTgt.set(feet.x + Math.sin(camYaw) * 0.6, feet.y + 1.45, feet.z + Math.cos(camYaw) * 0.6);
    }
    camera.position.copy(camPos); camera.up.copy(up); camera.lookAt(camTgt);
    clock = (clock + dt * timeScale / 60) % 1440;
    if (frames % 10 === 0) { env.setClock(...DATE, clock); town.setLights(env.night, litWindowShare(clock)); for (const c of cars) c.view.setNight(env.night, !!driverOf(c) || (auto && c === cars[0])); }
    const focus = C ? C.ip : feet; audio.update(C ? C.sim : null);
    env.update(dt, focus, camera); land.update(focus.x, focus.z); town.update(camera.position.x, camera.position.z); if (flora) flora.update(camera.position.x, camera.position.z); lampView.update(camera, env.night, lampLevel(clock));
    let qq = null; if (tq) { qq = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, qq); }
    renderer.info.reset(); if (!q.has('norefl')) { town.reflect(true); env.renderReflection(camera); town.reflect(false); } renderer.render(scene, camera);
    if (qq) { gl.endQuery(tq.TIME_ELAPSED_EXT); pending.push(qq); while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) { const q0 = pending.shift(); if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) push('gpu', gl.getQueryParameter(q0, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q0); } }
    frames++;
    if (frames > 30) { push('interval', interval); push('cpu', performance.now() - t0); push('sim', simMs); }
    // adaptive render scale: hold about 60 % headroom under 33 ms
    ema += (interval - ema) * 0.05; scaleTimer += interval;
    if (adaptive && scaleTimer > 1500 && frames > 120) { scaleTimer = 0; const s0 = scale; if (ema > 27 && scale > 0.55) scale -= 0.07; else if (ema < 19 && scale < 1) scale += 0.05; scale = Math.min(1, Math.max(0.55, scale)); if (scale !== s0) resize(); }
    if (frames % 6 === 0) {
      const mode = C ? 'car' : 'foot', other = leads[1 - active].name;
      if (mode !== hudMode) { hudMode = mode; hud.keys.innerHTML = keysText[mode]; hud.speedBox.hidden = mode !== 'car'; }
      hud.lead.innerHTML = `<span class="av">${L.name[0]}</span><div><b>${L.name}</b><small>Tab: switch to ${other}</small></div>`;
      hud.clock.textContent = fmtClock(clock);
      const pp = C ? C.cur.p : L.cur, r = isl.road(pp.x, pp.z), on = r && r.excess < 0.5;
      hud.road.textContent = on ? `${r.road.name}${C ? ` · limit ${r.road.limit}` : ''}` : C ? `Off road · ${isl.groundSurface(pp.x, pp.z)}` : '';
      hud.road.hidden = !hud.road.textContent;
      if (C) { hud.speed.textContent = Math.round(Math.abs(C.sim.kmh())); hud.gear.textContent = C.sim.gear < 0 ? 'R' : C.sim.gear; hud.rpm.style.width = Math.min(100, C.sim.rpm / C.spec.engine.redline * 100) + '%'; }
      const near = C ? null : carNear(L), who = near && driverOf(near);
      const prompt = near ? (who ? `${who.name} is in the car` : `<span class="key">E</span> Get in the ${near.spec.name === 'small4x4' ? '4x4' : 'car'}`) : '';
      hud.prompt.innerHTML = prompt; hud.prompt.hidden = !prompt;
      if (minimap) { const d = new THREE.Vector3(); camera.getWorldDirection(d); const pp2 = C ? C.cur.p : L.cur;
        minimap.draw(pp2.x, pp2.z, Math.atan2(d.x, -d.z), [...leads.filter((W) => W !== L && !W.car).map((W) => ({ x: W.cur.x, z: W.cur.z, kind: 'lead' })), ...cars.filter((c) => c !== C).map((c) => ({ x: c.cur.p.x, z: c.cur.p.z, kind: 'car' }))]); }
    }
    if (frames === 20 || (frames > 30 && frames % 60 === 0)) { const s = window.__perf.summary();
      say(`RENDER ok | frame ${s.interval.p50 ?? '-'} ms (95%: ${s.interval.p95 ?? '-'}) | GPU ${s.gpu.p50 ?? 'n/a'} | sim ${s.sim.p50 ?? '-'} ms | ${s.draws} draws | ${Math.round(s.tris / 1000)}k tris | scale ${s.scale} | ${s.kmh} km/h | laps ${s.laps}`, true); }
  }
  // build every shader program before the first frame (KHR_parallel_shader_compile where the browser has it)
  say('Preparing shaders…', true);
  const t0c = performance.now();
  renderer.compileAsync(scene, camera).catch(() => {}).then(() => { town.warmed(); console.log(`shaders ready in ${Math.round(performance.now() - t0c)} ms`); last = performance.now(); requestAnimationFrame(frame); });
}
