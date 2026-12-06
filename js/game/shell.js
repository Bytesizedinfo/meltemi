// The game shell: builds the island, the physics world, the renderer and the shared scenery (the stage every system
// acts on), creates the systems listed in js/game/systems/index.js, and runs them on a fixed 60 Hz step with render
// interpolation. Also the clock, the render scale, the frame-rate probe and the debug hooks. The systems' contract
// (hooks, their order, ctx, saves) is in js/game/systems/README.md.
//   startGame({ RAPIER, canvas, hud, say, q })   hud: the HUD's DOM elements; say(text, replaceLast): status panel
// URL switches read here (the systems read their own):
//   ?scale=0.75  fixed render scale (otherwise the scale adapts to hold the frame time)
//   ?time=17:30  starting clock (local time)   ?timescale=30  game seconds per real second
//   ?date=2026-04-03  the calendar's date (a new game starts on 15 July 2026; the date turns at midnight)
//   ?notown      leave the buildings out (performance comparisons)   ?noflora  leave the plants out
//   ?cap=30      at most 30 frames a second (performance soak)   ?norefl  no sea reflection   ?noaa  no antialiasing
//   ?at=x,z,deg  start at (x, z) facing a compass heading (screenshots)   ?auto  start on the test loop
//   ?prof        time each system's hooks and the physics step per fixed step (window.__perf.hooks())
// Pause (ctx.paused, set by systems/settings.js): no fixed step, the clock stands, frame hooks get dt 0; the render goes on.
// Debug hooks: window.__game (the stage plus what systems add with ctx.expose) and window.__perf (frame times).
import * as THREE from 'three';
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { lanePath } from '../sim/driver.js';
import { createTerrain } from '../phys/terrain.js';
import { createBuildingColliders } from '../phys/buildings.js';
import { createWorld } from '../render/world.js';
import { createEnv } from '../render/env.js';
import { createTown } from '../render/town.js';
import { createFlora } from '../render/flora.js';
import { createLamps } from '../render/lamps.js';
import { placeLamps } from '../sim/world/lamps.js';
import { footprintIndex } from '../sim/world/flora.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { litWindowShare } from '../sim/daily.js';
import { pv } from '../sim/params.js';
import { createCalendar, parseDate } from '../sim/calendar.js';
import { SYSTEMS } from './systems/index.js';

const DT = 1 / 60;
const DATE0 = [2026, 7, 15];   // a new game's date (systems/weather.js restores a saved one)
// keys the browser would otherwise use to scroll the page or move the focus
const NO_DEFAULT = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'];

export async function startGame({ RAPIER, canvas, hud, say, q }) {
  const mods = await Promise.all(SYSTEMS.map(([, load]) => load()));
  const isl = buildIsland(ISLAND), auto = q.has('auto'), buildings = q.has('notown') ? [] : unpackTown(TOWN);
  // ---- physics: the world, and the ground and building colliders (systems/world.js streams them) ----
  const world = new RAPIER.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = DT;
  const terrain = createTerrain(RAPIER, world, isl, 1), testLoop = lanePath(isl, ISLAND.testLoop, true);
  // ?at=x,z,heading: start at (x, z) facing a compass heading in degrees (0 = north, 90 = east)
  const at = q.get('at') ? q.get('at').split(',').map(Number) : null;
  const atStart = at && (() => { const h = ((at[2] || 0) * Math.PI) / 180; return { x: at[0], z: at[1], yaw: Math.atan2(Math.cos(h), Math.sin(h)) }; })();
  const start = auto ? (() => { const a = testLoop.pts[0], b = testLoop.pts[3]; return { x: a.x, z: a.z, yaw: Math.atan2(-(b.z - a.z), b.x - a.x) }; })() : atStart || isl.spawn;
  terrain.update(start.x, start.z, 99);
  const walls = createBuildingColliders(RAPIER, world, buildings, 1); walls.update(start.x, start.z);
  // car frame at the start: +x forward, +z to the right; the driver's door is on the left (-z)
  const cf = { x: Math.cos(start.yaw), z: -Math.sin(start.yaw) }, cr = { x: -cf.z, z: cf.x };
  // a point `ahead` metres further along the road at the start, `off` metres right of its centre line
  const alongRoad = (ahead, off) => {
    const r0 = isl.road(start.x, start.z); if (!r0) return { x: start.x + cf.x * ahead + cr.x * off, z: start.z + cf.z * ahead + cr.z * off, yaw: start.yaw };
    const P = r0.road.pts, dir = r0.tangent.x * cf.x + r0.tangent.z * cf.z >= 0 ? 1 : -1, s1 = r0.s + dir * ahead;
    let k = P.findIndex((p) => p.s >= s1); if (k < 1) k = dir > 0 ? P.length - 1 : 1;
    const a = P[k - 1], b = P[k], tx = (b.x - a.x) * dir, tz = (b.z - a.z) * dir, L = Math.hypot(tx, tz) || 1;
    return { x: b.x - (tz / L) * off, z: b.z + (tx / L) * off, yaw: Math.atan2(-tz / L, tx / L) };
  };

  // ---- rendering: built before the systems so the scenery exists before the cars and people, as it always has ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.has('noaa'), powerPreference: 'high-performance' });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 9000);
  const env = createEnv({ renderer, scene, isl }), land = createWorld(scene, isl), town = createTown(scene, buildings), flora = q.has('noflora') ? null : createFlora(scene);
  const lamps = createLamps(scene, placeLamps(isl, footprintIndex(buildings)), isl);
  camera.layers.enable(1); camera.layers.enable(2); renderer.info.autoReset = false;
  land.update(start.x, start.z, true); town.update(start.x, start.z);

  // game clock, minutes since midnight
  const tq0 = (q.get('time') || '17:30').split(':'), clock = (+tq0[0] || 0) * 60 + (+tq0[1] || 0);
  // the calendar: ctx.calendar, and ctx.DATE its [y, m, d] (one array, kept up to date as the days turn)
  const cal = createCalendar(...(parseDate(q.get('date')) || DATE0));
  env.setClock(cal.y, cal.m, cal.d, clock);
  let scale = q.has('scale') ? Math.min(1, Math.max(0.4, +q.get('scale'))) : 1; const adaptive = !q.has('scale');
  const resize = () => { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5) * scale); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); const v = new THREE.Vector2(); renderer.getDrawingBufferSize(v); env.resize(v.x, v.y); };
  addEventListener('resize', resize); resize();
  // ctx.gfx (systems/settings.js): the sea's reflection pass and the adaptive scale's bounds (a ?scale= fixes the scale)
  const gfx = { reflect: !q.has('norefl'), lo: 0.55, hi: 1, adaptive, get scale() { return scale; },
    bounds(lo, hi) { gfx.lo = lo; gfx.hi = hi; if (!adaptive) return; const s0 = scale; scale = Math.min(hi, Math.max(lo, scale)); if (scale !== s0) resize(); } };

  // ---- the shared context ----
  const keys = new Set(), keyHandlers = [], game = {};
  const ctx = {
    RAPIER, world, DT, q, auto, say, hud, canvas,
    isl, buildings, testLoop, start: { x: start.x, z: start.z, yaw: start.yaw, fwd: cf, right: cr }, alongRoad,
    terrain, walls, renderer, scene, camera, env, land, town, flora, lamps,
    DATE: cal.date, calendar: cal, clock, timeScale: q.has('timescale') ? +q.get('timescale') : 30, frames: 0, simTime: 0,
    keys, down: (...c) => c.some((k) => keys.has(k)), onKey: (code, fn) => { keyHandlers.push([code, fn]); },
    expose: (props) => Object.defineProperties(game, Object.getOwnPropertyDescriptors(props)),
    systems: [], gfx, paused: false,
  };
  ctx.expose({ isl, town, buildings, env, camera, renderer, scene, land, walls, terrain, gfx });
  for (let i = 0; i < SYSTEMS.length; i++) {
    let s = mods[i].create(ctx); if (s && typeof s.then === 'function') s = await s;
    ctx.systems.push(Object.assign(s || {}, { name: SYSTEMS[i][0] }));
  }
  const hooked = (k) => ctx.systems.filter((s) => typeof s[k] === 'function');
  const stepS = hooked('step'), physicsS = hooked('physics'), postS = hooked('post'), frameS = hooked('frame'), hudS = hooked('hud'), statsS = hooked('stats');

  // ---- input: after the systems, so their own listeners (the sound starting on the first key) run first ----
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (NO_DEFAULT.includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    for (const [code, fn] of keyHandlers) if (code === e.code) fn(e);
  });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());

  // ---- fixed step: every system's step, then physics (forces), the physics step, then post (read bodies back) ----
  // ?prof: each hook of each system and the physics step timed per fixed step (__perf.hooks(): p50, p95, max in ms)
  const prof = q.has('prof') ? new Map() : null; if (prof) ctx.expose({ world });
  const rec = (k, ms) => { let r = prof.get(k); if (!r) prof.set(k, r = { a: new Float32Array(1800), n: 0 }); r.a[r.n++ % 1800] = ms; };
  function simStep() {
    if (prof) {
      let t = performance.now(), t1;
      for (const s of stepS) { s.step(DT); t1 = performance.now(); rec(s.name + '.step', t1 - t); t = t1; }
      for (const s of physicsS) { s.physics(DT); t1 = performance.now(); rec(s.name + '.physics', t1 - t); t = t1; }
      world.step(); ctx.simTime += DT; t1 = performance.now(); rec('rapier.world.step', t1 - t); t = t1;
      for (const s of postS) { s.post(DT); t1 = performance.now(); rec(s.name + '.post', t1 - t); t = t1; }
      return;
    }
    for (const s of stepS) s.step(DT);
    for (const s of physicsS) s.physics(DT);
    world.step(); ctx.simTime += DT;
    for (const s of postS) s.post(DT);
  }

  // ---- performance probe ----
  const N = 900, buf = { interval: [], cpu: [], sim: [], gpu: [], hitch: [] }, push = (k, v) => { const a = buf[k]; a.push(v); if (a.length > N) a.shift(); };
  const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); };
  const gl = renderer.getContext(), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'), pending = [];
  window.__perf = { reset() { for (const k in buf) buf[k].length = 0; if (prof) prof.clear(); }, raw: () => buf,
    hooks: () => prof && Object.fromEntries([...prof].map(([k, r]) => { const a = Array.from(r.a.subarray(0, Math.min(r.n, 1800))); return [k, { mean: +(a.reduce((q, x) => q + x, 0) / (a.length || 1)).toFixed(3), p50: pct(a, 0.5), p95: pct(a, 0.95), max: +Math.max(...a).toFixed(2) }]; })),
    summary() { const info = renderer.info.render, v = new THREE.Vector2(); renderer.getDrawingBufferSize(v); const o = { view: auto ? 'drive-auto' : 'drive', frames: buf.interval.length, total: ctx.frames, draws: info.calls, tris: info.triangles, buffer: [v.x, v.y], scale: +scale.toFixed(2), gpuTimer: !!tq };
      for (const s of statsS) Object.assign(o, s.stats());
      o.programs = renderer.info.programs.length;
      for (const k of ['interval', 'cpu', 'sim', 'gpu']) o[k] = { p50: pct(buf[k], 0.5), p95: pct(buf[k], 0.95), p99: pct(buf[k], 0.99) }; o.worstFrame = buf.interval.length ? +Math.max(...buf.interval).toFixed(1) : null; o.cpuOver50 = buf.cpu.filter((c) => c > 50).length; return o; } };
  window.__game = game;

  // ?cap=30 renders at most 30 frames a second (as a 60 Hz display does when a frame takes longer than 16.7 ms);
  // the performance soak uses it so that frame times measure the game's own cost and hitches, not the pacing jitter
  // of a GPU driven flat out with vsync off
  const cap = q.has('cap') ? 1000 / +q.get('cap') : 0;
  let last = performance.now(), acc = 0, ema = 16.7, scaleTimer = 0, due = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (cap) { if (now < due - 4) return; due = Math.max(due + cap, now + cap * 0.5); }   // paced by a due time, so display ticks a little early still count
    const t0 = performance.now(), interval = now - last, dt = Math.min(0.1, interval / 1000), fdt = ctx.paused ? 0 : dt; last = now; acc += fdt;
    const ts = performance.now(); let steps = 0;
    while (acc >= DT && steps < 4) { simStep(); acc -= DT; steps++; }
    if (steps === 4) acc = 0;
    const simMs = performance.now() - ts, alpha = acc / DT; if (prof) { rec('frame.steps', steps); rec('frame.sim', simMs); }
    // the clock; every tenth frame the sky and the town's lit windows follow it (systems read env.night after this)
    const c1 = ctx.clock + fdt * ctx.timeScale / 60; if (c1 >= 1440) cal.next(); ctx.clock = c1 % 1440;   // midnight: the next day
    if (ctx.frames % 10 === 0) { env.setClock(cal.y, cal.m, cal.d, ctx.clock); town.setLights(env.night, litWindowShare(ctx.clock)); }
    for (const s of frameS) s.frame(fdt, alpha);
    let qq = null; if (tq) { qq = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, qq); }
    renderer.info.reset(); if (gfx.reflect) { town.reflect(true); env.renderReflection(camera); town.reflect(false); } renderer.render(scene, camera);
    if (qq) { gl.endQuery(tq.TIME_ELAPSED_EXT); pending.push(qq); while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) { const q0 = pending.shift(); if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) push('gpu', gl.getQueryParameter(q0, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q0); } }
    const frames = ++ctx.frames;
    if (frames > 30) { push('interval', interval); push('cpu', performance.now() - t0); push('sim', simMs); }
    // adaptive render scale: hold about 60 % headroom under 33 ms
    ema += (interval - ema) * 0.05; scaleTimer += interval;
    if (adaptive && scaleTimer > 1500 && frames > 120) { scaleTimer = 0; const s0 = scale; if (ema > 27 && scale > gfx.lo) scale -= 0.07; else if (ema < 19 && scale < gfx.hi) scale += 0.05; scale = Math.min(gfx.hi, Math.max(gfx.lo, scale)); if (scale !== s0) resize(); }
    if (frames % 6 === 0) for (const s of hudS) s.hud();
    if (frames === 20 || (frames > 30 && frames % 60 === 0)) { const s = window.__perf.summary();
      say(`RENDER ok | frame ${s.interval.p50 ?? '-'} ms (95%: ${s.interval.p95 ?? '-'}) | GPU ${s.gpu.p50 ?? 'n/a'} | sim ${s.sim.p50 ?? '-'} ms | ${s.draws} draws | ${Math.round(s.tris / 1000)}k tris | scale ${s.scale} | ${s.kmh} km/h | laps ${s.laps}`, true); }
  }
  // build every shader program before the first frame (KHR_parallel_shader_compile where the browser has it)
  say('Preparing shaders…', true);
  const t0c = performance.now();
  renderer.compileAsync(scene, camera).catch(() => {}).then(() => { town.warmed(); console.log(`shaders ready in ${Math.round(performance.now() - t0c)} ms`); last = performance.now(); requestAnimationFrame(frame); });
}
