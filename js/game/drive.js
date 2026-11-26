// The driving core (phase P2a): island terrain with streamed physics, one car with the full handling model,
// keyboard controls, chase camera, HUD and a performance probe.
//   ?auto        the scripted driver laps the test loop (used by the performance soak and the scripted-play check)
//   ?scale=0.75  fixed render scale (otherwise the scale adapts to hold the frame time)
//   ?time=17:30  starting clock (local time, 15 July 2026)   ?timescale=30  game seconds per real second
//   ?notown      leave the buildings out (performance comparisons)
//   ?cap=30      at most 30 frames a second (performance soak)
//   ?at=x,z,deg  start at (x, z) facing a compass heading (screenshots)
import * as THREE from 'three';
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { supermini } from '../sim/vehicle/specs.js';
import { Vehicle } from '../sim/vehicle/vehicle.js';
import { Driver, lanePath } from '../sim/driver.js';
import { createTerrain } from '../phys/terrain.js';
import { createVehicleBody } from '../phys/vehicle_body.js';
import { createWorld } from '../render/world.js';
import { createEnv } from '../render/env.js';
import { createCarVisual } from '../render/car.js';
import { createTown } from '../render/town.js';
import { createBuildingColliders } from '../phys/buildings.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { litWindowShare } from '../sim/daily.js';
import { pv } from '../sim/params.js';

const DT = 1 / 60;
const LOOP = ISLAND.testLoop;

export function startDrive({ RAPIER, canvas, hud, say, q }) {
  const isl = buildIsland(ISLAND), auto = q.has('auto'), buildings = q.has('notown') ? [] : unpackTown(TOWN);
  // ---- physics ----
  const world = new RAPIER.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = DT;
  const terrain = createTerrain(RAPIER, world, isl, 1), spec = supermini(), path = lanePath(isl, LOOP, true);
  // ?at=x,z,heading: start at (x, z) facing a compass heading in degrees (0 = north, 90 = east)
  const at = q.get('at') ? q.get('at').split(',').map(Number) : null;
  const atStart = at && (() => { const h = ((at[2] || 0) * Math.PI) / 180; return { x: at[0], z: at[1], yaw: Math.atan2(Math.cos(h), Math.sin(h)) }; })();
  const start = auto ? (() => { const a = path.pts[0], b = path.pts[3]; return { x: a.x, z: a.z, yaw: Math.atan2(-(b.z - a.z), b.x - a.x) }; })() : atStart || isl.spawn;
  terrain.update(start.x, start.z, 99);
  const walls = createBuildingColliders(RAPIER, world, buildings, 1); walls.update(start.x, start.z);
  const body = createVehicleBody(RAPIER, world, spec, { x: start.x, y: isl.height(start.x, start.z) + spec.cgHeight + 0.05, z: start.z }, start.yaw, (x, z) => isl.groundSurface(x, z));
  const car = new Vehicle(spec, body), driver = new Driver(path);

  // ---- rendering ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.has('noaa'), powerPreference: 'high-performance' });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 9000);
  const env = createEnv({ renderer, scene, isl }), land = createWorld(scene, isl), carView = createCarVisual(scene, spec), town = createTown(scene, buildings);
  camera.layers.enable(1); camera.layers.enable(2); renderer.info.autoReset = false;
  land.update(start.x, start.z, true); town.update(start.x, start.z);
  // game clock
  const tq0 = (q.get('time') || '17:30').split(':'); let clock = (+tq0[0] || 0) * 60 + (+tq0[1] || 0); const timeScale = q.has('timescale') ? +q.get('timescale') : 30;
  const DATE = [2026, 7, 15]; env.setClock(...DATE, clock);
  let scale = q.has('scale') ? Math.min(1, Math.max(0.4, +q.get('scale'))) : 1; const adaptive = !q.has('scale');
  const resize = () => { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5) * scale); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); const v = new THREE.Vector2(); renderer.getDrawingBufferSize(v); env.resize(v.x, v.y); };
  addEventListener('resize', resize); resize();

  // ---- input ----
  const keys = new Set();
  addEventListener('keydown', (e) => { keys.add(e.code); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); if (e.code === 'KeyR') reset(); });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  const down = (...c) => c.some((k) => keys.has(k));
  function reset() {
    const p = body.rb.translation(); let best = null;
    for (const r of isl.roads) for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], d = Math.hypot(a.x - p.x, a.z - p.z); if (!best || d < best.d) best = { d, a, b: r.pts[i + 1] }; }
    const yaw = Math.atan2(-(best.b.z - best.a.z), best.b.x - best.a.x);
    body.rb.setTranslation({ x: best.a.x, y: best.a.y + spec.cgHeight + 0.3, z: best.a.z }, true); body.rb.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    body.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); body.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of car.wheels) { w.omega = 0; w.slip.kappa = w.slip.tanAlpha = 0; } car.gear = 1; snap();
  }

  // ---- fixed-step simulation with render interpolation ----
  const prev = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, cur = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, ip = new THREE.Vector3(), iq = new THREE.Quaternion();
  const read = (o) => { const t = body.rb.translation(), r = body.rb.rotation(); o.p.set(t.x, t.y, t.z); o.q.set(r.x, r.y, r.z, r.w); };
  const snap = () => { read(cur); prev.p.copy(cur.p); prev.q.copy(cur.q); };
  snap();
  const fwd = new THREE.Vector3(), camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), want = new THREE.Vector3();
  let camInit = false, simTime = 0, maxBuilt = 0;
  function simStep() {
    const p = cur.p;
    if (auto) { fwd.set(1, 0, 0).applyQuaternion(cur.q); const hl = Math.hypot(fwd.x, fwd.z) || 1, v = body.rb.linvel();
      car.input = driver.control({ x: p.x, z: p.z, hx: fwd.x / hl, hz: fwd.z / hl, v: Math.hypot(v.x, v.z), wheelbase: spec.wheelbase, maxSteer: car.maxSteer(Math.abs(car.vf)) }); }
    else car.input = { throttle: down('KeyW', 'ArrowUp') ? 1 : 0, brake: down('KeyS', 'ArrowDown') ? 1 : 0, steer: (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0), handbrake: down('Space') ? 1 : 0 };
    // the physics takes each chunk's heights from the renderer's full-detail grid (built by the worker); it computes
    // one itself only if the ground under the car is missing
    maxBuilt = Math.max(maxBuilt, terrain.update(p.x, p.z, terrain.has(p.x, p.z) ? 0 : 1, (i, j) => land.heights(i, j))); walls.update(p.x, p.z);
    car.step(DT); world.step(); simTime += DT;
    prev.p.copy(cur.p); prev.q.copy(cur.q); read(cur);
    if (cur.p.y < isl.height(cur.p.x, cur.p.z) - 5 || cur.p.y < -20) reset();
  }

  // ---- performance probe ----
  const N = 900, buf = { interval: [], cpu: [], sim: [], gpu: [], hitch: [] }, push = (k, v) => { const a = buf[k]; a.push(v); if (a.length > N) a.shift(); };
  const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); };
  const gl = renderer.getContext(), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'), pending = [];
  window.__perf = { reset() { for (const k in buf) buf[k].length = 0; }, raw: () => buf,
    summary() { const info = renderer.info.render, v = new THREE.Vector2(); renderer.getDrawingBufferSize(v); const o = { view: auto ? 'drive-auto' : 'drive', frames: buf.interval.length, draws: info.calls, tris: info.triangles, buffer: [v.x, v.y], scale: +scale.toFixed(2), gpuTimer: !!tq, laps: driver.laps, kmh: +car.kmh().toFixed(1), worstBuildsPerStep: maxBuilt, ...town.stats(), buildingChunks: walls.count(), programs: renderer.info.programs.length };
      for (const k of ['interval', 'cpu', 'sim', 'gpu']) o[k] = { p50: pct(buf[k], 0.5), p95: pct(buf[k], 0.95), p99: pct(buf[k], 0.99) }; o.worstFrame = buf.interval.length ? +Math.max(...buf.interval).toFixed(1) : null; o.cpuOver50 = buf.cpu.filter((c) => c > 50).length; return o; } };
  window.__game = { car, isl, body, driver, reset, town, buildings, env, camera, renderer, scene, land, walls, terrain };

  // ?cap=30 renders at most 30 frames a second (as a 60 Hz display does when a frame takes longer than 16.7 ms);
  // the performance soak uses it so that frame times measure the game's own cost and hitches, not the pacing jitter
  // of a GPU driven flat out with vsync off
  const cap = q.has('cap') ? 1000 / +q.get('cap') : 0;
  let last = performance.now(), acc = 0, frames = 0, ema = 16.7, scaleTimer = 0, due = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (cap) { if (now < due - 4) return; due = Math.max(due + cap, now + cap * 0.5); }   // paced by a due time, so display ticks a little early still count
    const t0 = performance.now(), interval = now - last; last = now; acc += Math.min(0.1, interval / 1000);
    const ts = performance.now(); let steps = 0;
    while (acc >= DT && steps < 4) { simStep(); acc -= DT; steps++; }
    if (steps === 4) acc = 0;
    const simMs = performance.now() - ts, a = acc / DT;
    ip.lerpVectors(prev.p, cur.p, a); iq.slerpQuaternions(prev.q, cur.q, a);
    carView.update(ip, iq, car);
    // chase camera: behind and above, eased; looks a little ahead of the car
    fwd.set(1, 0, 0).applyQuaternion(iq); fwd.y = 0; fwd.normalize();
    const back = car.gear < 0 && car.vf < -1 ? -1 : 1;
    want.copy(ip).addScaledVector(fwd, -6.4 * back).add({ x: 0, y: 2.5, z: 0 });
    const ground = isl.height(want.x, want.z) + 0.6; if (want.y < ground) want.y = ground;
    if (!camInit) { camPos.copy(want); camInit = true; } else camPos.lerp(want, 1 - Math.exp(-interval / 1000 * 5));
    camTgt.copy(ip).addScaledVector(fwd, 3 * back).add({ x: 0, y: 1.0, z: 0 });
    camera.position.copy(camPos); camera.lookAt(camTgt);
    clock = (clock + interval / 1000 * timeScale / 60) % 1440; if (frames % 10 === 0) { env.setClock(...DATE, clock); town.setLights(env.night, litWindowShare(clock)); }
    env.update(interval / 1000, ip, camera); land.update(ip.x, ip.z); town.update(camera.position.x, camera.position.z);
    let qq = null; if (tq) { qq = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, qq); }
    renderer.info.reset(); if (!q.has('norefl')) { town.reflect(true); env.renderReflection(camera); town.reflect(false); } renderer.render(scene, camera);
    if (qq) { gl.endQuery(tq.TIME_ELAPSED_EXT); pending.push(qq); while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) { const q0 = pending.shift(); if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) push('gpu', gl.getQueryParameter(q0, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q0); } }
    frames++;
    if (frames > 30) { push('interval', interval); push('cpu', performance.now() - t0); push('sim', simMs); }
    // adaptive render scale: hold about 60 % headroom under 33 ms
    ema += (interval - ema) * 0.05; scaleTimer += interval;
    if (adaptive && scaleTimer > 1500 && frames > 120) { scaleTimer = 0; const s0 = scale; if (ema > 27 && scale > 0.55) scale -= 0.07; else if (ema < 19 && scale < 1) scale += 0.05; scale = Math.min(1, Math.max(0.55, scale)); if (scale !== s0) resize(); }
    if (frames % 6 === 0) {
      const p = cur.p, r = isl.road(p.x, p.z), on = r && r.excess < 0.5;
      hud.speed.textContent = Math.round(Math.abs(car.kmh())); hud.gear.textContent = car.gear < 0 ? 'R' : car.gear; hud.rpm.style.width = Math.min(100, car.rpm / spec.engine.redline * 100) + '%';
      hud.road.textContent = on ? `${r.road.name} · limit ${r.road.limit}` : `Off road · ${isl.groundSurface(p.x, p.z)}`;
    }
    if (frames === 20 || (frames > 30 && frames % 60 === 0)) { const s = window.__perf.summary();
      say(`RENDER ok | frame ${s.interval.p50 ?? '-'} ms (95%: ${s.interval.p95 ?? '-'}) | GPU ${s.gpu.p50 ?? 'n/a'} | sim ${s.sim.p50 ?? '-'} ms | ${s.draws} draws | ${Math.round(s.tris / 1000)}k tris | scale ${s.scale} | ${s.kmh} km/h | laps ${s.laps}`, true); }
  }
  // build every shader program before the first frame (KHR_parallel_shader_compile where the browser has it)
  say('Preparing shaders…', true);
  const t0c = performance.now();
  renderer.compileAsync(scene, camera).catch(() => {}).then(() => { town.warmed(); console.log(`shaders ready in ${Math.round(performance.now() - t0c)} ms`); last = performance.now(); requestAnimationFrame(frame); });
}
