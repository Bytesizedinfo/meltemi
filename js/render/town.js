// The town's buildings on screen. Every building is a box in one merged set of buffers: its shader draws each wall as a flat
// picture of the detailed facade (facades.js layoutBuilding: the same openings in the same places, shutters as they
// stand, doors, shop arches and awnings, balcony slabs and rails, the cornice, the plaster's tone) from vertex
// attributes, and lights the same windows after dark. The boxes are drawn block by block (BLOCK, 23 meshes for the
// island, each culled by the pass's frustum) and cast every building's shadow; stair heads and tanks stand on its roofs. Around the camera, chunks swap their boxes for detailed
// facades built in a worker; box and facade trade places over about half a second by a screen-door dither
// (complementary patterns: each pixel shows one or the other), and a box hides itself in its vertex shader once its
// chunk's facades are fully showing.
//   const town = createTown(scene, buildings)
//   town.update(x, z)          choose the detailed chunks around (x, z), request missing ones, run the cross-fades
//   town.setLights(night, lit) darkness 0..1 and the share of windows lit (js/sim/daily.js)
//   town.setShops(open)        shares of shops, restaurants and bars open (js/sim/world/lighting.js openShare): their
//                              ground-floor openings glow while open, as bright as a lit interior (EN 12464-1)
// Every material carries the lamp map's term (js/render/lampmap.js): lamps and lit shopfronts light the walls.
//   town.reflect(on)           true while the sea's mirrored pass renders (boxes everywhere)
//   town.setDetail(m)          the radius of detailed facades (DETAIL_R until the settings change it)
//   town.fadeTime(s)           the cross-fade's length (debug; ?nofade swaps at once)
import * as THREE from 'three';
import { CHUNK } from '../sim/world/town.js';
import { SHUTC, DOORC, FRAMEC, STONEC, DARK, ROOFC, AWN, CANVAS, TANK, GARAGE, LITW, OPEN, AJAR, BAND_K, ENC_BAYS, chunkFacades, layoutBuilding, encodeWall } from './facades.js';
import { applyLampLight } from './lampmap.js';
import { kelvin } from './lamps.js';
import { pv } from '../sim/params.js';
import '../sim/world/lighting.js';

// detailed facades for the chunks within DETAIL_R metres of the camera (one to five of the 128 m chunks); boxes beyond
const MAXDET = 16, RING = 1, DETAIL_R = 80, FADE_S = 0.5;
// The boxes are drawn as one mesh per BLOCK m square (all on the same vertex buffers), so the view's and the shadow's
// frustums leave far blocks out: on the Iris Xe the frame's GPU time follows the triangles drawn, and one mesh for the
// whole island put all 80 thousand through every pass (main, shadow, the sea's mirror).
const BLOCK = 512;
const flag = (name) => typeof location !== 'undefined' && new RegExp('[?&]' + name + '(&|=|$)').test(location.search || '');
const NOFADE = flag('nofade');   // ?nofade: swap boxes and facades at once (A/B)

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

// What the detailed materials add to their vertex colours, as means the box multiplies in (no texture fetch):
// the stucco's albedo (linear mean of assets/materials/white_stucco_diff.webp, 1024 px, measured), its roughness and
// ambient occlusion (means of the arm map's g and r: 0.884, 0.982; the facade's aoMapIntensity 0.8), and the shutters'
// louvre texture (below), whose rows as the canvas draws them average to about 0.64 in linear light.
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const PLASTER_MEAN = [0.680, 0.652, 0.629], PLASTER_ROUGH = 0.884, PLASTER_AO = 1 + 0.8 * (0.982 - 1);
const SHUT_MEAN = [117.5, 117.5, 195.9, 245, 235, 235, 235, 235].reduce((a, v) => a + s2l(v / 255), 0) / 8;   // two rows under the dark slat, one half dark and half light, one light, four plain
const RAIL_COVER = 17 / 128 + (7 / 32) * (1 - 17 / 128);   // the rail texture: top and bottom bars, one upright in four tiles' width
const GLASS = new THREE.Color(0x0b1014);   // the detailed glass's colour (linear)
const v3 = (c, k = 1) => `vec3(${(c[0] * k).toFixed(5)}, ${(c[1] * k).toFixed(5)}, ${(c[2] * k).toFixed(5)})`;
const f = (x) => x.toFixed(5);
const DITHER = 'float townDither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }\n';

// flags per box face (aWin2.w): 1 plaster (stucco tone and AO), 2 the wall's colour bands, 4 openings in bays and
// storeys, 8 a shed's door and window, 16 the cornice, 32 trim (roof terrace, tank)
const F_PL = 1, F_BAND = 2, F_GRID = 4, F_SHED = 8, F_CORN = 16, F_TRIM = 32;
// Each wall is drawn as one strip per storey (cut where the storey's cell starts, 8.5 cm under its floor line), and a
// strip carries only its storey's five cells: three flat vec4 per vertex in all (each further one costs fragment time
// on the Iris Xe, about 0.3 ms at the harbour view, measured):
//   aWin  (bay width (a shed: the wall's length), the storey's floor height, the cornice's, fi + 4 shutter + 32 flags)
//   aWin2 (cells of bays 0-3; a shed: its door, its window)   aWin3 (ground at A, its slope, the wall's height, bay 4's cell)
// heights from the wall's foot
const BOX_VERT_HEAD = `attribute vec4 aWin; attribute vec4 aWin2; attribute vec4 aWin3; attribute vec2 aChunk;
uniform vec3 uDet[${MAXDET}]; uniform int uDetN;
varying vec2 vWall; flat varying vec4 vWin; flat varying vec4 vWin2; flat varying vec4 vWin3; flat varying float vFade;
`;
const BOX_VERT_TAIL = `
  vWall = uv; vWin = aWin; vWin2 = aWin2; vWin3 = aWin3; vFade = 0.0;
  // a chunk whose facades are fully shown hides its boxes; one in mid-fade carries its fade to the screen door
  for (int i = 0; i < ${MAXDET}; i++) { if (i >= uDetN) break; if (abs(aChunk.x - uDet[i].x) < 0.5 && abs(aChunk.y - uDet[i].y) < 0.5) { if (uDet[i].z >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); else vFade = uDet[i].z; } }
`;
// A lit interior seen through a shop opening (q: 0..1 across and up it): lit from the ceiling, a darker floor, the jambs
// in shade, goods and people against the lit back, laid over its mean luminance after the eye's local adaptation has
// rolled that off toward shop_glow_max (js/sim/world/lighting.js openingGlow), in the warm white of a 3000 K interior:
// it reads as warm light, not clipped white
const WARM = (() => { const c = new THREE.Color().setRGB(...kelvin(pv('lamp_cct')), THREE.SRGBColorSpace), y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; return [c.r / y, c.g / y, c.b / y].map((v) => v.toFixed(4)).join(', '); })();
const SHOP_GLSL = `float shopPat(vec2 q, float h) {
  float g = 0.4 + 0.9 * smoothstep(0.0, 0.85, q.y), e = smoothstep(0.0, 0.18, q.x) * smoothstep(1.0, 0.82, q.x);
  float d = 0.85 + 0.15 * sin(q.x * 9.0 + h * 6.3) * sin(q.y * 5.0 + h * 2.1);   // goods, displays and people against the lit back
  return 1.25 * g * (0.3 + 0.7 * e) * d; }
vec3 shopGlow(vec3 E) { float Y = dot(E, vec3(0.2126, 0.7152, 0.0722)); return vec3(${WARM}) * (Y / (1.0 + Y / ${pv('shop_glow_max').toFixed(4)})); }
`;
const BOX_FRAG_HEAD = SHOP_GLSL + DITHER + `uniform vec3 uShut[7]; uniform vec3 uDoor[5]; uniform vec3 uLitCol[5]; uniform vec3 uAwn[4]; uniform float uNight; uniform float uLit;
uniform vec3 uShopOpen; uniform vec3 uShopGain; uniform float uPlaster; uniform vec2 uPlNear;
varying vec2 vWall; flat varying vec4 vWin; flat varying vec4 vWin2; flat varying vec4 vWin3; flat varying float vFade;
float inR(float x, float hw, float y, float y0, float y1) { return step(abs(x), hw) * step(y0, y) * step(y, y1); }
// inside an opening: |x| <= hw, from y0 up, straight for ys, then (arch) a half circle of radius hw
float inShape(float x, float hw, float y, float y0, float ys, bool arch) { float dy = y - y0 - ys; return step(abs(x), hw) * step(y0, y) * (dy <= 0.0 ? 1.0 : (arch ? step(x * x + dy * dy, hw * hw) : 0.0)); }
`;
// after color_fragment: the plaster's tone and bands, then the openings of the bay and storey this pixel falls in
const BOX_FRAG_COLOR = `
  int bPk = int(vWin.w + 0.5), bFl = bPk >> 5;
  float bFw = max(fwidth(vWall.x), fwidth(vWall.y));   // metres a pixel spans on the wall (outside any branch)
  float wGlass = 0.0, wRough = 0.92, wPl = 0.0; vec3 wEmit = vec3(0.0);
  if ((bFl & ${F_TRIM}) != 0) wRough = 0.8;
  if ((bFl & ${F_PL}) != 0) {
    vec3 c = diffuseColor.rgb * ${v3(PLASTER_MEAN)};
    float t = vWall.x, h = vWall.y; wPl = 1.0; wRough = ${f(PLASTER_ROUGH)};
    if ((bFl & ${F_BAND}) != 0) {   // splash and grime at the foot, the weathered top edge (facades.js wall)
      float g = vWin3.x + vWin3.y * t, Ht = vWin3.z;
      float b1 = min(Ht, max(0.0, g + 0.4)), b2 = min(Ht, max(b1, g + 1.5)), b3 = min(Ht, max(b2, Ht - 0.7));
      c *= h < b1 ? mix(${f(BAND_K[0])}, ${f(BAND_K[1])}, h / max(b1, 0.001)) : (h < b2 ? mix(${f(BAND_K[1])}, 1.0, (h - b1) / max(b2 - b1, 0.001)) : (h < b3 ? 1.0 : mix(1.0, ${f(BAND_K[4])}, (h - b3) / max(Ht - b3, 0.001))));
    }
    // within 48 m the detailed walls carry the close-range plaster (plaster() below): its mean darkening and greying
    float plF = (1.0 - smoothstep(22.0, 48.0, length(vViewPosition))) * uPlaster;
    if (plF > 0.0) { vec3 pc = c * uPlNear.x; pc = mix(pc, vec3(dot(pc, vec3(0.3, 0.59, 0.11))), uPlNear.y); c = mix(c, pc, plF); }
    vec3 wall = c, o = vec3(-1.0), oe = vec3(0.0); float og = 0.0, orf = 0.8, rail = 0.0;
    float bw = vWin.x, fy = vWin.y, top = vWin.z;
    vec3 sc = uShut[(bPk >> 2) & 7] * ${f(SHUT_MEAN)};
    if ((bFl & ${F_CORN}) != 0 && h > top + 0.04 && h < top + 0.24) o = ${v3(STONEC, 1.08)};
    // the one opening under this pixel (facades.js layoutBuilding, read back as decodeWall does): its bay and storey's,
    // or a shed's door or window; typ 1 window, 2 balcony, 3 door, 4 shop, 5 shed door, 6 store door, 7 arched store
    // under a tall plinth, 8 a shed's window. All kinds go through the same few shape tests.
    int cc = 0, typ = 0, fi = bPk & 3; float xc = 0.0;
    if ((bFl & ${F_GRID}) != 0) {   // the bay (past the last one, at the wall's very end, its cell is empty)
      int k = min(int(max(t, 0.0) / bw), 4);
      cc = int(round(k == 0 ? vWin2.x : (k == 1 ? vWin2.y : (k == 2 ? vWin2.z : (k == 3 ? vWin2.w : vWin3.w))))); typ = cc & 7; xc = (float(k) + 0.5) * bw;   // round, not + 0.5: above 2^23 a float's step is 1 and x.5 goes to the even one
      if ((cc & 8) != 0 && h < fy) typ = 7;
    } else if ((bFl & ${F_SHED}) != 0) {
      int c0 = int(round(vWin2.x)), c1 = int(round(vWin2.y)); float tc = float((c0 >> 9) & 2047) * 0.01, t2 = tc < 0.5 * bw ? tc + 1.0 : tc - 1.0;
      bool sw = (c1 & 7) == 1 && abs(t - t2) < ${f(OPEN.shed.w + 0.02)} && h > fy + ${f(OPEN.shed.y - 0.17)};   // the window's leaves and sill over the door, as drawn
      cc = sw ? c1 : c0; typ = sw ? 8 : c0 & 7; xc = sw ? t2 : tc;
    }
    if (typ != 0) {
      float x = t - xc, ax = abs(x);
      bool win = typ == 1 || typ == 8 || (typ == 2 && ((cc >> 21) & 1) == 0), arch = typ == 4 || typ == 7, g0 = fi == 0, openK = win || typ != 2;
      int s = (cc >> 4) & 3, ci = (cc >> 6) & 7;
      float shopW = min(2.3, bw - 0.7), gtc = vWin3.x + vWin3.y * xc, stW = min(2.0, bw - 0.5), hr = min(1.3, fy - gtc - 0.5 * stW - 0.3);
      // the opening's width, foot and straight height
      float ow = typ == 1 ? (g0 ? ${f(OPEN.win0.w)} : ${f(OPEN.win.w)}) : (typ == 2 ? ${f(OPEN.balc.w)} : (typ == 8 ? ${f(OPEN.shed.w)} : (typ == 3 ? 1.04 : (typ == 5 ? 0.9 : (typ == 6 ? 2.2 : (typ == 4 ? shopW : stW))))));
      float oy = typ == 1 ? fy + (g0 ? ${f(OPEN.win0.y)} : ${f(OPEN.win.y)}) : (typ == 2 ? fy + ${f(OPEN.balc.y)} : (typ == 8 ? fy + ${f(OPEN.shed.y)} : (typ == 7 ? gtc + 0.02 : fy)));
      float oh = typ == 1 ? (g0 ? ${f(OPEN.win0.h)} : ${f(OPEN.win.h)}) : (typ == 2 ? ${f(OPEN.balc.h)} : (typ == 8 ? ${f(OPEN.shed.h)} : (typ == 3 ? 2.35 : (typ == 5 ? 2.0 : (typ == 6 ? 2.1 : (typ == 4 ? 1.95 : hr - 0.05))))));
      float hw = 0.5 * ow;
      // its surround, wider by fx, from fb under its foot and ft over its top: a window's frame; a door's, shop's or store's stone
      float fx = win ? 0.09 : (typ == 3 ? 0.16 : (arch ? 0.15 : 0.0)), fb = win ? 0.09 : 0.0, ft = win ? 0.09 : (typ == 3 ? 0.2 : (typ == 4 ? 0.1 : (typ == 7 ? 0.05 : 0.0)));
      if (openK && fx > 0.0 && inShape(x, hw + fx, h, oy - fb, oh + fb + ft, arch) > 0.5) o = win ? ${v3(FRAMEC)} : ${v3(STONEC)};
      if (win && inR(x, hw + 0.15, h, oy - 0.17, oy - 0.09) > 0.5) o = ${v3(STONEC)};   // sill
      if (openK && inShape(x, hw, h, oy, oh, arch) > 0.5) {
        o = typ == 3 || typ == 5 ? uDoor[ci] : (typ == 6 ? ${v3(GARAGE)} * (0.8 + 0.3 * (float(ci) + 0.5) * 0.125) : (typ == 7 ? ${v3(DARK)} : (s == 1 ? sc : ${v3(FRAMEC)})));
        if (win && s == 1) orf = 0.7;
        if ((win && s != 1 && ax >= 0.025) || typ == 4) {   // glass; lit by its rank (windows) or while its kind is open (shops)
          int sk = (cc >> 17) & 3; float r10 = (float(((cc >> 9) & 255) * 4 + ((cc >> 22) & 3)) + 0.5) / 1024.0;
          vec2 og2 = sk == 0 ? vec2(uShopOpen.x, uShopGain.x) : (sk == 1 ? vec2(uShopOpen.y, uShopGain.y) : vec2(uShopOpen.z, uShopGain.z));
          o = ${v3([GLASS.r, GLASS.g, GLASS.b])}; og = 1.0; orf = 0.04; oe = uLitCol[ci] * (typ == 4 ? step(r10, og2.x) * og2.y : step(r10, uLit)) * uNight;
          if (typ == 4) oe = shopGlow(oe) * shopPat(vec2(x / ow + 0.5, (h - fy) / (1.95 + hw)), r10 * 7.31);
        }
      }
      // shutter leaves beside the window (open) or seen edge-on (ajar), in front of its frame
      if (win && s != 1 && h >= oy && h <= oy + oh) { float l0 = s == 0 ? hw + 0.02 : hw, lw = s == 0 ? hw : hw * cos(${f(AJAR[0])} + ${f(AJAR[1] - AJAR[0])} * (float(x < 0.0 ? (cc >> 17) & 3 : (cc >> 19) & 3) + 0.5) * 0.25); if (ax >= l0 && ax <= l0 + lw) { o = sc; orf = 0.7; og = 0.0; oe = vec3(0.0); } }
      if (typ == 3 && inR(x, 0.75, h, -1e3, fy + 0.06) > 0.5) { o = ${v3(STONEC)}; orf = 0.8; }   // the door's step
      if (typ == 2) {   // the balcony's slab edge and its rail in front
        float sw = min(2.0, bw - 0.5);
        if (inR(x, 0.5 * sw, h, fy - 0.08, fy + 0.04) > 0.5) { o = ${v3(STONEC, 0.95)}; orf = 0.8; og = 0.0; oe = vec3(0.0); }
        else if (inR(x, 0.5 * sw - 0.03, h, fy + 0.04, fy + 1.09) > 0.5) {
          float ry = (h - fy - 0.04) / 1.05, ru = fract((x + 0.5 * sw - 0.03) / 0.12);
          float bars = max(max(step(ry, 8.0 / 128.0), step(1.0 - 9.0 / 128.0, ry)), step(12.0 / 32.0, ru) * step(ru, 19.0 / 32.0));
          rail = mix(bars, ${f(RAIL_COVER)}, smoothstep(0.01, 0.04, bFw));
        }
      }
      float aw = min(3.0, bw - 0.1);   // a shop's striped awning
      if (typ == 4 && ((cc >> 21) & 1) == 1 && inR(x, 0.5 * aw, h, fy + 2.65, fy + 3.25) > 0.5) { o = (int(floor((x + 0.5 * aw) / (aw * 0.125))) & 1) == 1 ? uAwn[(cc >> 19) & 3] : ${v3(CANVAS)}; orf = 0.8; og = 0.0; oe = vec3(0.0); }
    }
    if (o.x >= 0.0) { c = o; wPl = 0.0; wRough = orf; wGlass = og; wEmit = oe; }
    if (rail > 0.0) { c = mix(c, ${v3(lin(0x1b2226))}, rail); wRough = mix(wRough, 0.6, rail); wGlass *= 1.0 - rail; wEmit *= 1.0 - rail; }
    // far away a pixel spans several openings: fade the pattern to its average
    if ((bFl & ${F_GRID | F_SHED}) != 0) { float kf = smoothstep(0.2, 0.6, bFw); c = mix(c, wall * 0.85, kf); wGlass *= 1.0 - kf; wEmit *= 1.0 - 0.6 * kf; wRough = mix(wRough, ${f(PLASTER_ROUGH)}, kf); }
    diffuseColor.rgb = c;
  }
`;
function lin(h) { return [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map(s2l); }

// Close-range plaster on the detailed walls: weathered lime-wash patches (smooth noise in metres on the wall's own
// plane, albedo about 0.66-1.26, the palest patches greyer), a fine grain, faint rain streaks, and half a centimetre of
// trowel relief as a bump (screen-space derivatives, as three's bump map, within 18 m); all of it fades out between 22
// and 48 m, where the texture and the distance carry the wall. The noise is a small tiling texture made at start, one
// layer per channel with its octaves baked in (patches, relief, streaks; the relief darkens its hollows as the grain),
// mipmapped so it does not shimmer: three fetches a pixel. No extra draw call.
const PLASTER = !flag('noplaster');   // ?noplaster: A/B
const PLASTER_ON = { value: 1 };   // town.plaster(false) turns it off at run time (debug: in-page A/B timing)
const PLASTER_NEAR = { value: new THREE.Vector2(1, 0) };   // its mean effect, for the box (plasterNoise)
let plasterTex = null;
function plasterNoise() {
  if (plasterTex) return plasterTex;
  // per channel: octaves as [cells across the tile, weight]; the cell counts divide the tile, so every layer tiles
  const S = 256, LAYERS = [[[4, 0.5], [12, 0.3], [32, 0.2]], [[16, 0.5], [32, 0.5]], [[16, 0.6], [40, 0.4]], [[16, 1]]], d = new Uint8Array(S * S * 4);
  let seed = 1013;
  LAYERS.forEach((oct, ch) => {
    const acc = new Float32Array(S * S);
    for (const [C, w] of oct) {
      const g = new Float32Array(C * C); for (let i = 0; i < C * C; i++) { seed = (seed * 16807) % 2147483647; g[i] = seed / 2147483647; }
      const at = (i, j) => g[(j % C) * C + (i % C)];
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const fx = (x / S) * C, fy = (y / S) * C, ix = Math.floor(fx), iy = Math.floor(fy); let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        acc[y * S + x] += w * ((at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v);
      }
    }
    for (let i = 0; i < S * S; i++) d[i * 4 + ch] = Math.round(255 * Math.min(1, Math.max(0, acc[i])));
  });
  // the mean of what plaster() does to a wall over the tile (the box applies it within the same 48 m): the patches,
  // grain and streaks darken by about 9 %, the palest patches' greying is about 1.4 % of grey mixed in
  const ss = (a, b, x) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q); }; let kb = 0, kg = 0, ks = 0, gw = 0;
  for (let i = 0; i < S * S; i++) { const B = d[i * 4] / 255, R = d[i * 4 + 2] / 255, A = d[i * 4 + 3] / 255; kb += 0.66 + 0.6 * B; kg += 0.94 + 0.12 * (1 - R); ks += 1 - 0.15 * ss(0.55, 0.9, A); gw += (0.66 + 0.6 * B) * 0.25 * ss(0.55, 0.85, B); }
  PLASTER_NEAR.value.set(PLASTER ? kb * kg * ks / Math.pow(S * S, 3) : 1, PLASTER ? gw / kb : 0);
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return (plasterTex = t);
}
function plaster(sh) {
  sh.uniforms.uPlaster = PLASTER_ON; sh.uniforms.tPlNoise = { value: plasterNoise() };
  sh.vertexShader = 'varying vec3 vPlW; varying vec3 vPlN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPlW = (modelMatrix * vec4(transformed, 1.0)).xyz; vPlN = normal;');
  // tile sizes: patches 9 m (cells of 2.2, 0.75 and 0.28 m), relief 3 m (cells of 19 and 7.5 cm), streaks 11 m wide and 90 m tall
  sh.fragmentShader = 'uniform float uPlaster; uniform sampler2D tPlNoise; varying vec3 vPlW; varying vec3 vPlN;\n' + sh.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
  float plD = length(vViewPosition), plFade = (1.0 - smoothstep(22.0, 48.0, plD)) * uPlaster, plR = 0.5;
  vec2 plUV = abs(vPlN.y) > 0.7 ? vPlW.xz : vec2(vPlW.x * vPlN.z - vPlW.z * vPlN.x, vPlW.y);
  if (plFade > 0.0) {
    plR = texture2D(tPlNoise, plUV * 0.333 + 0.43).b;   // the trowel relief, which also carries the grain (dust in the hollows)
    float plB = texture2D(tPlNoise, plUV * 0.111).r, plG = 1.0 - plR;
    float plS = smoothstep(0.55, 0.9, texture2D(tPlNoise, vec2(plUV.x * 0.09, plUV.y * 0.011) + 0.71).a);
    vec3 plC = diffuseColor.rgb * (0.66 + 0.6 * plB) * (0.94 + 0.12 * plG) * (1.0 - 0.15 * plS);
    plC = mix(plC, vec3(dot(plC, vec3(0.3, 0.59, 0.11))), 0.25 * smoothstep(0.55, 0.85, plB));   // the washed-out patches greyer
    diffuseColor.rgb = mix(diffuseColor.rgb, plC, plFade);
  }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (plD < 18.0 && uPlaster > 0.0) {
    float plh = plR * 0.006 * (1.0 - smoothstep(10.0, 18.0, plD));
    vec3 plSX = dFdx(-vViewPosition), plSY = dFdy(-vViewPosition), plR1 = cross(plSY, normal), plR2 = cross(normal, plSX);
    float plDet = dot(plSX, plR1) * faceDirection;
    normal = normalize(abs(plDet) * normal - sign(plDet) * (dFdx(plh) * plR1 + dFdy(plh) * plR2));
  }`);
}
// the cross-fade's screen door in a detailed material: it keeps the pixels the box leaves (the box keeps dither >= fade)
function fadeShader(sh, u) {
  sh.uniforms.uFade = u;
  sh.fragmentShader = 'uniform float uFade;\n' + DITHER + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (townDither(gl_FragCoord.xy) >= uFade) discard;');
}

export function createTown(scene, buildings, { texBase = 'assets/materials/' } = {}) {
  // ---- one box per building, its walls drawn from the facade's layout ----
  const P = [], N = [], K = [], U = [], A = [], A2 = [], A3 = [], CH = [], I = [], Z4 = [0, 0, 0, 0];
  let nv = 0;
  const vert = (p, n, col, uv, win, win2, win3, ch) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); K.push(col[0], col[1], col[2]); U.push(uv[0], uv[1]); A.push(...win); A2.push(...win2); A3.push(...win3); CH.push(ch[0], ch[1]); return nv++; };
  const quad = (a, b, c, d, n, col, uvs, win, win2, win3, ch) => { const o = [a, b, c, d].map((p, i) => vert(p, n, col, uvs ? uvs[i] : [0, 0], win, win2, win3, ch)); I.push(o[0], o[1], o[2], o[0], o[2], o[3]); };
  // a box on the roof (stair head, tank): faces +W, -W, +U, -U, top
  const roofBox = (cx, y0, cz, U3, W3, su, sv, sw, col, flags, ch) => {
    const pt = (a, b, d) => [cx + U3[0] * a * su / 2 + W3[0] * d * sw / 2, y0 + (b + 1) * sv / 2, cz + U3[2] * a * su / 2 + W3[2] * d * sw / 2], w2 = [0, 0, 0, 32 * flags];
    const F = [[pt(-1, -1, 1), pt(1, -1, 1), pt(1, 1, 1), pt(-1, 1, 1), W3], [pt(1, -1, -1), pt(-1, -1, -1), pt(-1, 1, -1), pt(1, 1, -1), [-W3[0], 0, -W3[2]]], [pt(1, -1, 1), pt(1, -1, -1), pt(1, 1, -1), pt(1, 1, 1), U3], [pt(-1, -1, -1), pt(-1, -1, 1), pt(-1, 1, 1), pt(-1, 1, -1), [-U3[0], 0, -U3[2]]], [pt(-1, 1, 1), pt(1, 1, 1), pt(1, 1, -1), pt(-1, 1, -1), [0, 1, 0]]];
    for (const [a, b, c, d, n] of F) quad(a, b, c, d, n, col, null, w2, Z4, Z4, ch);
  };
  const blocks = new Map();   // block key -> { I: its triangles' indices, lo, hi: its bounds }
  for (const b of buildings) {
    const i0 = I.length, v0 = nv;
    const Lb = layoutBuilding(b), shed = b.kind === 'shed', hgt = b.height - b.y0, ch = b.chunk;
    Lb.walls.forEach((wl, wi) => {
      const [ax, az] = wl.A, [bx, bz] = wl.B, L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L, nz = (bx - ax) / L;
      const live = !wl.skip && !wl.o.plain, grid = live && !wl.o.shed, shedFront = live && wl.o.shed;
      const flags = F_PL | F_BAND | (grid ? F_GRID : 0) | (shedFront ? F_SHED : 0) | (!wl.o.shed ? F_CORN : 0);
      const f0 = b.floor0 - b.y0, top = f0 + b.gh + (b.floors - 1) * b.fh, cells = encodeWall(wl), pk = (fi) => fi + 4 * (b.shutter % SHUTC.length) + 32 * flags;
      const n = grid ? b.floors : 1, cut = (fi) => (fi === 0 ? 0 : fi === n ? hgt : Math.min(hgt, Math.max(0, f0 - 0.085 + b.gh + (fi - 1) * b.fh)));
      for (let fi = 0; fi < n; fi++) {   // one strip per storey (facades.js's cells: storey * ENC_BAYS + bay)
        const h0 = cut(fi), h1 = cut(fi + 1); if (h1 <= h0) continue;
        const c = cells.slice(fi * ENC_BAYS, fi * ENC_BAYS + 5), fy = fi === 0 ? f0 : f0 + b.gh + (fi - 1) * b.fh;
        quad([ax, b.y0 + h0, az], [bx, b.y0 + h0, bz], [bx, b.y0 + h1, bz], [ax, b.y0 + h1, az], [nx, 0, nz], Lb.col, [[0, h0], [L, h0], [L, h1], [0, h1]],
          [shedFront ? L : wl.bw, fy, top, pk(fi)], c.slice(0, 4), [wl.gA - b.y0, (wl.gB - wl.gA) / L, hgt, c[4]], ch);
      }
    });
    const ry = shed ? b.height : b.height - 0.55, rl = Lb.roof, C4 = Lb.C4, at = (k) => [C4[k][0], ry, C4[k][1]];
    quad(at(3), at(2), at(1), at(0), [0, 1, 0], ROOFC.map((q) => q * rl.k), null, [0, 0, 0, 32 * F_TRIM], Z4, Z4, ch);
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), U3 = [c, 0, -s], W3 = [s, 0, c];
    if (rl.stair) { const [x, z] = Lb.W(...rl.stair); roofBox(x, ry, z, U3, W3, 2.2, 2.2, 2.6, Lb.col.map((q) => q * 0.95), F_PL, ch); }
    if (rl.tank) { const [x, z] = Lb.W(...rl.tank); roofBox(x, ry, z, [1, 0, 0], [0, 0, 1], 1.0, 1.1, 1.0, TANK, F_TRIM, ch); }
    const bk = Math.floor(b.x / BLOCK) + ',' + Math.floor(b.z / BLOCK); let bl = blocks.get(bk); if (!bl) blocks.set(bk, bl = { I: [], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
    for (let k = i0; k < I.length; k++) bl.I.push(I[k]);
    for (let v = v0; v < nv; v++) for (let a = 0; a < 3; a++) { const q = P[v * 3 + a]; if (q < bl.lo[a]) bl.lo[a] = q; if (q > bl.hi[a]) bl.hi[a] = q; }
  }
  const F32 = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
  const boxAttrs = { position: F32(P, 3), normal: F32(N, 3), color: F32(K, 3), uv: F32(U, 2), aWin: F32(A, 4), aWin2: F32(A2, 4), aWin3: F32(A3, 4), aChunk: F32(CH, 2) };
  // shop openings: the share of each kind open, and how bright a lit interior is seen through its opening (luminance
  // rho E / pi in scene units, over the lit-window colours' mean)
  const litMean = LITW.reduce((a, c) => a + (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), 0) / LITW.length;
  const shopOpen = { value: new THREE.Vector3(1, 1, 1) };
  const shopGain = { value: new THREE.Vector3(...pv('shop_lux').map((E) => pv('interior_rho') * E / Math.PI * pv('night_k') / litMean)) };
  const night = { value: 0 }, lit = { value: 0 }, det = { value: Array.from({ length: MAXDET }, () => new THREE.Vector3()) }, detN = { value: 0 };
  const vec3s = (a) => ({ value: a.map((q) => new THREE.Vector3(...q)) });
  plasterNoise();
  const boxU = { uPlaster: PLASTER_ON, uPlNear: PLASTER_NEAR, uDet: det, uDetN: detN, uNight: night, uLit: lit, uShopOpen: shopOpen, uShopGain: shopGain, uShut: vec3s(SHUTC), uDoor: vec3s(DOORC), uLitCol: vec3s(LITW), uAwn: vec3s(AWN) };
  // the box's material. The cross-fade's screen door is always in its shader (and in the facades'): a twin program
  // used only while a fade runs was tried and cost 2.5 s of shader compiling at start (six more programs), while the
  // discard that never fires costs nothing measurable per frame on the Iris Xe (0.2 ms inside the noise, harbour view)
  const boxMaterial = () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, shadowSide: THREE.BackSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, boxU);
      sh.vertexShader = BOX_VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + BOX_VERT_TAIL);
      sh.fragmentShader = BOX_FRAG_HEAD + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (vFade > 0.0 && townDither(gl_FragCoord.xy) < vFade) discard;')
        .replace('#include <color_fragment>', '#include <color_fragment>' + BOX_FRAG_COLOR)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = wRough;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = 0.0;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += wEmit;')
        // the stucco's occlusion of ambient light, and the detailed glass's stronger reflection (envMapIntensity 1.4)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n  reflectedLight.indirectDiffuse *= mix(1.0, ${f(PLASTER_AO)}, wPl); reflectedLight.indirectSpecular *= mix(1.0, 1.4, wGlass);`);
    };
    return applyLampLight(m);
  };
  const boxMat = boxMaterial();
  const boxes = new THREE.Group(); scene.add(boxes);
  for (const bl of blocks.values()) {
    const gb = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(boxAttrs)) gb.setAttribute(k, a);
    gb.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(bl.I) : new Uint16Array(bl.I), 1));
    gb.boundingSphere = new THREE.Sphere(new THREE.Vector3((bl.lo[0] + bl.hi[0]) / 2, (bl.lo[1] + bl.hi[1]) / 2, (bl.lo[2] + bl.hi[2]) / 2), Math.hypot(bl.hi[0] - bl.lo[0], bl.hi[1] - bl.lo[1], bl.hi[2] - bl.lo[2]) / 2 + 1);
    const m = new THREE.Mesh(gb, boxMat); m.castShadow = true; m.receiveShadow = true; boxes.add(m);
  }

  // ---- detailed facades: materials shared by every chunk (and a set per chunk while it fades) ----
  const loader = new THREE.TextureLoader();
  const ph = (id) => { const ld = (sfx, srgb) => { const t = loader.load(texBase + id + '_' + sfx + '.webp'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }; const arm = ld('arm'); return { map: ld('diff', true), normalMap: ld('nor'), roughnessMap: arm, aoMap: arm }; };
  const stucco = ph('white_stucco');
  const shutTex = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#ebebeb'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) { c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, y, w, 2.5); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(0, y + 2.5, w, 1.5); } });
  const railTex = canvasTex(32, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#1b2226'; c.fillRect(0, 0, w, 9); c.fillRect(12, 0, 7, h); c.fillRect(0, h - 8, w, 8); });
  const glassHook = (sh) => {
    Object.assign(sh.uniforms, { uNight: night, uLit: lit, uShopOpen: shopOpen, uShopGain: shopGain });
    sh.vertexShader = 'attribute float aRank; varying float vRank; varying vec2 vShopUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRank = aRank; vShopUv = uv;');
    sh.fragmentShader = SHOP_GLSL + 'uniform float uNight; uniform float uLit; uniform vec3 uShopOpen; uniform vec3 uShopGain; varying float vRank; varying vec2 vShopUv;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = diffuse;')
      // home windows light up by rank; a shop opening (negative rank) while its kind is open (facades.js)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  float shopS = -vRank - 1.0, shopF = fract(shopS) / 0.98;\n  vec2 shopOG = shopS < 1.0 ? vec2(uShopOpen.x, uShopGain.x) : (shopS < 2.0 ? vec2(uShopOpen.y, uShopGain.y) : vec2(uShopOpen.z, uShopGain.z));\n  totalEmissiveRadiance += vRank >= 0.0 ? vColor.rgb * step(vRank, uLit) * uNight : shopGlow(vColor.rgb * step(shopF, shopOG.x) * shopOG.y * uNight) * shopPat(vShopUv, shopF * 7.31);');
  };
  // fadeU: the set's fade uniform: a cross-fading chunk's own, or the shared materials' (held at 1: nothing discarded)
  const facadeMats = (fadeU) => {
    const M = {
      wall: new THREE.MeshStandardMaterial({ ...stucco, vertexColors: true, roughness: 1, aoMapIntensity: 0.8, normalScale: new THREE.Vector2(1.4, 1.4) }),
      trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
      shut: new THREE.MeshStandardMaterial({ map: shutTex, vertexColors: true, roughness: 0.7 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x0b1014, roughness: 0.04, metalness: 0, vertexColors: true, envMapIntensity: 1.4 }),
      rail: new THREE.MeshStandardMaterial({ map: railTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }),
    };
    M.glass.onBeforeCompile = glassHook;
    if (PLASTER) M.wall.onBeforeCompile = plaster;
    for (const m of Object.values(M)) {
      const base = m.onBeforeCompile, key = base.toString() + '|townfade';   // one program per part, whatever the set
      m.onBeforeCompile = function (sh, r) { base.call(this, sh, r); fadeShader(sh, fadeU); };
      m.customProgramCacheKey = () => key;
      applyLampLight(m);
    }
    return M;
  };
  const MATS = facadeMats({ value: 1 }), fadePool = [], newFadeSet = () => { const u = { value: 0 }; return { u, M: facadeMats(u) }; };
  // one tiny mesh per facade material, far under the island, so renderer.compileAsync
  // builds their programs while loading (otherwise they compile when the first detailed chunk appears or fades, a
  // stall of a second or more on Iris Xe)
  const warm = Object.values(MATS).map((mat) => { const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute([0, -500, 0, 0.1, -500, 0, 0, -500, 0.1], 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); gg.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3)); gg.setAttribute('aRank', new THREE.Float32BufferAttribute([0, 0, 0], 1));
    const m = new THREE.Mesh(gg, mat); m.receiveShadow = true; m.frustumCulled = false; m.layers.set(2); scene.add(m); return m; });

  // ---- detailed chunks ----
  const byChunk = new Map(), key = (i, j) => i + ',' + j;
  for (const b of buildings) { const k = key(b.chunk[0], b.chunk[1]); if (!byChunk.has(k)) byChunk.set(k, []); byChunk.get(k).push(b); }
  const chunks = new Map();   // key -> { i, j, meshes|null, pending, used, fade 0..1, target 0|1, set (fade materials)|null }
  const addChunk = (c, parts) => {
    c.meshes = [];
    for (const [name, a] of Object.entries(parts)) {
      if (!a || !a.P) continue;
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(a.P, 3)); gg.setAttribute('normal', new THREE.BufferAttribute(a.N, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(a.U, 2)); gg.setAttribute('color', new THREE.BufferAttribute(a.K, 3));
      if (a.R) gg.setAttribute('aRank', new THREE.BufferAttribute(a.R, 1));
      gg.setIndex(new THREE.BufferAttribute(a.I, 1)); gg.computeBoundingSphere();
      const m = new THREE.Mesh(gg, MATS[name]); m.userData.part = name; m.receiveShadow = true; m.castShadow = false; m.layers.set(2); m.visible = false; m.matrixAutoUpdate = false; scene.add(m); c.meshes.push(m);
    }
    c.verts = c.meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
    c.fade = 0; c.target = 0; c.set = null;
  };
  let worker = null, inFlight = 0, arrivedN = 0, lastKey = null, dirty = true, detailR = DETAIL_R; const buildMs = [], ready = [];   // detailR: setDetail (settings)
  try { worker = new Worker(new URL('./town_worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; }
  if (worker) {
    worker.onmessage = (e) => { inFlight--; arrivedN++; buildMs.push(Math.round(e.data.ms)); if (buildMs.length > 16) buildMs.shift(); ready.push(e.data); };
    worker.onerror = (e) => { console.warn('town worker failed, building facades on the main thread', e.message); worker = null; inFlight = 0; for (const c of chunks.values()) c.pending = false; };
  }
  // the chunks on screen (fade above 0), and those whose fade still runs; uDet carries (i, j, fade) for each shown chunk
  let reflecting = false, fadeS = NOFADE ? 0 : FADE_S, lastT = -1; const live = [], liveSet = new Set();
  const applyDet = () => {
    const n = reflecting ? 0 : Math.min(MAXDET, live.length);
    for (let k = 0; k < n; k++) det.value[k].set(live[k].i, live[k].j, live[k].fade);
    detN.value = n;
  };
  const showChunk = (c, on) => { for (const m of c.meshes) m.visible = on; };
  const useSet = (c, on) => {
    if (on && !c.set) { c.set = fadePool.pop() || newFadeSet(); for (const m of c.meshes) m.material = c.set.M[m.userData.part]; }
    else if (!on && c.set) { for (const m of c.meshes) m.material = MATS[m.userData.part]; fadePool.push(c.set); c.set = null; }
    if (c.set) c.set.u.value = c.fade;
  };
  // move every running fade on by dt seconds; returns whether one still runs
  const stepFades = (dt) => {
    let running = false;
    for (let k = live.length - 1; k >= 0; k--) {
      const c = live[k];
      c.fade = fadeS > 0 ? Math.min(1, Math.max(0, c.fade + (c.target ? 1 : -1) * dt / fadeS)) : c.target;
      if (c.fade <= 0 && !c.target) { showChunk(c, false); useSet(c, false); live.splice(k, 1); liveSet.delete(c); continue; }
      const mid = c.fade < 1; useSet(c, mid); running = running || mid;
    }
    return running;
  };
  let frameNo = 0, fading = false;
  return {
    boxes, count: buildings.length,
    update(x, z) {
      frameNo++;
      const now = performance.now(), dt = lastT < 0 ? 0 : Math.min(0.1, (now - lastT) / 1000); lastT = now;
      // one arrived chunk per frame (spreads the uploads); otherwise nothing to do until the camera changes chunk
      if (ready.length) { const d = ready.shift(), c = chunks.get(key(d.ci, d.cj)); if (c && !c.meshes) { c.pending = false; addChunk(c, d.parts); } dirty = true; }
      const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), here = key(Math.floor(x / 16), Math.floor(z / 16));
      if (dirty || here !== lastKey) {
        lastKey = here; dirty = !!(ready.length || inFlight || !worker);
        const want = [];
        for (let di = -RING; di <= RING; di++) for (let dj = -RING; dj <= RING; dj++) {
          const i = ci + di, j = cj + dj, k = key(i, j); if (!byChunk.has(k)) continue;
          const dx = Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), dz = Math.max(j * CHUNK - z, 0, z - (j + 1) * CHUNK), d = Math.hypot(dx, dz);
          if (d < detailR) want.push([i, j, d]);
        }
        want.sort((a, b) => a[2] - b[2]);
        const wantSet = new Set();
        for (const [i, j] of want) {
          const k = key(i, j); wantSet.add(k); let c = chunks.get(k);
          if (!c) { c = { i, j, meshes: null, pending: false, used: 0 }; chunks.set(k, c); }
          c.used = frameNo;
          if (c.meshes) { c.target = 1; if (!liveSet.has(c)) { showChunk(c, true); live.push(c); liveSet.add(c); } continue; }
          if (c.pending) continue;
          if (worker) { if (inFlight < 2) { c.pending = true; inFlight++; worker.postMessage({ ci: i, cj: j }); } }
          else if (!this._builtThisFrame) { addChunk(c, chunkFacades(byChunk.get(k))); this._builtThisFrame = true; c.target = 1; showChunk(c, true); live.push(c); liveSet.add(c); }
        }
        this._builtThisFrame = false;
        for (const [k, c] of chunks) {
          if (wantSet.has(k) || !c.meshes) continue;
          c.target = 0;
          if (!liveSet.has(c) && frameNo - c.used > 600) { for (const m of c.meshes) { scene.remove(m); m.geometry.dispose(); } chunks.delete(k); }   // forget chunks left behind for ~10 s
        }
        // more shown chunks than uDet holds: the leaving ones go at once
        if (live.length > MAXDET) for (let k = live.length - 1; k >= 0 && live.length > MAXDET; k--) if (!live[k].target) { live[k].fade = 0; }
        fading = true;
      }
      if (fading) { fading = stepFades(dt); applyDet(); }
    },
    arrived: () => arrivedN,
    chunkFade(i, j) { for (let k = 0; k < detN.value; k++) { const v = det.value[k]; if (v.x === i && v.y === j) return v.z; } return 0; },   // a chunk's detailed facades shown 0..1 (systems/shopfronts.js)
    setLights(darkness, share) { night.value = darkness; lit.value = share; },
    setShops(open) { shopOpen.value.set(open[0], open[1], open[2]); },
    plaster(on) { PLASTER_ON.value = on ? 1 : 0; },
    reflect(on) { reflecting = on; applyDet(); },
    setDetail(r) { if (r !== detailR) { detailR = r; dirty = true; } },   // the radius of detailed facades (systems/settings.js); chunks left out are forgotten as ever
    fadeTime(s) { fadeS = NOFADE ? 0 : Math.max(0, s); },
    warmed() { for (const m of warm) { scene.remove(m); m.geometry.dispose(); } warm.length = 0; },
    stats() { let shown = 0, verts = 0, fades = 0; for (const c of live) { shown++; verts += c.verts; if (c.fade < 1) fades++; } return { detailedChunks: shown, detailedVerts: verts, fading: fades, pending: inFlight, facadeBuildMs: buildMs.slice(-8) }; },
  };
}
