// Interiors: the rooms behind story places' doors (js/sim/world/places.js: the archive above the float workshop,
// the town hall's back room, Cella 3 at the cold stores, Teresa's kitchen behind her door), each a small set (js/render/interiors.js) standing inside its
// building at its real floor, out of the scene graph until a lead is inside. Walking into one of the place's doors fades
// to black and puts the lead in the room; walking into the door inside fades back out to where the lead came in. While
// a lead is in a room the building's collider (the cold store's box) is switched off, the room's own floor, walls and
// furniture hold the lead, and the camera stays inside the room. The police see nobody inside (ctx.police.setHidden)
// and no scooter is offered through a wall. A lead in a room takes a little of the room's lamplight as an emissive fill
// on their own materials, through their colour map (set as the emissive map at start, black, so the shaders compile
// with everything else): the town's lights cannot reach inside, and no light is added. ?nointeriors shuts the doors.
// Publishes: ctx.interior(lead?) -> the room id the played lead (or that lead object) is in, or null;
//   ctx.interiors { enter(roomId, leadIndex?, entry?), leave(leadIndex?), put(lx, lz, yaw, leadIndex?) (a lead already
//   in a room to a spot in it, room-local metres and a turn from the room's +z; the view behind them), roomOf(leadIndex),
//   busy(), rooms }
// Reads: ctx.places (systems/dressing.js), ctx.leads, ctx.lead(), ctx.active, ctx.cam, ctx.camera, ctx.env (night),
//   ctx.dialogue.busy (optional), ctx.police.setHidden (optional), ctx.rideNear and ctx.carNear (wrapped: nothing
//   offered through a wall), ctx.walls.
// Saves: interiors { rooms: [room id | null per lead], from: [{ x, y, z, yaw, entry } | null per lead] }.
// The room colliders are made once at start and always there (inside their buildings nothing reaches them); nothing
// runs per step for a room nobody is in. createInteriorsCore (below) is the part the Node tests drive.
import { GROUP_BUILDING } from '../../phys/buildings.js';

const REACH = 0.75;   // m from a door's face that a lead walking at it goes through: ESTIMATE, a stride (not measured)
const FADE = 0.35;    // s of fade each way at a door: ESTIMATE (not measured)

// ---- the core: rooms' colliders, going in and out, the buildings' colliders switched off round an occupied room ----
//   const core = createInteriorsCore(RAPIER, world, places, walkers)   walkers: [{ place(x, y, z, yaw), feet(), state }]
//   core.enter(i, roomId, entry?, from?)   lead i into the room (by the place entry `entry`, from where they stood)
//   core.leave(i, door?)                   lead i out (through the room's door index, default the one they came by)
//   core.roomOf(i) -> room id | null;  core.refresh()  switch off what blocks an occupied room (scans the world's
//   colliders: on going in or out, on a load, and when what is streamed round a room may have been rebuilt)
//   core.save() / core.load(data);  core.inside(R, x, y, z) (in the room's box)
export function createInteriorsCore(RAPIER, world, P, walkers) {
  const rooms = P.rooms, byId = {}; for (const R of rooms) byId[R.id] = R;
  const state = walkers.map(() => ({ room: null, from: null }));
  const own = new Set();
  // the rooms' colliders: a floor (ground group: walkers stand on it), four walls and the bigger furniture (buildings' group)
  for (const R of rooms) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()), c = Math.cos(R.yaw), s = Math.sin(R.yaw), hq = { x: 0, y: Math.sin(R.yaw / 2), z: 0, w: Math.cos(R.yaw / 2) };
    const add = (hx, hy, hz, lx, ly, lz, groups, yaw = 0) => { const q = yaw ? { x: 0, y: Math.sin((R.yaw + yaw) / 2), z: 0, w: Math.cos((R.yaw + yaw) / 2) } : hq;
      const d = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(R.x + lx * c + lz * s, R.y + ly, R.z - lx * s + lz * c).setRotation(q).setFriction(0.8); if (groups) d.setCollisionGroups(groups); own.add(world.createCollider(d, body).handle); };
    const B = (GROUP_BUILDING << 16) | 0xffff, t = 0.15;
    add(R.w / 2 + 0.3, 0.15, R.d / 2 + 0.3, 0, -0.15, 0, null);
    add(R.w / 2 + t, R.h / 2, t / 2, 0, R.h / 2, R.d / 2 + t / 2, B); add(R.w / 2 + t, R.h / 2, t / 2, 0, R.h / 2, -R.d / 2 - t / 2, B);
    add(t / 2, R.h / 2, R.d / 2, R.w / 2 + t / 2, R.h / 2, 0, B); add(t / 2, R.h / 2, R.d / 2, -R.w / 2 - t / 2, R.h / 2, 0, B);
    add(R.w / 2, 0.1, R.d / 2, 0, R.h + 0.1, 0, B);
    // (at least a metre tall, so a walker's autostep never climbs a crate or a tub)
    for (const k of R.kit) if (k.col) { const hy = Math.max(k.h, 1.0) / 2; add(k.w / 2, hy, k.d / 2, k.x, k.y + hy, k.z, B, k.yaw); }
  }
  // the building colliders (and the dressing's boxes) round a room: switched off while it is occupied
  const off = new Map();   // room id -> Set of collider handles we switched off
  const tmp = { x: 0, y: 0, z: 0 };
  function blockers(R, out) {
    const pts = [[0, 1.0, 0], [R.w * 0.35, 1.0, R.d * 0.35], [-R.w * 0.35, 1.0, -R.d * 0.35], [R.w * 0.35, 1.0, -R.d * 0.35], [-R.w * 0.35, 1.0, R.d * 0.35]].map(([lx, ly, lz]) => P.toWorld(R, lx, lz, { x: 0, z: 0, y: R.y + ly }));
    world.forEachCollider((col) => {
      if (own.has(col.handle) || !col.isEnabled() || col.shapeType() !== RAPIER.ShapeType.Cuboid) return;
      if (!(((col.collisionGroups() >>> 16) & 0xffff) & GROUP_BUILDING)) return;
      const t = col.translation(), r = col.rotation(), he = col.halfExtents(), yaw = 2 * Math.atan2(r.y, r.w), c = Math.cos(yaw), s = Math.sin(yaw);
      if (Math.abs(r.x) > 1e-3 || Math.abs(r.z) > 1e-3) return;
      for (const p of pts) { const dx = p.x - t.x, dz = p.z - t.z, u = dx * c - dz * s, v = dx * s + dz * c; tmp.y = p.y - t.y;
        if (Math.abs(u) < he.x && Math.abs(v) < he.z && Math.abs(tmp.y) < he.y) { out.push(col); return; } }
    });
    return out;
  }
  const list = [];
  function refresh() {
    for (const R of rooms) {
      const used = state.some((s) => s.room === R.id);
      if (used) { list.length = 0; blockers(R, list); let set = off.get(R.id); if (!set) off.set(R.id, set = new Set()); for (const c of list) { c.setEnabled(false); set.add(c.handle); } }
      else if (off.has(R.id)) { for (const h of off.get(R.id)) { const c = world.getCollider(h); if (c && c.isValid()) c.setEnabled(true); } off.delete(R.id); }
    }
  }
  const inward = (R, d) => { const hz = Math.abs(Math.abs(d.z) - R.d / 2) < 0.02, lx = hz ? 0 : -Math.sign(d.x), lz = hz ? -Math.sign(d.z) : 0; return { lx, lz, yaw: Math.atan2(lx * Math.cos(R.yaw) + lz * Math.sin(R.yaw), -lx * Math.sin(R.yaw) + lz * Math.cos(R.yaw)) }; };
  function enter(i, id, entry = 0, from = null) {
    const R = byId[id]; if (!R) return false; const W = walkers[i];
    const door = R.doors.find((d) => d.entry === entry) || R.doors[0], n = inward(R, door), p = P.toWorld(R, door.x + n.lx * 1.0, door.z + n.lz * 1.0, { x: 0, z: 0 });
    state[i].room = id; state[i].from = from ? { ...from, entry } : { ...entryOut(R, entry), entry };
    refresh(); W.place(p.x, R.y + 0.02, p.z, n.yaw); return true;
  }
  function entryOut(R, entry) { const pl = P.get(R.place), e = pl && pl.entries ? pl.entries[entry] || pl.entries[0] : null; return e ? { x: e.out.x, y: e.out.y, z: e.out.z, yaw: e.out.yaw } : { x: pl.x, y: pl.y, z: pl.z, yaw: pl.yaw }; }
  function leave(i, doorIdx) {
    const st = state[i]; if (!st.room) return false; const R = byId[st.room], W = walkers[i], door = doorIdx !== undefined ? R.doors[doorIdx] : null;
    // back where they came in through the same door; out of another door at that door's place outside
    const to = door && door.entry !== (st.from && st.from.entry) ? entryOut(R, door.entry) : st.from || entryOut(R, 0);
    st.room = null; st.from = null; refresh(); W.place(to.x, to.y + 0.02, to.z, to.yaw); return true;
  }
  const y0ok = (R, p) => Math.abs(p.y - R.y) < 0.4 && P.inRoom(R, p.x, p.z, -0.35);
  return {
    rooms, byId, state, refresh, enter, leave, own,
    roomOf: (i) => (state[i] ? state[i].room : null),
    inside: (R, x, y, z, m = 0) => y > R.y - 0.5 && y < R.y + R.h && P.inRoom(R, x, z, m),
    save: () => ({ rooms: state.map((s) => s.room), from: state.map((s) => (s.from ? { ...s.from } : null)) }),
    // back into the room the save had them in (where they stood, if that was in the room)
    load(d) { if (!d || !Array.isArray(d.rooms)) return; d.rooms.forEach((id, i) => { if (!walkers[i] || !byId[id]) return; const R = byId[id], f = d.from && d.from[i], W = walkers[i], at = W.feet(), yaw = W.state.yaw;
      enter(i, id, f ? f.entry : 0, f); if (y0ok(R, at)) W.place(at.x, R.y + 0.02, at.z, yaw); }); },
  };
}

export async function create(ctx) {
  const { q, RAPIER, world, scene, camera } = ctx;
  if (q.has('nointeriors') || !ctx.places || !ctx.places.rooms.length) { ctx.interior = () => null; ctx.interiors = null; return {}; }
  const P = ctx.places, leads = ctx.leads, walkers = leads.map((L) => L.walker);
  const core = createInteriorsCore(RAPIER, world, P, walkers);
  const { createRoomMeshes } = await import('../../render/interiors.js');
  const R3 = createRoomMeshes(P.rooms);
  // the rooms' material compiles with everything else at start (in the scene until the first frames), then they leave
  for (const id in R3.meshes) scene.add(R3.meshes[id]);
  let warm = true;
  const idx = (L) => leads.indexOf(L);
  ctx.interior = (L) => { const i = L ? idx(L) : ctx.active; return i >= 0 ? core.roomOf(i) : null; };
  // the entries of the places (doors into rooms), for the triggers outside
  const entries = []; for (const p of P.list) if (p.entries) p.entries.forEach((e, k) => entries.push({ p, e, k, nx: Math.sin(e.yaw), nz: Math.cos(e.yaw) }));

  // ---- the fade (DOM, no draw calls) ----
  const fade = document.createElement('div');
  fade.style.cssText = `position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity ${FADE}s ease`;
  document.body.insertBefore(fade, document.getElementById('hud') || null);
  let tr = null, cool = 0;   // a transition { t, then } in progress; a pause after one before the doors listen again
  const go = (then) => { tr = { t: FADE, then }; fade.style.opacity = '1'; };
  function shown() { for (const id in R3.meshes) { const want = warm || core.state.some((s) => s.room === id); const m = R3.meshes[id]; if (want && !m.parent) scene.add(m); else if (!want && m.parent) scene.remove(m); } }
  const busy = () => !!(tr || (ctx.dialogue && ctx.dialogue.busy && ctx.dialogue.busy()));
  ctx.interiors = {
    lampColour: (id) => R3.lampColour(id),
    rooms: P.rooms, roomOf: (i) => core.roomOf(i), busy: () => !!tr,
    enter(id, i = ctx.active, entry = 0) { if (!core.byId[id]) return false; const f = walkers[i].feet(); core.enter(i, id, entry, { x: f.x, y: f.y, z: f.z, yaw: walkers[i].state.yaw + Math.PI }); after(i); return true; },
    leave(i = ctx.active) { const ok = core.leave(i); after(i); return ok; },
    put(lx, lz, yaw = 0, i = ctx.active) { const id = core.roomOf(i); if (!id) return false; const R = core.byId[id], p = P.toWorld(R, lx, lz, { x: 0, z: 0 }); walkers[i].place(p.x, R.y + 0.02, p.z, R.yaw + yaw); after(i); camR = null; return true; },
  };
  ctx.expose({ interiors: ctx.interiors, interiorCore: core });
  function after(i) { const L = leads[i]; L.prev = L.walker.feet(); L.cur = { ...L.prev }; if (i === ctx.active) { ctx.cam.init = false; ctx.cam.yaw = L.walker.state.yaw; } shown(); hidden(); }
  let wasHidden = null;
  function hidden() { const h = !!core.roomOf(ctx.active); if (h !== wasHidden && ctx.police && ctx.police.setHidden) { ctx.police.setHidden(h); wasHidden = h; } }
  // no scooter offered through a wall (rides.js asks ctx.rideNear for the E prompt and the mount)
  if (ctx.rideNear) { const rn = ctx.rideNear; ctx.rideNear = (L) => (core.roomOf(idx(L)) ? null : rn(L)); }
  // nor a car (the HUD's prompt; the E key's own test is leads.js's carNear, see the report)
  if (ctx.carNear) { const cn = ctx.carNear; ctx.carNear = (L) => (core.roomOf(idx(L)) ? null : cn(L)); }

  // ---- the doors: walking into one (on foot, the played lead) ----
  const lp = { x: 0, z: 0 };
  function doors() {
    const i = ctx.active, L = leads[i]; if (!L || L.car || L.ride || busy() || cool > 0) return;
    const W = L.walker, st = W.state; if (st.speed < 0.3) return;
    const f = L.cur, hx = Math.sin(st.yaw), hz = Math.cos(st.yaw), room = core.roomOf(i);
    if (room) { const R = core.byId[room]; P.toLocal(R, f.x, f.z, lp); const lhx = hx * R.c - hz * R.s, lhz = hx * R.s + hz * R.c;
      for (let k = 0; k < R.doors.length; k++) { const d = R.doors[k], onZ = Math.abs(Math.abs(d.z) - R.d / 2) < 0.02, gap = onZ ? Math.abs(d.z - lp.z) : Math.abs(d.x - lp.x), lat = onZ ? Math.abs(d.x - lp.x) : Math.abs(d.z - lp.z), toward = onZ ? lhz * Math.sign(d.z) : lhx * Math.sign(d.x);
        if (gap < REACH && lat < d.w / 2 + 0.1 && toward > 0.6) { go(() => { core.leave(i, k); after(i); }); return; } }
      return; }
    for (const E of entries) { const e = E.e, dx = f.x - e.x, dz = f.z - e.z, out = dx * E.nx + dz * E.nz, lat = Math.abs(-dx * E.nz + dz * E.nx);
      if (out < REACH && out > -0.4 && lat < e.w / 2 + 0.05 && Math.abs(f.y - e.y) < 1.2 && hx * -E.nx + hz * -E.nz > 0.6) {
        const from = { x: f.x, y: f.y, z: f.z, yaw: st.yaw + Math.PI }; go(() => { core.enter(i, e.room, E.k, from); after(i); }); return; } }
  }

  // ---- the camera in a room: the orbit's position held inside the walls, looking at the lead ----
  const cpos = { x: 0, y: 0, z: 0 }, cl = { x: 0, z: 0 };
  let camR = null;
  function holdCamera(dt) {
    const room = core.roomOf(ctx.active); if (!room) { camR = null; return; }
    const R = core.byId[room], L = ctx.lead(), head = L.look.root.position, m = 0.38;
    P.toLocal(R, camera.position.x, camera.position.z, cl); P.toLocal(R, head.x, head.z, lp);
    let lx = Math.max(-R.w / 2 + m, Math.min(R.w / 2 - m, cl.x)), lz = Math.max(-R.d / 2 + m, Math.min(R.d / 2 - m, cl.z));
    let y = Math.max(R.y + 0.9, Math.min(R.y + R.h - 0.25, camera.position.y));
    // too close behind the lead (a wall at their back): over the shoulder from the room's middle side instead
    if (Math.hypot(lx - lp.x, lz - lp.z) < 1.3) { const ox = -lp.x, oz = -lp.z, ol = Math.hypot(ox, oz) || 1; lx = Math.max(-R.w / 2 + m, Math.min(R.w / 2 - m, lp.x + ox / ol * 2.2)); lz = Math.max(-R.d / 2 + m, Math.min(R.d / 2 - m, lp.z + oz / ol * 2.2)); y = R.y + R.h - 0.3; }
    P.toWorld(R, lx, lz, cl);
    if (camR !== room) { cpos.x = cl.x; cpos.y = y; cpos.z = cl.z; camR = room; }
    const k = 1 - Math.exp(-dt * 8); cpos.x += (cl.x - cpos.x) * k; cpos.y += (y - cpos.y) * k; cpos.z += (cl.z - cpos.z) * k;
    camera.position.set(cpos.x, cpos.y, cpos.z); camera.lookAt(head.x, head.y + 1.35, head.z);
  }

  // the leads' fill light in a room: each lead's own materials, their emissive set from the room's lamps and the dark
  const leadMats = leads.map((L) => { const set = new Set(); L.look.root.traverse((o) => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.emissive) set.add(m); });
    return [...set].map((m) => { if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.needsUpdate = true; } return { m, base: m.emissive.clone() }; }); });
  const fillK = leads.map(() => -1);
  function fill() {
    const night = ctx.env ? ctx.env.night : 0;
    for (let i = 0; i < leads.length; i++) {
      const id = core.roomOf(i), k = id ? Math.round((0.05 + 0.4 * night) * 50) / 50 : 0; if (k === fillK[i]) continue; fillK[i] = k;
      const L = id ? R3.lampColour(id) : null;
      for (const e of leadMats[i]) { if (k) e.m.emissive.setRGB(L[0] * k, L[1] * k, L[2] * k); else e.m.emissive.copy(e.base); }
    }
  }
  // what the world streams round a room is rebuilt only when the played lead comes back to it (on a switch to a lead
  // inside) or while a lead inside is not the one played: then the room's chunks are streamed at once and scanned
  let refreshT = 0, lastActive = ctx.active;
  function watch(dt) {
    let occupied = false, other = false; for (let i = 0; i < core.state.length; i++) if (core.state[i].room) { occupied = true; if (i !== ctx.active) other = true; }
    if (!occupied) return;
    const switched = ctx.active !== lastActive; lastActive = ctx.active; refreshT -= dt;
    if (!switched && !(other && refreshT <= 0)) return;
    refreshT = 1;
    const r = core.roomOf(ctx.active); if (r && ctx.walls) { const R = core.byId[r]; ctx.walls.update(R.x, R.z); }
    core.refresh();
  }
  return {
    step(dt) {
      cool = Math.max(0, cool - dt);
      if (tr) { tr.t -= dt; if (tr.t <= 0 && tr.then) { const f = tr.then; tr.then = null; tr.t = FADE; f(); fade.style.opacity = '0'; } else if (tr.t <= 0) { tr = null; cool = 0.8; } }
      else doors();
      watch(dt);
      hidden();
    },
    frame(dt) {
      if (warm && ctx.frames > 3) { warm = false; shown(); }
      holdCamera(dt); fill();
      const room = core.roomOf(ctx.active); if (room) { const day = 1 - (ctx.env ? ctx.env.night : 0); R3.set(room, Math.max(0, Math.min(1, day)), 0.55 + 0.45 * (1 - day)); }
    },
    stats: () => ({ interior: core.roomOf(ctx.active) || '-', roomsShown: Object.values(R3.meshes).filter((m) => m.parent).length }),
    save: () => ({ interiors: core.save() }),
    load(data) {
      if (!data.interiors) return;
      // the building colliders round a room are built now (the saves system streams after every load), so they can be switched off before the first step
      for (const [i, id] of (data.interiors.rooms || []).entries()) if (id && core.byId[id] && ctx.walls) { const R = core.byId[id]; ctx.walls.update(R.x, R.z); }
      core.load(data.interiors); for (let i = 0; i < leads.length; i++) if (core.roomOf(i)) after(i);
    },
  };
}
