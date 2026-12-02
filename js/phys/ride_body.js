// Rapier bodies for the rides (js/sim/vehicle/twowheel.js scooters, js/sim/boat.js boats), and the harbour's solids
// for them (RAPIER is passed in; no three.js).
// Scooters are dynamic bodies that only turn about y and feel no gravity: each step the ride's model sets the velocity
// it wants (planar from the model, vertical to follow the ground a ray finds), the physics resolves contacts with
// buildings, the set dressing's obstacles, cars (momentum is shared: the scooter has its real mass), the traffic's
// boxes and the people on foot, and the model reads back what happened (a collision shows as speed lost). The box is
// the bodywork from 0.3 m above the ground, so the wheels' kerbs and the road's camber do not touch it.
// Boats are kinematic boxes at the waterline that follow their model (nothing on land reaches them); their solids are
// the harbour works as 2D shapes (quays' edge, moles, jetty, breakwater, moored boats), which also give the scooters
// the quay edge and the stepped passages as walls (no riding up or down steps).
//   const b = createRideBody(RAPIER, world, 'scooter' | 'boat', spec, x, y, z, yaw)
//   b.drive(vx, vz, yawRate, groundY, dt)  (scooters, before the world step); b.place(x, y, z, yaw) (teleport)
//   b.read(out) -> out { x, y, z, yaw, vx, vz }; b.setEnabled(on); b.setDynamic(on) (scooters: kinematic while standing); b.free()
//   b.ground(x, z, fromY) -> ground height under (x, z) or null (a ray that sees only the ground)
//   const S = createRideSolids(D, opts)  D: the dressing (js/sim/world/dressing.js); opts.skipBoats: indices of
//     D.boats not to treat as solid (their berths were freed for the rideable boats)
//   S.solid(x, z, r, out, mask) -> bool  (out { d, nx, nz }: push out d metres along n; mask SEA (boats) or LAND)
//   packRide(ride) / unpackRide(rec): the save shape of a ride's pose and state
import { GROUND_ONLY } from './buildings.js';

export const GROUP_RIDE = 0x0010;
export const SEA = 1, LAND = 2;

export function createRideBody(RAPIER, world, kind, spec, x, y, z, yaw) {
  const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, groups = (GROUP_RIDE << 16) | 0xffff;
  let rb, col;
  if (kind === 'scooter') {
    const m = spec.mass + spec.rider, L = spec.length, W = spec.width;
    rb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setGravityScale(0).setCanSleep(false).setCcdEnabled(true)
      .setAdditionalMassProperties(m, { x: 0, y: 0.6, z: 0 }, { x: m * 0.1, y: m * (L * L + W * W) / 12, z: m * 0.25 }, { x: 0, y: 0, z: 0, w: 1 }));
    rb.setEnabledRotations(false, true, false, true); rb.setLinearDamping(0); rb.setAngularDamping(0);
    col = world.createCollider(RAPIER.ColliderDesc.cuboid(L / 2 - 0.05, 0.42, W / 2).setTranslation(0, 0.3 + 0.42, 0).setDensity(0).setFriction(0.4).setRestitution(0.05).setCollisionGroups(groups), rb);
  } else {
    rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z).setRotation(q));
    col = world.createCollider(RAPIER.ColliderDesc.cuboid(spec.L / 2, 0.55, spec.B / 2).setTranslation(0, 0.25, 0).setFriction(0.5).setCollisionGroups(groups), rb);
  }
  const org = { x: 0, y: 0, z: 0 }, ray = new RAPIER.Ray(org, { x: 0, y: -1, z: 0 }), lv = { x: 0, y: 0, z: 0 }, av = { x: 0, y: 0, z: 0 }, tq = { x: 0, y: 0, z: 0, w: 1 }, tp = { x: 0, y: 0, z: 0 };
  const B = {
    rb, col, kind,
    ground(px, pz, fromY) {
      org.x = px; org.y = fromY + 1.2; org.z = pz; ray.origin = org;
      const hit = world.castRay(ray, 4, true, undefined, GROUND_ONLY, undefined, rb);
      return hit ? fromY + 1.2 - hit.timeOfImpact : null;
    },
    // scooters: the velocity the model wants this step, the ground followed by the vertical speed
    drive(vx, vz, yawRate, groundY, dt) {
      const t = rb.translation();
      lv.x = vx; lv.z = vz; lv.y = groundY === null ? 0 : Math.max(-6, Math.min(6, (groundY - t.y) / dt));
      rb.setLinvel(lv, true); av.y = -yawRate; rb.setAngvel(av, true);
    },
    // boats (kinematic): where the model put it
    follow(px, py, pz, pyaw) { tp.x = px; tp.y = py; tp.z = pz; tq.y = Math.sin(pyaw / 2); tq.w = Math.cos(pyaw / 2); rb.setNextKinematicTranslation(tp); rb.setNextKinematicRotation(tq); },
    place(px, py, pz, pyaw) { tp.x = px; tp.y = py; tp.z = pz; tq.y = Math.sin(pyaw / 2); tq.w = Math.cos(pyaw / 2); rb.setTranslation(tp, true); rb.setRotation(tq, true); if (kind === 'scooter') { lv.x = lv.y = lv.z = 0; rb.setLinvel(lv, true); av.y = 0; rb.setAngvel(av, true); } else { rb.setNextKinematicTranslation(tp); rb.setNextKinematicRotation(tq); } },
    read(out) { const t = rb.translation(), r = rb.rotation(), v = rb.linvel(); out.x = t.x; out.y = t.y; out.z = t.z; out.yaw = 2 * Math.atan2(r.y, r.w); out.vx = v.x; out.vz = v.z; return out; },
    setEnabled(on) { rb.setEnabled(on); },
    // scooters: standing unridden it is a kinematic obstacle (no contact work for the physics), ridden it is dynamic
    setDynamic(on) { rb.setBodyType(on ? RAPIER.RigidBodyType.Dynamic : RAPIER.RigidBodyType.KinematicPositionBased, true); if (on) { rb.setGravityScale(0, true); rb.setEnabledRotations(false, true, false, true); } else { lv.x = lv.y = lv.z = 0; rb.setLinvel(lv, true); av.y = 0; rb.setAngvel(av, true); } },
    free() { world.removeRigidBody(rb); },
  };
  return B;
}

// ---- the harbour works and the stepped passages as 2D solids, on a 16 m grid ----
export function createRideSolids(D, opts = {}) {
  const skip = new Set(opts.skipBoats || []), CELL = 16, grid = new Map(), shapes = [];
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  const addShape = (s) => {
    shapes.push(s); const r = s.R;
    for (let i = Math.floor((s.x - r) / CELL); i <= Math.floor((s.x + r) / CELL); i++) for (let j = Math.floor((s.z - r) / CELL); j <= Math.floor((s.z + r) / CELL); j++) { const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
  };
  // an oriented box: centre, half sizes along its own axes (ux, uz) and across
  const box = (x, z, ux, uz, ha, hc, mask) => addShape({ t: 0, x, z, ux, uz, ha, hc, mask, R: Math.hypot(ha, hc) + 4 });
  // a wall segment of some thickness (the quay edge)
  const seg = (ax, az, bx, bz, w, mask) => { const L = Math.hypot(bx - ax, bz - az); if (L < 1e-3) return; box((ax + bx) / 2, (az + bz) / 2, (bx - ax) / L, (bz - az) / L, L / 2 + w, w, mask); };
  if (D) {
    for (const d of D.decks || []) box(d.x + d.ux * d.L / 2, d.z + d.uz * d.L / 2, d.ux, d.uz, d.L / 2, d.W / 2 + 0.3, SEA);
    if (D.bw) { const [p, q] = D.bw.pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, off = (D.bw.wallW + 10) / 2;
      // the cap, the crown wall and the armour slope on the open-sea side (about 10 m of blocks), the roundhead beyond q
      box((p[0] + q[0]) / 2 + ux * 3 + D.bw.sx * off, (p[1] + q[1]) / 2 + uz * 3 + D.bw.sz * off, ux, uz, L / 2 + 6, (D.bw.capW + D.bw.wallW + 10) / 2, SEA); }
    const onDeck = (x, z) => (D.decks || []).some((d) => { const dx = x - d.x, dz = z - d.z, a = dx * d.ux + dz * d.uz, c = -dx * d.uz + dz * d.ux; return a > -2 && a < d.L && Math.abs(c) < d.W / 2 + 0.8; });
    if (D.prom && D.prom.rows) { const R = D.prom.rows, C = D.prom.cols; let prev = null;
      for (const r of R) { const x = r[C * 3 - 3], z = r[C * 3 - 1]; if (prev && Math.hypot(x - prev[0], z - prev[1]) < 6 && !onDeck((x + prev[0]) / 2, (z + prev[1]) / 2)) seg(prev[0], prev[1], x, z, 0.35, SEA | LAND); prev = [x, z]; } }
    (D.boats || []).forEach((b, i) => { if (skip.has(i)) return; box(b.x, b.z, Math.cos(b.yaw), -Math.sin(b.yaw), b.L / 2, b.B / 2, SEA); });
    for (const st of D.steps || []) { const dx = st.b.x - st.a.x, dz = st.b.z - st.a.z, L = Math.hypot(dx, dz); if (L < 0.5) continue; const ux = dx / L, uz = dz / L, s0 = st.treads.length ? st.treads[0][0] : 0, s1 = st.treads.length ? st.treads[st.treads.length - 1][1] : L;
      box(st.a.x + ux * (s0 + s1) / 2, st.a.z + uz * (s0 + s1) / 2, ux, uz, (s1 - s0) / 2, st.W / 2 + 0.2, LAND); }
  }
  // the deepest push-out of a circle (x, z, r) from the shapes of the mask
  function solid(x, z, r, out, mask = SEA) {
    const L = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!L) return false;
    let best = 0;
    for (let k = 0; k < L.length; k++) {
      const s = L[k]; if (!(s.mask & mask)) continue;
      const dx = x - s.x, dz = z - s.z, a = dx * s.ux + dz * s.uz, c = -dx * s.uz + dz * s.ux;
      if (Math.abs(a) > s.ha + r || Math.abs(c) > s.hc + r) continue;
      // nearest point of the box; inside: out along the shallowest face
      const qa = Math.max(-s.ha, Math.min(s.ha, a)), qc = Math.max(-s.hc, Math.min(s.hc, c));
      let na, nc, d;
      if (qa !== a || qc !== c) { const ea = a - qa, ec = c - qc, l = Math.hypot(ea, ec); if (l >= r) continue; na = ea / l; nc = ec / l; d = r - l; }
      else { const pa = s.ha - Math.abs(a), pc = s.hc - Math.abs(c); if (pa < pc) { na = Math.sign(a) || 1; nc = 0; d = pa + r; } else { na = 0; nc = Math.sign(c) || 1; d = pc + r; } }
      if (d > best) { best = d; out.d = d; out.nx = na * s.ux - nc * s.uz; out.nz = na * s.uz + nc * s.ux; }
    }
    return best > 0;
  }
  return { solid, count: shapes.length };
}

// ---- saves: where a ride was left and how ----
const r2 = (v) => Math.round(v * 100) / 100;
export function packRide(R) {
  const s = R.sim, rec = { kind: R.kind, spec: R.spec.id || R.spec.kind, x: r2(s.x), z: r2(s.z), yaw: Math.round(s.yaw * 1000) / 1000, colour: R.colour };
  if (R.kind === 'scooter') { rec.fallen = !!s.fallen; if (s.fallen) rec.side = s.fallSide; }
  else rec.moored = !!s.moored;
  if (R.taken) rec.taken = R.taken;
  if (R.name) rec.name = R.name;
  return rec;
}
export function unpackRide(R, rec) {
  const s = R.sim; s.x = rec.x; s.z = rec.z; s.yaw = rec.yaw; s.v = 0;
  if (R.kind === 'scooter') { s.upright(); if (rec.fallen) { s.fall(rec.side || 1); s.lean = (rec.side || 1) * (Math.PI / 2 - 0.12); s.v = 0; } }
  else { s.u = 0; s.sv = 0; s.r = 0; s.moored = !!rec.moored; s.aground = false; }
  if (rec.colour !== undefined) R.colour = rec.colour;
  if (rec.taken) R.taken = rec.taken;
  return R;
}
