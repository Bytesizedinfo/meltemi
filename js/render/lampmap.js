// The lamp map: street-lamp and shopfront light on every lit surface, without adding a single light. A small
// world-space grid round the camera (256 x 256 cells of 1 m) holds, per cell, up to four of the light sources that
// reach it (the strongest, each with which quarters of the cell see it past the buildings); a table holds every source on
// the island (position, intensity, kind, facing). One shared shader term, added to a material with
// applyLampLight(material), looks up its cell and adds each source as a direct light (diffuse, plus one combined highlight on glossy surfaces):
// inverse square with the lantern's mounting height and intensity by angle (js/sim/world/lighting.js), Lambert on the
// surface normal, so walls near a lamp glow warm, as do the pavement, people, cars and props; plus the glow of the
// paving each lantern lights (its flux times the paving's reflectance, from the ground up), which is all the upper
// floors get, as the lanterns send nothing above the horizontal. Shop, restaurant and bar openings are sources too: lit
// while open (their hours), dark when closed. By day the term is skipped (one uniform test) and the map stands still.
// The grid is a ring buffer of 32 x 32-cell tiles: a module worker (lampmap_worker.js) builds a tile once (which sources
// reach each cell, 2D visibility against the building footprints), the main thread keeps built tiles and copies at
// most a few into the texture a frame as the window follows the camera (no hitch); a tile not built yet is blank.
// The same hook adds the weather's wet surfaces (LAMP_U.uWet, set by js/game/systems/weather.js): porous surfaces darken,
// everything turns glossier (so the sky and the lamps reflect in it), up-facing surfaces most (walls only streak), and as
// the film deepens puddles gather in a world-space pattern on flat ground (after Lagarde, "Water drop 2b: dynamic rain and
// its effects", 2013). Dry (uWet 0) it is one uniform test a pixel.
// ?nolampmap turns the lamp map off (applyLampLight adds only the wet term; js/render/lamps.js keeps its three point lights).
//   applyLampLight(material)   -> material (after its own onBeforeCompile and customProgramCacheKey are set)
//   LAMP_U                     the shared uniforms (uWet: wet 0..1, puddles 0..1);  LAMPMAP_ON  false under ?nolampmap;  LAMP_GLSL  the lantern shape
//   const map = createLampMap(renderer, sources, footprints)   sources: js/sim/world/lighting.js; footprints [x, z, yaw, w, d]...
//   map.update(camera, level, open)   level: street lamps' output 0..1, open: [shop, restaurant, bar] shares lit
//   map.cell(x, z), map.source(i), map.stats(), map.ready   debug and tools
import * as THREE from 'three';
import { pv } from '../sim/params.js';
import { SHAPE_MAX, NEAR2, FLUX_K } from '../sim/world/lighting.js';

export const LAMPMAP_ON = !(typeof location !== 'undefined' && /[?&]nolampmap(&|=|$)/.test(location.search || ''));
const N = 256, CS = 1, TS = 32, NT = N / TS, SW = 128, BIAS = 48, CACHE = 700, UPLOADS = 6, INFLIGHT = 3;
const f6 = (v) => v.toFixed(6);

const blank = (w, h) => { const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
export const LAMP_U = {
  tLampIdx: { value: blank(1, 1) }, tLampSrc: { value: blank(2, 1) },
  uLampWin: { value: new THREE.Vector4(0, 0, N, CS) },   // first cell of the window (global cell indices), cells per side, cell size
  uLampLv: { value: new THREE.Vector4(0, 0, 0, 0) },     // street lamps' output; shares of shops, restaurants, bars lit
  uLampCol: { value: new THREE.Vector3() }, uShopCol: { value: new THREE.Vector3() },   // colour x scene units per lux
  uWet: { value: new THREE.Vector2(0, 0) },             // the weather: surfaces wet 0..1, puddles 0..1
};

// the lantern's intensity by angle, as GLSL (lanternShape in js/sim/world/lighting.js, from the same registry values)
const c0 = Math.cos(92 * Math.PI / 180), c1 = Math.cos(pv('lantern_cut') * Math.PI / 180);
export const LAMP_GLSL = `float lampShape(float c) { float t = clamp((c - ${f6(c0)}) / ${f6(c1 - c0)}, 0.0, 1.0); return (1.0 + ${f6(pv('lantern_side'))} * (1.0 - c)) * t * t * (3.0 - 2.0 * t); }\n`;
// the street lamps' light at a point, no surface (for what floats in the air: the rain's streaks), as GLSL with the uniforms
export const LAMP_POINT_GLSL = `uniform highp sampler2D tLampIdx; uniform highp sampler2D tLampSrc; uniform vec4 uLampWin; uniform vec4 uLampLv; uniform vec3 uLampCol;
${LAMP_GLSL}
vec3 lampPoint(vec3 w) {
  if (uLampLv.x <= 0.0) return vec3(0.0);
  vec2 c = floor(w.xz / uLampWin.w) - uLampWin.xy;
  if (c.x < 0.0 || c.y < 0.0 || c.x >= uLampWin.z || c.y >= uLampWin.z) return vec3(0.0);
  vec4 e = texelFetch(tLampIdx, ivec2(mod(c + uLampWin.xy, uLampWin.z)), 0); vec3 s = vec3(0.0);
  ${['x', 'y', 'z', 'w'].map((k) => `if (e.${k} > 0.5) { int id = int(e.${k}) - 1; ivec2 t = ivec2((id % ${SW}) * 2, id / ${SW}); vec4 A = texelFetch(tLampSrc, t, 0), B = texelFetch(tLampSrc, t + ivec2(1, 0), 0);
    if (B.x < 1.5) { vec3 d = A.xyz - w; float d2 = dot(d, d) + ${f6(NEAR2)}; s += uLampCol * (A.w * lampShape(d.y * inversesqrt(d2)) * uLampLv.x / d2); } }`).join('\n  ')}
  return s;
}
`;
const PARS = `uniform highp sampler2D tLampIdx; uniform highp sampler2D tLampSrc; uniform vec4 uLampWin; uniform vec4 uLampLv; uniform vec3 uLampCol; uniform vec3 uShopCol;
${LAMP_GLSL}`;
// after lights_fragment_begin (geometry in view space). Every source adds diffuse irradiance (Lambert on the normal),
// and so does every lantern's paving glow. A glossy surface (cars, glass, boats, polished paving) also gets one
// specular highlight from the sources' combined light (their irradiance-weighted mean direction): one GGX evaluation
// a pixel, and continuous from cell to cell, so no seam appears where a cell's list of sources changes. The four slots
// are written out (no dynamic indexing: ANGLE turns a vector indexed in a loop into scratch memory, slow on Intel).
const SLOT = (c) => `
    if (lmE.${c} > 0.5) {
      float lmV = lmE.${c}; int lmId = int(lmV) - 1; ivec2 lmT = ivec2((lmId % ${SW}) * 2, lmId / ${SW});
      vec4 lmA = texelFetch(tLampSrc, lmT, 0), lmB = texelFetch(tLampSrc, lmT + ivec2(1, 0), 0);
      vec3 lmD = lmA.xyz - lmW; float lmD2 = dot(lmD, lmD), lmR2 = lmD2 + ${f6(NEAR2)}; vec3 lmL = lmD * inversesqrt(max(lmD2, 1e-6));
      float lmI, lmR; vec3 lmK;
      if (lmB.x < 1.5) { lmI = lmA.w * lampShape(lmL.y) * uLampLv.x; lmR = ${f6(SHAPE_MAX)}; lmK = uLampCol; }
      else { lmI = lmA.w * max(-dot(lmL.xz, lmB.zw), 0.0) * step(lmB.y, lmB.x < 2.5 ? uLampLv.y : (lmB.x < 3.5 ? uLampLv.z : uLampLv.w)); lmR = 1.0; lmK = uShopCol; }
      float lmQ = lmR2 * ${f6(pv('lamp_e_cut'))} / (lmA.w * lmR), lmF = clamp(1.0 - lmQ * lmQ, 0.0, 1.0), lmM = floor(fract(lmV) * 16.0 + 0.5);
      // the quarter points that see the source, interpolated across the cell (lmQ2: where the pixel is in its cell)
      float lmS = mix(mix(mod(lmM, 2.0), mod(floor(lmM * 0.5), 2.0), lmQ2.x), mix(mod(floor(lmM * 0.25), 2.0), floor(lmM * 0.125), lmQ2.x), lmQ2.y) * lmF * lmF;
      vec3 lmCol = lmK * (lmI * lmS / lmR2);
      lmIrr += lmCol * max(dot(lmN, lmL), 0.0); lmSpD += lmL * (lmCol.r + lmCol.g + lmCol.b); lmSpC += lmCol;
      // wet level ground: the source's reflection drawn out into a streak toward the viewer (the half vector's tilt
      // from the normal: narrow across the view, long along it)
      if (wtSp > 0.0) { vec3 lmH = normalize(lmL + lmVw); float lmHa = dot(lmH, lmTa), lmHs = dot(lmH, lmTs); lmWs += lmCol * exp(-lmHs * lmHs * 900.0 - lmHa * lmHa * 45.0); }
      if (lmB.x < 1.5) {   // the paving's glow: the lantern's flux sent back up from the ground under it (lmB.z: its height)
        vec3 lmG = vec3(lmA.x, lmA.y - lmB.z + 0.3, lmA.z) - lmW; float lmG2 = dot(lmG, lmG); vec3 lmGl = lmG * inversesqrt(max(lmG2, 1e-6));
        lmIrr += uLampCol * (lmA.w * ${f6(pv('ground_rho') * FLUX_K / Math.PI)} * uLampLv.x * max(-lmGl.y, 0.0) * lmS / (lmG2 + lmB.z * lmB.z)) * max(dot(lmN, lmGl), 0.0);
      }
    }`;
const MAIN = `
if (uLampLv.x + uLampLv.y + uLampLv.z + uLampLv.w > 0.0) {
  vec3 lmW = ((vec4(geometryPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
  vec2 lmC = floor(lmW.xz / uLampWin.w) - uLampWin.xy;
  if (lmC.x >= 0.0 && lmC.y >= 0.0 && lmC.x < uLampWin.z && lmC.y < uLampWin.z) {
    vec4 lmE = texelFetch(tLampIdx, ivec2(mod(lmC + uLampWin.xy, uLampWin.z)), 0);
    vec3 lmN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz), lmIrr = vec3(0.0), lmSpD = vec3(0.0), lmSpC = vec3(0.0);
    vec2 lmQ2 = clamp((fract(lmW.xz / uLampWin.w) - 0.25) * 2.0, 0.0, 1.0);
    vec3 lmVw = vec3(0.0, 1.0, 0.0), lmTa = vec3(1.0, 0.0, 0.0), lmTs = vec3(0.0, 0.0, 1.0), lmWs = vec3(0.0);
    if (wtSp > 0.0) {   // wet ground only (dry, this costs nothing): the view and its direction along the surface for the streaks
      lmVw = normalize(cameraPosition - lmW); lmTa = lmVw - lmN * dot(lmVw, lmN); lmTa *= inversesqrt(max(dot(lmTa, lmTa), 1e-6)); lmTs = cross(lmN, lmTa);
    }
    ${SLOT('x')}${SLOT('y')}${SLOT('z')}${SLOT('w')}
    #ifdef STANDARD
      if (wtSp > 0.0) reflectedLight.directSpecular += lmWs * wtSp * (0.08 + 0.9 * pow(1.0 - saturate(dot(lmN, lmVw)), 5.0));
      reflectedLight.directDiffuse += lmIrr * BRDF_Lambert(material.diffuseContribution);
      if ((material.roughness < 0.6 || material.metalness > 0.3) && dot(lmSpD, lmSpD) > 1e-8) {   // only glossy surfaces show a lamp's highlight
        vec3 lmSL = normalize((viewMatrix * vec4(lmSpD, 0.0)).xyz);
        reflectedLight.directSpecular += lmSpC * saturate(dot(geometryNormal, lmSL)) * BRDF_GGX(lmSL, geometryViewDir, geometryNormal, material) * material.multiScatteringCompensation;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect += lmSpC * saturate(dot(geometryClearcoatNormal, lmSL)) * BRDF_GGX_Clearcoat(lmSL, geometryViewDir, geometryClearcoatNormal, material);
        #endif
      }
    #else
      reflectedLight.directDiffuse += lmIrr * BRDF_Lambert(material.diffuseColor);
    #endif
  }
}
`;
// wet surfaces, before the lighting reads the albedo and roughness (after the normal maps: "normal" is the shading normal
// in view space). Porosity from roughness and metalness: plaster, stone and tarmac darken; car paint and glass only
// get the film. The AO map (where a material has one) marks the joints and hollows, which fill first.
const WET_PARS = `uniform vec2 uWet;
float wetHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float wetNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x), mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
const WET = `
float wtSp = 0.0;   // how wet and level the surface is: the lamps' reflections streak on it (MAIN)
if (uWet.x > 0.0) {
  vec3 wtN = (vec4(normal, 0.0) * viewMatrix).xyz;   // the normal in world space
  float wtUp = smoothstep(0.35, 0.9, wtN.y), wtK = uWet.x * (0.3 + 0.7 * wtUp);
  #ifdef STANDARD
    float wtPor = smoothstep(0.2, 0.55, roughnessFactor) * (1.0 - smoothstep(0.1, 0.3, metalnessFactor)), wtPd = 0.0, wtCav = 0.3;   // stone, plaster, tarmac; not paint or metal
    #ifdef USE_AOMAP
      wtCav = clamp((1.0 - texture2D(aoMap, vAoMapUv).r) * 2.5, 0.0, 1.0);   // the joints between setts and slabs hold the water first
    #endif
    if (uWet.y > 0.0 && wtN.y > 0.97 && vViewPosition.z < 70.0) {   // puddles stand only on near-level ground (and are drawn near the camera)
      vec3 wtW = ((vec4(-vViewPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
      float n = wetNoise(wtW.xz * 0.45) * 0.85 + wetNoise(wtW.xz * 1.7 + 7.0) * 0.15;
      wtPd = smoothstep(0.86 - 0.12 * uWet.y, 0.9 - 0.12 * uWet.y, n) * smoothstep(0.97, 0.995, wtN.y) * (1.0 - smoothstep(30.0, 70.0, length(vViewPosition)));   // a few per cent of level ground, near the camera
      normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, wtPd));   // standing water is flat
    }
    // water in the pores darkens a porous surface (here to half its albedo, a third in the joints; a look choice after
    // Lagarde), the film makes it glossy; the texture's own roughness pattern is kept (scaled), the joints glossiest, so setts
    // and slabs still read
    diffuseColor.rgb *= (1.0 - (0.5 + 0.2 * wtCav) * wtK * wtPor) * (1.0 - 0.55 * wtPd);
    roughnessFactor = mix(mix(roughnessFactor, min(roughnessFactor, mix(0.55, roughnessFactor * mix(0.42, 0.26, wtCav), wtUp)), wtK), 0.06, wtPd);
    wtSp = uWet.x * wtUp * (1.0 + wtPd);
  #else
    diffuseColor.rgb *= 1.0 - 0.35 * wtK;
  #endif
}
`;
function lampShader(sh, lamp) {
  sh.uniforms.uWet = LAMP_U.uWet;
  if (lamp) for (const k in LAMP_U) sh.uniforms[k] = LAMP_U[k];
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', WET_PARS + (lamp ? PARS : '') + 'void main() {').replace('#include <emissivemap_fragment>', WET + '#include <emissivemap_fragment>');
  if (lamp) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', MAIN + '#include <lights_fragment_maps>');
}
const hooked = new WeakSet();
// Adds the lamp term and the wet term (only the wet term under ?nolampmap) to a lit material (MeshStandardMaterial or
// MeshPhysicalMaterial): wraps its onBeforeCompile and extends its program cache key, so call it after setting those.
// Returns the material.
export function applyLampLight(m) {
  if (!m || hooked.has(m) || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return m;
  hooked.add(m);
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey, own = prevKey !== THREE.Material.prototype.customProgramCacheKey, lamp = LAMPMAP_ON;
  m.onBeforeCompile = function (sh, r) { prev.call(this, sh, r); lampShader(sh, lamp); };
  m.customProgramCacheKey = function () { return (own ? prevKey.call(this) : prev.toString()) + (lamp ? '|lampmap' : '|wet'); };
  return m;
}
export const isLampHooked = (m) => hooked.has(m);

// sources: [{ x, y, z, I, kind, frac, nx, nz, h }] (js/sim/world/lighting.js; a lantern's h is stored where an opening has nx); footprints: Float32Array [x, z, yaw, w, d] per building
export function createLampMap(renderer, sources, footprints) {
  const nS = sources.length, SH = Math.max(1, Math.ceil(nS / SW)), tab = new Float32Array(SW * 2 * SH * 4);
  const row = (s) => [s.x, s.y, s.z, s.I, s.kind, s.frac, s.kind < 2 ? s.h || 0 : s.nx, s.nz];
  sources.forEach((s, i) => tab.set(row(s), (Math.floor(i / SW) * SW * 2 + (i % SW) * 2) * 4));
  const srcTex = new THREE.DataTexture(tab, SW * 2, SH, THREE.RGBAFormat, THREE.FloatType); srcTex.minFilter = srcTex.magFilter = THREE.NearestFilter; srcTex.generateMipmaps = false; srcTex.needsUpdate = true;
  const idxTex = blank(N, N);
  LAMP_U.tLampIdx.value = idxTex; LAMP_U.tLampSrc.value = srcTex;
  // the tile staging texture: never drawn, so copyTextureToTexture uploads its array with one texSubImage2D
  const stage = new THREE.DataTexture(null, TS, TS, THREE.RGBAFormat, THREE.FloatType), ZERO = new Float32Array(TS * TS * 4), at = new THREE.Vector2();
  const upload = (slot, data) => { stage.image.data = data; at.set((slot % NT) * TS, Math.floor(slot / NT) * TS); renderer.copyTextureToTexture(stage, idxTex, null, at); };

  const flat = new Float32Array(nS * 8); sources.forEach((s, i) => flat.set(row(s), i * 8));
  let worker = null, failed = false;
  try { worker = new Worker(new URL('./lampmap_worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; failed = true; }
  const cache = new Map(), inflight = new Set(), EMPTY = 'empty'; let built = 0; const buildMs = [];   // a tile with no light at all is EMPTY (its slot stays blank)
  if (worker) {
    worker.onmessage = (e) => { const { key, data, ms } = e.data; inflight.delete(key); cache.set(key, data || EMPTY); built++; buildMs.push(Math.round(ms)); if (buildMs.length > 16) buildMs.shift(); if (cache.size > CACHE) cache.delete(cache.keys().next().value); };
    worker.onerror = (e) => { console.warn('lamp map worker failed', e.message); worker = null; failed = true; };
    worker.postMessage({ init: { src: flat, foot: footprints, N, CS, TS } }, [flat.buffer]);
  }
  // the ring buffer: slot (a, b) holds the tile whose global tile indices are congruent to (a, b) modulo NT
  const slotKey = new Array(NT * NT).fill(null), want = [];
  let wti = null, wtj = null, cx = 0, cz = 0, cti = 0, ctj = 0;
  const byDist = (p, q) => Math.hypot(p[0] - cti, p[1] - ctj) - Math.hypot(q[0] - cti, q[1] - ctj);
  const slotOf = (ti, tj) => (((tj % NT) + NT) % NT) * NT + (((ti % NT) + NT) % NT);
  return {
    sources: nS,
    update(camera, level, open) {
      LAMP_U.uLampLv.value.set(level, open[0], open[1], open[2]);
      if (level + open[0] + open[1] + open[2] <= 0) return;   // by day the term is off: the window need not follow
      // the window: 256 m square round a point a little ahead of the camera, in whole tiles
      const e = camera.matrixWorld.elements, fx = -e[8], fz = -e[10], fl = Math.hypot(fx, fz) || 1;
      cx = camera.position.x + (fx / fl) * BIAS; cz = camera.position.z + (fz / fl) * BIAS;
      const ti0 = Math.floor(cx / (TS * CS)) - NT / 2, tj0 = Math.floor(cz / (TS * CS)) - NT / 2;
      if (ti0 !== wti || tj0 !== wtj) {
        wti = ti0; wtj = tj0; want.length = 0;
        for (let a = 0; a < NT; a++) for (let b = 0; b < NT; b++) {
          const ti = wti + a, tj = wtj + b, key = ti + ',' + tj, s = slotOf(ti, tj);
          if (slotKey[s] === key) continue;
          if (slotKey[s] !== null) { upload(s, ZERO); slotKey[s] = null; }   // stale tile: blank it before the window moves over it
          want.push([ti, tj, key, s]);
        }
        LAMP_U.uLampWin.value.set(wti * TS, wtj * TS, N, CS);
      }
      if (!want.length) return;
      // nearest tiles first: copy the built ones (a few a frame), ask the worker for the rest
      cti = cx / (TS * CS) - 0.5; ctj = cz / (TS * CS) - 0.5;
      want.sort(byDist);
      let up = 0;
      for (let k = 0; k < want.length; k++) {
        const [ti, tj, key, s] = want[k], data = cache.get(key);
        if (data) {
          if (data !== EMPTY) { if (up >= UPLOADS) continue; upload(s, data); up++; }
          slotKey[s] = key; cache.delete(key); cache.set(key, data); want.splice(k--, 1); continue;
        }
        if (worker && !inflight.has(key) && inflight.size < INFLIGHT) { inflight.add(key); worker.postMessage({ ti, tj, key }); }
      }
    },
    stats() { let resident = 0; for (const k of slotKey) if (k) resident++; return { lampTiles: resident, lampTilesWanted: want.length, lampBuilt: built, lampBuildMs: buildMs.slice(-6), lampFailed: failed }; },
    // for the night shots and tests: true once every tile of the window is in the texture
    get ready() { return wti !== null && want.length === 0; },
    source: (i) => sources[i],
    // debug: the entries of the cell at (x, z) as [source index, quarter mask], from the built tiles
    cell(x, z) {
      const ci = Math.floor(x / CS), cj = Math.floor(z / CS), ti = Math.floor(ci / TS), tj = Math.floor(cj / TS), d = cache.get(ti + ',' + tj);
      if (!d || d === EMPTY) return d === EMPTY ? [] : null;
      const o = ((cj - tj * TS) * TS + (ci - ti * TS)) * 4, out = [];
      for (let k = 0; k < 4; k++) { const e = d[o + k]; if (e > 0) out.push([Math.floor(e) - 1, Math.round((e % 1) * 16)]); }
      return out;
    },
  };
}
