// The town's buildings on screen. Every building is a box in one merged mesh: windows, doors and shutters are drawn
// by its shader from the building's storeys and bays and light up after dark. That mesh is one draw call for the
// whole island and casts every building's shadow. Around the camera, chunks swap their boxes for detailed facades
// (facades.js) built in a worker; a box hides itself in its vertex shader once its chunk's facades are showing.
//   const town = createTown(scene, buildings)
//   town.update(x, z)          choose the detailed chunks around (x, z) and request missing ones
//   town.setLights(night, lit) darkness 0..1 and the share of windows lit (js/sim/daily.js)
//   town.reflect(on)           true while the sea's mirrored pass renders (boxes everywhere)
import * as THREE from 'three';
import { CHUNK } from '../sim/world/town.js';
import { PAL, SHUTC, DOORC, FRAMEC, LITW, chunkFacades } from './facades.js';

// detailed facades for the chunks within DETAIL_R metres of the camera (one to five of the 128 m chunks); boxes beyond
const MAXDET = 16, RING = 1, DETAIL_R = 80;
const ROOF = [0.42, 0.36, 0.31];

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

const BOX_VERT_HEAD = `attribute vec4 aWin; attribute vec4 aWin2; attribute vec2 aChunk;
uniform vec2 uDet[${MAXDET}]; uniform int uDetN;
varying vec2 vWall; varying vec4 vWin; varying vec4 vWin2;
`;
const BOX_VERT_TAIL = `
  vWall = uv; vWin = aWin; vWin2 = aWin2;
  for (int i = 0; i < ${MAXDET}; i++) { if (i >= uDetN) break; if (abs(aChunk.x - uDet[i].x) < 0.5 && abs(aChunk.y - uDet[i].y) < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
`;
const BOX_FRAG_HEAD = `uniform vec3 uShut[7]; uniform vec3 uDoor[5]; uniform vec3 uLitCol[5]; uniform vec3 uFrame; uniform vec3 uGlass; uniform float uNight; uniform float uLit;
varying vec2 vWall; varying vec4 vWin; varying vec4 vWin2;
float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
`;
// after color_fragment: draw the openings of the bay and storey this pixel falls in
const BOX_FRAG_COLOR = `
  float wGlass = 0.0; vec3 wEmit = vec3(0.0);
  if (vWin.x > 0.0) {
    float bw = vWin.x, fl = vWall.y - vWin.y, gh = vWin.z;
    float fi = fl < gh ? 0.0 : 1.0 + floor((fl - gh) / 3.0);
    float fy = fl < gh ? fl : fl - gh - (fi - 1.0) * 3.0;
    float bay = floor(vWall.x / bw), cu = vWall.x - (bay + 0.5) * bw, ax = abs(cu);
    if (fl > 0.0 && fi < vWin2.x) {
      float h = h31(vec3(vWin.w * 311.0, fi + 7.0, bay + 3.0));
      bool door = fi < 0.5 && vWin2.z > 0.5 && h < 0.32;
      bool shop = fi < 0.5 && vWin2.w > 0.5 && !door && h < 0.75;
      float hw = door ? 0.52 : shop ? 1.1 : 0.5, y0 = door || shop ? 0.0 : (fi < 0.5 ? 1.15 : 0.95), wh = door ? 2.35 : shop ? 2.4 : (fi < 0.5 ? 1.35 : 1.5);
      float inW = step(ax, hw) * step(y0, fy) * step(fy, y0 + wh);
      float inF = step(ax, hw + 0.09) * step(y0 - 0.09, fy) * step(fy, y0 + wh + 0.09);
      float hs = fract(h * 13.7);
      bool closed = !door && !shop && hs >= 0.74 && hs < 0.94;
      float sh = (!door && !shop && hs < 0.74) ? step(hw + 0.02, ax) * step(ax, 2.0 * hw + 0.02) * step(y0, fy) * step(fy, y0 + wh) : 0.0;
      vec3 sc = uShut[int(vWin2.y + 0.5)], c = diffuseColor.rgb;
      c = mix(c, uFrame, inF * (1.0 - inW));
      c = mix(c, sc, sh);
      if (inW > 0.5) {
        if (door) c = uDoor[int(fract(h * 5.3) * 4.99)];
        else if (closed) c = sc;
        else { c = uGlass; wGlass = 1.0; wEmit = uLitCol[int(fract(h * 3.7) * 4.99)] * step(fract(h * 71.3), shop ? min(1.0, uLit * 1.6) : uLit) * uNight; }
      }
      // far away a pixel spans several openings: fade the pattern to its average
      float fw = max(fwidth(vWall.x), fwidth(vWall.y)), k = smoothstep(0.12, 0.4, fw);
      diffuseColor.rgb = mix(c, diffuseColor.rgb * 0.8, k); wGlass *= 1.0 - k; wEmit *= 1.0 - 0.6 * k;
    }
  }
`;

export function createTown(scene, buildings, { texBase = 'assets/materials/' } = {}) {
  // ---- one box per building ----
  const nb = buildings.length, NV = nb * 20, P = new Float32Array(NV * 3), N = new Float32Array(NV * 3), K = new Float32Array(NV * 3), U = new Float32Array(NV * 2);
  const A = new Float32Array(NV * 4), A2 = new Float32Array(NV * 4), CH = new Float32Array(NV * 2), I = new Uint32Array(nb * 30);
  let v = 0, ii = 0;
  const vert = (x, y, z, nx, ny, nz, col, u, uv, win, win2, ch) => { P.set([x, y, z], v * 3); N.set([nx, ny, nz], v * 3); K.set(col, v * 3); U.set([u, uv], v * 2); A.set(win, v * 4); A2.set(win2, v * 4); CH.set(ch, v * 2); return v++; };
  for (const b of buildings) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.w / 2, hd = b.d / 2, Wp = (u, w) => [b.x + u * c + w * s, b.z - u * s + w * c];
    const C4 = [Wp(-hw, -hd), Wp(hw, -hd), Wp(hw, hd), Wp(-hw, hd)], col = PAL[b.color % PAL.length], shed = b.kind === 'shed', seed = ((b.id * 2654435761) % 1000003) / 1000003;
    for (const [ia, ib, bit, front] of [[3, 2, 1, 1], [2, 1, 2, 0], [1, 0, 4, 0], [0, 3, 8, 0]]) {
      const [ax, az] = C4[ia], [bx, bz] = C4[ib], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      const bays = Math.max(1, Math.floor((L - 0.6) / (front ? 2.8 : 3.0))), bw = (b.open & bit) && !shed ? L / bays : 0, hgt = b.height - b.y0;
      const win = [bw, b.floor0 - b.y0, b.gh, seed], win2 = [b.floors, b.shutter % SHUTC.length, front, front && b.shops ? 1 : 0];
      const o = [vert(ax, b.y0, az, nx, 0, nz, col, 0, 0, win, win2, b.chunk), vert(bx, b.y0, bz, nx, 0, nz, col, L, 0, win, win2, b.chunk), vert(bx, b.height, bz, nx, 0, nz, col, L, hgt, win, win2, b.chunk), vert(ax, b.height, az, nx, 0, nz, col, 0, hgt, win, win2, b.chunk)];
      I.set([o[0], o[1], o[2], o[0], o[2], o[3]], ii); ii += 6;
    }
    const ry = shed ? b.height : b.height - 0.55, rc = ROOF.map((q) => q * (0.85 + 0.25 * seed)), r = [3, 2, 1, 0].map((k) => vert(C4[k][0], ry, C4[k][1], 0, 1, 0, rc, 0, 0, [0, 0, 0, 0], [0, 0, 0, 0], b.chunk));
    I.set([r[0], r[1], r[2], r[0], r[2], r[3]], ii); ii += 6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(K, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('aWin', new THREE.BufferAttribute(A, 4)); g.setAttribute('aWin2', new THREE.BufferAttribute(A2, 4)); g.setAttribute('aChunk', new THREE.BufferAttribute(CH, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
  const night = { value: 0 }, lit = { value: 0 }, det = { value: Array.from({ length: MAXDET }, () => new THREE.Vector2()) }, detN = { value: 0 };
  const boxMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, shadowSide: THREE.BackSide });
  boxMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uDet: det, uDetN: detN, uNight: night, uLit: lit, uShut: { value: SHUTC.map((q) => new THREE.Vector3(...q)) }, uDoor: { value: DOORC.map((q) => new THREE.Vector3(...q)) }, uLitCol: { value: LITW.map((q) => new THREE.Vector3(...q)) }, uFrame: { value: new THREE.Vector3(...FRAMEC) }, uGlass: { value: new THREE.Vector3(0.012, 0.018, 0.024) } });
    sh.vertexShader = BOX_VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + BOX_VERT_TAIL);
    sh.fragmentShader = BOX_FRAG_HEAD + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>' + BOX_FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.06, wGlass);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = mix(metalnessFactor, 0.0, wGlass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += wEmit;');
  };
  const boxes = new THREE.Mesh(g, boxMat); boxes.castShadow = true; boxes.receiveShadow = true; boxes.frustumCulled = false; scene.add(boxes);

  // ---- detailed facades: materials shared by every chunk ----
  const loader = new THREE.TextureLoader();
  const ph = (id) => { const ld = (sfx, srgb) => { const t = loader.load(texBase + id + '_' + sfx + '.webp'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }; const arm = ld('arm'); return { map: ld('diff', true), normalMap: ld('nor'), roughnessMap: arm, aoMap: arm }; };
  const wallMat = new THREE.MeshStandardMaterial({ ...ph('white_stucco'), vertexColors: true, roughness: 1, aoMapIntensity: 0.8, normalScale: new THREE.Vector2(1.4, 1.4) });
  const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const shutTex = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#ebebeb'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) { c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, y, w, 2.5); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(0, y + 2.5, w, 1.5); } });
  const shutMat = new THREE.MeshStandardMaterial({ map: shutTex, vertexColors: true, roughness: 0.7 });
  const railTex = canvasTex(32, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#1b2226'; c.fillRect(0, 0, w, 9); c.fillRect(12, 0, 7, h); c.fillRect(0, h - 8, w, 8); });
  const railMat = new THREE.MeshStandardMaterial({ map: railTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0b1014, roughness: 0.04, metalness: 0, vertexColors: true, envMapIntensity: 1.4 });
  glassMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNight: night, uLit: lit });
    sh.vertexShader = 'attribute float aRank; varying float vRank;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRank = aRank;');
    sh.fragmentShader = 'uniform float uNight; uniform float uLit; varying float vRank;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = diffuse;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * step(vRank, uLit) * uNight;');
  };
  const MATS = { wall: wallMat, trim: trimMat, shut: shutMat, glass: glassMat, rail: railMat };
  // one tiny mesh per facade material, far under the island, so renderer.compileAsync builds their programs while
  // loading (otherwise they compile when the first detailed chunk appears, a stall of a second or more on Iris Xe)
  const warm = Object.values(MATS).map((mat) => { const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute([0, -500, 0, 0.1, -500, 0, 0, -500, 0.1], 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); gg.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3)); gg.setAttribute('aRank', new THREE.Float32BufferAttribute([0, 0, 0], 1));
    const m = new THREE.Mesh(gg, mat); m.receiveShadow = true; m.frustumCulled = false; m.layers.set(2); scene.add(m); return m; });

  // ---- detailed chunks ----
  const byChunk = new Map(), key = (i, j) => i + ',' + j;
  for (const b of buildings) { const k = key(b.chunk[0], b.chunk[1]); if (!byChunk.has(k)) byChunk.set(k, []); byChunk.get(k).push(b); }
  const chunks = new Map();   // key -> { i, j, meshes|null, pending, used }
  const addChunk = (c, parts) => {
    c.meshes = [];
    for (const [name, a] of Object.entries(parts)) {
      if (!a || !a.P) continue;
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(a.P, 3)); gg.setAttribute('normal', new THREE.BufferAttribute(a.N, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(a.U, 2)); gg.setAttribute('color', new THREE.BufferAttribute(a.K, 3));
      if (a.R) gg.setAttribute('aRank', new THREE.BufferAttribute(a.R, 1));
      gg.setIndex(new THREE.BufferAttribute(a.I, 1)); gg.computeBoundingSphere();
      const m = new THREE.Mesh(gg, MATS[name]); m.receiveShadow = true; m.castShadow = false; m.layers.set(2); m.visible = false; m.matrixAutoUpdate = false; scene.add(m); c.meshes.push(m);
    }
    c.verts = c.meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
  };
  let worker = null, inFlight = 0, arrivedN = 0, lastKey = null, dirty = true; const buildMs = [], ready = [];
  try { worker = new Worker(new URL('./town_worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; }
  if (worker) {
    worker.onmessage = (e) => { inFlight--; arrivedN++; buildMs.push(Math.round(e.data.ms)); if (buildMs.length > 16) buildMs.shift(); ready.push(e.data); };
    worker.onerror = (e) => { console.warn('town worker failed, building facades on the main thread', e.message); worker = null; inFlight = 0; for (const c of chunks.values()) c.pending = false; };
  }
  let reflecting = false, shownKeys = [];
  const applyDet = () => {
    const n = reflecting ? 0 : Math.min(MAXDET, shownKeys.length);
    for (let k = 0; k < n; k++) det.value[k].set(...shownKeys[k]);
    detN.value = n;
  };
  let frameNo = 0;
  return {
    boxes, count: nb,
    update(x, z) {
      frameNo++;
      // one arrived chunk per frame (spreads the uploads); otherwise nothing to do until the camera changes chunk
      if (ready.length) { const d = ready.shift(), c = chunks.get(key(d.ci, d.cj)); if (c && !c.meshes) { c.pending = false; addChunk(c, d.parts); } dirty = true; }
      const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), here = key(Math.floor(x / 16), Math.floor(z / 16));
      if (!dirty && here === lastKey) return;
      lastKey = here; dirty = !!(ready.length || inFlight || !worker);
      const want = [];
      for (let di = -RING; di <= RING; di++) for (let dj = -RING; dj <= RING; dj++) {
        const i = ci + di, j = cj + dj, k = key(i, j); if (!byChunk.has(k)) continue;
        const dx = Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), dz = Math.max(j * CHUNK - z, 0, z - (j + 1) * CHUNK), d = Math.hypot(dx, dz);
        if (d < DETAIL_R) want.push([i, j, d]);
      }
      want.sort((a, b) => a[2] - b[2]);
      shownKeys = []; const wantSet = new Set();
      for (const [i, j] of want) {
        const k = key(i, j); wantSet.add(k); let c = chunks.get(k);
        if (!c) { c = { i, j, meshes: null, pending: false, used: 0 }; chunks.set(k, c); }
        c.used = frameNo;
        if (c.meshes) { for (const m of c.meshes) m.visible = true; shownKeys.push([i, j]); continue; }
        if (c.pending) continue;
        if (worker) { if (inFlight < 2) { c.pending = true; inFlight++; worker.postMessage({ ci: i, cj: j }); } }
        else if (!this._builtThisFrame) { addChunk(c, chunkFacades(byChunk.get(k))); this._builtThisFrame = true; for (const m of c.meshes) m.visible = true; shownKeys.push([i, j]); }
      }
      this._builtThisFrame = false;
      for (const [k, c] of chunks) {
        if (wantSet.has(k) || !c.meshes) continue;
        for (const m of c.meshes) m.visible = false;
        if (frameNo - c.used > 600) { for (const m of c.meshes) { scene.remove(m); m.geometry.dispose(); } chunks.delete(k); }   // forget chunks left behind for ~10 s
      }
      applyDet();
    },
    arrived: () => arrivedN,
    setLights(darkness, share) { night.value = darkness; lit.value = share; },
    reflect(on) { reflecting = on; applyDet(); },
    warmed() { for (const m of warm) { scene.remove(m); m.geometry.dispose(); } warm.length = 0; },
    stats() { let shown = 0, verts = 0; for (const c of chunks.values()) if (c.meshes && c.meshes[0] && c.meshes[0].visible) { shown++; verts += c.verts; } return { detailedChunks: shown, detailedVerts: verts, pending: inFlight, facadeBuildMs: buildMs.slice(-8) }; },
  };
}
