// Trees and shrubs on screen: the approved mockup's construction (crowns of noise-deformed leaf masses on trunks),
// one instanced mesh per species and ring. Chunks within one chunk of the camera get full crowns, trunks and
// shadows; the next ring gets lighter crowns only; beyond that the terrain's scrub colour carries the green.
// Each chunk owns a set of instances in each mesh: a chunk coming into the ring (or changing ring) is written at the
// end of the meshes' instance buffers and a chunk leaving fills its slots from the end, so only the instances written
// are uploaded (update ranges), never whole buffers; at most one chunk is placed a frame (nearest first).
// Plant lists come from js/sim/world/flora.js, built in a worker (which keeps them off the set dressing's decks and
// stepped passages). The leaf-card cluster and texture are shared with the dressing's plants (js/render/dressing.js).
//   const flora = createFlora(scene); flora.update(x, z); flora.stats(); flora.pending() (chunk requests out)
//   flora.setDensity(k) the share of plants drawn (1 = all; systems/settings.js): fewer by a fixed hash of each plant's
//     place, the chunks in the meshes re-placed one a frame as always
//   leafCluster(n, seed), leafTexture()
import * as THREE from 'three';
import { SPECIES } from '../sim/world/flora.js';
import { applyLampLight } from './lampmap.js';   // street lamps and shopfronts light the plants after dark

const CHUNK = 128, RING = 2, NEAR = 1;
const lin = (h) => new THREE.Color(h);
// crown colour (tinted per plant), trunk colour, and how a plant of height h and crown radius r is built from masses
const LOOK = {
  pinea: { leaf: lin(0x33472a), bark: lin(0x5a4636) },
  halepensis: { leaf: lin(0x51653a), bark: lin(0x6b5a4a) },
  olive: { leaf: lin(0x6f7b5c), bark: lin(0x5c5244) },
  lemon: { leaf: lin(0x2c4d22), bark: lin(0x4e4034) },
  maquis: { leaf: lin(0x2f4424), bark: null },
  spurge: { leaf: lin(0x7a5546), bark: null },      // July: red-brown and leafless
  oleander: { leaf: lin(0x3e5a30), bark: null },
  vine: { leaf: lin(0x587a34), bark: null },
};
const FLOWERS = [lin(0xd9628f), lin(0xe8a3b7), lin(0xf2efe6), lin(0xc23a55)];

// masses for one plant: [dx, dy, dz, sx, sy, sz] relative to its base (crown) and the trunk height and radius
function masses(sp, h, r, rnd) {
  const m = [];
  switch (sp) {
    case 'pinea': { const top = h - r * 0.3; m.push([0, top, 0, r * 0.62, r * 0.26, r * 0.62]); for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd() * 0.6, d = r * 0.45; m.push([Math.cos(a) * d, top - r * 0.05, Math.sin(a) * d, r * 0.5, r * 0.22, r * 0.5]); } return { m, trunk: [h - r * 0.35, 0.22 + h * 0.012] }; }
    case 'halepensis': { for (let i = 0; i < 5; i++) { const a = rnd() * 6.28, d = r * 0.4 * rnd(), y = h * (0.62 + 0.3 * rnd()); m.push([Math.cos(a) * d, y, Math.sin(a) * d, r * 0.5, r * 0.42, r * 0.5]); } return { m, trunk: [h * 0.88, 0.2 + h * 0.01] }; }
    case 'olive': { const y = h * 0.62; for (let i = 0; i < 3; i++) { const a = i * 2.1 + rnd(), d = r * 0.35; m.push([Math.cos(a) * d, y + rnd() * r * 0.3, Math.sin(a) * d, r * 0.62, r * 0.5, r * 0.62]); } return { m, trunk: [h * 0.5, 0.16] }; }
    case 'lemon': m.push([0, h - r * 0.95, 0, r, r * 0.92, r]); return { m, trunk: [h - r * 1.6, 0.07] };
    case 'maquis': m.push([0, h * 0.42, 0, r, h * 0.5, r]); if (h > 2) m.push([r * 0.4, h * 0.6, r * 0.2, r * 0.7, h * 0.35, r * 0.7]); return { m, trunk: null };
    case 'spurge': m.push([0, h * 0.4, 0, r, h * 0.45, r]); return { m, trunk: null };
    case 'oleander': m.push([0, h * 0.5, 0, r, h * 0.5, r]); m.push([r * 0.3, h * 0.72, -r * 0.2, r * 0.6, h * 0.3, r * 0.6]); return { m, trunk: null };
    default: return { m, trunk: null };
  }
}

// Leaf cards (the approved P1 look, check.html): a cluster of alpha-tested quads with a painted leaf texture; normals
// bend outward from the cluster centre so it shades as a soft volume, and vertex colours darken its underside.
function seeded(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
export function leafCluster(n, seed) {
  const rnd = seeded(seed), rr = (a, b) => a + (b - a) * rnd(), P = [], N = [], U = [], K = [], I = [];
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  for (let i = 0; i < n; i++) {
    let c; do { c = [rr(-1, 1), rr(-1, 1), rr(-1, 1)]; } while (Math.hypot(...c) > 1); c = c.map((v) => v * 0.7);
    const out = norm([c[0] + 1e-3, c[1] + 0.15, c[2] + 1e-3]), nn = norm(out.map((v) => v * 0.55 + rr(-0.45, 0.45)));
    const up = Math.abs(nn[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    const t1 = norm([up[1] * nn[2] - up[2] * nn[1], up[2] * nn[0] - up[0] * nn[2], up[0] * nn[1] - up[1] * nn[0]]), t2 = [nn[1] * t1[2] - nn[2] * t1[1], nn[2] * t1[0] - nn[0] * t1[2], nn[0] * t1[1] - nn[1] * t1[0]];
    const sz = rr(0.42, 0.62), b = P.length / 3;
    for (const [a, bb, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
      const q = [c[0] + (t1[0] * a + t2[0] * bb) * sz, c[1] + (t1[1] * a + t2[1] * bb) * sz, c[2] + (t1[2] * a + t2[2] * bb) * sz];
      P.push(...q); N.push(...norm([q[0], q[1] + 0.25, q[2]])); U.push(u, v);
      const t = Math.min(1, Math.max(0, (q[1] + 0.9) / 1.6)), ao = 0.42 + 0.58 * t * t * (3 - 2 * t) * (0.55 + 0.45 * Math.min(1, Math.hypot(...q))); K.push(ao, ao, ao);
    }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); return g;
}
export function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), rnd = seeded(91), rr = (a, b) => a + (b - a) * rnd();
  g.clearRect(0, 0, 256, 256); g.lineCap = 'round';
  g.strokeStyle = 'rgba(92,84,70,1)'; for (let i = 0; i < 7; i++) { g.lineWidth = rr(1.2, 2.4); g.beginPath(); g.moveTo(128 + rr(-20, 20), 128 + rr(-20, 20)); g.lineTo(rr(20, 236), rr(20, 236)); g.stroke(); }
  for (let i = 0; i < 150; i++) {
    const a = rr(0, 6.283), d = Math.sqrt(rnd()) * 104, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, L = rr(13, 24), W = L * rr(0.28, 0.42), k = rr(150, 235);
    g.save(); g.translate(x, y); g.rotate(a + rr(-0.9, 0.9));
    g.fillStyle = `rgb(${k * 0.92 | 0},${k | 0},${k * 0.84 | 0})`; g.beginPath(); g.ellipse(0, 0, L / 2, W / 2, 0, 0, 6.283); g.fill();
    g.strokeStyle = 'rgba(60,70,50,0.35)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createFlora(scene) {
  const leafTex = leafTexture();
  const blobNear = leafCluster(26, 7), blobFar = leafCluster(10, 11), trunkGeo = new THREE.CylinderGeometry(0.75, 1, 1, 6, 1, true).translate(0, 0.5, 0), rowGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const mats = {}; for (const sp of SPECIES) mats[sp] = applyLampLight(new THREE.MeshStandardMaterial({ map: leafTex, vertexColors: sp !== 'vine', roughness: 0.85, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xffffff }));
  const barkMat = applyLampLight(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
  // capacity per species (masses), near and far
  const CAP = { pinea: 4000, halepensis: 4000, olive: 9000, lemon: 14000, maquis: 16000, spurge: 1500, oleander: 1200, vine: 6000 };
  const mk = (geo, mat, n, cast) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.layers.set(1); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
  // a pool: a mesh's instances and the chunk that owns each (own, and its place in that chunk's list: pos); touched:
  // the instances written since the last upload
  const pools = [];
  const pool = (mesh, cap, colour) => {
    mesh.setColorAt(0, colour); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);   // instanceColor exists only after a first setColorAt
    const P = { mesh, cap, n: 0, own: new Int32Array(cap), pos: new Int32Array(cap), lists: new Map(), touched: [] }; pools.push(P); return P;
  };
  const meshes = {};
  for (const sp of SPECIES) {
    const geoN = sp === 'vine' ? rowGeo : blobNear, geoF = sp === 'vine' ? rowGeo : blobFar;
    meshes[sp] = { near: pool(mk(geoN, mats[sp], CAP[sp], true), CAP[sp], LOOK[sp].leaf), far: pool(mk(geoF, mats[sp], CAP[sp], false), CAP[sp], LOOK[sp].leaf),
      trunk: LOOK[sp].bark ? pool(mk(trunkGeo, barkMat, Math.ceil(CAP[sp] / 3), true), Math.ceil(CAP[sp] / 3), LOOK[sp].bark) : null };
  }
  // one instance for a chunk (id) at the end of a pool
  function put(P, id, m, col) {
    if (P.n >= P.cap) return;
    const i = P.n++; m.toArray(P.mesh.instanceMatrix.array, i * 16); col.toArray(P.mesh.instanceColor.array, i * 3);
    let l = P.lists.get(id); if (!l) { l = []; P.lists.set(id, l); }
    P.own[i] = id; P.pos[i] = l.length; l.push(i); P.touched.push(i);
  }
  // a chunk's instances gone: each of its slots (highest first) takes the pool's last instance
  function removeChunk(id) {
    for (const P of pools) {
      const list = P.lists.get(id); if (!list) continue;
      P.lists.delete(id); list.sort((a, b) => b - a);
      const A = P.mesh.instanceMatrix.array, K = P.mesh.instanceColor.array;
      for (const i of list) {
        const j = --P.n; if (i === j) continue;
        A.copyWithin(i * 16, j * 16, j * 16 + 16); K.copyWithin(i * 3, j * 3, j * 3 + 3);
        const oid = P.own[j], ol = P.lists.get(oid); ol[P.pos[j]] = i; P.pos[i] = P.pos[j]; P.own[i] = oid; P.touched.push(i);
      }
    }
  }
  // upload what was written: the touched instances as contiguous update ranges (one upload a version, so the shadow
  // pass after the main one finds nothing new)
  function flush() {
    for (const P of pools) {
      const m = P.mesh; m.count = P.n;
      if (!P.touched.length) continue;
      const t = P.touched.filter((i) => i < P.n).sort((a, b) => a - b); P.touched.length = 0;
      if (!t.length) continue;
      const add = (s, e) => { m.instanceMatrix.addUpdateRange(s * 16, (e - s + 1) * 16); m.instanceColor.addUpdateRange(s * 3, (e - s + 1) * 3); };
      let s = t[0], e = t[0];
      for (let k = 1; k < t.length; k++) { if (t[k] <= e + 1) { if (t[k] > e) e = t[k]; continue; } add(s, e); s = e = t[k]; }
      add(s, e); m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    }
  }
  const o = new THREE.Object3D(), c = new THREE.Color();
  // a chunk's plants into the near (crowns, trunks, shadows) or the far meshes; returns how many were placed
  function addChunk(id, P, near) {
    let placed = 0;
    for (let q = 0; q < P.length; q += 7) {
      const sp = SPECIES[P[q]], x = P[q + 1], y = P[q + 2], z = P[q + 3], h = P[q + 4], r = P[q + 5], t = P[q + 6], M = meshes[sp], target = near ? M.near : M.far;
      if (dens < 1) { const hh = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; if (hh - Math.floor(hh) >= dens) continue; }
      let s = (x * 12.9898 + z * 78.233) % 1; const rnd = () => (s = (s * 9301 + 49297) % 233280 / 233280 + 0.0001) % 1;
      const tint = 0.82 + 0.36 * t;
      if (sp === 'vine') {
        if (target.n >= CAP.vine) continue;
        o.position.set(x, y, z); o.rotation.set(0, 0, 0); o.scale.set(r * 1.9, h, 0.7); o.updateMatrix(); put(target, id, o.matrix, c.copy(LOOK.vine.leaf).multiplyScalar(tint)); placed++; continue;
      }
      const { m, trunk } = masses(sp, h, r, rnd);
      if (target.n + m.length > CAP[sp]) continue;
      const rot = t * 6.28;
      for (const [dx, dy, dz, sx, sy, sz] of m) {
        o.position.set(x + dx, y + dy, z + dz); o.rotation.set(0, rot, 0); o.scale.set(sx, sy, sz); o.updateMatrix();
        put(target, id, o.matrix, c.copy(sp === 'oleander' && rnd() < 0.55 ? FLOWERS[Math.floor(t * 3.99)] : LOOK[sp].leaf).multiplyScalar(tint));
      }
      if (near && trunk && M.trunk && M.trunk.n < M.trunk.cap) {
        o.position.set(x, y - 0.2, z); o.rotation.set(0, rot, 0); o.scale.set(trunk[1], trunk[0] + 0.2, trunk[1]); o.updateMatrix(); put(M.trunk, id, o.matrix, LOOK[sp].bark);
      }
      placed++;
    }
    return placed;
  }
  const chunks = new Map(), key = (i, j) => i + ',' + j;   // key -> Float32Array of plants (k, x, y, z, h, r, t) or 'pending'
  const ids = new Map(); let nextId = 1; const idOf = (k) => { let v = ids.get(k); if (!v) { v = nextId++; ids.set(k, v); } return v; };
  const live = new Map();   // key -> { near, plants }: the chunks in the meshes now
  let worker = null, inFlight = 0, queued = 0, shown = 0, dens = 1;
  try { worker = new Worker(new URL('./flora_worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; }
  if (worker) worker.onmessage = (e) => { inFlight--; chunks.set(key(e.data.ci, e.data.cj), e.data.plants); };
  return {
    update(x, z) {
      const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK);
      if (worker) for (let di = -RING; di <= RING; di++) for (let dj = -RING; dj <= RING; dj++) {
        const kk = key(ci + di, cj + dj); if (chunks.has(kk) || inFlight >= 2) continue;
        chunks.set(kk, 'pending'); inFlight++; worker.postMessage({ ci: ci + di, cj: cj + dj });
      }
      // chunks that left the ring go (a few a frame); then the one most wanted is placed or changes ring: new near
      // chunks first, then near/far changes, then new far chunks, the nearest first
      let drops = 0;
      for (const [kk, L] of live) {
        if (drops >= 3) break;
        const [i, j] = kk.split(',').map(Number); if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) <= RING) continue;
        removeChunk(idOf(kk)); live.delete(kk); shown -= L.plants; drops++;
      }
      let best = null, bestScore = Infinity; queued = 0;
      for (let di = -RING; di <= RING; di++) for (let dj = -RING; dj <= RING; dj++) {
        const kk = key(ci + di, cj + dj), P = chunks.get(kk); if (!P || P === 'pending') continue;
        const d = Math.max(Math.abs(di), Math.abs(dj)), near = d <= NEAR, L = live.get(kk); if (L && L.near === near && L.dens === dens) continue;
        queued++; const score = (near ? 0 : 10) + (L ? 5 : 0) + d;
        if (score < bestScore) { bestScore = score; best = [kk, P, near]; }
      }
      if (best) {
        const [kk, P, near] = best, id = idOf(kk), L = live.get(kk);
        if (L) { removeChunk(id); shown -= L.plants; }
        const n = addChunk(id, P, near); live.set(kk, { near, plants: n, dens }); shown += n; queued--;
      }
      flush();
      // forget chunks far behind
      if (chunks.size > 80) for (const kk of chunks.keys()) { const [i, j] = kk.split(',').map(Number); if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) > RING + 2 && chunks.get(kk) !== 'pending' && !live.has(kk)) chunks.delete(kk); }
    },
    stats() { let masses = 0; for (const sp of SPECIES) masses += meshes[sp].near.n + meshes[sp].far.n; return { plants: shown, masses, chunks: chunks.size }; },
    setDensity(k) { dens = k; },
    pending: () => inFlight + queued,   // chunk requests out at the worker and chunks waiting to be placed (the look-parity views wait for none)
  };
}
