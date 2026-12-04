// The named cast in the world (docs/story-bible.md section 2): each character is a Rocketbox avatar picked for age and
// role (AV below), standing where the story clock puts them (js/sim/missions/defs.js SCHEDULE: game hours at the places
// of FEATURES; the current mission's scene cast wait at its place), turning to face the lead who comes near. At most
// cast_max are skinned characters at once (the nearest, those a scene needs first), within cast_radius of the camera, and
// never two with the same face; the rest are out of the scene graph, and those off camera are taken out of it too
// (skinned meshes are not culled by three.js, and hidden objects still cost matrix updates). A character wearing another
// avatar's clothes is two meshes; the shown set stays within five meshes (ten draws with their shadows).
// Where each place's cast stand comes from the places registry (ctx.places, js/sim/world/places.js: in front of the
// door, on Marta's balcony, in the garden; the nearest free ground for places not built); the first at a place stands
// on that spot, facing as the place faces, the others round it. Someone placed in a room stands on its floor.
// ?castdemo puts four of them in front of the player (draw-call check).
// Publishes: ctx.cast { get(id) -> { x, z, yaw, visible }, place(id, x, z, yaw, pose), hide(id), release(id),
//   near(x, z, r) -> id | null (the nearest shown named character), speak(id, on), look(id) (loaded look or null),
//   standAt(feature) -> { x, y, z }, stats() }
// Reads: ctx.story (pending scene beats, flags), ctx.clock, ctx.camera, ctx.lead(), ctx.leads, ctx.dressing.surfaceAt, ctx.places,
//   ctx.isl, ctx.buildings, ctx.RAPIER, ctx.world.
import * as THREE from 'three';
import { loadCharacter, AVATARS } from '../../render/characters.js';
import { GROUP_CHARACTER } from '../foot.js';
import { pv } from '../../sim/params.js';
import { hashStr } from '../../sim/rng.js';
import { CAST, FEATURES } from '../../../data/dialogue/state.js';
import { SCENES } from '../../../data/dialogue/index.js';
import { SCHEDULE, SCHEDULE_AFTER, CAST_AV } from '../../sim/missions/defs.js';

// cast -> [avatar (face and hair), avatar whose clothes they wear (or null), scale]: the table is in js/sim/missions/defs.js
// so the Node tests check it against the scenes (no two faces alike in one scene)
export const AV = CAST_AV;
const MESH_BUDGET = 5;   // skinned meshes at once: ten draws with their shadows (the package's budget, not a world number)
const byPrio = (a, b) => a.prio - b.prio;

export function create(ctx) {
  const { q, isl, scene, camera, RAPIER, world } = ctx;
  if (q.has('nostory')) return {};
  const surface = (x, z) => { const fl = ctx.places ? ctx.places.floorAt(x, z) : null; if (fl !== null) return fl; const h = isl.height(x, z), D = ctx.dressing, d = D && D.surfaceAt ? D.surfaceAt(x, z) : null; return d !== null && d !== undefined && Number.isFinite(d) && d > h - 0.3 ? Math.max(d, h) : h; };

  // ---- where people can stand: on land or a deck, outside the buildings (a 25 m grid of the footprints) ----
  const grid = new Map(), G = 25;
  for (const b of ctx.buildings) { const r = Math.hypot(b.w, b.d) / 2 + 1; for (let gx = Math.floor((b.x - r) / G); gx <= Math.floor((b.x + r) / G); gx++) for (let gz = Math.floor((b.z - r) / G); gz <= Math.floor((b.z + r) / G); gz++) { const k = gx * 10007 + gz; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(b); } }
  const inside = (x, z, pad) => { const l = grid.get(Math.floor(x / G) * 10007 + Math.floor(z / G)); if (!l) return false; for (const b of l) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, u = dx * c - dz * s, v = dx * s + dz * c; if (Math.abs(u) < b.w / 2 + pad && Math.abs(v) < b.d / 2 + pad) return true; } return false; };
  const standable = (x, z) => { const D = ctx.dressing, d = D && D.surfaceAt ? D.surfaceAt(x, z) : null; return (isl.height(x, z) > 0.25 || (d !== null && d !== undefined && Number.isFinite(d))) && !inside(x, z, 0.6); };
  function freeNear(x, z) {
    if (standable(x, z)) return { x, z };
    for (let r = 1.5; r <= 40; r += 1.5) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (standable(px, pz)) return { x: px, z: pz }; }
    return { x, z };
  }
  const stands = {};
  const standAt = (f) => { let s = stands[f]; if (s) return s; const P = ctx.places && ctx.places.get(f);
    if (P) s = stands[f] = { x: P.stand.x, z: P.stand.z, y: P.stand.y, yaw: P.stand.yaw };
    else if (FEATURES[f]) { const p = freeNear(FEATURES[f].x, FEATURES[f].z); s = stands[f] = { x: p.x, z: p.z, y: surface(p.x, p.z), yaw: null }; }
    return s || null; };

  // ---- the people ----
  const people = {}, list = [];
  for (const [id, a] of Object.entries(AV)) {
    const p = { id, av: a[0], body: a[1] || null, scale: a[2] || 1, meshes: a[1] ? 2 : 1, chorus: !CAST[id].full, look: null, loading: false, failed: false,
      at: null, x: 0, y: 0, z: 0, yaw: (hashStr(id) % 628) / 100, want: false, shown: false, inScene: false, onCam: false, prio: 0, d2: 0, speaking: false,
      ov: null, slot: 0, pub: { x: 0, z: 0, yaw: 0, visible: false }, talkClip: AVATARS[a[0]].sex === 'f' ? 'talk' : 'listen' };
    people[id] = p; list.push(p);
  }
  ctx.say('Placing the cast…', true);

  async function ensure(p) {
    if (p.look || p.loading || p.failed) return;
    p.loading = true;
    try {
      const lk = await loadCharacter(p.av, p.body ? { body: p.body } : {});
      lk.root.traverse((o) => { o.layers.set(1); if (o.material && o.material.map) ctx.renderer.initTexture(o.material.map); if (o.material && o.material.normalMap) ctx.renderer.initTexture(o.material.normalMap); });
      lk.root.scale.setScalar(p.scale); lk.root.userData.cast = p.id;
      lk.play('idle', 0); lk.update(Math.random() * 2);
      p.look = lk;
    } catch (e) { console.warn('cast: could not load', p.id, e); p.failed = true; }
    p.loading = false;
  }

  // ---- capsules for the shown cast near the player (the walker stops at them, as at the crowd's) ----
  const caps = [];
  for (let i = 0; i < 4; i++) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500 - i * 3, 0));
    const col = world.createCollider(RAPIER.ColliderDesc.capsule(0.62, 0.25).setCollisionGroups((GROUP_CHARACTER << 16) | 0xffff).setSolverGroups((GROUP_CHARACTER << 16) | 0x0000), body);
    col.setEnabled(false); caps.push({ body, col, who: null });
  }
  const capAt = { x: 0, y: 0, z: 0 };

  // ---- the plan (once a second): where everyone is, and who is drawn ----
  const hourOf = () => ctx.clock / 60;
  function schedulePlace(p, h) {
    const S = ctx.story; if (p.chorus) return null;
    const after = SCHEDULE_AFTER[p.id]; if (after && S && !S.flag(after)) return null;
    for (const r of SCHEDULE[p.id] || []) if (h >= r.h[0] && h < r.h[1]) return r.at;
    return null;
  }
  // the current mission's scenes: their cast wait at the scene's place
  const missionAt = {};
  function missionPlaces() {
    for (const k in missionAt) delete missionAt[k];
    const S = ctx.story; if (!S || !S.pending) return;
    for (const p of S.pending()) {
      const b = p.beat; if (!b.scene) continue;
      const s = SCENES[b.scene], f = b.at || (s.where && s.where.feature); if (!f) continue;
      for (const c of s.cast) if (people[c] && !missionAt[c]) missionAt[c] = f;
    }
  }
  const slotsAt = {}, cand = [], faces = new Set();
  function plan() {
    missionPlaces();
    const h = hourOf();
    for (const k in slotsAt) slotsAt[k] = 0;
    for (const p of list) {
      p.inScene = false;
      if (p.ov) { if (p.ov.hidden) { p.at = null; continue; } p.x = p.ov.x; p.z = p.ov.z; p.y = surface(p.x, p.z); p.yaw = p.ov.yaw; p.at = '*'; p.inScene = true; continue; }
      const f = missionAt[p.id] || schedulePlace(p, h);
      if (!f) { p.at = null; continue; }
      const s = standAt(f); if (!s) { p.at = null; continue; }
      if (p.at !== f) {   // a spot near the place: people at the same place stand round it
        const k = slotsAt[f] = (slotsAt[f] || 0) + 1, a = k * 2.1 + (hashStr(f) % 7), r = k === 1 ? 0 : 1.3 + 0.2 * k, sp = k === 1 ? s : freeNear(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r);
        p.x = sp.x; p.z = sp.z; p.y = k === 1 ? s.y : surface(sp.x, sp.z); p.at = f; if (k === 1 && s.yaw !== null && s.yaw !== undefined) p.yaw = s.yaw;
      } else slotsAt[f] = (slotsAt[f] || 0) + 1;
      if (missionAt[p.id]) p.inScene = true;
    }
    // who is drawn: staged and mission cast first, then the nearest, within the radius, the face rule and the budget
    const cp = camera.position, R2 = pv('cast_radius') ** 2;
    cand.length = 0;
    for (const p of list) { if (!p.at) { p.want = false; continue; } p.d2 = (p.x - cp.x) ** 2 + (p.z - cp.z) ** 2; p.prio = (p.ov ? 0 : p.inScene ? 1 : 2) * 1e7 + p.d2; if (p.d2 < R2 || p.ov) cand.push(p); else p.want = false; if (p.d2 < (pv('cast_radius') + 40) ** 2) ensure(p); }
    cand.sort(byPrio);
    faces.clear(); let n = 0, meshes = 0;
    for (const p of cand) {
      p.want = false;
      if (n >= pv('cast_max') || meshes + p.meshes > MESH_BUDGET || faces.has(p.av) || !p.look) continue;
      p.want = true; n++; meshes += p.meshes; faces.add(p.av);
    }
    for (const p of list) if (!p.want && p.shown) { scene.remove(p.look.root); p.shown = false; p.onCam = false; }
  }

  // ---- debug: ?castdemo puts four of them in a row in front of the player ----
  const demo = q.has('castdemo');
  function demoPlace() {
    const L = ctx.lead(), f = L.cur, y = L.walker.state.yaw, ids = (q.get('castdemo') || 'marisa,tonino,davide,teresa').split(',');
    ids.forEach((id, i) => { if (!people[id]) return; const off = (i - (ids.length - 1) / 2) * 1.4, x = f.x + Math.sin(y) * 3.2 + Math.cos(y) * off, z = f.z + Math.cos(y) * 3.2 - Math.sin(y) * off; people[id].ov = { x, z, yaw: y + Math.PI, hidden: false }; });
  }

  // ---- the API ----
  const ok = (id) => people[id] || null;
  ctx.cast = {
    get(id) { const p = ok(id); if (!p) return null; const o = p.pub; o.x = p.x; o.z = p.z; o.yaw = p.yaw; o.visible = p.shown; return o; },
    place(id, x, z, yaw, pose) { const p = ok(id); if (!p) return; const o = p.ov && !p.ov.hidden ? p.ov : (p.ov = {}); o.x = x; o.z = z; o.yaw = yaw; o.pose = pose || 'idle'; o.hidden = false; p.x = x; p.z = z; p.y = surface(x, z); p.yaw = yaw; p.at = '*'; },
    where: (id) => { const p = ok(id); return p && p.at ? (p.at === '*' ? 'here' : p.at) : null; },
    hide(id) { const p = ok(id); if (p) p.ov = { hidden: true }; },
    release(id) { const p = ok(id); if (p) { p.ov = null; p.at = null; p.speaking = false; } },
    near(x, z, r) { let best = null, bd = r * r; for (const p of list) { if (!p.shown || p.chorus) continue; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p.id; } } return best; },
    speak(id, on) { const p = ok(id); if (p) p.speaking = !!on; },
    look: (id) => { const p = ok(id); return p ? p.look : null; },
    ready: (id) => { const p = ok(id); if (p) ensure(p); return !!(p && p.look); },
    isShown: (id) => { const p = ok(id); return !!(p && p.shown); },
    onCam: (id) => { const p = ok(id); return !!(p && p.shown && p.onCam); },
    standAt, surface, free: (x, z) => standable(x, z), freeNear, roomy: (x, z) => standable(x, z) && !inside(x, z, 1.4),
    stats: () => ({ shown: list.filter((p) => p.shown).length, onCam: list.filter((p) => p.onCam).length, loaded: list.filter((p) => p.look).length }),
  };
  ctx.expose({ cast: ctx.cast, castPeople: people });

  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.3), faceR2 = pv('face_reach') ** 2;
  let planT = 0, capT = 0;
  return {
    step(dt) {
      planT -= dt; if (planT <= 0) { planT = 1; if (demo && ctx.frames > 5) demoPlace(); plan(); }
      // capsules for the shown cast within 4 m of the played lead on foot
      capT -= dt; if (capT > 0) return; capT = 0.1;
      const L = ctx.lead(); let k = 0;
      if (L && !L.car && !L.ride) for (const p of list) { if (!p.shown || k >= caps.length) continue; if ((p.x - L.cur.x) ** 2 + (p.z - L.cur.z) ** 2 > 16) continue; const c = caps[k++]; if (!c.who) c.col.setEnabled(true); c.who = p.id; capAt.x = p.x; capAt.y = p.y + 0.87; capAt.z = p.z; c.body.setNextKinematicTranslation(capAt); }
      for (; k < caps.length; k++) { const c = caps[k]; if (c.who) { c.who = null; c.col.setEnabled(false); } }
    },
    frame(dt) {
      pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
      const L = ctx.lead(), lp = L ? (L.car ? L.car.cur.p : L.ride ? L.ride.pos : L.cur) : null;
      for (let i = 0; i < list.length; i++) {
        const p = list[i]; if (!p.want || !p.look) continue;
        sph.center.set(p.x, p.y + 0.9, p.z);
        const on = frustum.intersectsSphere(sph);
        if (on !== p.onCam || !p.shown) { if (on) scene.add(p.look.root); else scene.remove(p.look.root); p.onCam = on; p.shown = true; }
        if (!on) continue;
        // face the lead who comes near (unless a scene stages them); speak or stand
        if (!p.ov && lp) { const dx = lp.x - p.x, dz = lp.z - p.z; if (dx * dx + dz * dz < faceR2) { let d = Math.atan2(dx, dz) - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * Math.min(1, dt * 3); } }
        const r = p.look.root; r.position.set(p.x, p.y, p.z); r.rotation.set(0, p.yaw, 0);
        p.look.play(p.ov && p.ov.pose && p.ov.pose !== 'idle' ? p.ov.pose : p.speaking ? p.talkClip : 'idle', 0.3);   // an act's clip, else talking, else standing
        p.look.update(dt);
      }
    },
    stats() { const s = ctx.cast.stats(); return { castShown: s.shown, castOnCam: s.onCam, castLoaded: s.loaded }; },
  };
}
