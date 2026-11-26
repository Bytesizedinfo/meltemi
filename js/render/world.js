// Grey-box island rendering for the driving core (phase P2a): terrain chunks with three levels of detail,
// road ribbons with markings, a flat sea, sun and sky light. The look (materials, buildings, water) comes in P2b.
import * as THREE from 'three';
import { fbm } from '../sim/rng.js';
import { chunkArrays, CHUNK, COL } from './chunk_geom.js';

export { CHUNK };
const LODS = [{ n: 64, ring: 1 }, { n: 32, ring: 3 }, { n: 8, ring: 1e9 }];   // cells per side; used within `ring` chunks of the camera

function toGeometry(a) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.N, 3)); g.setAttribute('color', new THREE.BufferAttribute(a.K, 3)); g.setIndex(new THREE.BufferAttribute(a.I, 1));
  g.computeBoundingSphere();
  return g;
}

function roadMeshes(isl) {
  const P = [], K = [], I = [], PP = [], PI = [];
  const quad = (A, Ix, a, b, c, d) => { const o = A.length / 3; A.push(...a, ...b, ...c, ...d); Ix.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  isl.roads.forEach((r, ri) => {
    const lift = 0.03 + ri * 0.004, hw = r.width / 2, col = COL[r.surface] || COL.asphalt, n = r.pts.length;
    const side = (i, off, dy = 0) => { const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(n - 1, i + 1)], tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz) || 1, p = r.pts[i]; return [p.x - (tz / L) * off, p.y + lift + dy, p.z + (tx / L) * off]; };
    for (let i = 0; i < n - 1; i++) {
      const o = P.length / 3; P.push(...side(i, hw), ...side(i + 1, hw), ...side(i + 1, -hw), ...side(i, -hw)); I.push(o, o + 1, o + 2, o, o + 2, o + 3);
      const k = 0.92 + 0.16 * fbm(r.pts[i].x / 6, r.pts[i].z / 6, 2); for (let q = 0; q < 4; q++) K.push(col[0] * k, col[1] * k, col[2] * k);
      if (r.surface !== 'asphalt') continue;
      quad(PP, PI, side(i, hw - 0.25, 0.012), side(i + 1, hw - 0.25, 0.012), side(i + 1, hw - 0.37, 0.012), side(i, hw - 0.37, 0.012));
      quad(PP, PI, side(i, -hw + 0.37, 0.012), side(i + 1, -hw + 0.37, 0.012), side(i + 1, -hw + 0.25, 0.012), side(i, -hw + 0.25, 0.012));
      if (Math.floor(r.pts[i].s / 4) % 3 === 0) quad(PP, PI, side(i, 0.06, 0.012), side(i + 1, 0.06, 0.012), side(i + 1, -0.06, 0.012), side(i, -0.06, 0.012));
    }
  });
  // junction discs: the paved area where roads meet
  for (const J of isl.junctions) { const o = P.length / 3, col = COL[J.surface] || COL.asphalt, y = J.y + 0.025, seg = 28;
    P.push(J.x, y, J.z); K.push(...col);
    for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2; P.push(J.x + Math.cos(a) * J.r, y, J.z - Math.sin(a) * J.r); K.push(...col); }
    for (let k = 0; k < seg; k++) I.push(o, o + 1 + k, o + 2 + k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals();
  const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); road.receiveShadow = true;
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(PP, 3)); pg.setIndex(PI); pg.computeVertexNormals();
  const paint = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: new THREE.Color(...COL.paint), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); paint.receiveShadow = true;
  return [road, paint];
}

// Full-detail chunks keep their height grid (the same 2 m grid the physics uses), so the physics terrain can take
// it from heights(i, j) instead of computing it again on the main thread.
export function createWorld(scene, isl) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const chunks = new Map(), x0 = -15, x1 = 14, z0 = -11, z1 = 10;             // chunk index range covering the island and its shelf
  const addMesh = (c, lod, a) => { const m = new THREE.Mesh(toGeometry(a), mat); m.receiveShadow = true; m.visible = false; scene.add(m); c.meshes[lod] = m; if (lod === 0) c.H = a.H; };
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
    const a = chunkArrays(isl, i, j, LODS[2].n); if (!a) continue;
    const c = { i, j, meshes: [null, null, null], shown: 2, pending: [false, false] }; addMesh(c, 2, a); c.meshes[2].visible = true; chunks.set(i + ',' + j, c);
  }
  for (const m of roadMeshes(isl)) scene.add(m);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1d6a80, roughness: 0.25, metalness: 0.1 })); scene.add(sea);
  // detailed chunks are built by a worker; results arrive a frame or two later and replace the coarser mesh
  let worker = null, inFlight = 0;
  try { worker = new Worker(new URL('./chunk_worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; }
  if (worker) { worker.onmessage = (e) => { inFlight--; const d = e.data, c = chunks.get(d.ci + ',' + d.cj); if (!c) return; c.pending[d.lod] = false; if (!d.empty && !c.meshes[d.lod]) addMesh(c, d.lod, d); };
    worker.onerror = () => { worker = null; }; }
  const queue = [];
  return {
    chunkCount: chunks.size,
    // choose each chunk's level of detail from its distance to the camera. `sync` builds everything wanted now
    // (used once at start-up so the first frame is complete); otherwise missing chunks are requested from the worker.
    update(cx, cz, sync = false) {
      const ci = Math.floor(cx / CHUNK), cj = Math.floor(cz / CHUNK); queue.length = 0;
      for (const c of chunks.values()) {
        const d = Math.max(Math.abs(c.i - ci), Math.abs(c.j - cj)), want = d <= LODS[0].ring ? 0 : d <= LODS[1].ring ? 1 : 2;
        let use = want; while (!c.meshes[use]) use++;
        if (use !== want && !c.pending[want]) queue.push([d, c, want]);
        if (use !== c.shown) { c.meshes[c.shown].visible = false; c.meshes[use].visible = true; c.shown = use; }
      }
      queue.sort((a, b) => a[0] - b[0]);
      for (const [, c, want] of queue) {
        if (sync || !worker) { if (!sync && queue[0][1] !== c) break; const a = chunkArrays(isl, c.i, c.j, LODS[want].n); if (a) addMesh(c, want, a); }
        else { if (inFlight >= 3) break; c.pending[want] = true; inFlight++; worker.postMessage({ ci: c.i, cj: c.j, lod: want, n: LODS[want].n }); }
      }
      sea.position.set(cx, 0, cz);
    },
    pending: () => queue.length + inFlight,
    heights(i, j) { const c = chunks.get(i + ',' + j); return c ? c.H || null : null; },
  };
}

export function createSky(scene, renderer) {
  scene.background = new THREE.Color(0x9fc4e6); scene.fog = new THREE.Fog(0xb9d3ea, 400, 4200);
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x8a7a55, 1.25); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.4), dir = new THREE.Vector3(-0.45, 0.72, 0.53).normalize();
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 400 }); sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85; renderer.shadowMap.enabled = true;
  return { follow(p) { sun.target.position.copy(p); sun.position.copy(p).addScaledVector(dir, 200); } };
}
