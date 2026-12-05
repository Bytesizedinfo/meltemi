// Static colliders for the set dressing (js/sim/world/dressing.js), streamed by 128 m chunk around a point like the
// buildings' (js/phys/buildings.js). The promenade deck, moles, jetty, breakwater cap and stepped passages are ground
// (one trimesh per chunk in the default group: walkers stand on them, wheel rays see them); the breakwater's crown
// wall, bollards, benches, tables, kiosks, ticket booths, the shelter, lamp posts, quay trees, light towers and moored
// boats are obstacles in the buildings'
// group (walkers and car bodies stop at them, wheel rays pass through), as are the parapets along the cliff roads and the
// boxes the story's places carry (it.col: walls, the church front, the bars, the cold store; Cella 3's slip is a deck).
// The raised floors (D.floors: the Sagra stage and its treads, Tano's terrace, quay steps, a back step) are boxes whose
// tops walkers stand on. Things of one mission's day (ev, js/sim/world/places.js) are in chunks of their own built only
// on that day (dc.event(name, on)); things with off are there every day but that one.
//   const dc = createDressingColliders(RAPIER, world, D, radius); dc.update(x, z); dc.count(); dc.event(name, on)
import { GROUP_BUILDING } from './buildings.js';
import { DCHUNK } from '../sim/world/dressing.js';

export function createDressingColliders(RAPIER, world, D, radius = 1) {
  const byChunk = new Map(), key = (x, z) => Math.floor(x / DCHUNK) + ',' + Math.floor(z / DCHUNK), evOn = {}, TAGS = new Set(['']);
  const tagOf = (it) => (it.ev ? it.ev : it.off ? '!' + it.off : ''), shown = (tag) => !tag || (tag[0] === '!' ? !evOn[tag.slice(1)] : !!evOn[tag]);
  const at = (x, z, tag = '') => { const k = (tag ? tag + '|' : '') + key(x, z); if (!byChunk.has(k)) { byChunk.set(k, { i: Math.floor(x / DCHUNK), j: Math.floor(z / DCHUNK), tag, V: [], I: [], shapes: [] }); TAGS.add(tag); } return byChunk.get(k); };
  const quad = (c, a, b, d, e) => { const o = c.V.length / 3; c.V.push(...a, ...b, ...d, ...e); c.I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  // ground: the promenade deck and kerb
  { const R = D.prom.rows, C = D.prom.cols, pt = (r, j) => [r[j * 3], r[j * 3 + 1], r[j * 3 + 2]];
    for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1], c = at((a[0] + a[C * 3 - 3]) / 2, (a[2] + a[C * 3 - 1]) / 2);
      for (let j = 0; j < C - 1; j++) quad(c, pt(a, j), pt(b, j), pt(b, j + 1), pt(a, j + 1));
      const ka = pt(a, 0), kb = pt(b, 0); quad(c, [ka[0], ka[1] - 0.16, ka[2]], [kb[0], kb[1] - 0.16, kb[2]], kb, ka); } }
  // moles and jetty
  for (const d of D.decks) { const pt = (a, cc, y) => [d.x + d.ux * a - d.uz * cc, y, d.z + d.uz * a + d.ux * cc], yAt = (a) => (d.kind === 'mole' && a < 15 ? d.y0 + (d.y - d.y0) * a / 15 : d.kind === 'slip' ? d.y0 + (d.y - d.y0) * a / d.L : d.y) + 0.02;
    for (let a = 0; a < d.L - 1e-6; a += 5) { const b = Math.min(d.L, a + 5), m = pt((a + b) / 2, 0, 0); quad(at(m[0], m[2]), pt(a, -d.W / 2, yAt(a)), pt(b, -d.W / 2, yAt(b)), pt(b, d.W / 2, yAt(b)), pt(a, d.W / 2, yAt(a))); } }
  // breakwater cap (ground) and crown wall (obstacle)
  { const B = D.bw, [p, q] = B.pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, pt = (a, cc, y) => [p[0] + ux * a + B.sx * cc, y, p[1] + uz * a + B.sz * cc];
    for (let a = 0; a < L - 1e-6; a += 8) { const b = Math.min(L, a + 8), m = pt((a + b) / 2, 0, 0), c = at(m[0], m[2]);
      quad(c, pt(a, -B.capW / 2, B.capY), pt(b, -B.capW / 2, B.capY), pt(b, B.capW / 2, B.capY), pt(a, B.capW / 2, B.capY));
      const w = pt((a + b) / 2, B.capW / 2 + B.wallW / 2, (B.capY + B.wallY) / 2); c.shapes.push({ box: [(b - a) / 2, (B.wallY - B.capY) / 2, B.wallW / 2], x: w[0], y: w[1], z: w[2], yaw: Math.atan2(-uz, ux) }); } }
  // stepped passages: treads and risers
  for (const st of D.steps) { const dx = st.b.x - st.a.x, dz = st.b.z - st.a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, vx = -uz, vz = ux, hw = st.W / 2, pt = (s, cc, y) => [st.a.x + ux * s + vx * cc, y, st.a.z + uz * s + vz * cc];
    let prev = null; for (const [s0, s1, y] of st.treads) { const m = pt((s0 + s1) / 2, 0, 0), c = at(m[0], m[2]);
      quad(c, pt(s0, -hw, y), pt(s0, hw, y), pt(s1, hw, y), pt(s1, -hw, y));
      if (prev !== null) quad(c, pt(s0, -hw, prev), pt(s0, hw, prev), pt(s0, hw, y), pt(s0, -hw, y)); prev = y; } }
  // obstacles
  // (pots get no collider: hundreds of tiny shapes would cost more to stream than walkers bumping into them is worth)
  const SH = { bollard: { cyl: [0.15, 0.17] }, bollard30: { cyl: [0.19, 0.2] }, table: { cyl: [0.37, 0.3] }, bench: { box: [0.9, 0.45, 0.25] }, kiosk: { box: [1.3, 1.3, 1.3] }, booth: { box: [1.5, 1.2, 0.9] }, shelter: { box: [3.0, 1.3, 0.1] } };
  for (const it of D.items) { const s = SH[it.t], c0 = at(it.x, it.z, tagOf(it)); if (s) c0.shapes.push({ ...s, x: it.x, y: it.y + (s.cyl ? s.cyl[0] : s.box[1]), z: it.z, yaw: it.yaw });
    else if (it.t === 'tree') c0.shapes.push({ cyl: [it.h * 0.31, 0.17], x: it.x, y: it.y + it.h * 0.31, z: it.z, yaw: 0 });
    // the story's places carry their own boxes [hx, hy, hz, ox, oy, oz] in the item's frame (walls, the church front, the bars, the shed)
    if (it.col) { const c = Math.cos(it.yaw), sn = Math.sin(it.yaw); for (const [hx, hy, hz, ox, oy, oz] of it.col) c0.shapes.push({ box: [hx, hy, hz], x: it.x + ox * c + oz * sn, y: it.y + oy, z: it.z - ox * sn + oz * c, yaw: it.yaw }); } }
  for (const run of D.walls) for (let i = 0; i < run.length - 1; i++) { const [ax, az, at2, ab] = run[i], [bx, bz, bt, bb] = run[i + 1], y0 = Math.min(ab, bb), y1 = Math.max(at2, bt);
    at((ax + bx) / 2, (az + bz) / 2).shapes.push({ box: [Math.hypot(bx - ax, bz - az) / 2 + 0.05, (y1 - y0) / 2, 0.225], x: (ax + bx) / 2, y: (y0 + y1) / 2, z: (az + bz) / 2, yaw: Math.atan2(-(bz - az), bx - ax) }); }
  for (const l of D.lamps) at(l.x, l.z).shapes.push({ cyl: [l.h / 2, 0.1], x: l.x, y: l.y + l.h / 2, z: l.z, yaw: 0 });
  for (const l of D.lights) at(l.x, l.z).shapes.push({ cyl: [(l.y - l.base) / 2, 1.0], x: l.x, y: (l.y + l.base) / 2, z: l.z, yaw: 0 });
  for (const b of D.boats.concat(D.evboats || [])) at(b.x, b.z, tagOf(b)).shapes.push({ box: [b.L / 2, 0.55, b.B / 2], x: b.x, y: 0.25, z: b.z, yaw: b.yaw });
  // raised floors: a box under each, its top the floor (0.6 m deep: a walker meets its side, not its underside)
  for (const f of D.floors || []) at(f.x, f.z, tagOf(f)).shapes.push({ box: [f.hx, 0.3, f.hz], x: f.x, y: f.y - 0.3, z: f.z, yaw: f.yaw });

  const live = new Map(), groups = (GROUP_BUILDING << 16) | 0xffff; let lastCi = null, lastCj = null, complete = false;
  const build = (c) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    if (c.I.length) world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(c.V), new Uint32Array(c.I)).setFriction(0.9), body);
    for (const s of c.shapes) { const h = s.yaw / 2, desc = s.box ? RAPIER.ColliderDesc.cuboid(...s.box) : RAPIER.ColliderDesc.cylinder(s.cyl[0], s.cyl[1]);
      world.createCollider(desc.setTranslation(s.x, s.y, s.z).setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }).setFriction(0.6).setRestitution(0.1).setCollisionGroups(groups), body); }
    return { body, i: c.i, j: c.j, tag: c.tag };
  };
  return {
    update(x, z) {
      const ci = Math.floor(x / DCHUNK), cj = Math.floor(z / DCHUNK);
      if (ci === lastCi && cj === lastCj && complete) return;   // nothing to do until the player changes chunk
      lastCi = ci; lastCj = cj; complete = true;
      // the player's own chunk at once, the ring around it one chunk per call (spreads the collider builds over steps)
      let built = 0;
      for (let r = 0; r <= radius; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) { if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        for (const tag of TAGS) { if (!shown(tag)) continue; const k = (tag ? tag + '|' : '') + (ci + di) + ',' + (cj + dj); if (live.has(k) || !byChunk.has(k) || (r > 0 && built >= 1)) { if (!live.has(k) && byChunk.has(k)) complete = false; continue; } live.set(k, build(byChunk.get(k))); built++; } }
      for (const [k, v] of live) if (Math.abs(v.i - ci) > radius + 1 || Math.abs(v.j - cj) > radius + 1 || !shown(v.tag)) { world.removeRigidBody(v.body); live.delete(k); }
    },
    count: () => live.size,
    event(name, on) { if (!!evOn[name] === !!on) return; evOn[name] = !!on; complete = false; lastCi = null; },   // the next update builds or drops its chunks
  };
}
