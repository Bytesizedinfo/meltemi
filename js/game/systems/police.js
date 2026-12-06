// Police and wanted: what the police know, not a star meter. The model (js/sim/police: crimes, witnesses and reports,
// units on shift, chase, call-off and search, arrest and custody) runs here on the game's world: witnesses are the
// crowd's people and the traffic's drivers with a line of sight past the buildings, in the light of the lamps; the
// units near the player are real: patrol cars on the vehicle model, driven over the traffic's lane graph (follow,
// keep the gap, never ram), and officers on foot (Rocketbox police avatars on walkers) who get out, search, check
// people at the ferry and tackle; the fights package's grapple plays the tackle and the cuffs when it is there (a timed
// struggle otherwise). An arrest skips the clock by the custody hours and releases the lead at the station in Centro.
// ?nopolice leaves it all out (performance comparisons). ?policedemo=night|port|arrest|search|chase sets a scene up
// near the player for review shots.
// Publishes: ctx.police { crime({ kind, x, z, severity, injury, vehicle, victim }), status() -> { known 0..5, searching,
//   area { x, z, r } | null, banner, port, pursuit, units: [{ x, z, kind: 'car' | 'foot' }] (units the player could
//   know about: within 120 m, or lights on within 400 m) }, setOutfit(who, colour) (clothes, P6), setHidden(bool)
//   (indoors, P5), blocksSwitch() (the played lead is chased, searched for or held: no switching lead), brain (the
//   model; one record per lead), cars (the police cars in ctx.cars) }
// Reads: ctx.cars, ctx.addCar, ctx.snapCar (systems/vehicles.js), ctx.traffic (near, graph; systems/traffic.js),
//   ctx.lead(), ctx.leads, ctx.player(), ctx.toggleCar (leads), ctx.crowd (near, person), ctx.dressing (ferry, paths,
//   lights), ctx.fight.grapple (optional), ctx.ui.say (optional), ctx.cam, ctx.lamps, ctx.env, ctx.clock, ctx.terrain.
// Physics: police cars are ordinary vehicles in ctx.cars (index after the leads' cars); one far from the player is
// parked at the station with its body switched off, so nothing falls where the ground colliders are not streamed.
import * as THREE from 'three';
import { createPolice } from '../../sim/police/brain.js';
import { createOcclusion, ambientLux } from '../../sim/police/knowledge.js';
import { routeLanes, routeAnyWay, makePath, laneNear } from '../../sim/police/pursuit.js';
import { struggle } from '../../sim/police/justice.js';
import { buildLanes } from '../../sim/traffic/lanes.js';
import { Driver, cornerSpeed } from '../../sim/driver.js';
import { supermini } from '../../sim/vehicle/specs.js';
import { sourceE, lampIntensity, fieldWidth } from '../../sim/world/lighting.js';
import { lampLevel } from '../../sim/world/lamps.js';
import { makeRng, hashStr } from '../../sim/rng.js';
import { pv } from '../../sim/params.js';
import { createWalker } from '../foot.js';
import { createOfficers, createBeaconGlow } from '../../render/police.js';

const CAR_SLOTS = [['CARABINIERI', 'carabinieri', 'VS 112 CA'], ['CARABINIERI', 'carabinieri', 'VS 113 CA'], ['POLIZIA LOCALE', 'municipale', 'VS 040 PL']];
const OFFICERS = ['pm01', 'sf01', 'pm03', 'pm05'];
const BIND_R = 150, FREE_R = 230, REST_R = 120;   // a unit becomes real within BIND_R of the player, abstract beyond FREE_R
const PATROL_R = 90;   // a car on routine patrol becomes real only this near (it is one of a few cars about; a car with a task: BIND_R)
const PARKED = { throttle: 0, brake: 1, steer: 0, handbrake: 1 };
const PALETTE = [['white', 0xe9e7e1], ['silver', 0xb9bec2], ['grey', 0x8d9398], ['black', 0x17191b], ['blue', 0x2d5f8a], ['dark blue', 0x15243f], ['red', 0x8c2f2a], ['green', 0x4f6343], ['beige', 0xc9b28a], ['teal', 0x2f8f86], ['yellow', 0xd9a441], ['brown', 0x6e4b3a]];
export function colourName(paint) {
  const c = typeof paint === 'string' ? parseInt(paint.replace('#', ''), 16) : paint, r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255;
  let best = 'grey', bd = Infinity; for (const [n, h] of PALETTE) { const d = (r - (h >> 16 & 255)) ** 2 + (g - (h >> 8 & 255)) ** 2 + (b - (h & 255)) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}
const ZONE_WORDS = { 'Marina Grande': 'the harbour', 'Terra Alta': 'the old town', Centro: 'the centre', 'Via Roma': 'Via Roma', Chiaia: 'Chiaia' };
const stub = () => ({ known: 0, searching: false, area: null, banner: '', port: false, pursuit: false, units: [] });

export async function create(ctx) {
  const { q, RAPIER, world, isl, scene, camera } = ctx;
  if (q.has('nopolice')) { const S = stub(); ctx.police = { crime() {}, status: () => S, setOutfit() {}, setHidden() {}, blocksSwitch: () => false, brain: null, cars: [] }; return {}; }
  ctx.say('Calling the police…', true);
  const G = (ctx.traffic && ctx.traffic.graph) || buildLanes(isl, { buildings: ctx.buildings });
  const occ = createOcclusion(ctx.buildings), rng = makeRng((hashStr(ctx.DATE.join('-')) ^ 0x51ce) & 0xffff);
  const ST = pv('station_xz');
  const ownCars = new Set(ctx.cars);   // the leads' own cars (made by the vehicles system before us)

  // ---- the station's kerb: where the cars wait, one behind the other ----
  const homes = [];
  { const r = isl.road(ST[0], ST[1]), P = r.road.pts; let k = 1; for (let i = 1; i < P.length; i++) if (Math.hypot(P[i].x - ST[0], P[i].z - ST[1]) < Math.hypot(P[k].x - ST[0], P[k].z - ST[1])) k = i;
    const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], tl = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / tl, tz = (b.z - a.z) / tl;
    const side = ((ST[0] - P[k].x) * -tz + (ST[1] - P[k].z) * tx) >= 0 ? 1 : -1, off = r.road.width / 2 + 0.6;
    for (let i = 0; i < CAR_SLOTS.length; i++) { const s = (i - 1) * 6.5, x = P[k].x + tx * s - tz * off * side, z = P[k].z + tz * s + tx * off * side; homes.push({ x, z, yaw: Math.atan2(-tz, tx) }); } }

  // the station's door, where a released lead walks out: a few metres back from the kerb
  const REL = (() => { const r = isl.road(ST[0], ST[1]); if (!r) return { x: ST[0], z: ST[1] }; const P0 = r.road.pts.reduce((a, b) => (Math.hypot(b.x - ST[0], b.z - ST[1]) < Math.hypot(a.x - ST[0], a.z - ST[1]) ? b : a)), dx = ST[0] - P0.x, dz = ST[1] - P0.z, l = Math.hypot(dx, dz) || 1;
    for (const k of [3, 2, 1, 0]) { const x = ST[0] + dx / l * k, z = ST[1] + dz / l * k; if (occ.clear(P0.x, P0.z, x, z)) return { x, z }; } return { x: ST[0], z: ST[1] }; })();
  // no parked traffic where the police cars wait
  if (ctx.traffic && ctx.traffic.sim && ctx.traffic.sim.clearParking) for (const h of homes) ctx.traffic.sim.clearParking(h.x, h.z, 4.5);
  // ---- the cars ----
  const slots = CAR_SLOTS.map(([label, corps, plate], i) => {
    const spec = supermini(); spec.look = { style: 'hatch', paint: '#15243f', plate, police: label };
    const h = homes[i], car = ctx.addCar(spec, h.x, h.z, h.yaw); car.police = { slot: i, label };
    const S = { i, label, corps, car, unit: null, rev: 0, revT: 0, revSteer: 0, on: true, home: h, path: makePath(), driver: null, routeT: 0, gx: NaN, gz: NaN, stuckT: 0, crewOut: false, crew: [], stolen: false, stopT: 0, visible: true };
    S.driver = new Driver(S.path);
    S.real = car.sim;
    return S;
  });
  const carSlotOf = (c) => slots.find((S) => S.car === c) || null;
  const placeCar = (S, x, z, yaw) => {
    const c = S.car, rb = c.body.rb; rb.setTranslation({ x, y: isl.height(x, z) + c.spec.cgHeight + 0.08, z }, true); rb.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true); rb.setAngvel({ x: 0, y: 0, z: 0 }, true); for (const w of S.real.wheels) { w.omega = 0; w.slip.kappa = w.slip.tanAlpha = 0; } S.real.gear = 1; ctx.snapCar(c);
  };
  // switched off: the body leaves the physics and the handling model idles (the vehicles system steps every car's
  // model; a parked-away police car need not cast its four wheel rays every step)
  // switched off, the body leaves the physics and the vehicles system skips its handling model (it steps only cars whose
  // body is enabled)
  const setOn = (S, on) => { if (S.on === on) return; S.on = on; S.car.body.rb.setEnabled(on); };
  // far from the player: back at the station, its body off (the ground there may not be streamed)
  const stow = (S) => { if (S.unit) { S.unit.phys = false; S.unit = null; } releaseCrew(S); placeCar(S, S.home.x, S.home.z, S.home.yaw); setOn(S, false); S.stopT = 0; };
  for (const S of slots) if (!ctx.terrain.has(S.home.x, S.home.z)) setOn(S, false);

  // ---- officers on foot: four avatars on four walkers ----
  const pool = await createOfficers(scene, OFFICERS);
  const officers = pool.slots.map((V, i) => {
    const w = createWalker(RAPIER, world, { x: ST[0] + i, y: -60, z: ST[1], sex: V.sex }); w.setEnabled(false);
    return { i, V, walker: w, unit: null, role: 0, prev: { x: 0, y: -60, z: 0 }, cur: { x: 0, y: -60, z: 0 }, on: false, tx: 0, tz: 0, run: false, stuckT: 0, lastD: 0, side: 0, held: false, look: V.look, name: 'officer' };
  });
  pool.warm(true);   // in the scene for the shader compile, far below; hidden after the first frames
  // the blue wash after dark: one point light made now (dark until a flashing car is near) and a halo; ?policelight=0
  // leaves the light out (A/B: it is one more light in every lit shader)
  const glow = createBeaconGlow(scene, q.get('policelight') !== '0'), barP = new THREE.Vector3();
  // where a person stands: the ground, or the deck of a mole, jetty or steps above it (the set dressing's surfaces)
  const groundAt = (x, z) => { const g = isl.height(x, z), d = ctx.dressing && ctx.dressing.surfaceAt ? ctx.dressing.surfaceAt(x, z) : null; return d !== null && d !== undefined && d > g ? d : g; };
  const ofr = new THREE.Frustum(), opm = new THREE.Matrix4(), officersOn = () => { for (const o of officers) if (o.on) return true; return false; };
  const freeOfficers = () => { let n = 0; for (const o of officers) if (!o.unit) n++; return n; };
  function takeOfficer(u, x, z, yaw, role) {
    const o = officers.find((k) => !k.unit); if (!o) return null;
    o.unit = u; o.role = role; o.on = true; o.held = false; o.glide = false; o.gx = NaN; o.clearTo = false; o.walker.setEnabled(true); o.walker.place(x, groundAt(x, z), z, yaw); o.prev = o.walker.feet(); o.cur = { ...o.prev }; o.V.show(true); o.stuckT = 0;
    return o;
  }
  function freeOfficer(o) { if (!o) return; if (o.held && ctx.fight && ctx.fight.release) ctx.fight.release(o); o.unit = null; o.slot = null; o.on = false; o.held = false; o.walker.setEnabled(false); o.walker.place(ST[0], -60, ST[1]); o.V.show(false); }
  function releaseCrew(S) { for (const o of S.crew) freeOfficer(o); S.crew.length = 0; S.crewOut = false; }

  // ---- the light at a point: daylight or moonlight, plus the street and quay lamps near it ----
  let lampSrc = null; const LG = 32, lampGrid = new Map(), lk = (i, j) => i * 92821 + j;
  function buildLamps() {
    lampSrc = []; const ratio = pv('lamp_spacing_ratio') * 1.05, cache = new Map(), I = (lux, h, W, off) => { const k = lux + '|' + h + '|' + W + '|' + off; if (!cache.has(k)) cache.set(k, lampIntensity(lux, h, h * ratio, W, off)); return cache.get(k); };
    for (const l of (ctx.lamps && ctx.lamps.list) || []) { const r = isl.road(l.fx, l.fz), W = r ? fieldWidth(r.road.width, !!r.road.lane) : fieldWidth(4.4, true); lampSrc.push({ x: l.hx, y: l.hy - 0.15, z: l.hz, h: l.hy - 0.15 - l.y, I: I(l.lux, l.h, W, l.wall ? 0.6 : 0), kind: l.wall ? 1 : 0, nx: 0, nz: 0 }); }
    for (const l of (ctx.dressing && ctx.dressing.lights) || []) if (l.h > 0 && l.lux > 0) lampSrc.push({ x: l.x, y: l.y + l.h, z: l.z, h: l.h, I: I(l.lux, l.h, l.kind === 'deck' ? pv('deck_field_w') : pv('prom_field_w'), 0), kind: 0, nx: 0, nz: 0 });
    lampSrc.forEach((s, i) => { const k = lk(Math.floor(s.x / LG), Math.floor(s.z / LG)); if (!lampGrid.has(k)) lampGrid.set(k, []); lampGrid.get(k).push(i); });
  }
  const darkOf = (n) => (n > 0.12 ? Math.min(1, (n - 0.12) / 0.25) : 0);
  function luxAt(x, z) {
    const dark = darkOf(ctx.env.night); let E = ambientLux(ctx.env.night);
    if (dark > 0) {
      if (!lampSrc) buildLamps();
      const y = isl.height(x, z) + 0.1, lv = lampLevel(ctx.clock) * dark, ci = Math.floor(x / LG), cj = Math.floor(z / LG);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = lampGrid.get(lk(ci + a, cj + b)); if (L) for (let k = 0; k < L.length; k++) E += lv * sourceE(lampSrc[L[k]], x, y, z, 0, 1, 0); }
    }
    return E;
  }

  // ---- the ferry: the checkpoint where the mole meets the quay (everyone boarding passes it) and the ramp. The set
  // dressing is created after us: found on the first step ----
  let ferry = null, ferryDone = false;
  function findFerry() {
    ferryDone = true; const fd = ctx.dressing && ctx.dressing.ferry; if (!fd) return;
    // the mole that carries the ramp (one of its ends nearest the ramp); its other end is where it meets the quay
    let root = { x: fd.x, z: fd.z }, best = Infinity;
    for (const pth of (ctx.dressing.paths || [])) {
      if (pth.kind !== 'mole' || pth.pts.length < 2) continue; const a = pth.pts[0], b = pth.pts[pth.pts.length - 1], da = Math.hypot(a.x - fd.x, a.z - fd.z), db = Math.hypot(b.x - fd.x, b.z - fd.z);
      if (Math.min(da, db) < best) { best = Math.min(da, db); const e = da < db ? b : a; root = { x: e.x, z: e.z }; }
    }
    ferry = { x: root.x, z: root.z, w: 10, l: 10, rampX: fd.x, rampZ: fd.z };
    P.setFerry(ferry);
    // the municipal foot patrol's beat: the harbour promenade (a walkway: straight lines between its points stay on it)
    const prom = (ctx.dressing.paths || []).find((q) => q.kind === 'promenade' && q.pts.length > 3);
    if (prom) { const r = []; for (let k = 0; k < prom.pts.length; k += 2) r.push([prom.pts[k].x, prom.pts[k].z]); P.setFootRoute(r); }
  }

  // ---- the world as the model sees it ----
  const crowdBuf = [], trafBuf = [], ROAD = { limit: 50, width: 6 };
  const adapter = {
    player(o) {
      const L = ctx.lead(), p = ctx.player(), c = L.car;
      o.x = p.x; o.z = p.z; o.who = L.name; o.sex = L.name === 'Lena' ? 'f' : 'm'; o.outfit = ctx.clothes ? ctx.clothes.colour(L) : null; o.cover = ctx.looks ? ctx.looks.cover(L) : 0; o.inCar = !!c; o.hidden = hidden;
      if (c) { const qq = c.cur.q, fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y), fl = Math.hypot(fx, fz) || 1; o.hx = fx / fl; o.hz = fz / fl; o.vkind = c.spec.look && c.spec.look.style === 'boxy' ? 'suv' : 'hatch'; o.vcolour = c.police ? 'dark blue' : colourName(c.spec.look ? c.spec.look.paint : '#888888'); o.plate = c.spec.look ? c.spec.look.plate : null; o.speed = Math.abs(c.sim.vf); }
      else { o.vkind = o.vcolour = o.plate = null; o.speed = L.walker.state.speed; o.hx = Math.sin(L.walker.state.yaw); o.hz = Math.cos(L.walker.state.yaw); }
      return o;
    },
    los: (ax, az, bx, bz) => occ.clear(ax, az, bx, bz),
    lux: luxAt,
    observers(x, z, r, cb) {
      const C = ctx.crowd; if (C && C.near) { const n = C.near(x, z, r, crowdBuf); for (let i = 0; i < n; i++) { const p = crowdBuf[i]; if (p.uid) cb(p.uid, p.x, p.z, p.fx || 0, p.fz || 0); } }
      const T = ctx.traffic; if (T && T.near) { const n = T.near(x, z, r, trafBuf); for (let i = 0; i < n; i++) { const v = trafBuf[i]; if (!v.parked) cb(1000000 + v.id, v.x, v.z, v.hx, v.hz); } }
    },
    personAt(key, out) { if (key >= 1000000 || !ctx.crowd || !ctx.crowd.person) return false; const p = ctx.crowd.person(key); if (!p) return false; out.x = p.x; out.z = p.z; return true; },
    peopleNear(x, z, r) { return ctx.crowd && ctx.crowd.near ? ctx.crowd.near(x, z, r, crowdBuf) : 0; },
    roadAt(x, z) { const r = isl.road(x, z); if (!r || r.dist > r.road.width / 2 + 3) return null; ROAD.limit = r.road.limit; ROAD.width = r.road.width; return ROAD; },
    zoneName(x, z) { let best = null, bd = Infinity; for (const Z of isl.spec.zones || []) { const d = Math.hypot(x - Z.x, z - Z.z) / Z.r; if (d < 1 && d < bd) { bd = d; best = Z.name; } } return best ? ZONE_WORDS[best] || best : 'the coast road'; },
    grapple: (u, done) => startGrapple(u, done),
    pullOut(u) { const L = ctx.lead(); if (L.car && Math.abs(L.car.sim.vf) < 1.5 && !grap) { ctx.toggleCar(); ctx.ui && ctx.ui.say && ctx.ui.say(u.corps === 'municipale' ? 'Polizia Locale' : 'Carabiniere', 'Out of the car. Slowly.'); } },
    custody: (res, ch) => release(res, ch),
  };
  let hidden = false;
  // patrol anchors: the station, the harbour front by the ferry, the two main junctions (harbour and Centro)
  const J = (a, b) => { const j = isl.junctions.find((q) => q.members.includes(a) && q.members.includes(b)); return j ? [j.x, j.z] : ST; };
  const P = createPolice({ seed: rng.int(1, 1e6), adapter, station: ST, anchors: [ST, J('via_roma', 'via_marina'), J('via_roma', 'via_marina'), J('via_roma', 'via_faro')], ferry: null, timeScale: ctx.timeScale });
  const unitOf = (name) => P.units.find((u) => u.name === name), PF = unitOf('pmf');

  // ---- the grapple: the fights package's, or a timed struggle ----
  let grap = null;
  function startGrapple(u, done) {
    const L = ctx.lead(); let o = null, bd = Infinity;
    for (const k of officers) if (k.unit === u) { const d = Math.hypot(k.cur.x - L.cur.x, k.cur.z - L.cur.z); if (d < bd) { bd = d; o = k; } }
    const near = officers.filter((k) => k.unit === u && Math.hypot(k.cur.x - L.cur.x, k.cur.z - L.cur.z) < 3).length;
    if (o && ctx.fight && typeof ctx.fight.grapple === 'function') {
      grap = { mode: 'fight', o, t: 0 }; o.held = true;
      ctx.fight.grapple(o, L).then((r) => { grap = null; o.held = false; done(r === 'cuffed' ? 'cuffed' : 'escaped', r !== 'cuffed'); }, () => { grap = null; o.held = false; done('escaped', false); });
    } else {
      const f = L.walker.feet(); grap = { mode: 'timed', o, t: 0, shoved: false, n: Math.max(1, near), done, x: f.x, y: f.y, z: f.z, yaw: L.walker.state.yaw };
    }
    if (ctx.ui && ctx.ui.say) ctx.ui.say(u.corps === 'municipale' ? 'Polizia Locale' : 'Carabiniere', 'Stop there! Hands behind your back.');
  }
  ctx.onKey('Space', () => { if (grap && grap.mode === 'timed') grap.shoved = true; });
  function stepGrapple(dt) {
    if (!grap || grap.mode !== 'timed') return;
    grap.t += dt;
    if (grap.shoved || grap.t >= pv('pol_struggle_s')) { const g = grap; grap = null; const r = struggle(rng, g.shoved, g.n); if (r.outcome === 'escaped' && ctx.ui && ctx.ui.say) ctx.ui.say('', 'You shove the officer off and break free.'); g.done(r.outcome, r.resisted); }
  }

  // ---- custody: the clock jumps to the release, the lead walks out of the station ----
  let lastRelease = null;
  function release(res, ch) {
    grap = null;
    const L = ctx.lead();
    if (L.car) { const c = L.car; L.car = null; L.walker.setEnabled(true); L.look.root.visible = true; if (!ownCars.has(c)) c.stolenSeen = true; }
    ctx.clock = ((res.releaseClock % 1440) + 1440) % 1440;
    const sx = REL.x, sz = REL.z, yaw = Math.atan2(homes[1].x - sx, homes[1].z - sz);
    if (ctx.fight && ctx.fight.release) ctx.fight.release(L);   // out of the cuffs
    L.walker.place(sx, groundAt(sx, sz), sz, yaw); L.prev = L.walker.feet(); L.cur = { ...L.prev };
    if (ctx.cam) ctx.cam.init = false; if (ctx.streamAt) ctx.streamAt(sx, sz);
    for (const S of slots) stow(S);
    for (const o of officers) freeOfficer(o);
    for (const u of P.units) u.phys = false;
    const hh = String(Math.floor(ctx.clock / 60)).padStart(2, '0') + ':' + String(Math.floor(ctx.clock % 60)).padStart(2, '0');
    const laws = ch.map((c) => c.law).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    const msg = res.route === 'direttissimo' ? `Released at ${hh} after the direct trial (${laws}). Fine: EUR ${res.fine.toLocaleString('en')}.` : `Reported and released at ${hh} (${laws}). Fine: EUR ${res.fine.toLocaleString('en')}.`;
    lastRelease = { res, charges: ch, msg, clock: ctx.clock };
    if (ctx.ui && ctx.ui.say) ctx.ui.say('', msg); else ctx.say(msg);
  }

  // ---- crimes the game sees for itself: taking a car that is not theirs, a person hit by the car, reckless speed ----
  const hitUid = new Float64Array(16), hitT = new Float64Array(16); let hitK = 0, ddT = -1e9;
  function detect() {
    for (const L of ctx.leads) {
      const c = L.car; if (!c || ownCars.has(c) || c.stolenSeen) continue;
      c.stolenSeen = true; const pc = !!c.police, p = c.cur.p;
      P.crime({ kind: pc ? 'theft_police_car' : 'theft_vehicle', x: p.x, z: p.z, severity: pc ? 0.9 : 0.6, vehicle: { kind: c.spec.look && c.spec.look.style === 'boxy' ? 'suv' : 'hatch', colour: pc ? 'dark blue' : colourName(c.spec.look.paint), plate: c.spec.look.plate } });
      const S = carSlotOf(c); if (S && S.unit) { S.stolen = true; S.unit.noCar = true; }
    }
    const L = ctx.lead(), c = L.car; if (!c) return;
    const v = Math.abs(c.sim.vf); if (v < 3) return;
    const p = c.cur.p, qq = c.cur.q; let fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y); const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const C = ctx.crowd; if (!C || !C.near) return;
    const n = C.near(p.x, p.z, 4.5, crowdBuf), hl = c.spec.body.length / 2 + 0.4, hw = c.spec.body.width / 2 + 0.4;
    for (let i = 0; i < n; i++) {
      const q2 = crowdBuf[i], dx = q2.x - p.x, dz = q2.z - p.z; if (Math.abs(dx * fx + dz * fz) > hl || Math.abs(dx * -fz + dz * fx) > hw) continue;
      let seen = false; for (let k = 0; k < 16; k++) if (hitUid[k] === q2.uid && ctx.simTime - hitT[k] < 15) seen = true; if (seen) continue;
      hitUid[hitK] = q2.uid; hitT[hitK] = ctx.simTime; hitK = (hitK + 1) % 16;
      P.crime({ kind: 'hit_person', x: q2.x, z: q2.z, severity: Math.min(1, v / 14), injury: v > 5, victim: q2.uid });
    }
    // the crowd's own list of people a vehicle touched (they are taken over by a fall at once, so the box test above
    // can miss them): the ones the player's car pushed (its speed, pushed square to its heading)
    if (C.hits && C.nHits) for (let k = 0, m = C.nHits(); k < m; k++) {
      const h = C.hits[k]; if (h.speed < 3 || Math.abs(h.speed - v) > 1 || Math.abs(h.x * fx + h.z * fz) > 0.3) continue;
      let seen = false; for (let j = 0; j < 16; j++) if (hitUid[j] === h.uid && ctx.simTime - hitT[j] < 15) seen = true; if (seen) continue;
      hitUid[hitK] = h.uid; hitT[hitK] = ctx.simTime; hitK = (hitK + 1) % 16;
      P.crime({ kind: 'hit_person', x: p.x, z: p.z, severity: Math.min(1, h.speed / 14), injury: h.speed > 5, victim: h.uid });
    }
    const r = isl.road(p.x, p.z);
    if (r && v * 3.6 > Math.max(60, r.road.limit * 1.6) && ctx.simTime - ddT > 90 && C.near(p.x, p.z, 25, crowdBuf) >= 4) { ddT = ctx.simTime; P.crime({ kind: 'dangerous_driving', x: p.x, z: p.z, severity: 0.3 }); }
  }

  // ---- the real units near the player ----
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), tv = new THREE.Vector3();
  const inView = (x, z, y = 1) => { const dx = x - camera.position.x, dz = z - camera.position.z; if (dx * dx + dz * dz < 45 * 45) return true; tv.set(x, y + 1, z); return frustum.containsPoint(tv) && dx * dx + dz * dz < 260 * 260; };
  const LN = { seg: null, s: 0, d: 0 };
  // the lane at a point, driven in about the direction (hx, hz) if one is given (right-hand traffic: look a little to
  // the right of that direction, where its lane is)
  function lanePose(x, z, out, hx = 0, hz = 0) {
    const l = laneNear(G, x - hz * 1.6, z + hx * 1.6, 40, LN); if (!l) return null;
    const sg = l.seg; let i = 0; while (i < sg.n - 2 && sg.s[i + 1] < l.s) i++;
    out.x = sg.x[i]; out.z = sg.z[i]; out.yaw = Math.atan2(-(sg.z[i + 1] - sg.z[i]), sg.x[i + 1] - sg.x[i]); return out;
  }
  const POSE = { x: 0, z: 0, yaw: 0 };
  let bindT = 0;
  function bind(pp) {
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    // cars: units near get a car (matching livery), far ones give theirs back
    for (const S of slots) {
      const u = S.unit;
      if (u && (!u.onDuty || u.mode === 'off' || u.mode === 'station')) { if (!inView(S.car.cur.p.x, S.car.cur.p.z)) { u.x = u.carX = S.home.x; u.z = u.carZ = S.home.z; u.noCar = false; stow(S); } continue; }
      // a car the player took and left: back to the station once out of sight and far away
      if (!u && S.stolen && !ctx.driverOf(S.car)) { const cp = S.car.cur.p; if (Math.hypot(cp.x - pp.x, cp.z - pp.z) > FREE_R && !inView(cp.x, cp.z)) { S.stolen = false; S.car.stolenSeen = false; stow(S); } continue; }
      if (u) {
        const cp = S.car.cur.p, d = Math.hypot(cp.x - pp.x, cp.z - pp.z);
        if ((d > FREE_R || !ctx.terrain.has(cp.x, cp.z)) && !inView(cp.x, cp.z)) { u.phys = false; u.x = u.carX = cp.x; u.z = u.carZ = cp.z; if (!u.mounted && S.crew.length) { u.x = S.crew[0].cur.x; u.z = S.crew[0].cur.z; } u.noCar = false; S.unit = null; releaseCrew(S); stow(S); }
      }
    }
    for (const u of P.units) {
      if (u.kind !== 'car' || u.phys || !u.onDuty || u.mode === 'off' || u.mode === 'station' || u.noCar) continue;
      const d = Math.hypot(u.carX - pp.x, u.carZ - pp.z); if (d > (u.mode === 'patrol' || u.mode === 'return' ? PATROL_R : BIND_R) || !ctx.terrain.has(u.carX, u.carZ)) continue;
      const want = u.corps === 'municipale' ? 'municipale' : 'carabinieri';
      const S = slots.find((s) => !s.unit && !s.stolen && s.corps === want && !ctx.driverOf(s.car)); if (!S) continue;
      { const gx = u.mode === 'pursue' ? pp.x : u.goalX, gz = u.mode === 'pursue' ? pp.z : u.goalZ, gl = Math.hypot(gx - u.carX, gz - u.carZ) || 1; if (!lanePose(u.carX, u.carZ, POSE, (gx - u.carX) / gl, (gz - u.carZ) / gl)) continue; }
      if (inView(POSE.x, POSE.z) && Math.hypot(POSE.x - camera.position.x, POSE.z - camera.position.z) < 70) continue;   // not out of thin air in plain view
      placeCar(S, POSE.x, POSE.z, POSE.yaw); setOn(S, true); S.unit = u; u.phys = true; S.routeT = 0; S.gx = NaN; S.stuckT = 0; S.stopT = 0;
      u.x = u.carX = POSE.x; u.z = u.carZ = POSE.z;
      if (!u.mounted) crewOut(S, true);
    }
    // the foot patrol: two officers when near
    const pf = PF;
    if (pf && pf.onDuty && pf.mode !== 'off') {
      const mine = officers.filter((o) => o.unit === pf), d = Math.hypot(pf.x - pp.x, pf.z - pp.z);
      if (!mine.length && d < BIND_R && ctx.terrain.has(pf.x, pf.z) && freeOfficers() >= 2 && !(inView(pf.x, pf.z) && d < 60)) { takeOfficer(pf, pf.x, pf.z, 0, 0); takeOfficer(pf, pf.x + 1, pf.z + 0.6, 0, 1); pf.phys = true; }
      else if (mine.length && d > FREE_R && !inView(pf.x, pf.z)) { for (const o of mine) freeOfficer(o); pf.phys = false; }
      else if (!mine.length) pf.phys = false;
    } else if (pf) { for (const o of officers) if (o.unit === pf) freeOfficer(o); pf.phys = false; }
    // free cars rest at the station when the player is near it, switched off otherwise
    for (const S of slots) if (!S.unit && !ctx.driverOf(S.car) && !S.stolen && !S.demoLights) { const near = Math.hypot(S.home.x - pp.x, S.home.z - pp.z) < REST_R && ctx.terrain.has(S.home.x, S.home.z); if (near !== S.on) { if (near) placeCar(S, S.home.x, S.home.z, S.home.yaw); setOn(S, near); } }
  }
  // the crew gets out at the doors
  function crewOut(S, now = false) {
    if (S.crewOut) return; const c = S.car, p = c.cur.p, qq = c.cur.q; let fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y); const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const rx = -fz, rz = fx, half = c.spec.body.width / 2 + 0.55;
    for (const sd of [-1, 1]) { if (freeOfficers() < 1) break; const o = takeOfficer(S.unit, p.x + rx * half * sd + fx * 0.15, p.z + rz * half * sd + fz * 0.15, Math.atan2(rx * sd, rz * sd), S.crew.length); if (o) { o.slot = S; S.crew.push(o); } }
    S.crewOut = true;
  }

  // ---- driving a patrol car: the route over the lanes, the Driver's steering, the gap, things ahead ----
  // a straight drive, points 2 m apart as the Driver expects (off the lanes, or turning round in the road)
  function straightPath(path, ax, az, bx, bz, limit) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.min(path.pool.length, Math.ceil(d / 2) + 1)); path.pts.length = 0;
    for (let i = 0; i < n; i++) { const t = i / (n - 1), q2 = path.pool[i]; q2.x = ax + (bx - ax) * t; q2.z = az + (bz - az) * t; q2.s = d * t; q2.R = 1e6; q2.limit = limit; q2.vmax = limit; path.pts.push(q2); }
    path.length = d;
  }
  // past parked cars: where one stands beside the path, the path moves away from it (up to 1.8 m, eased over 16 m), as
  // the traffic squeezes past (js/game/systems/traffic.js does the same for the ?auto loop)
  const shiftA = new Float32Array(2000), shiftB = new Float32Array(2000), pbuf = [];
  function clearParked(path) {
    const pts = path.pts, M = Math.min(pts.length, 2000), T = ctx.traffic; if (!T || !T.near || M < 3) return;
    shiftA.fill(0, 0, M);
    for (let i = 0; i < Math.min(M, 60); i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(M - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l, p0 = pts[i];
      const n = T.near(p0.x, p0.z, 7, pbuf);
      for (let k = 0; k < n; k++) { const o = pbuf[k]; if (!o.parked) continue; const dx = o.x - p0.x, dz = o.z - p0.z, along = dx * tx + dz * tz, right = dx * -tz + dz * tx; if (Math.abs(along) > o.len / 2 + 2.5) continue; const need = 0.82 + 0.45 - (Math.abs(right) - o.wid / 2); if (need <= 0) continue; const sh = Math.min(1.8, need) * (right > 0 ? 1 : -1); if (Math.abs(sh) > Math.abs(shiftA[i])) shiftA[i] = sh; }
    }
    for (let i = 0; i < M; i++) { let m = 0; for (let k = -8; k <= 8; k++) { const j = i + k; if (j >= 0 && j < M) { const v = shiftA[j] * (1 - Math.abs(k) / 9); if (Math.abs(v) > Math.abs(m)) m = v; } } shiftB[i] = m; }
    for (let i = 0; i < M; i++) { if (!shiftB[i]) continue; const a = pts[Math.max(0, i - 1)], b = pts[Math.min(M - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; pts[i].x += (b.z - a.z) / l * shiftB[i]; pts[i].z -= (b.x - a.x) / l * shiftB[i]; }
  }
  const tbuf = [], RO = { ahx: 0, ahz: 0, bhx: 0, bhz: 0, maxS: Infinity, uturn: 0 }, REV = { throttle: 0, brake: 0.7, steer: 0, handbrake: 0, allowReverse: true };
  function drive(S, dt, pp, look) {
    const u = S.unit, c = S.car, p = c.cur.p, qq = c.cur.q; let fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y); const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const vf = c.sim.vf, v = Math.abs(vf);
    // crew out (or getting out): the car waits, braked
    if (!u.mounted || S.crewOut || u.noCar) {
      c.sim.input = PARKED;
      if (!u.mounted && !S.crewOut && v < 0.8) crewOut(S);
      return;
    }
    let gx = u.goalX, gz = u.goalZ;
    const chasing = u.mode === 'pursue' && P.eyesOn;
    if (chasing) { gx = pp.x; gz = pp.z; }
    const dGoal = Math.hypot(gx - p.x, gz - p.z);
    // a new route when the goal has moved, the car has left its path or the path is used up
    S.routeT -= dt;
    if ((chasing || dGoal > 9) && (S.routeT <= 0 || Math.hypot(gx - S.gx, gz - S.gz) > (chasing ? 10 : 25) || S.driver.dev > 7 || (S.driver.done() && dGoal > 12))) {
      S.routeT = chasing ? 1.2 : 30; S.gx = gx; S.gz = gz;
      RO.ahx = fx; RO.ahz = fz; RO.bhx = chasing && look.inCar ? look.hx : 0; RO.bhz = chasing && look.inCar ? look.hz : 0; RO.maxS = chasing ? (dGoal * 2.5 + 60) / 8 + 8 : Infinity; RO.uturn = chasing || u.lights ? 8 : 25;
      // with lights on, a one-way street may be taken the wrong way when the lawful way round is far longer
      if (!routeLanes(G, p.x, p.z, gx, gz, S.path, chasing || u.mode === 'checkpoint', RO) && !(u.lights && routeAnyWay(G, p.x, p.z, gx, gz, S.path))) straightPath(S.path, p.x, p.z, gx, gz, 8);
      // chasing a car that has turned back: the lanes would send the patrol round the block or the island; it turns
      // in the road and goes straight for it instead
      if (chasing && S.path.length > 2.5 * dGoal + 60 && !(routeAnyWay(G, p.x, p.z, gx, gz, S.path) && S.path.length < 2.5 * dGoal + 60) && dGoal < 160) { straightPath(S.path, p.x, p.z, gx, gz, 7); S.routeT = 0.6; }
      clearParked(S.path);
      const k = u.lights ? 1.25 : 1; for (const pt of S.path.pts) pt.vmax = Math.min(pt.limit * k, cornerSpeed(Math.max(pt.R, 4)));
      S.driver.path = S.path; S.driver.i = 0;
    }
    // there (not chasing): stop, and tell the model (a goal off the lanes is reached where the lane comes nearest)
    const end = S.path.pts[S.path.pts.length - 1], dEnd = end ? Math.hypot(end.x - p.x, end.z - p.z) : dGoal;
    if (!chasing && (dGoal < 9 || dEnd < 7)) { c.sim.input = PARKED; u.speed = v; u.arrived = true; return; }
    // backing up (a three-point turn, or out of a wedge): the wheels turned the other way
    if (S.rev > 0) { S.rev -= dt; REV.steer = S.revSteer; c.sim.input = REV; if (S.rev <= 0) c.sim.gear = 1; u.speed = v; return; }
    const inp = S.driver.control({ x: p.x, z: p.z, hx: fx, hz: fz, v, wheelbase: c.spec.wheelbase, maxSteer: c.sim.maxSteer(v) });
    // the way on lies behind (a turn in the road) and the car is nearly stopped, or it is stuck: back up first
    { const pts = S.path.pts, tq = pts[Math.min(pts.length - 1, S.driver.i + 3)], tx = tq.x - p.x, tz = tq.z - p.z, tl = Math.hypot(tx, tz) || 1;
      if ((tl > 4 && (tx * fx + tz * fz) / tl < -0.2 && v < 2.5 && S.revT <= 0) || S.stuckT > 1.5) { S.rev = 1.7; S.revT = 4; S.revSteer = (tx * -fz + tz * fx) >= 0 ? -1 : 1; S.stuckT = 0; c.sim.input = PARKED; return; }
      S.revT -= dt; }
    let vCap = Infinity;
    // the gap behind the suspect's car: never closer than follow_gap (no contact, no overtaking)
    S.why = '';
    if (chasing && look.inCar) { const d = Math.hypot(pp.x - p.x, pp.z - p.z), gap = pv('follow_gap'); vCap = Math.min(vCap, Math.max(0, look.speed + (d - gap) * 0.5)); S.why = 'gap'; }
    // traffic, parked cars and the other cars ahead, and people in the way
    const reach = Math.max(10, v * v / 7 + 8), n = ctx.traffic && ctx.traffic.near ? ctx.traffic.near(p.x, p.z, reach + 6, tbuf) : 0;
    for (let i = 0; i < n; i++) { const o = tbuf[i], dx = o.x - p.x, dz = o.z - p.z, al = dx * fx + dz * fz, lat = Math.abs(dx * -fz + dz * fx); if (al < 0 || al > reach || lat > c.spec.body.width / 2 + (o.wid || 1.7) / 2 + 0.3) continue; const vc = Math.max(0, (al - (o.len || 4) / 2 - 3.5) * 0.6 + Math.max(0, o.speed * (o.hx * fx + o.hz * fz))); if (vc < vCap) { vCap = vc; S.why = 'traffic' + (o.parked ? 'P' : ''); } }
    for (const o of ctx.cars) { if (o === c) continue; const q2 = o.cur.p, dx = q2.x - p.x, dz = q2.z - p.z, al = dx * fx + dz * fz, lat = Math.abs(dx * -fz + dz * fx); if (al < 0 || al > reach || lat > 2.2) continue; const vc = Math.max(0, (al - o.spec.body.length / 2 - 4) * 0.6); if (vc < vCap) { vCap = vc; S.why = 'car'; } }
    if (ctx.crowd && ctx.crowd.near) { const m = ctx.crowd.near(p.x + fx * 6, p.z + fz * 6, 6, crowdBuf); for (let i = 0; i < m; i++) { const o = crowdBuf[i], dx = o.x - p.x, dz = o.z - p.z, al = dx * fx + dz * fz, lat = Math.abs(dx * -fz + dz * fx); if (al > 0 && al < 9 && lat < 1.6) { const vc = Math.max(0, (al - 3) * 0.7); if (vc < vCap) { vCap = vc; S.why = 'person'; } } } }
    S.vCap = vCap;
    if (q.has('policelog') && (S.logT = (S.logT || 0) - dt) <= 0) { S.logT = 0.25; (S.log || (S.log = [])).push([+ctx.simTime.toFixed(1), +p.x.toFixed(1), +p.z.toFixed(1), +v.toFixed(1), S.why, +Math.min(99, vCap).toFixed(1), +inp.throttle.toFixed(2), +inp.brake.toFixed(2), +inp.steer.toFixed(2), +(inp.target || 0).toFixed(1), S.path.pts.length, +S.driver.dev.toFixed(1), S.driver.i]); if (S.log.length > 300) S.log.shift(); }
    if (v > vCap) { inp.throttle = 0; inp.brake = Math.max(inp.brake, Math.min(1, (v - vCap) * 0.5 + 0.2)); } else if (vCap < v + 1.5) inp.throttle = Math.min(inp.throttle, 0.25);
    c.sim.input = inp;
    // stuck (against a wall, wedged): out of sight it is put back on its path a few metres on
    const wants = (inp.target || 0) > 1.5 && vCap > 1.5;
    S.stuckT = wants && v < 0.4 ? S.stuckT + dt : 0;
    if (S.stuckT > 1.4 && S.revT > 0 && !inView(p.x, p.z)) { const pts = S.path.pts, j = Math.min(pts.length - 2, S.driver.i + 5); if (j > 0) { const a = pts[j], b = pts[j + 1]; placeCar(S, a.x, a.z, Math.atan2(-(b.z - a.z), b.x - a.x)); S.driver.i = j; } S.stuckT = 0; }
  }

  // ---- officers on foot: toward their unit's goal (the suspect, a search point, the checkpoint, back to the car) ----
  const IN = { fx: 0, fz: 0, run: false }; let stepN = 0;
  function walkOfficer(o, dt, pp, look) {
    const u = o.unit; if (!u || o.held || (grap && grap.o === o)) return;
    let tx = u.goalX, tz = u.goalZ, run = false, stopAt = 1.2;
    const S = o.slot;
    const back = S && u.mounted && !u.noCar;   // the unit wants its car: walk back to the doors
    if (back) { const p = S.car.cur.p; tx = p.x; tz = p.z; stopAt = 2.3; run = u.lights; }
    else if ((u.mode === 'arrest' || u.mode === 'pursue') && P.eyesOn && !look.inCar) { tx = pp.x; tz = pp.z; run = true; stopAt = 0.5; }
    else if ((u.mode === 'arrest' || u.mode === 'pursue') && look.inCar) { tx = pp.x; tz = pp.z; run = true; stopAt = 1.6; }
    else if (u.mode === 'checkpoint' && ferry) { tx = ferry.x + (o.role ? 2.2 : -2.2); tz = ferry.z + (o.role ? 1 : -1); stopAt = 0.6; }
    else if (o.role) { tx += 1.2; tz += 0.8; }   // the partner walks beside
    const f = o.cur, dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
    if (d > stopAt) { const k = Math.min(1, (d - stopAt) / 0.6 + 0.2); IN.fx = dx / d * k; IN.fz = dz / d * k; IN.run = run; }
    else { IN.fx = 0; IN.fz = 0; IN.run = false; if (u.mode === 'checkpoint' || (u.mode === 'arrest' && P.eyesOn)) { const yaw = Math.atan2(pp.x - f.x, pp.z - f.z); o.walker.state.yaw += Math.max(-0.15, Math.min(0.15, ((yaw - o.walker.state.yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)); } }
    // round an obstacle: no progress for a second, step aside for a moment
    if (d > stopAt + 0.5 && Math.abs(o.lastD - d) < 0.01 * dt * 60) o.stuckT += dt; else o.stuckT = Math.max(0, o.stuckT - dt);
    if (o.stuckT > 1) { o.side = o.side || (o.i % 2 ? 1 : -1); IN.fx = -dz / d * o.side; IN.fz = dx / d * o.side; if (o.stuckT > 2.2) { o.stuckT = 0; o.side = -o.side; } }
    o.lastD = d;
    // the character controller is the dear part. An officer standing still is not moved at all; one walking a beat or a
    // search with nothing in the way (no building between them and where they are going) glides along the line at
    // walking pace on the ground under them (sampled every metre); a chase and an arrest use the controller every step
    const st = o.walker.state;
    if (!IN.fx && !IN.fz) { if (st.grounded || o.glide) { st.speed = 0; return; } }
    const calm = !run && u.mode !== 'arrest' && u.mode !== 'pursue';
    if (calm && (o.gx !== tx || o.gz !== tz)) { o.gx = tx; o.gz = tz; o.clearTo = occ.clear(o.cur.x, o.cur.z, tx, tz); }
    if (calm && o.clearTo && o.stuckT === 0) {
      const v = pv('officer_walk') * Math.hypot(IN.fx, IN.fz), yaw = Math.atan2(IN.fx, IN.fz), nx = o.cur.x + Math.sin(yaw) * v * dt, nz = o.cur.z + Math.cos(yaw) * v * dt;
      if (!o.glide || Math.hypot(nx - o.gyX, nz - o.gyZ) > 1) { o.gy = groundAt(nx, nz); o.gyX = nx; o.gyZ = nz; }
      o.glide = true; o.walker.place(nx, o.gy, nz, st.yaw + Math.max(-0.17, Math.min(0.17, ((yaw - st.yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI))); st.speed = v; st.grounded = true;
      return;
    }
    o.glide = false; o.walker.step(dt, IN);
  }

  // ---- ?policedemo: a scene near the player for review shots ----
  const demo = q.get('policedemo'); let demoDone = false, demoUnit = null;
  function setupDemo(pp) {
    demoDone = true; const L = ctx.lead();
    if (demo === 'show') {   // the liveries side by side on the road ahead, lights on (review shots of the car itself)
      const d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = 0; d.normalize(); const c0 = camera.position;
      [[0, 9, -2.5, 0.9], [2, 15, 3, -0.6]].forEach(([i, ahead, side, turn]) => { const S = slots[i], x = c0.x + d.x * ahead - d.z * side, z = c0.z + d.z * ahead + d.x * side; placeCar(S, x, z, Math.atan2(-d.z, d.x) + turn); setOn(S, true); S.demoLights = true; });
    } else if (demo === 'port') {
      P.orderPort();
      for (const u of P.units) if (u.onDuty && u.mode === 'checkpoint' && ferry) {
        u.x = u.carX = ferry.x + 3; u.z = u.carZ = ferry.z + 2;
        if (u.kind === 'foot') { takeOfficer(u, ferry.x - 2, ferry.z - 1, 0, 0); takeOfficer(u, ferry.x + 2, ferry.z + 1, 0, 1); u.phys = true; }
      }
    }
    else if (demo === 'search') { const c = P.crime({ kind: 'assault', severity: 0.6, x: pp.x + 30, z: pp.z + 20, report: true }); if (c) c.reportAt = P.now; }
    else if (demo === 'night' || demo === 'chase') {
      const u = P.units.find((k) => k.kind === 'car' && k.onDuty); if (!u) return;
      // night: ahead, facing the player; chase: 30 m behind the player's car, on its lane
      let ahead = ctx.alongRoad(16, -1.9);
      if (demo === 'chase') {   // on the player's own lane, 30 m back
        const c = L.car || ctx.cars[0], qq = c.cur.q, fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y), fl = Math.hypot(fx, fz) || 1;
        const l = laneNear(G, c.cur.p.x - fz / fl * 1.6, c.cur.p.z + fx / fl * 1.6, 20, LN); if (!l) return;
        const sg = l.seg, s0 = Math.max(0, l.s - 30); let i = 0; while (i < sg.n - 2 && sg.s[i + 1] < s0) i++;
        ahead = { x: sg.x[i], z: sg.z[i], yaw: Math.atan2(-(sg.z[i + 1] - sg.z[i]), sg.x[i + 1] - sg.x[i]) };
      }
      u.x = u.carX = ahead.x; u.z = u.carZ = ahead.z; u.lights = true; u.mode = 'respond'; u.goalX = ahead.x; u.goalZ = ahead.z; u.arrived = false;
      const S = slots.find((s) => !s.unit && s.corps === u.corps); if (!S) return;
      placeCar(S, ahead.x, ahead.z, ahead.yaw + (demo === 'night' ? Math.PI : 0)); setOn(S, true); S.unit = u; u.phys = true; if (demo === 'night') demoUnit = u;
      if (demo === 'chase') S.car.body.rb.setLinvel({ x: Math.cos(ahead.yaw) * 9, y: 0, z: -Math.sin(ahead.yaw) * 9 }, true);   // rolling already
      if (demo === 'chase') P.crime({ kind: 'theft_vehicle', severity: 0.6, owner: true, vehicle: L.car ? { kind: 'hatch', colour: colourName(L.car.spec.look.paint), plate: L.car.spec.look.plate } : null });
    } else if (demo === 'arrest') {
      const u = unitOf('pmf') && unitOf('pmf').onDuty ? unitOf('pmf') : P.units.find((k) => k.onDuty && k.kind === 'car'); if (!u) return;
      const f = L.cur; u.x = f.x + 9; u.z = f.z + 4; u.carX = u.x; u.carZ = u.z;
      if (u.kind === 'foot') { takeOfficer(u, u.x, u.z, 0, 0); takeOfficer(u, u.x + 1, u.z + 0.6, 0, 1); u.phys = true; }
      P.crime({ kind: 'assault', severity: 0.6, x: f.x, z: f.z });
    }
  }

  // ---- the system ----
  const PROF = new Float64Array(4), RB = [new Float32Array(600), new Float32Array(600), new Float32Array(600)], p95of = (a) => { if (!tn) return 0; const b = Array.from(a.subarray(0, tn)).sort((x, y) => x - y); return +b[Math.floor(0.95 * (tn - 1))].toFixed(3); };   // worst brain step, bind, officers' walk, cars' drive (ms; ?prof probes)
  const look = { x: 0, z: 0, inCar: false, speed: 0, hx: 1, hz: 0 }, times = new Float32Array(600); let ti = 0, tn = 0, frames = 0;
  const p95 = () => { if (!tn) return 0; const a = Array.from(times.subarray(0, tn)).sort((x, y) => x - y); return +a[Math.floor(0.95 * (tn - 1))].toFixed(3); };
  const status = () => P.status();
  ctx.police = {
    crime: (c) => { if (ctx.story && ctx.story.quiet && ctx.story.quiet()) return null; try { return P.crime(c || {}); } catch (e) { console.warn('police.crime', e); return null; } },
    status, setOutfit: (who, colour) => P.setOutfit(who, colour), setHidden: (h) => { hidden = !!h; },
    // true while the played lead is chased, searched for or held: Tab (systems/leads.js) should not switch lead then
    blocksSwitch: () => P.blocksSwitch(),
    brain: P, cars: slots.map((S) => S.car), get lastRelease() { return lastRelease; },
  };
  ctx.expose({ police: ctx.police, policeSlots: slots, policeOfficers: officers });

  return {
    step(dt) {
      const t0 = performance.now(); stepN++;
      const pp = ctx.player();
      if (!ferryDone) findFerry();
      if (demo && !demoDone && ctx.frames > 20 && ctx.simTime > (demo === 'arrest' ? 6 : 0)) setupDemo(pp);   // the arrest a few seconds in (review shots catch it)
      if (demoUnit) { demoUnit.mode = 'respond'; demoUnit.lights = true; demoUnit.goalX = demoUnit.carX; demoUnit.goalZ = demoUnit.carZ; demoUnit.arrived = false; demoUnit.t = 0; }
      if (!(ctx.story && ctx.story.quiet && ctx.story.quiet())) detect();   // nothing is seen as a crime while a procession is in the street (story bible 1.3)
      adapter.player(look);
      const tb = performance.now(); P.step(dt, ctx.clock); const tb1 = performance.now(); PROF[0] = Math.max(PROF[0], tb1 - tb); RB[0][ti] = tb1 - tb;
      if ((bindT -= dt) <= 0) { bindT = 0.5; bind(pp); PROF[1] = Math.max(PROF[1], performance.now() - tb1); }
      for (const S of slots) {
        // a car standing free (at the station, or where the player left one) is switched off once its ground goes
        if (!S.unit) { if (S.on && !ctx.driverOf(S.car) && !ctx.terrain.has(S.car.cur.p.x, S.car.cur.p.z)) { if (S.stolen) { S.stolen = false; S.car.stolenSeen = false; stow(S); } else setOn(S, false); } continue; }
        // the ground under it is no longer streamed (the player has moved on): it goes back to being a unit on the map
        // at once, before it can fall through (in view or not: it is far by then)
        { const cp = S.car.cur.p; if (!ctx.driverOf(S.car) && !ctx.terrain.has(cp.x, cp.z)) { const u = S.unit; u.x = u.carX = cp.x; u.z = u.carZ = cp.z; if (!u.mounted && S.crew.length) { u.x = S.crew[0].cur.x; u.z = S.crew[0].cur.z; } u.noCar = false; stow(S); continue; } }
        if (ctx.driverOf(S.car)) { S.stolen = true; S.unit.noCar = true; if (!S.crewOut) crewOut(S); }   // a lead took it: the crew is on foot
        else drive(S, dt, pp, look);
        const u = S.unit, cp = S.car.cur.p;
        if (S.crewOut && S.crew.length) {
          // the unit is where its nearest officer to the goal is; back in the car once both are at the doors
          let lead = S.crew[0]; for (const o of S.crew) if (Math.hypot(o.cur.x - u.goalX, o.cur.z - u.goalZ) < Math.hypot(lead.cur.x - u.goalX, lead.cur.z - u.goalZ)) lead = o;
          if (u.mode === 'arrest' || u.mode === 'pursue') { for (const o of S.crew) if (Math.hypot(o.cur.x - pp.x, o.cur.z - pp.z) < Math.hypot(lead.cur.x - pp.x, lead.cur.z - pp.z)) lead = o; }
          u.x = lead.cur.x; u.z = lead.cur.z; u.speed = lead.walker.state.speed; u.hx = Math.sin(lead.walker.state.yaw); u.hz = Math.cos(lead.walker.state.yaw); u.carX = cp.x; u.carZ = cp.z;
          let aboard = true; for (const o of S.crew) if (Math.hypot(o.cur.x - cp.x, o.cur.z - cp.z) >= 2.6) aboard = false;
          if (u.mounted && !u.noCar && aboard) releaseCrew(S);
        } else if (S.crewOut && !S.crew.length) {
          // no officers free to show: the crew moves unseen
          const dx = u.goalX - u.x, dz = u.goalZ - u.z, d = Math.hypot(dx, dz); if (d > 1) { const s = Math.min(d, pv('officer_walk') * dt); u.x += dx / d * s; u.z += dz / d * s; }
          if (u.mounted && !u.noCar) { S.crewOut = false; u.x = cp.x; u.z = cp.z; }
        } else { u.x = u.carX = cp.x; u.z = u.carZ = cp.z; const qq = S.car.cur.q; let fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y); const fl = Math.hypot(fx, fz) || 1; u.hx = fx / fl; u.hz = fz / fl; u.speed = Math.abs(S.car.sim.vf); }
      }
      // the foot patrol, real
      const pf = PF;
      if (pf && pf.phys) { let lead = null; for (const o of officers) if (o.unit === pf && (!lead || o.role === 0)) lead = o; if (lead) { pf.x = lead.cur.x; pf.z = lead.cur.z; pf.speed = lead.walker.state.speed; pf.hx = Math.sin(lead.walker.state.yaw); pf.hz = Math.cos(lead.walker.state.yaw); } }
      const tw = performance.now(); for (const o of officers) if (o.on) walkOfficer(o, dt, pp, look); PROF[2] = Math.max(PROF[2], performance.now() - tw); PROF[3] = Math.max(PROF[3], tw - tb1); RB[1][ti] = performance.now() - tw; RB[2][ti] = tw - tb1;
      stepGrapple(dt);
      times[ti] = performance.now() - t0; ti = (ti + 1) % times.length; tn = Math.min(tn + 1, times.length);
    },
    post() {
      for (const o of officers) if (o.on) { o.prev = o.cur; o.cur = o.walker.feet(); }
      // held in the timed struggle: the lead stays where the officer has them
      if (grap && grap.mode === 'timed') { const L = ctx.lead(); if (!L.car) { L.walker.place(grap.x, grap.y, grap.z, grap.yaw); } const o = grap.o; if (o) { const a = grap.yaw + Math.PI * 0.75; o.walker.place(grap.x + Math.sin(a) * 0.65, grap.y, grap.z + Math.cos(a) * 0.65, Math.atan2(-Math.sin(a), -Math.cos(a))); o.cur = o.walker.feet(); } }
    },
    frame(dt, a) {
      frames++;
      if (frames === 3) pool.warm(false);
      // a police car not in use leaves the scene graph altogether (three.js walks hidden objects' matrices every frame)
      if (frames > 2) for (const S of slots) { const vis = S.on || !!S.unit || !!ctx.driverOf(S.car); if (S.visible !== vis) { S.visible = vis; if (vis) scene.add(S.car.view.root); else scene.remove(S.car.view.root); } }
      const t = ctx.simTime;
      let gS = null, gd = 80 * 80;
      for (const S of slots) {
        const u = S.unit, on = !!((u && u.lights) || S.demoLights) && !ctx.driverOf(S.car) && S.visible; S.car.beacon = on; S.car.view.setBeacon(on, t + S.i * 0.19);   // car.beacon: read by systems/audio.js (the siren)
        if (on) { const p = S.car.cur.p, d = (p.x - camera.position.x) ** 2 + (p.z - camera.position.z) ** 2; if (d < gd) { gd = d; gS = S; } }
      }
      // the wash and halo follow the flashing car nearest the camera; each lens lights its side in turn
      if (gS) { const ph = Math.floor((t + gS.i * 0.19) * 2.6) % 2, f = 0.55 + 0.45 * Math.abs(Math.sin((t + gS.i * 0.19) * 2.6 * Math.PI)); glow.set(gS.car.view.barTop(barP), f * (ph ? 1 : 0.8), darkOf(ctx.env.night)); } else glow.set(null, 0, 0);
      if (ctx.frames % 10 === 0) for (const S of slots) S.car.view.setNight(ctx.env.night, !!(S.unit && u_mounted(S)));
      if (officersOn()) { opm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); ofr.setFromProjectionMatrix(opm); }
      for (const o of officers) {
        if (!o.on) continue;
        const V = o.V; if (!(grap && grap.mode === 'fight' && grap.o === o)) { V.place(o.prev.x + (o.cur.x - o.prev.x) * a, o.prev.y + (o.cur.y - o.prev.y) * a, o.prev.z + (o.cur.z - o.prev.z) * a, o.walker.state.yaw); V.clip(o.walker.state.speed, pv('officer_walk'), pv('run_speed')); }
        V.view(camera, ofr); V.update(dt);
      }
    },
    stats: () => { const s = P.status(); return { policeStepP95: p95(), policeKnown: s.known, policeCars: slots.filter((S) => S.unit).length, policeOfficers: officers.filter((o) => o.on).length, policeUnits: P.units.filter((u) => u.onDuty).map((u) => u.name + ':' + u.mode).join(' '), policeWorst: Array.from(PROF, (v) => +v.toFixed(2)), policeP95Parts: { brain: p95of(RB[0]), walk: p95of(RB[1]), bindDrive: p95of(RB[2]) } }; },
    save: () => ({ police: P.save() }),
    load(data) { if (data && data.police) P.load(data.police); for (const S of slots) if (!ctx.driverOf(S.car)) stow(S); },
  };
}
const u_mounted = (S) => S.unit.mounted && !S.crewOut;
