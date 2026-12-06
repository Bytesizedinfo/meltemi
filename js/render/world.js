// Grey-box island rendering for the driving core (phase P2a): terrain chunks with three levels of detail,
// road ribbons with markings, a flat sea, sun and sky light. The look (materials, buildings, water) comes in P2b.
import * as THREE from 'three';
import { fbm } from '../sim/rng.js';
import { chunkArrays, CHUNK, COL } from './chunk_geom.js';
import { applyLampLight } from './lampmap.js';   // street lamps and lit shopfronts light the ground and roads after dark
import { inJunction } from '../sim/world/junctions.js';

export { CHUNK };
const LODS = [{ n: 64, ring: 1 }, { n: 32, ring: 3 }, { n: 8, ring: 1e9 }];   // cells per side; used within `ring` chunks of the camera

const texLoader = new THREE.TextureLoader();
// a Poly Haven material (colour, OpenGL normal, AO/roughness/metal packed), see assets/materials/SOURCES.txt
export function polyHaven(id, base = 'assets/materials/') {
  const ld = (sfx, srgb) => { const t = texLoader.load(base + id + '_' + sfx + '.webp'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const arm = ld('arm'); return { map: ld('diff', true), normalMap: ld('nor'), roughnessMap: arm, aoMap: arm };
}

function toGeometry(a) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.N, 3)); g.setAttribute('color', new THREE.BufferAttribute(a.K, 3)); if (a.U) g.setAttribute('uv', new THREE.BufferAttribute(a.U, 2)); if (a.A) g.setAttribute('aPave', new THREE.BufferAttribute(a.A, 1)); g.setIndex(new THREE.BufferAttribute(a.I, 1));
  g.computeBoundingSphere();
  return g;
}

function roadMeshes(isl) {
  const SURF = { asphalt: { P: [], K: [], U: [], I: [], s: 0.3 }, cobble: { P: [], K: [], U: [], I: [], s: 0.5 } }, PP = [], PI = [];
  const quad = (A, Ix, a, b, c, d) => { const o = A.length / 3; A.push(...a, ...b, ...c, ...d); Ix.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  // heights above the graded ground: lanes under main roads under junction discs, so where a lane runs onto its
  // parent the parent's surface shows, and the disc covers both
  isl.roads.forEach((r) => {
    const lift = r.lane ? 0.03 : 0.036, hw = r.width / 2, n = r.pts.length, M = SURF[r.surface] || SURF.asphalt, { P, K, U, I } = M, tint = r.surface === 'cobble' ? 1.15 : 1.0;
    const side = (i, off, dy = 0) => { const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(n - 1, i + 1)], tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz) || 1, p = r.pts[i]; return [p.x - (tz / L) * off, p.y + lift + dy, p.z + (tx / L) * off]; };
    // an edge line stops only where the junction's paving goes on beyond the road's edge (a side street's mouth and
    // its corner arcs); along the far side of a T it runs through
    const near = isl.junctions.filter((J) => J.members.includes(r.id)), open = (q) => near.some((J) => Math.hypot(q[0] - J.x, q[2] - J.z) < J.r + 1 && inJunction(null, J, q[0], q[2]));
    for (let i = 0; i < n - 1; i++) {
      const o = P.length / 3; P.push(...side(i, hw), ...side(i + 1, hw), ...side(i + 1, -hw), ...side(i, -hw)); I.push(o, o + 1, o + 2, o, o + 2, o + 3);
      const s0 = r.pts[i].s * M.s, s1 = r.pts[i + 1].s * M.s; U.push(-hw * M.s, s0, -hw * M.s, s1, hw * M.s, s1, hw * M.s, s0);
      const k = (0.9 + 0.2 * fbm(r.pts[i].x / 6, r.pts[i].z / 6, 2)) * tint; for (let q = 0; q < 4; q++) K.push(k, k, k);
      if (r.surface !== 'asphalt' || r.lane) continue;   // narrow town lanes carry no markings
      if (!open(side(i, hw + 0.6)) && !open(side(i + 1, hw + 0.6))) quad(PP, PI, side(i, hw - 0.25, 0.012), side(i + 1, hw - 0.25, 0.012), side(i + 1, hw - 0.37, 0.012), side(i, hw - 0.37, 0.012));
      if (!open(side(i, -hw - 0.6)) && !open(side(i + 1, -hw - 0.6))) quad(PP, PI, side(i, -hw + 0.37, 0.012), side(i + 1, -hw + 0.37, 0.012), side(i + 1, -hw + 0.25, 0.012), side(i, -hw + 0.25, 0.012));
      if (Math.floor(r.pts[i].s / 4) % 3 === 0) quad(PP, PI, side(i, 0.06, 0.012), side(i + 1, 0.06, 0.012), side(i + 1, -0.06, 0.012), side(i, -0.06, 0.012));
    }
  });
  // junctions: the paved area where roads meet (J.outline, js/sim/world/junctions.js: the arms' carriageways with
  // rounded inner corners, star-shaped from the centre), a fan level or tilted with the parent road (isl.discY)
  for (const J of isl.junctions) { const M = SURF[J.surface] || SURF.asphalt, { P, K, U, I } = M, o = P.length / 3, F = J.outline, seg = F.length / 2, y = (x, z) => isl.discY(J, x, z) + 0.042, k = J.surface === 'cobble' ? 1.15 : 1;
    P.push(J.x, y(J.x, J.z), J.z); K.push(k, k, k); U.push(J.x * M.s, J.z * M.s);
    for (let q = 0; q <= seg; q++) { const x = F[(q % seg) * 2], z = F[(q % seg) * 2 + 1]; P.push(x, y(x, z), z); K.push(k, k, k); U.push(x * M.s, z * M.s); }
    for (let q = 0; q < seg; q++) I.push(o, o + 1 + q, o + 2 + q); }
  const out = [];
  for (const [name, M] of Object.entries(SURF)) {
    if (!M.I.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(M.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(M.K, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(M.U, 2)); g.setIndex(M.I); g.computeVertexNormals();
    const tex = polyHaven(name === 'cobble' ? 'cobblestone_pavement' : 'asphalt_02');
    const m = new THREE.Mesh(g, applyLampLight(new THREE.MeshStandardMaterial({ ...tex, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))); m.receiveShadow = true; out.push(m);
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(PP, 3)); pg.setIndex(PI); pg.computeVertexNormals();
  const paint = new THREE.Mesh(pg, applyLampLight(new THREE.MeshStandardMaterial({ color: new THREE.Color(...COL.paint), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))); paint.receiveShadow = true;
  return [...out, paint];
}

// Near the camera (a 7 x 7 chunk square) every chunk shows its best available level of detail; beyond it, one merged
// mesh of every chunk's coarse grid draws the whole island in a single call and discards its pixels inside the square.
// Full-detail chunks keep their height grid (the same 2 m grid the physics uses), so the physics terrain can take
// it from heights(i, j) instead of computing it again on the main thread.
// The ground blends two Poly Haven materials by a per-vertex weight: dry earth and rock outside the towns, volcanic
// stone slabs (the basolato of the research report) in the dense cores.
const paveTex = polyHaven('volcanic_rock_tiles');
function groundSplat(sh) {
  sh.uniforms.tPave = { value: paveTex.map };
  sh.vertexShader = 'attribute float aPave; varying float vPave;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPave = aPave;');
  sh.fragmentShader = 'uniform sampler2D tPave; varying float vPave;\n' + sh.fragmentShader
    .replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 sampledDiffuseColor = mix(texture2D(map, vMapUv), texture2D(tPave, vMapUv * 2.0), vPave);
  diffuseColor *= sampledDiffuseColor;
#endif`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, vPave * 0.75));')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.7, vPave);');
}

export function createWorld(scene, isl) {
  const mat = new THREE.MeshStandardMaterial({ ...polyHaven('dry_ground_rocks'), vertexColors: true, roughness: 1, aoMapIntensity: 0.7 });
  mat.onBeforeCompile = groundSplat; applyLampLight(mat);
  const chunks = new Map(), x0 = -15, x1 = 14, z0 = -11, z1 = 10, NEAR = LODS[1].ring;
  const addMesh = (c, lod, a) => { const m = new THREE.Mesh(toGeometry(a), mat); m.receiveShadow = true; m.visible = false; scene.add(m); c.meshes[lod] = m; if (lod === 0) c.H = a.H; };
  const farParts = []; let farV = 0, farI = 0;
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
    const a = chunkArrays(isl, i, j, LODS[2].n); if (!a) continue;
    // none[lod]: that level came back all sea, so it is never asked for again (land.pending() can reach 0 near the sea)
    const c = { i, j, meshes: [null, null, null], shown: -1, pending: [false, false], none: [false, false] }; addMesh(c, 2, a); chunks.set(i + ',' + j, c);
    farParts.push(a); farV += a.P.length / 3; farI += a.I.length;
  }
  const FP = new Float32Array(farV * 3), FN = new Float32Array(farV * 3), FK = new Float32Array(farV * 3), FU = new Float32Array(farV * 2), FA = new Float32Array(farV), FI = new Uint32Array(farI);
  let vo = 0, io = 0;
  for (const a of farParts) { FP.set(a.P, vo * 3); FN.set(a.N, vo * 3); FK.set(a.K, vo * 3); FU.set(a.U, vo * 2); FA.set(a.A, vo); for (let k = 0; k < a.I.length; k++) FI[io + k] = a.I[k] + vo; vo += a.P.length / 3; io += a.I.length; }
  const farMat = mat.clone(), nearRect = { value: new THREE.Vector4(0, 0, 0, 0) };
  farMat.onBeforeCompile = (sh) => {
    groundSplat(sh);
    sh.uniforms.uNearRect = nearRect;
    sh.vertexShader = `varying vec2 vFarXZ;
${sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  vFarXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`)}`;
    sh.fragmentShader = `uniform vec4 uNearRect;
varying vec2 vFarXZ;
${sh.fragmentShader.replace('void main() {', `void main() {
  if (vFarXZ.x > uNearRect.x && vFarXZ.x < uNearRect.z && vFarXZ.y > uNearRect.y && vFarXZ.y < uNearRect.w) discard;`)}`;
  };
  applyLampLight(farMat);
  const farGeo = new THREE.BufferGeometry(); farGeo.setAttribute('position', new THREE.BufferAttribute(FP, 3)); farGeo.setAttribute('normal', new THREE.BufferAttribute(FN, 3)); farGeo.setAttribute('color', new THREE.BufferAttribute(FK, 3)); farGeo.setAttribute('uv', new THREE.BufferAttribute(FU, 2)); farGeo.setAttribute('aPave', new THREE.BufferAttribute(FA, 1)); farGeo.setIndex(new THREE.BufferAttribute(FI, 1)); farGeo.computeBoundingSphere();
  const farMesh = new THREE.Mesh(farGeo, farMat); farMesh.receiveShadow = true; scene.add(farMesh);
  for (const m of roadMeshes(isl)) { m.layers.set(2); scene.add(m); }   // road surfaces face up: the sea never reflects them
  // detailed chunks are built by a worker; results arrive a frame or two later and replace the coarser mesh
  let worker = null, inFlight = 0;
  try { worker = new Worker(new URL('./chunk_worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; }
  // results wait in `ready` until the next update
  let arrived = 0, dirty = true, lastCi = null, lastCj = null; const ready = [];
  if (worker) { worker.onmessage = (e) => { inFlight--; arrived++; ready.push(e.data); };
    worker.onerror = () => { worker = null; }; }
  const queue = []; let waiting = 0;
  const show = (c, lod) => { if (lod === c.shown) return; if (c.shown >= 0) c.meshes[c.shown].visible = false; if (lod >= 0) c.meshes[lod].visible = true; c.shown = lod; };
  return {
    chunkCount: chunks.size,
    // choose each near chunk's level of detail from its distance to the camera. `sync` builds everything wanted now
    // (used once at start-up so the first frame is complete); otherwise missing chunks are requested from the worker.
    update(cx, cz, sync = false) {
      // terrain chunks are small (about 200 KB), and the physics wants the full-detail heights at once: add them all
      while (ready.length) { const d = ready.shift(), c = chunks.get(d.ci + ',' + d.cj); if (c) { c.pending[d.lod] = false; if (d.empty) c.none[d.lod] = true; else if (!c.meshes[d.lod]) addMesh(c, d.lod, d); } dirty = true; }
      const ci = Math.floor(cx / CHUNK), cj = Math.floor(cz / CHUNK);
      if (!sync && !dirty && ci === lastCi && cj === lastCj) return;
      dirty = !!(ready.length || inFlight); lastCi = ci; lastCj = cj; queue.length = 0;
      nearRect.value.set((ci - NEAR) * CHUNK, (cj - NEAR) * CHUNK, (ci + NEAR + 1) * CHUNK, (cj + NEAR + 1) * CHUNK);
      for (const c of chunks.values()) {
        const d = Math.max(Math.abs(c.i - ci), Math.abs(c.j - cj));
        if (d > NEAR) { show(c, -1); continue; }
        let want = d <= LODS[0].ring ? 0 : 1; while (want < 2 && c.none[want]) want++;   // an all-sea level is never asked for again
        let use = want; while (!c.meshes[use]) use++;
        if (use !== want && !c.pending[want] && !c.none[want]) queue.push([d, c, want]);
        show(c, use);
      }
      queue.sort((a, b) => a[0] - b[0]);
      // built now or sent to the worker leave the queue; `waiting` counts the rest (pending() was queue.length + inFlight,
      // which kept counting built and sent chunks, so it never reached 0)
      waiting = 0;
      for (const [, c, want] of queue) {
        if (sync || !worker) { if (!sync && queue[0][1] !== c) { waiting++; continue; } const a = chunkArrays(isl, c.i, c.j, LODS[want].n); if (a) { addMesh(c, want, a); show(c, want); } else c.none[want] = true; }   // show it now: the loop above chose before it existed
        else { if (inFlight >= 3) { waiting++; continue; } c.pending[want] = true; inFlight++; worker.postMessage({ ci: c.i, cj: c.j, lod: want, n: LODS[want].n }); }
      }
      if (waiting && !worker) dirty = true;   // building on the main thread, one a frame: come back next frame
    },
    pending: () => waiting + inFlight,
    arrived: () => arrived,
    heights(i, j) { const c = chunks.get(i + ',' + j); return c ? c.H || null : null; },
  };
}
