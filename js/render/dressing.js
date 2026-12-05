// The set dressing on screen (placement: js/sim/world/dressing.js). Everything is merged per 128 m chunk and per
// material, and each material is one BatchedMesh whose chunks show or hide with their distance from the camera: one
// draw call per material and pass, however many chunks are in view. Materials: quay masonry (walls, kerbs, risers,
// cliff-road parapets), paving (promenade, jetty, treads, copes), concrete (ferry mole, breakwater and its armour
// blocks), painted props (furniture, bollards, pots, trunks, laundry, light towers, deck lanterns) and boats; the
// plants (quay trees, bougainvillea, potted plants) are one instanced mesh of leaf cards streamed by chunk.
// Motion is in the vertex shaders, so nothing is rebuilt per frame: boats heave, pitch and roll about their own
// centre (their mooring lines follow at the boat end), laundry sways, cafe parasols close after dark. After dark the
// table and deck lanterns glow, the deck lanterns' pools light the jetty and moles, and the harbour lights flash their
// characters (emissive only: no lights are added).
//   const dr = createDressing(scene, D)
//   dr.update(camera, darkness, dt)    every frame: shows the chunks near the camera, advances the animation
//   dr.stats()                         { dressChunks, dressPlants, dressVerts }
//   dr.warmed()                        after the shell's compileAsync: hides the night-only stand-ins
//   dr.event(name, on)                 a mission's day (name 'm09'): its own things in the batches shown, what they stand
//                                      over hidden (items, boats and plants tagged ev / off, js/sim/world/places.js); no draw calls of its own
//   ferryGeometry(L, B) -> { geometry, ramp }, ferryRamp(geometry, ramp, up 0..1)   the car ferry of m08 (systems/setpieces.js)
import * as THREE from 'three';
import { polyHaven } from './world.js';
import { applyLampLight } from './lampmap.js';   // street lamps, quay lanterns and shopfronts light the harbour works after dark
import { leafCluster, leafTexture } from './flora.js';
import { DCHUNK, surfaceAt } from '../sim/world/dressing.js';
import { pv } from '../sim/params.js';

const VIS_R = 240, PLANT_R = 1, PLANT_D = 130, BOAT_NEAR = 40;   // chunks within VIS_R metres of the camera are drawn; plants within PLANT_R chunks and PLANT_D metres
const col = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const IRON = col('#25292c'), WOOD = col('#7d5c3e'), TERRA = col('#b8643c'), SOIL = col('#3a2a1e'), BARK = col('#4a3a2b'), WHITE = [1, 1, 1];
const CAFE = ['#2f5d50', '#e9e4d8', '#3d6b7a', '#8a3b2e', '#c9b38a'].map(col), PARASOL = ['#efe6d0', '#efe6d0', '#b5362c', '#27607a', '#e9d8a6'].map(col);
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };

// ---- a mesh builder with a local frame (position and yaw) and per-vertex extras ----
class MB {
  constructor(extras = {}, uvScale = 0) { this.P = []; this.N = []; this.U = []; this.K = []; this.I = []; this.ex = extras; this.X = {}; for (const k in extras) this.X[k] = []; this.cur = {}; for (const k in extras) this.cur[k] = new Array(extras[k]).fill(0); this.s = uvScale; this.T = { x: 0, y: 0, z: 0, c: 1, sn: 0 }; }
  frame(x = 0, y = 0, z = 0, yaw = 0) { this.T = { x, y, z, c: Math.cos(yaw), sn: Math.sin(yaw) }; return this; }
  // local (x, y, z) to the world: three's rotation about y (local +z goes to (sin yaw, cos yaw))
  w(p) { const T = this.T; return [T.x + p[0] * T.c + p[2] * T.sn, T.y + p[1], T.z - p[0] * T.sn + p[2] * T.c]; }
  wn(n) { const T = this.T; return [n[0] * T.c + n[2] * T.sn, n[1], -n[0] * T.sn + n[2] * T.c]; }
  v(p, n, c, world = false) {
    const q = world ? p : this.w(p), m = world ? n : this.wn(n);
    this.P.push(q[0], q[1], q[2]); this.N.push(m[0], m[1], m[2]); this.K.push(c[0], c[1], c[2]);
    if (this.s) { const s = this.s; if (Math.abs(m[1]) > 0.7) this.U.push(q[0] * s, q[2] * s); else { const L = Math.hypot(m[0], m[2]) || 1; this.U.push((q[0] * m[2] - q[2] * m[0]) / L * s, q[1] * s); } }
    for (const k in this.X) this.X[k].push(...this.cur[k]);
    return this.P.length / 3 - 1;
  }
  quad(a, b, c, d, cl, world = false) {
    const A = world ? a : this.w(a), B = world ? b : this.w(b), D2 = world ? d : this.w(d), C2 = world ? c : this.w(c);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D2[0] - A[0], vy = D2[1] - A[1], vz = D2[2] - A[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
    const cs = Array.isArray(cl[0]) ? cl : [cl, cl, cl, cl], o = [A, B, C2, D2].map((p, i) => this.v(p, n, cs[i], true));
    this.I.push(o[0], o[1], o[2], o[0], o[2], o[3]);
  }
  qf(a, b, c, d, cl, want, world = true) {
    const A = world ? a : this.w(a), B = world ? b : this.w(b), D2 = world ? d : this.w(d), W = world ? want : this.wn(want);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D2[0] - A[0], vy = D2[1] - A[1], vz = D2[2] - A[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (n[0] * W[0] + n[1] * W[1] + n[2] * W[2] < 0) this.quad(d, c, b, a, Array.isArray(cl[0]) ? [cl[3], cl[2], cl[1], cl[0]] : cl, world); else this.quad(a, b, c, d, cl, world);
  }
  tri(a, b, c, cl) { const A = this.w(a), B = this.w(b), C2 = this.w(c), ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C2[0] - A[0], vy = C2[1] - A[1], vz = C2[2] - A[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); const o = [A, B, C2].map((p) => this.v(p, n, cl, true)); this.I.push(o[0], o[1], o[2]); }
  // a box from its centre and half sizes in the local frame, turned by `ry` about its own centre
  box(cx, cy, cz, hx, hy, hz, cl, ry = 0, faces = 63) {
    const c = Math.cos(ry), s = Math.sin(ry), p = (a, b, d) => [cx + a * hx * c + d * hz * s, cy + b * hy, cz - a * hx * s + d * hz * c];
    if (faces & 1) this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), cl);
    if (faces & 2) this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), cl);
    if (faces & 4) this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), cl);
    if (faces & 8) this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), cl);
    if (faces & 16) this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), cl);
    if (faces & 32) this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), cl);
  }
  cyl(cx, y0, cz, r0, r1, h, cl, seg = 8, cap = true) {
    const b = this.P.length / 3;
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * 6.2832, c = Math.cos(a), s = Math.sin(a), sl = (r0 - r1) / h; this.v([cx + c * r0, y0, cz + s * r0], [c, sl, s], cl); this.v([cx + c * r1, y0 + h, cz + s * r1], [c, sl, s], cl); }
    for (let i = 0; i < seg; i++) { const A = b + i * 2, B = A + 2; this.I.push(A, A + 1, B + 1, A, B + 1, B); }
    if (!cap) return; const ct = this.v([cx, y0 + h, cz], [0, 1, 0], cl), b2 = this.P.length / 3;
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * 6.2832; this.v([cx + Math.cos(a) * r1, y0 + h, cz + Math.sin(a) * r1], [0, 1, 0], cl); }
    for (let i = 0; i < seg; i++) this.I.push(ct, b2 + i + 1, b2 + i);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.K, 3));
    if (this.s) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    for (const k in this.X) g.setAttribute(k, new THREE.Float32BufferAttribute(this.X[k], this.ex[k]));
    g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

// ---- shaders: props (parasols fold, laundry sways, lanterns and harbour lights glow) and boats (heave, pitch, roll) ----
function propsShader(U) {
  return (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = `attribute vec4 aAnim; attribute float aKind; uniform float uTime, uClose, uNight, uBlinkG, uBlinkR; varying vec3 vEmit;\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vEmit = vec3(0.0);
  if (aKind > 0.5 && aKind < 1.5) transformed = mix(transformed, aAnim.xyz, uClose);
  else if (aKind > 1.5 && aKind < 2.5) { float s = sin(uTime * 1.7 + aAnim.w) * 0.6 + sin(uTime * 2.9 + aAnim.w * 1.7) * 0.4; transformed.xz += vec2(aAnim.x, aAnim.y) * s * aAnim.z * 0.09; }
  else if (aKind > 2.5) vEmit = vColor.rgb * uNight * (aKind < 3.5 ? 2.2 : aKind < 4.5 ? 9.0 * uBlinkG : 9.0 * uBlinkR);`);
    sh.fragmentShader = 'varying vec3 vEmit;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vEmit;');
  };
}
function boatShader(U) {
  return (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = `attribute vec4 aBob; attribute float aBobW; attribute float aGlow; uniform float uTime, uNight; varying vec3 vGlow;\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vGlow = vColor.rgb * aGlow * uNight * 2.4;   // a lit cabin's windows after dark (Valli's launch)
  { vec2 rel = transformed.xz - aBob.xy, f = vec2(cos(aBob.z), -sin(aBob.z)); float t = uTime, ph = aBob.w;
    float along = dot(rel, f), across = dot(rel, vec2(-f.y, f.x));
    transformed.y += aBobW * (0.035 * sin(t * 1.1 + ph) + 0.03 * sin(t * 0.9 + ph * 1.3) * along / 3.0 + 0.04 * sin(t * 0.7 + ph * 2.0) * across); }`);
    sh.fragmentShader = 'varying vec3 vGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vGlow;');
  };
}

// ---- Nico's hire hut (js/sim/world/dressing.js D.hire; an item 'kiosk' with hut: true): painted planks, a lean-to roof
// with an overhang, a counter opening under a striped awning, a painted board lettered NOLEGGIO, a life ring, a fuel
// can and a pair of oars against the wall. Front (the counter) along local +z. ----
const FONT = { N: ['101', '111', '111', '111', '101'], O: ['111', '101', '101', '101', '111'], L: ['100', '100', '100', '100', '111'], E: ['111', '100', '110', '100', '111'], G: ['111', '100', '101', '101', '111'], I: ['111', '010', '010', '010', '111'] };
// (the rest of the plain block capitals, for the story places' painted boards)
Object.assign(FONT, { A: ['010', '101', '111', '101', '101'], B: ['110', '101', '110', '101', '110'], C: ['011', '100', '100', '100', '011'], D: ['110', '101', '101', '101', '110'],
  F: ['111', '100', '110', '100', '100'], H: ['101', '101', '111', '101', '101'], K: ['101', '101', '110', '101', '101'], M: ['101', '111', '111', '101', '101'], P: ['110', '101', '110', '100', '100'],
  R: ['110', '101', '110', '101', '101'], S: ['011', '100', '010', '001', '110'], T: ['111', '010', '010', '010', '010'], U: ['101', '101', '101', '101', '111'], V: ['101', '101', '101', '101', '010'],
  Z: ['111', '001', '010', '100', '111'], Y: ['101', '101', '010', '010', '010'], W: ['101', '101', '111', '111', '101'], 1: ['010', '110', '010', '010', '111'], 2: ['110', '001', '010', '100', '111'], 3: ['110', '001', '010', '001', '110'], 4: ['101', '101', '111', '001', '001'], "'": ['010', '010', '000', '000', '000'] });
// block letters on the current frame's +z face at depth z, centred on (cx, cy), px metres a pixel
function letters(m, text, cx, cy, z, px, cl) {
  const n = text.length, w = (n * 4 - 1) * px;
  for (let i = 0; i < n; i++) { const g = FONT[text[i]]; if (!g) continue; for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r][c] === '1') m.box(cx - w / 2 + px * (i * 4 + c + 0.5), cy + (2 - r) * px, z, px / 2, px / 2, 0.003, cl, 0, 1); }
  return w;
}
// a pixel picture (rows of '0'/'1', top row first) centred on (cx, cy)
function picture(m, rows, cx, cy, z, px, cl) { const H = rows.length, W = rows[0].length; for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (rows[r][c] === '1') m.box(cx + (c - (W - 1) / 2) * px, cy + ((H - 1) / 2 - r) * px, z, px / 2, px / 2, 0.003, cl, 0, 1); }
const SCISSORS = ['1000001', '0100010', '0010100', '0001000', '0110110', '1001001', '0110110'];
const CUP = ['0100100', '0010010', '0000000', '1111100', '1111110', '1111101', '0111000', '1111110'];
function hireHut(m, k) {
  const PL = col('#4d7d8a'), PL2 = mul(col('#4d7d8a'), 0.9), TRIM = col('#e9e4d6'), DARK = col('#1d2226'), ROOF = col('#7a4b33'), RED = col('#b5362c');
  const H = 2.3, n = 9, pw = (2 * k) / n;
  // walls of vertical planks (alternate shades), the front with its counter opening
  for (let j = 0; j < n; j++) { const x = -k + pw * (j + 0.5), c = j % 2 ? PL : PL2;
    m.box(x, H / 2, -k, pw / 2 - 0.004, H / 2, 0.03, c, 0, 2 | 16); m.box(-k, H / 2, x, 0.03, H / 2, pw / 2 - 0.004, c, 0, 8 | 16); m.box(k, H / 2, x, 0.03, H / 2, pw / 2 - 0.004, c, 0, 4 | 16);
    if (Math.abs(x) > k - 0.45) m.box(x, H / 2, k, pw / 2 - 0.004, H / 2, 0.03, c, 0, 1 | 16);
    else { m.box(x, 0.5, k, pw / 2 - 0.004, 0.5, 0.03, c, 0, 1); m.box(x, 2.05, k, pw / 2 - 0.004, 0.25, 0.03, c, 0, 1); } }
  m.box(0, 1.4, k - 0.25, k - 0.42, 0.4, 0.02, DARK, 0, 1);   // the dark inside, seen through the opening
  m.box(0, 1.02, k + 0.12, k - 0.38, 0.03, 0.17, mul(WOOD, 1.25));   // the counter
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * k, H / 2, sz * k, 0.05, H / 2 + 0.02, 0.05, TRIM, 0, 15);   // corner trims
  // the lean-to roof: high at the back, low over the front, overhanging all round
  const o = 0.35, yb = H + 0.45, yf = H + 0.12, A = [-k - o, yb, -k - o], B = [k + o, yb, -k - o], C = [k + o, yf, k + o], D = [-k - o, yf, k + o];
  m.qf(A, B, C, D, ROOF, [0, 1, 0], false); m.qf(D, C, [C[0], C[1] - 0.08, C[2]], [D[0], D[1] - 0.08, D[2]], mul(ROOF, 0.8), [0, 0, 1], false);
  m.qf([A[0], A[1] - 0.08, A[2]], [B[0], B[1] - 0.08, B[2]], B, A, mul(ROOF, 0.8), [0, 0, -1], false);
  m.qf(A, D, [D[0], D[1] - 0.08, D[2]], [A[0], A[1] - 0.08, A[2]], mul(ROOF, 0.8), [-1, 0, 0], false); m.qf(C, B, [B[0], B[1] - 0.08, B[2]], [C[0], C[1] - 0.08, C[2]], mul(ROOF, 0.8), [1, 0, 0], false);
  for (const sx of [-k, k]) m.qf([sx, H, -k], [sx, H, k], [sx, yf, k], [sx, yb, -k], PL, [Math.sign(sx), 0, 0], false);   // the gable wedges under the slope
  m.qf([-k, H, -k], [k, H, -k], [k, yb, -k], [-k, yb, -k], PL2, [0, 0, -1], false); m.qf([-k, H, k], [k, H, k], [k, yf, k], [-k, yf, k], PL, [0, 0, 1], false);
  // the striped awning over the opening
  const aw = k - 0.3, ns = 8;
  for (let j = 0; j < ns; j++) { const x0 = -aw + (2 * aw) * j / ns, x1 = -aw + (2 * aw) * (j + 1) / ns, c = j % 2 ? TRIM : RED;
    m.qf([x0, 2.25, k + 0.04], [x1, 2.25, k + 0.04], [x1, 1.98, k + 0.7], [x0, 1.98, k + 0.7], c, [0, 0.9, 0.4], false); m.qf([x0, 1.98, k + 0.7], [x1, 1.98, k + 0.7], [x1, 1.86, k + 0.72], [x0, 1.86, k + 0.72], mul(c, 0.9), [0, 0, 1], false); }
  // the painted board under the roof's front edge, lettered in plain block capitals
  const word = 'NOLEGGIO', px = 0.034, bw = word.length * 4 * px + px;
  m.box(0, H + 0.02, k + 0.06, bw / 2 + 0.05, 5 * px / 2 + 0.05, 0.015, TRIM, 0, 1 | 16 | 32);
  for (let ci = 0; ci < word.length; ci++) { const g = FONT[word[ci]]; for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r][c] === '1') m.box(-bw / 2 + px * (ci * 4 + c + 1), H + 0.02 + (2 - r) * px, k + 0.077, px / 2, px / 2, 0.002, col('#203a5c'), 0, 1); }
  // a life ring on the side wall, a fuel can, a pair of oars leaning on the other side
  for (let j = 0; j < 12; j++) { const a = (j / 12) * 6.2832, rr = 0.26; m.box(k + 0.06, 1.55 + Math.sin(a) * rr, 0.3 + Math.cos(a) * rr, 0.04, 0.05, 0.06, j % 3 === 0 ? TRIM : col('#e0661c'), 0, 63); }
  m.box(k + 0.22, 0.2, -0.6, 0.12, 0.2, 0.08, RED); m.box(k + 0.22, 0.43, -0.64, 0.02, 0.04, 0.03, mul(RED, 0.7));
  for (const dz of [-0.35, -0.15]) { m.box(-k - 0.12, 1.25, dz, 0.025, 1.25, 0.025, mul(WOOD, 1.1), 0, 15); m.box(-k - 0.12, 0.25, dz, 0.012, 0.25, 0.07, mul(WOOD, 1.2), 0, 63); }
}

// ---- boats: a lofted hull (outside, inside, gunwale), floor, thwarts and fittings by kind, at two levels of detail
// (hi: more sections, rubbing strake, cabin with windows and windscreen). bt: { x, z, yaw, L, B, kind: 'gozzo' | 'cabin'
// | 'open', hull, accent, ph, lines, tubes?, jockey? }; bow along (cos yaw, -sin yaw). Exported for the rideable boats
// (js/render/rides.js builds theirs at the origin, yaw 0, and drops the bob attributes). ----
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const GLASS = col('#16222a'), LIT = col('#ffd9a0'), BOAT_EXTRAS = { aBob: 4, aBobW: 1, aGlow: 1 };
export function boatGeometry(bt, hi) {
  const m = new MB(BOAT_EXTRAS, 0), L = bt.L, Bm = bt.B, hull = col(bt.hull), acc = col(bt.accent), open = bt.kind === 'open';
  m.cur.aBob[0] = bt.x; m.cur.aBob[1] = bt.z; m.cur.aBob[2] = bt.yaw; m.cur.aBob[3] = bt.ph; m.cur.aBobW[0] = 1;
  m.frame(bt.x, 0, bt.z, bt.yaw + Math.PI / 2);   // the hull is built bow along local +z
  const Dp = 0.35 + Bm * 0.12, F = (open ? 0.5 : 0.56) + Bm * 0.06, NU = hi ? 18 : 8, NV = hi ? 14 : 6;
  const hw = (u) => Bm / 2 * (u < 0.55 ? (open ? 0.9 : 0.74) + (open ? 0.1 : 0.26) * sstep(0, 0.55, u) : Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.55) / 0.45, 2.2))));
  const sheer = (u) => F + (open ? 0.18 : 0.34) * Math.pow(Math.max(0, (u - 0.4) / 0.6), 2) + (open ? 0 : 0.08 * Math.pow(Math.max(0, (0.15 - u) / 0.15), 2));
  const kf = (u) => 0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.05));
  const out = (u, v) => [v * hw(u), sheer(u) - (Dp + F) * (1 - Math.pow(Math.abs(v), open ? 2.2 : 3.4)) * kf(u), (u - 0.5) * L];
  const floorY = 0.08, inside = open ? col('#e7e3da') : col('#d9cfb6'), deck = col('#9a774f');
  const inn = (u, v) => { const o = out(u, v * 0.9); return [o[0] * 0.92, Math.max(floorY, o[1] + 0.05), o[2] * 0.985]; };
  const grid = (f, flip, colorAt, nv) => { const base = m.P.length / 3;
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= nv; j++) { const u = i / NU, v = (j / nv) * 2 - 1, p = f(u, v), pu = f(Math.min(1, u + 0.01), v), pv2 = f(u, Math.min(1, v + 0.02)), pv1 = f(u, Math.max(-1, v - 0.02));
      const t1 = [pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]], t2 = [pv2[0] - pv1[0], pv2[1] - pv1[1], pv2[2] - pv1[2]]; let n = [t1[1] * t2[2] - t1[2] * t2[1], t1[2] * t2[0] - t1[0] * t2[2], t1[0] * t2[1] - t1[1] * t2[0]];
      const l = Math.hypot(...n) || 1; n = n.map((q) => (q / l) * (flip ? -1 : 1)); if (!(l > 1e-9)) n = [0, 1, 0]; m.v(p, n, colorAt(u, v, p)); }
    for (let i = 0; i < NU; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j, b = a + nv + 1; if (flip) m.I.push(a, b + 1, b, a, a + 1, b + 1); else m.I.push(a, b, b + 1, a, b + 1, a + 1); } };
  grid(out, true, (u, v, p) => (Math.abs(v) > 0.86 ? acc : p[1] < 0.06 ? mul(hull, 0.55) : hull), NV);
  grid(inn, false, (u, v, p) => (p[1] <= floorY + 1e-3 ? deck : inside), hi ? 10 : 4);
  // the Meltemi (m07): two white waves painted on each bow and a darker patch where her number was painted over
  // (bt.waves, or the fast boat's blue hull as js/game/systems/rides.js gives it)
  if (bt.waves || bt.hull === '#1f4f7a') { const W2 = col('#f4f1e8'), PATCH = mul(hull, 0.72), N = hi ? 10 : 5;
    for (const sd of [-1, 1]) {
      for (const [ua, ub, v0] of [[0.7, 0.8, 0.8], [0.79, 0.89, 0.8]]) for (let i = 0; i < N; i++) { const a = i / N, b2 = (i + 1) / N, va = v0 - 0.07 * Math.sin(a * Math.PI * 1.6), vb = v0 - 0.07 * Math.sin(b2 * Math.PI * 1.6), u0 = ua + (ub - ua) * a, u1 = ua + (ub - ua) * b2;
        const P = (u, v) => { const o = out(u, sd * v); return [o[0] + sd * 0.012, o[1], o[2]]; };
        m.qf(P(u0, va - 0.025), P(u1, vb - 0.025), P(u1, vb + 0.025), P(u0, va + 0.025), W2, [sd, 0, 0], false); }
      const P = (u, v) => { const o = out(u, sd * v); return [o[0] + sd * 0.01, o[1], o[2]]; };
      m.qf(P(0.5, 0.74), P(0.64, 0.74), P(0.64, 0.84), P(0.5, 0.84), PATCH, [sd, 0, 0], false); } }
  // gunwale: the strip from the outer edge to the inner edge, both sides; transom at the stern
  for (const sd of [-1, 1]) for (let i = 0; i < NU; i++) { const u0 = i / NU, u1 = (i + 1) / NU, o0 = out(u0, sd), o1 = out(u1, sd), i0 = inn(u0, sd), i1 = inn(u1, sd);
    if (sd > 0) m.quad(o0, i0, i1, o1, open ? acc : WOOD); else m.quad(i0, o0, o1, i1, open ? acc : WOOD);
    // the rubbing strake: a proud band just under the sheer
    if (hi) { const k = 0.045, a0 = out(u0, sd * 0.97), a1 = out(u1, sd * 0.97), d0 = [a0[0] + sd * k, a0[1] - 0.04, a0[2]], d1 = [a1[0] + sd * k, a1[1] - 0.04, a1[2]], e0 = [a0[0] + sd * k, a0[1] - 0.13, a0[2]], e1 = [a1[0] + sd * k, a1[1] - 0.13, a1[2]];
      m.qf(e0, e1, d1, d0, mul(acc, 0.8), [sd, 0, 0], false); m.qf(d0, d1, [a1[0], a1[1] - 0.04, a1[2]], [a0[0], a0[1] - 0.04, a0[2]], mul(acc, 0.9), [0, 1, 0], false); } }
  for (const [f, cl, sgn] of [[out, hull, -1], [inn, inside, 1]]) { const nv = f === out ? NV : hi ? 10 : 4, b0 = m.P.length / 3; for (let j = 0; j <= nv; j++) { const v = (j / nv) * 2 - 1; m.v(f(0, v), [0, 0, sgn], cl); } const ct = m.v([0, Math.max(floorY, sheer(0) - (Dp + F) * 0.4), f(0, 0)[2]], [0, 0, sgn], cl);
    for (let j = 0; j < nv; j++) if (sgn < 0) m.I.push(ct, b0 + j + 1, b0 + j); else m.I.push(ct, b0 + j, b0 + j + 1); }
  // fittings
  const fy = floorY;
  m.box(0, fy + 0.012, 0, Bm * 0.3, 0.012, L * 0.34, deck, 0, 16);
  if (!open) { m.box(0, sheer(0.55) + 0.1, L / 2 + 0.02, 0.05, 0.18, 0.05, acc); m.box(0, sheer(0) + 0.08, -L / 2 + 0.02, 0.05, 0.14, 0.05, acc);   // stem and stern posts
    if (hi) { m.box(0, sheer(1) + 0.3, L / 2 + 0.06, 0.04, 0.1, 0.07, acc); for (const sd of [-1, 1]) for (const u of [0.38, 0.5]) { const o = out(u, sd * 0.96); m.box(o[0], o[1] + 0.06, o[2], 0.012, 0.06, 0.012, IRON, 0, 15); } } }   // stem head, oarlock pins
  for (const u of [0.3, 0.62]) { const y = sheer(u) - 0.18; m.box(0, y, (u - 0.5) * L, hw(u) * 0.88, 0.025, 0.11, WOOD, 0, hi ? 63 : 17); }
  if (bt.kind === 'gozzo') { m.box(0, fy + 0.22, -0.05 * L, Bm * 0.16, 0.2, L * 0.07, mul(WOOD, 0.9)); if (hi) { m.box(0, fy + 0.43, -0.05 * L, Bm * 0.17, 0.015, L * 0.075, mul(WOOD, 1.1)); m.cyl(Bm * 0.08, fy + 0.42, -0.05 * L - L * 0.05, 0.03, 0.03, 0.35, IRON, 5); } }   // the inboard's casing, its lid and exhaust
  if (bt.kind === 'cabin') { const z0 = 0.05 * L, hl = L * 0.13, hwc = Bm * 0.3, y0 = fy, h = 1.35;
    const G = bt.lit ? LIT : GLASS; m.cur.aGlow[0] = 0;
    if (!hi) { m.box(0, y0 + h / 2, z0, hwc, h / 2, hl, inside); m.cur.aGlow[0] = bt.lit ? 1 : 0; m.box(0, y0 + h * 0.78, z0 + 0.01, hwc + 0.01, h * 0.12, hl + 0.01, G, 0, 15); m.cur.aGlow[0] = 0; m.box(0, y0 + h + 0.03, z0, hwc + 0.08, 0.03, hl + 0.1, acc); }
    else {   // the wheel shelter: a low house, a band of windows on posts, a raked windscreen, a roof that overhangs, a mast light
      m.box(0, y0 + 0.4, z0, hwc, 0.4, hl, inside); const wy0 = y0 + 0.8, wy1 = y0 + h;
      for (const [x, z] of [[-hwc, -hl], [hwc, -hl], [-hwc, hl - 0.25], [hwc, hl - 0.25]]) m.box(x * 0.97, (wy0 + wy1) / 2, z0 + z, 0.035, (wy1 - wy0) / 2, 0.035, inside, 0, 15);
      m.cur.aGlow[0] = bt.lit ? 1 : 0; for (const sd of [-1, 1]) m.box(sd * hwc * 0.985, (wy0 + wy1) / 2, z0 - 0.12, 0.01, (wy1 - wy0) / 2 - 0.03, hl - 0.15, G, 0, sd > 0 ? 4 : 8);
      m.qf([-hwc, wy0, z0 + hl], [hwc, wy0, z0 + hl], [hwc * 0.95, wy1, z0 + hl - 0.25], [-hwc * 0.95, wy1, z0 + hl - 0.25], G, [0, 0.4, 1], false); m.cur.aGlow[0] = 0;
      m.box(0, wy1 + 0.035, z0 - 0.05, hwc + 0.1, 0.035, hl + 0.12, acc); m.box(0, wy1 + 0.07, z0 - 0.05, hwc * 0.8, 0.012, hl * 0.8, mul(acc, 1.1), 0, 16);
      m.cyl(0, wy1 + 0.07, z0 - hl * 0.6, 0.025, 0.02, 0.9, IRON, 5); m.box(0, wy1 + 0.98, z0 - hl * 0.6, 0.05, 0.05, 0.05, col('#f3f0e8')); }
    if (bt.lit) {   // the cockpit aft of the cabin: a table with the papers on it, a lamp over it on a pole (glowing), cushioned benches
      const tz = -0.25 * L; m.box(0, fy + 0.72, tz, 0.45, 0.02, 0.35, col('#7a5636')); m.box(0, fy + 0.36, tz, 0.05, 0.36, 0.05, IRON, 0, 15); m.box(0.05, fy + 0.745, tz + 0.02, 0.15, 0.004, 0.11, col('#f4f1ea'), 0, 16);
      for (const sd of [-1, 1]) m.box(sd * Bm * 0.3, fy + 0.25, tz, Bm * 0.09, 0.25, 0.9, col('#e9e4d6'));
      m.box(-0.5, fy + 1.0, tz - 0.4, 0.015, 1.0, 0.015, IRON, 0, 15); m.cur.aGlow[0] = 1; m.box(-0.5, fy + 2.02, tz - 0.4, 0.07, 0.07, 0.07, LIT); m.cur.aGlow[0] = 0; } }
  if (open) { const cz = 0.02 * L;
    m.box(0, fy + 0.45, cz, Bm * 0.17, 0.42, 0.25, col('#efede6'));   // console
    if (hi) { m.qf([-Bm * 0.17, fy + 0.87, cz + 0.24], [Bm * 0.17, fy + 0.87, cz + 0.24], [Bm * 0.16, fy + 1.12, cz + 0.08], [-Bm * 0.16, fy + 1.12, cz + 0.08], GLASS, [0, 0.5, 1], false);
      m.qf([Bm * 0.17, fy + 0.87, cz + 0.24], [-Bm * 0.17, fy + 0.87, cz + 0.24], [-Bm * 0.16, fy + 1.12, cz + 0.08], [Bm * 0.16, fy + 1.12, cz + 0.08], GLASS, [0, -0.5, -1], false);
      m.box(0, fy + 0.88, cz - 0.05, Bm * 0.12, 0.012, 0.15, col('#2a2d30'), 0, 16); for (const sd of [-1, 1]) m.box(sd * Bm * 0.2, fy + 0.7, cz, 0.015, 0.2, 0.015, col('#c8c8c4'), 0, 15); }
    else m.box(0, fy + 0.95, cz + 0.18, Bm * 0.17, 0.12, 0.02, GLASS);
    m.box(0, sheer(0) - 0.05, -L / 2 - 0.22, 0.14, 0.42, 0.18, col('#d8d8d6')); m.box(0, sheer(0) + 0.32, -L / 2 - 0.25, 0.17, 0.14, 0.24, col('#2a2d30'));   // outboard
    if (hi) m.box(0, sheer(0) + 0.47, -L / 2 - 0.25, 0.15, 0.02, 0.22, col('#3a3e42'), 0, 16);
    m.box(0, fy + 0.3, -0.3 * L, Bm * 0.32, 0.12, 0.25, col('#c9c3b2')); }
  // (the rides' boats, js/render/rides.js: a RHIB's tubes along the sheer and round the bow, a jockey seat behind the console)
  if (bt.tubes) { const tc = col(bt.tubes), N = hi ? 16 : 8, RS = hi ? 8 : 5, tr = 0.2;
    for (const sd of [-1, 1]) { const base = m.P.length / 3;
      for (let i = 0; i <= N; i++) { const u = 0.04 + 0.95 * i / N, o = out(u, sd), cx = o[0] + sd * tr * 0.6, cy = o[1] - tr * 0.4, cz = o[2] + (u > 0.9 ? -tr : 0);
        for (let j = 0; j <= RS; j++) { const a = (j / RS) * 6.2832, nx = Math.cos(a) * sd, ny = Math.sin(a); m.v([cx + nx * tr, cy + ny * tr, cz], [nx, ny, 0], tc); } }
      for (let i = 0; i < N; i++) for (let j = 0; j < RS; j++) { const a = base + i * (RS + 1) + j, b = a + RS + 1; if (sd > 0) m.I.push(a, b, b + 1, a, b + 1, a + 1); else m.I.push(a, b + 1, b, a, a + 1, b + 1); } } }
  if (bt.tiller) { const y = sheer(0) + 0.12; m.box(0, y - 0.3, -L / 2 + 0.06, 0.045, 0.32, 0.045, IRON); m.box(0, y, -L / 2 + 0.72, 0.035, 0.035, 0.68, col('#a8743f')); m.box(0, y, -L / 2 + 1.36, 0.045, 0.045, 0.06, col('#2a2420')); }   // rudder head, the varnished tiller and its grip
  if (bt.jockey) { const cz = 0.02 * L; m.box(0, floorY + 0.36, cz - 0.62, 0.2, 0.32, 0.26, col('#2a2d30')); m.box(0, floorY + 0.71, cz - 0.62, 0.22, 0.05, 0.3, col('#1c1e20'));
    // the wheel on the console's aft face, leaning back toward the helmsman
    const wy = floorY + 0.98, wz = cz - 0.3, R = 0.17, DK = col('#1c1e20'); m.box(0, wy - 0.06, wz + 0.07, 0.025, 0.025, 0.07, DK);
    for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.2832; m.box(Math.cos(a) * R, wy + Math.sin(a) * R * 0.9, wz - Math.sin(a) * R * 0.35, 0.035, 0.022, 0.022, DK, a, 63); }
    m.box(0, wy, wz, R, 0.012, 0.012, DK); }
  m.frame();
  // mooring lines: the boat end moves with the boat, the shore end stays put
  for (const [x0, y0, z0, x1, y1, z1] of bt.lines) { const N2 = hi ? 5 : 3; for (let k = 0; k < N2; k++) { const t0 = k / N2, t1 = (k + 1) / N2, sag = (t) => -0.25 * 4 * t * (1 - t), P = (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + sag(t), z0 + (z1 - z0) * t];
    const a = P(t0), b = P(t1), w = 0.016, pts = [[a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1] + w, b[2]], [a[0], a[1] + w, a[2]]];
    const wts = [1 - t0, 1 - t1, 1 - t1, 1 - t0], o = pts.map((q, i) => { m.cur.aBobW[0] = wts[i]; return m.v(q, [0, 1, 0], col('#d9d2bd'), true); }); m.I.push(o[0], o[1], o[2], o[0], o[2], o[3], o[0], o[2], o[1], o[0], o[3], o[2]); } }
  return m.geometry();
}

// ---- the story's places (js/sim/world/places.js): doors, signs, the float's doorway, Marta's balcony, the flag, the
// church front, the two bars, the cold stores, walls, the garden gate and its lemons, the lets' key safes and plates, the
// bin, the fish stall. Each item's frame: local +z out of
// the facade (or toward the kerb for the bars and the shed), y from the ground at the anchor ----
const kindOf = (m, k, a0 = 0, a1 = 0, a2 = 0, a3 = 0) => { m.cur.aKind[0] = k; m.cur.aAnim[0] = a0; m.cur.aAnim[1] = a1; m.cur.aAnim[2] = a2; m.cur.aAnim[3] = a3; };
const STONE = col('#cbbfa6'), STUCCO = col('#e8dcc4'), DARKIN = col('#141110'), GLASSD = col('#1a242b'), BRASS = col('#b08d3c');
// a stone surround and a door leaf (or two) in an opening w x h whose sill is at y0; z0 the facade plane. The leaves
// stand `recess` out from it, in front of whatever the facade grammar put in that bay (a window's sill and its closed
// shutters reach 0.2 m out; js/render/facades.js)
function doorway(m, w, h, y0, leaf, opts = {}) {
  const jw = opts.jamb ?? 0.2, dp = opts.depth ?? 0.32, st = opts.stone ?? STONE, top = y0 + h, z0 = (opts.z0 ?? 0) + (opts.recess ?? 0.22) - 0.045;
  const zb = opts.z0 ?? 0;
  for (const sx of [-1, 1]) m.box(sx * (w / 2 + jw / 2), (top + 0.25) / 2, zb + dp / 2, jw / 2, (top + 0.25) / 2, dp / 2, st, 0, 1 | 4 | 8 | 16);
  m.box(0, top + 0.125, zb + dp / 2 + 0.01, w / 2 + jw + 0.03, 0.125, dp / 2 + 0.01, mul(st, 1.05), 0, 1 | 4 | 8 | 16 | 32);
  if (z0 > zb + 0.05) m.box(0, y0 + h / 2, zb + (z0 - zb) / 2, w / 2, h / 2, (z0 - zb) / 2, mul(st, 0.8), 0, 4 | 8 | 32);   // the reveal's sides

  m.box(0, y0 + h / 2, z0 + 0.025, w / 2, h / 2, 0.025, DARKIN, 0, 1);
  const leaves = opts.leaves ?? 1, lw = w / leaves;
  for (let i = 0; i < leaves; i++) { const x = -w / 2 + lw * (i + 0.5);
    m.box(x, y0 + h / 2 - 0.01, z0 + 0.045, lw / 2 - 0.012, h / 2 - 0.01, 0.022, leaf, 0, 1 | 4 | 8);
    for (const py of [0.28, 0.62]) m.box(x, y0 + h * py, z0 + 0.07, lw / 2 - 0.12, h * 0.14, 0.008, mul(leaf, 1.18), 0, 1 | 4 | 8 | 16 | 32);   // raised panels
    m.box(x + (i === leaves - 1 && leaves > 1 ? -1 : 1) * (lw / 2 - 0.1), y0 + 1.0, z0 + 0.09, 0.025, 0.025, 0.02, BRASS); }
  if (y0 > 0.02 && !opts.noStep) m.box(0, y0 / 2, z0 + 0.22, w / 2 + jw + 0.1, y0 / 2, 0.22 + 0.045, mul(st, 0.92), 0, 1 | 4 | 8 | 16);   // the step up to the sill
}
// ---- the sea cave (m07): a rock at the water with a dark arch in its sea face (local +z: out to sea, x along the shore,
// the face at z = 0 leaning back as it rises, the top sloping down to hb at the back), the dark going in ain ----
const TUFF = col('#7d6f5c'), TUFFD = col('#4f4c3f'), CAVEIN = col('#2e2924'), CAVEBK = col('#060505'), CAVEW = col('#0a151b');
function caveRock(m, it) {
  const { w, d, h, hb, aw, ah, ain } = it, y0 = -3, a0 = ah * 0.45, lean = 0.1, rnd = (x, y) => hash(x * 1.7 + it.x, y * 2.3 + it.z) - 0.5;
  const top = (x) => a0 + (ah - a0) * Math.sqrt(Math.max(0, 1 - (2 * x / aw) ** 2)), inside = (x, y) => Math.abs(x) < aw / 2 && y < top(x);
  const xEdge = (y) => (y <= a0 ? aw / 2 : aw / 2 * Math.sqrt(Math.max(0, 1 - ((y - a0) / (ah - a0)) ** 2)));
  const tone = (y, k) => mul(y < 0.7 ? TUFFD : TUFF, 0.82 + 0.3 * (k + 0.5));
  // the face: a grid whose vertices inside the opening are pushed to its edge (the nearer of up and sideways)
  // (the outline is rough: the skyline a low dome with jagged steps, the sides narrowing as they rise)
  const NX = 10, NY = 8, F = [];
  for (let j = 0; j <= NY; j++) { F.push([]); for (let i = 0; i <= NX; i++) {
    const u = i / NX - 0.5, hy = h * (0.72 + 0.28 * Math.cos(Math.PI * u)) + (i % NX ? rnd(i, 7) * 2.6 : 0);
    let x = w * u * (1 - 0.22 * Math.max(0, j / NY - 0.3)) + (i % NX && j % NY ? rnd(i, j) * 0.9 : 0), y = y0 + (hy - y0) * j / NY, edge = false;
    if (inside(x, y)) { const up = top(x) - y, sx = Math.sign(x) || 1, side = Math.abs(xEdge(y) * sx - x); if (up < side) y = top(x); else x = xEdge(y) * sx; edge = true; }
    const k = rnd(x, y), z = (edge ? 0.15 : 1.4) * k - lean * Math.max(0, y) + (i % NX ? 0 : -0.6);
    F[j].push([x, y, z, k]); } }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = F[j][i], b = F[j][i + 1], c = F[j + 1][i + 1], e = F[j + 1][i];
    if (inside((a[0] + c[0]) / 2, (a[1] + c[1]) / 2) || Math.hypot(a[0] - c[0], a[1] - c[1]) < 0.05) continue;
    m.qf([a[0], a[1], a[2]], [b[0], b[1], b[2]], [c[0], c[1], c[2]], [e[0], e[1], e[2]], [tone(a[1], a[3]), tone(b[1], b[3]), tone(c[1], c[3]), tone(e[1], e[3])], [0, 0, 1], false); }
  // the top, from the face's top row back to the slope, and the two ends
  const T = F[NY], NZ = 3;
  for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) { const p = (q, kk) => { const f = kk / NZ, y = q[1] + (hb - q[1]) * f + (kk && kk < NZ ? rnd(q[0], kk) * 1.2 : 0); return [q[0] * (1 - 0.08 * f), y, q[2] * (1 - f) - d * f]; };
    const A = p(T[i], k), B = p(T[i + 1], k), C = p(T[i + 1], k + 1), E = p(T[i], k + 1); m.qf(A, B, C, E, [tone(9, T[i][3]), tone(9, T[i + 1][3]), mul(TUFF, 0.9), mul(TUFF, 0.9)], [0, 1, 0], false); }
  for (const sd of [-1, 1]) { const col0 = F.map((row) => row[sd > 0 ? NX : 0]);
    for (let j = 0; j < NY; j++) { const a = col0[j], b = col0[j + 1], yb = (q) => Math.min(q[1], hb + (h - hb) * 0.2);
      m.qf([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0] * 0.92, yb(b), -d], [a[0] * 0.92, yb(a), -d], mul(TUFF, 0.8), [sd, 0, 0], false); }
    const tq = T[sd > 0 ? NX : 0]; m.qf([tq[0], tq[1], tq[2]], [tq[0] * 0.92, hb, -d], [tq[0] * 0.92, y0, -d], [tq[0] * 0.92, Math.min(tq[1], hb + (h - hb) * 0.2), -d], mul(TUFF, 0.78), [sd, 0, 0], false); }
  // the dark going in: the opening's edge narrowing to the back, a black back wall, dark water on the floor
  const B = [], NA = 10; B.push([-aw / 2, y0]); for (let k = 0; k <= NA; k++) { const th = Math.PI - Math.PI * k / NA; B.push([Math.cos(th) * aw / 2, a0 + (ah - a0) * Math.sin(th)]); } B.push([aw / 2, y0]);
  const inn = (q) => [q[0] * 0.72, y0 + (q[1] - y0) * 0.8, -ain];
  for (let k = 0; k < B.length - 1; k++) { const p = B[k], q = B[k + 1], P2 = inn(p), Q2 = inn(q), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    m.qf([p[0], p[1], 0.02], [q[0], q[1], 0.02], [Q2[0], Q2[1], Q2[2]], [P2[0], P2[1], P2[2]], [CAVEIN, CAVEIN, CAVEBK, CAVEBK], [-mx, -(my - a0 * 0.5), 0], false); }
  for (let k = 1; k < B.length - 2; k++) { const p = inn(B[0]), q = inn(B[k]), r = inn(B[k + 1]); m.qf(p, q, r, r, CAVEBK, [0, 0, 1], false); }
  m.qf([-aw / 2, 0.04, 0.3], [aw / 2, 0.04, 0.3], [aw * 0.36, 0.04, -ain], [-aw * 0.36, 0.04, -ain], [mul(CAVEW, 1.6), mul(CAVEW, 1.6), CAVEW, CAVEW], [0, 1, 0], false);
}
// a rock (the cave's foot, the shoal's rocks awash): a jittered icosahedron from the seabed to `top` above the water
const ICO = (() => { const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position.array, out = []; for (let i = 0; i < p.length; i += 9) out.push([[p[i], p[i + 1], p[i + 2]], [p[i + 3], p[i + 4], p[i + 5]], [p[i + 6], p[i + 7], p[i + 8]]]); g.dispose(); return out; })();
function rock(m, s, y, top, water, seed) {   // (heights in the item's frame; water: the sea's level in it)
  const H = Math.max(0.6, top - y), cy = (y + top) / 2, R = s / 2, J = (q) => { const k = hash(q[0] * 3.1 + seed, q[1] * 5.7 + q[2] * 2.3) * 0.35 + 0.82; return [q[0] * R * k, cy + q[1] * H / 2 * (q[1] > 0 ? 1 : 1.05), q[2] * R * k * 0.9]; };
  for (const [a, b, c] of ICO) { const A = J(a), B2 = J(b), C2 = J(c), my = (A[1] + B2[1] + C2[1]) / 3, cl = mul(my < water + 0.25 ? TUFFD : TUFF, 0.75 + 0.3 * hash(A[0] + seed, C2[2])); m.tri(A, B2, C2, cl); }
}
// ---- the car ferry (m08): one merged geometry, bow along local +x, waterline at y = 0, plain livery (white over a blue
// band and a red bottom, no name); the stern ramp is the last vertices (ramp.start, ramp.count), stored in its own frame
// (along it, through it, across) so the game turns it about the hinge (ferryRamp) ----
export function ferryGeometry(L, B) {
  const m = new MB({}, 0).frame(), WH = col('#f1f0ea'), BL = col('#24406b'), RED = col('#8a2e24'), DK = col('#1b2228'), GL = col('#22313b'), GREY = col('#9aa0a3');
  const hl = L / 2, hb = B / 2, yD = 7.3, x1 = hl - 13, plan = [[-hl, -hb], [x1, -hb], [hl - 4, -hb * 0.55], [hl, 0], [hl - 4, hb * 0.55], [x1, hb], [-hl, hb]];
  const bands = [[-3, 0.3, RED], [0.3, 2.2, BL], [2.2, yD, WH], [yD, yD + 1.1, WH]];
  for (let i = 0; i < plan.length - 1; i++) { const [ax, az] = plan[i], [bx, bz] = plan[i + 1], nx = bz - az, nz = -(bx - ax);
    for (const [y0, y1, c] of bands) m.qf([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], c, [nx, 0, nz], false); }
  // the stern: white with the car deck's opening; the decks over the hull
  m.qf([-hl, -3, -hb], [-hl, -3, hb], [-hl, 2.8, hb], [-hl, 2.8, -hb], RED, [-1, 0, 0], false);
  m.qf([-hl, 2.8, -hb], [-hl, 2.8, -hb + 2], [-hl, yD + 1.1, -hb + 2], [-hl, yD + 1.1, -hb], WH, [-1, 0, 0], false); m.qf([-hl, 2.8, hb - 2], [-hl, 2.8, hb], [-hl, yD + 1.1, hb], [-hl, yD + 1.1, hb - 2], WH, [-1, 0, 0], false);
  m.qf([-hl, 7.0, -hb + 2], [-hl, 7.0, hb - 2], [-hl, yD + 1.1, hb - 2], [-hl, yD + 1.1, -hb + 2], WH, [-1, 0, 0], false);
  m.qf([-hl + 0.6, 2.8, -hb + 2], [-hl + 0.6, 2.8, hb - 2], [-hl + 0.6, 7.0, hb - 2], [-hl + 0.6, 7.0, -hb + 2], DK, [-1, 0, 0], false);
  for (const sd of [-1, 1]) m.qf([-hl, 2.8, sd * (hb - 2)], [-hl + 0.6, 2.8, sd * (hb - 2)], [-hl + 0.6, 7.0, sd * (hb - 2)], [-hl, 7.0, sd * (hb - 2)], DK, [0, 0, -sd], false);
  for (let i = 1; i < plan.length - 2; i++) m.qf([plan[0][0], yD + 1.1, plan[0][1]], [plan[i][0], yD + 1.1, plan[i][1]], [plan[i + 1][0], yD + 1.1, plan[i + 1][1]], [plan[i + 1][0], yD + 1.1, plan[i + 1][1]], col('#8d8f86'), [0, 1, 0], false);
  // the superstructure: two decks of saloons with window bands, the bridge and its wings, a funnel aft, a mast
  const sx0 = -hl + 16, sx1 = hl - 16, hw = hb - 1.2, y1 = yD + 1.1;
  m.box((sx0 + sx1) / 2, y1 + 1.4, 0, (sx1 - sx0) / 2, 1.4, hw, WH); m.box((sx0 + sx1) / 2 + 0.01, y1 + 1.55, 0, (sx1 - sx0) / 2 - 0.6, 0.45, hw + 0.02, GL, 0, 1 | 2 | 4);
  m.box((sx0 + sx1) / 2 + 4, y1 + 4.0, 0, (sx1 - sx0) / 2 - 6, 1.2, hw - 1, WH); m.box((sx0 + sx1) / 2 + 4.01, y1 + 4.15, 0, (sx1 - sx0) / 2 - 6.5, 0.38, hw - 0.98, GL, 0, 1 | 2 | 4);
  m.box(sx1 - 6, y1 + 6.3, 0, 3.2, 1.1, hb + 0.4, WH); m.box(sx1 - 2.79, y1 + 6.45, 0, 0.02, 0.5, hb + 0.1, GL, 0, 4); m.box(sx1 - 6, y1 + 7.45, 0, 3.4, 0.08, hb + 0.5, GREY, 0, 16);
  m.box(sx0 + 7, y1 + 6.2, 0, 2.2, 3.4, 1.6, WH); m.box(sx0 + 7, y1 + 8.6, 0, 2.21, 0.5, 1.61, BL); m.box(sx0 + 7, y1 + 9.65, 0, 2.0, 0.08, 1.4, DK, 0, 16);
  m.cyl(sx1 - 8, y1 + 7.5, 0, 0.12, 0.08, 4.5, GREY, 5, false);
  for (const sd of [-1, 1]) for (let k = 0; k < 5; k++) m.box(sx0 + 4 + k * 6.5, y1 + 3.0, sd * (hw - 0.3), 0.9, 0.35, 0.3, col('#d86a2a'), 0, 63);   // the lifeboat canisters along the boat deck
  const ship = m.P.length / 3;
  // the stern ramp in its own frame: x along it (0 at the hinge .. 5 m), y through it (its deck at 0, the slab under it
  // to +0.35, the rails over it to -0.6: the frame is turned so that +y points down when the ramp lies on the mole), z across
  const r = new MB({}, 0).frame(), RL = 5, RW = hb - 2.3;
  r.box(RL / 2, 0.175, 0, RL / 2, 0.175, RW, col('#5f6467')); for (let k = 0; k < 9; k++) r.box(0.3 + k * 0.55, -0.015, 0, 0.04, 0.015, RW - 0.1, col('#3f4447'), 0, 32);
  r.box(RL / 2, -0.3, -RW + 0.1, RL / 2, 0.3, 0.06, col('#c9cbc9'), 0, 63 - 16); r.box(RL / 2, -0.3, RW - 0.1, RL / 2, 0.3, 0.06, col('#c9cbc9'), 0, 63 - 16);
  const base = m.P.length / 3; for (const a of ['P', 'N', 'K']) m[a].push(...r[a]); for (const i of r.I) m.I.push(base + i);
  return { geometry: m.geometry(), ramp: { start: ship, count: r.P.length / 3, P: Float32Array.from(r.P), N: Float32Array.from(r.N), hinge: [-hl, 2.8], len: RL } };
}
// turn the ramp: angle 0 lying out from the stern onto the mole (slightly down), 1 raised against the stern
export function ferryRamp(geo, ramp, up) {
  const phi = Math.PI + 0.04 - (Math.PI / 2 + 0.04) * up, c = Math.cos(phi), sn = Math.sin(phi), [hx, hy] = ramp.hinge, P = geo.attributes.position, N = geo.attributes.normal, pa = P.array, na = N.array;
  for (let i = 0; i < ramp.count; i++) { const a = ramp.P[i * 3], t = ramp.P[i * 3 + 1], zz = ramp.P[i * 3 + 2], o = (ramp.start + i) * 3, nx = ramp.N[i * 3], ny = ramp.N[i * 3 + 1];
    pa[o] = hx + a * c - t * sn; pa[o + 1] = hy + a * sn + t * c; pa[o + 2] = zz; na[o] = nx * c - ny * sn; na[o + 1] = nx * sn + ny * c; na[o + 2] = ramp.N[i * 3 + 2]; }
  P.clearUpdateRanges(); P.addUpdateRange(ramp.start * 3, ramp.count * 3); P.needsUpdate = true; N.clearUpdateRanges(); N.addUpdateRange(ramp.start * 3, ramp.count * 3); N.needsUpdate = true;
}

function placeItem(m, it) {
  switch (it.t) {
    case 'pdoor': { const f0 = Math.max(0, it.f0);
      if (it.style === 'civic') { const h = Math.min(it.h, 2.6), PZ = 0.55, ST2 = col('#d6cdb8');   // a stone portal standing out from the wall, past the facade's shutters
        doorway(m, it.w, h, f0, col('#3a2a1f'), { jamb: 0.36, depth: PZ, recess: PZ - 0.05, leaves: 2, stone: ST2 });
        m.box(0, f0 + h + 0.32, PZ / 2 + 0.03, it.w / 2 + 0.5, 0.07, PZ / 2 + 0.05, ST2);   // its cornice
        m.box(0, f0 + h - 0.36, PZ - 0.04, it.w / 2 - 0.05, 0.3, 0.01, GLASSD, 0, 1);   // the fanlight
        for (let k = -2; k <= 2; k++) m.box(k * it.w / 5, f0 + h - 0.36, PZ - 0.025, 0.012, 0.3, 0.01, col('#20242a'), 0, 1);
        if (f0 < 0.3) m.box(0, 0.08, PZ + 0.3, it.w / 2 + 0.6, 0.08, 0.32, col('#c9c0ac'), 0, 1 | 4 | 8 | 16); }
      else if (it.style === 'stair') doorway(m, it.w, it.h, f0, col('#5a3d28'), { jamb: 0.16 });
      else { doorway(m, it.w, it.h, f0, col('#2f5d50'), { jamb: 0.2 }); m.box(0, f0 + it.h + 0.55, 0.05, 0.12, 0.08, 0.05, col('#e9c46a')); }   // a house number tile
      break; }
    case 'psign': { const y = it.y1, bg = col(it.bg), fg = col(it.fg);
      if (it.hang) {   // an iron bracket out of the wall and a board hanging from it, lettered on both faces
        const out = 0.8; m.box(0, y + 0.08, out / 2, 0.015, 0.015, out / 2, IRON); m.box(0, y - 0.12, 0.08, 0.015, 0.12, 0.015, IRON); m.qf([0, y - 0.24, 0.02], [0, y - 0.24, 0.05], [0, y + 0.07, out * 0.7], [0, y + 0.07, out * 0.68], IRON, [1, 0, 0], false);
        const bw = it.w, bh = 0.56, cz = out * 0.55, cy = y - 0.08 - bh / 2; for (const cx of [-bw * 0.35, bw * 0.35]) m.box(0, y + 0.0, cz + cx, 0.006, 0.08, 0.006, IRON, 0, 15);
        const T = m.T, wp = m.w([0, 0, cz]);
        for (const side of [1, -1]) { m.frame(wp[0], T.y, wp[2], Math.atan2(T.sn, T.c) + side * Math.PI / 2);
          m.box(0, cy, 0, bw / 2, bh / 2, 0.016, bg, 0, side > 0 ? 1 | 4 | 8 | 16 | 32 : 1); m.box(0, cy, 0.017, bw / 2 - 0.02, bh / 2 - 0.02, 0.002, mul(fg, 0.9), 0, 1); m.box(0, cy, 0.02, bw / 2 - 0.035, bh / 2 - 0.035, 0.002, bg, 0, 1);
          letters(m, it.text, 0, cy - 0.13, 0.024, (bw - 0.12) / (it.text.length * 4 - 1), fg); if (it.icon === 'scissors') picture(m, SCISSORS, 0, cy + 0.09, 0.024, 0.026, mul(fg, 0.8)); }
        m.T = T; }
      else { const bw = it.w, bh = 0.32, z = it.z0 || 0; m.box(0, y, z + 0.03, bw / 2, bh / 2, 0.03, bg); m.box(0, y, z + 0.062, bw / 2 - 0.03, bh / 2 - 0.03, 0.002, mul(bg, 0.94), 0, 1); letters(m, it.text, 0, y, z + 0.066, Math.min(0.05, (bw - 0.16) / (it.text.length * 4 - 1)), fg); }
      break; }
    case 'pflag': { const y = it.y1, a = 0.7, L = 2.3, dy = Math.sin(a), dz = Math.cos(a);   // a pole out and up from a wall bracket, the flag hanging from its outer half
      m.box(0, y, 0.06, 0.06, 0.1, 0.06, IRON);
      for (let k = 0; k < 6; k++) { const t0 = k / 6 * L, t1 = (k + 1) / 6 * L; m.qf([-0.02, y + dy * t0, 0.06 + dz * t0], [0.02, y + dy * t0, 0.06 + dz * t0], [0.02, y + dy * t1, 0.06 + dz * t1], [-0.02, y + dy * t1, 0.06 + dz * t1], col('#d8d8d4'), [0, -dz, dy], false);
        m.qf([0.02, y + dy * t0 + 0.03, 0.06 + dz * t0], [-0.02, y + dy * t0 + 0.03, 0.06 + dz * t0], [-0.02, y + dy * t1 + 0.03, 0.06 + dz * t1], [0.02, y + dy * t1 + 0.03, 0.06 + dz * t1], col('#e8e8e4'), [0, 1, 0], false); }
      m.box(0, y + dy * L + 0.04, 0.06 + dz * L, 0.04, 0.04, 0.04, BRASS);
      // the flag: three upright bands, no emblem; it sways from the pole (the props shader's laundry motion)
      // the hoist along the pole (green at it), the fly hanging below in three bands
      const T = m.T, nx = T.c, nz = -T.sn, BANDS = ['#009246', '#f1f2f1', '#ce2b37'].map(col), hoist = 0.8, fly = 1.2, ta = L - hoist - 0.08, tb = L - 0.08;
      for (let bnd = 0; bnd < 3; bnd++) for (const sd of [1, -1]) { const d0 = fly * bnd / 3, d1 = fly * (bnd + 1) / 3, P = (t, d) => m.w([0, y + dy * t - d, 0.06 + dz * t]);
        const v = [[ta, d0], [tb, d0], [tb, d1], [ta, d1]].map(([t, d]) => { kindOf(m, 2, nx, nz, d / fly * 0.9, 1.7); return m.v(P(t, d), [nx * sd, 0, nz * sd], mul(BANDS[bnd], sd > 0 ? 1 : 0.9), true); });
        if (sd > 0) m.I.push(v[0], v[2], v[1], v[0], v[3], v[2]); else m.I.push(v[0], v[1], v[2], v[0], v[2], v[3]); }
      kindOf(m, 0); break; }
    case 'pportal': { const W = it.w, H = it.h, f0 = Math.max(0, it.f0), D2 = 0.5, ST = col('#b9a47f');   // a deep stone doorway, the doors open back against the wall
      for (const sx of [-1, 1]) { m.box(sx * (W / 2 + 0.2), (f0 + H + 0.25) / 2, D2 / 2, 0.2, (f0 + H + 0.25) / 2, D2 / 2, ST, 0, 1 | 4 | 8 | 16); }
      m.box(0, f0 + H + 0.25, D2 / 2, W / 2 + 0.42, 0.25, D2 / 2, mul(ST, 1.04), 0, 1 | 4 | 8 | 16 | 32); m.box(0, f0 + H + 0.25, D2 + 0.005, 0.16, 0.24, 0.006, mul(ST, 0.9), 0, 1);
      m.box(0, f0 + H / 2, 0.02, W / 2, H / 2, 0.02, col('#0d0b0a'), 0, 1);   // the dark of the workshop
      m.box(0, f0 + 0.005, D2 / 2, W / 2, 0.005, D2 / 2, col('#3a3128'), 0, 16);
      { const T = m.T, yw = Math.atan2(T.sn, T.c), LW = W / 2 - 0.02;
        for (const sx of [-1, 1]) { const a = 0.32, hx = sx * (W / 2 + 0.4), hz = D2, cx = hx + sx * Math.cos(a) * LW / 2, cz = hz - Math.sin(a) * LW / 2, wp = m.w([cx, 0, cz]);   // hinged at the jamb's front, resting back toward the wall
          m.frame(wp[0], T.y, wp[2], yw - sx * a); m.box(0, f0 + H / 2, 0, LW / 2, H / 2, 0.03, col('#6b4a2e'), 0, 2 | 4 | 8 | 16);
          for (let k = 0; k < 6; k++) m.box(-LW / 2 + (k + 0.5) * LW / 6, f0 + H / 2, 0.031, LW / 12 - 0.006, H / 2 - 0.01, 0.002, mul(col('#6b4a2e'), 0.88 + 0.12 * (k % 2)), 0, 1);   // planks
          for (const py of [0.2, 0.5, 0.8]) m.box(0, f0 + H * py, 0.038, LW / 2 - 0.05, 0.03, 0.006, IRON, 0, 1); m.T = T; } }
      // the float inside: a timber base on trestles, its carrying poles toward the door, a garden of greens round a robed
      // figure, loaves of bread along the front (Garden float of the Misteri)
      const by = f0 + 0.6, WOODF = col('#6b4a2e');
      m.box(0, by + 0.22, 0.24, 0.95, 0.22, 0.2, WOODF, 0, 1 | 4 | 8 | 16); m.box(0, by + 0.46, 0.24, 0.98, 0.03, 0.22, mul(WOODF, 1.2));
      for (const sx of [-0.62, 0.62]) { m.box(sx, by + 0.3, 0.3, 0.05, 0.05, 0.26, mul(WOODF, 1.15)); m.box(sx, by - 0.3, 0.24, 0.04, 0.3, 0.04, mul(WOODF, 0.8), 0, 1 | 4 | 8); }
      const GR = [col('#3d5a2a'), col('#4f7034'), col('#2f4a25')];
      for (let k = 0; k < 7; k++) { const x = -0.8 + k * 0.27, h = 0.25 + 0.2 * Math.abs(Math.sin(k * 2.3)); m.box(x, by + 0.49 + h / 2, 0.22 + 0.04 * Math.sin(k), 0.15, h / 2, 0.12, GR[k % 3], 0, 1 | 4 | 8 | 16); }
      m.box(0.15, by + 1.15, 0.2, 0.17, 0.45, 0.1, col('#e9e2d2'), 0, 1 | 4 | 8 | 16); m.box(0.15, by + 1.72, 0.2, 0.1, 0.12, 0.08, col('#c99a7a'), 0, 1 | 4 | 8 | 16);
      m.box(-0.45, by + 1.2, 0.18, 0.05, 0.42, 0.05, BARK, 0, 1 | 4 | 8); m.box(-0.45, by + 1.65, 0.19, 0.32, 0.22, 0.1, GR[1], 0, 1 | 4 | 8 | 16 | 32);
      for (let k = 0; k < 6; k++) m.box(-0.72 + k * 0.29, by + 0.56, 0.41, 0.11, 0.06, 0.06, col('#c8913f'), 0, 1 | 4 | 8 | 16);
      m.box(0, f0 + H * 0.55, 0.03, W / 2, 0.012, 0.01, col('#3a2e26'), 0, 1); m.box(0.85, f0 + 0.9, 0.06, 0.25, 0.9, 0.04, col('#2a221c'), 0, 1 | 4 | 8);   // a shelf at the back, a cupboard
      break; }
    case 'pbalc': { const y = it.fy, w = it.w, dp = it.dp, rail = it.rail, ST = col('#d2c8b2'), SH = col('#2f5d50');
      // the French window behind it (over whatever the facade had in that bay), shutters open flat
      m.box(0, y + 1.17, 0.04, 0.62, 1.2, 0.03, col('#e9e3d6'), 0, 1); m.box(0, y + 1.14, 0.075, 0.5, 1.12, 0.01, GLASSD, 0, 1); m.box(0, y + 1.14, 0.09, 0.025, 1.12, 0.008, col('#e9e3d6'), 0, 1);
      for (const sx of [-1, 1]) m.box(sx * 0.98, y + 1.14, 0.08, 0.3, 1.12, 0.02, SH, 0, 1 | 4 | 8);
      m.box(0, y - 0.07, dp / 2 + 0.05, w / 2, 0.07, dp / 2, ST);
      for (const sx of [-w / 2 + 0.2, w / 2 - 0.2]) for (let k = 0; k < 3; k++) m.box(sx, y - 0.19 - k * 0.09, 0.05 + (0.5 - k * 0.15) / 2, 0.05, 0.045, (0.5 - k * 0.15) / 2, mul(ST, 0.92), 0, 1 | 4 | 8 | 32);   // stepped stone brackets
      const ry = y + rail; m.box(0, ry, dp, w / 2, 0.025, 0.025, IRON); for (const sx of [-1, 1]) m.box(sx * (w / 2 - 0.02), ry, dp / 2 + 0.05, 0.02, 0.025, dp / 2, IRON);
      for (let x = -w / 2 + 0.06; x <= w / 2 - 0.05; x += 0.11) m.box(x, y + rail / 2, dp, 0.008, rail / 2, 0.008, IRON, 0, 15);
      for (let z = 0.15; z < dp; z += 0.11) for (const sx of [-1, 1]) m.box(sx * (w / 2 - 0.02), y + rail / 2, z, 0.008, rail / 2, 0.008, IRON, 0, 15);
      // geraniums along the rail, a chair
      for (let k = 0; k < 4; k++) { const x = -w / 2 + 0.3 + k * (w - 0.6) / 3; m.cyl(x, y, dp - 0.2, 0.1, 0.13, 0.22, TERRA, 7, false); for (let j = 0; j < 5; j++) m.box(x + Math.sin(j * 2.4 + k) * 0.08, y + 0.3 + (j % 2) * 0.06, dp - 0.2 + Math.cos(j * 2.4 + k) * 0.08, 0.05, 0.04, 0.05, j % 2 ? col('#c23a3a') : col('#3d5a2a')); }
      { const cx = w / 2 - 0.45, cz = 0.4; m.box(cx, y + 0.45, cz, 0.2, 0.02, 0.2, col('#7d5c3e')); for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) m.box(cx + lx, y + 0.22, cz + lz, 0.015, 0.22, 0.015, col('#5a3d28'), 0, 15); m.box(cx, y + 0.7, cz - 0.19, 0.2, 0.25, 0.015, col('#7d5c3e')); }
      break; }
    case 'pchurch': { const W = it.W, H = it.H, dp = it.dp, b0 = it.base, y0 = Math.max(0, it.door), PED = W * 0.22;   // a plain church front: plinth, pilasters, entablature, pediment, oculus, portal, a cross
      m.box(0, (b0 + H) / 2, dp / 2, W / 2, (H - b0) / 2, dp / 2, STUCCO, 0, 1 | 2 | 4 | 8);
      { const pw = (W / 2 + 0.04 - 1.3) / 2; for (const sx of [-1, 1]) m.box(sx * (1.3 + pw), (b0 + y0 + 0.9) / 2, dp + 0.04, pw, (y0 + 0.9 - b0) / 2, 0.04, col('#b9ae98'), 0, 1 | 4 | 8 | 16);   // the plinth, either side of the portal
        m.box(0, (b0 + y0) / 2, dp + 0.04, 1.3, (y0 - b0) / 2, 0.04, col('#b9ae98'), 0, 1); }
      for (const x of [-W / 2 + 0.3, -W * 0.2, W * 0.2, W / 2 - 0.3]) m.box(x, (y0 + 0.9 + H - 0.9) / 2, dp + 0.05, 0.25, (H - 0.9 - y0 - 0.9) / 2, 0.05, mul(STUCCO, 1.05), 0, 1 | 4 | 8);
      m.box(0, H - 0.6, dp + 0.08, W / 2 + 0.12, 0.3, 0.08, col('#d8ccb0'), 0, 1 | 4 | 8 | 32); m.box(0, H - 0.12, dp + 0.14, W / 2 + 0.2, 0.12, 0.14, col('#cfc3a8'), 0, 1 | 4 | 8 | 16 | 32);
      // the pediment: a triangle with raking cornices
      { const L = [-W / 2, H, dp], Rr = [W / 2, H, dp], A = [0, H + PED, dp]; m.tri(L, Rr, A, mul(STUCCO, 0.98)); m.tri([W / 2, H, 0], [-W / 2, H, 0], [0, H + PED, 0], mul(STUCCO, 0.9));
        for (const sx of [-1, 1]) { const a = [sx * (W / 2 + 0.2), H, dp + 0.16], b = [0, H + PED + 0.12, dp + 0.16], a2 = [a[0], H + 0.2, dp + 0.16], b2 = [0, H + PED + 0.32, dp + 0.16], c = col('#cfc3a8');
          m.qf(a, b, b2, a2, c, [0, 0, 1], false); m.qf(a2, b2, [0, H + PED + 0.32, 0], [a[0], H + 0.2, 0], mul(c, 1.05), [sx * PED, W / 2, 0], false); }
        m.qf([-W / 2, H, 0], [-W / 2, H, dp], [0, H + PED, dp], [0, H + PED, 0], mul(STUCCO, 0.94), [-PED, W / 2, 0], false); m.qf([W / 2, H, dp], [W / 2, H, 0], [0, H + PED, 0], [0, H + PED, dp], mul(STUCCO, 0.94), [PED, W / 2, 0], false); }
      // the cross on the apex (iron), the oculus, the portal
      { const cy = H + PED + 0.3; m.box(0, cy + 0.8, dp / 2, 0.06, 0.8, 0.06, IRON); m.box(0, cy + 1.15, dp / 2, 0.38, 0.06, 0.06, IRON); m.box(0, cy, dp / 2, 0.22, 0.1, 0.22, col('#cfc3a8')); }
      { const oy = y0 + 3.5 + (H - y0 - 3.5) * 0.55, r = 0.62;
        const ring = (rr, zz, cl) => { const b = m.P.length / 3; for (let k = 0; k <= 16; k++) { const a = k / 16 * 6.2832; m.v([Math.cos(a) * rr, oy + Math.sin(a) * rr, zz], [0, 0, 1], cl); } const ct = m.v([0, oy, zz], [0, 0, 1], cl); for (let k = 0; k < 16; k++) m.I.push(ct, b + k, b + k + 1); };
        ring(r + 0.16, dp + 0.03, col('#d8ccb0')); ring(r, dp + 0.05, GLASSD); }
      doorway(m, 1.9, 3.3, y0, col('#3b2618'), { jamb: 0.3, depth: 0.16, z0: dp, recess: 0.06, leaves: 2, stone: col('#d8ccb0'), noStep: true });
      for (let k = 0; k < 4; k++) for (const sx of [-0.62, -0.28, 0.28, 0.62]) m.box(sx, y0 + 0.6 + k * 0.7, dp + 0.1, 0.025, 0.025, 0.02, IRON);
      break; }
    case 'pbar': { const W = it.w, Dd = it.d, H = 2.65, th = it.theme === 'tano' ? { wall: col('#e2c48e'), awn: col('#2f6b4f'), trim: col('#f3efe4'), board: col('#2f4a3a'), ink: col('#f3e9cf') } : { wall: col('#f1e4da'), awn: col('#d9788d'), trim: col('#f7f3ec'), board: col('#7a3b4b'), ink: col('#f7ecd8') };
      // the pavilion: walls, a counter opening on the front (+z) between a lower panel and the board, a roof that overhangs
      m.box(0, H / 2, 0, W / 2, H / 2, Dd / 2, th.wall, 0, 2 | 4 | 8); const ow = W - 1.2;
      for (const sx of [-1, 1]) m.box(sx * (W / 2 - 0.3), H / 2, Dd / 2 - 0.05, 0.3, H / 2, 0.05, th.wall, 0, 1 | 4 | 8);
      m.box(0, 0.5, Dd / 2 - 0.05, ow / 2, 0.5, 0.05, mul(th.wall, 0.95), 0, 1); m.box(0, 2.35, Dd / 2 - 0.05, ow / 2, 0.3, 0.05, th.wall, 0, 1 | 32);
      m.box(0, 1.04, Dd / 2 + 0.12, ow / 2 + 0.1, 0.04, 0.2, col('#8a6a48'));   // the counter
      m.box(0, 1.6, -Dd / 2 + 0.12, W / 2 - 0.1, 1.0, 0.02, col('#3a2c25'), 0, 1); m.box(0, 0.5, 0, W / 2 - 0.1, 0.5, Dd / 2 - 0.15, col('#2b211c'), 0, 16);   // the dim inside
      m.box(-ow / 4, 1.3, -Dd / 2 + 0.4, 0.32, 0.26, 0.22, col('#c9ccce')); m.box(-ow / 4, 1.62, -Dd / 2 + 0.4, 0.3, 0.06, 0.2, col('#8c9092'));   // the coffee machine
      for (let k = 0; k < 6; k++) m.box(-ow / 4 - 0.25 + k * 0.1, 1.72, -Dd / 2 + 0.42, 0.03, 0.035, 0.03, col('#f4f1ea'));   // cups on top
      m.box(ow / 4, 1.22, Dd / 2 - 0.32, 0.55, 0.16, 0.2, col('#3a4a4f')); m.box(ow / 4, 1.36, Dd / 2 - 0.32, 0.53, 0.01, 0.18, col('#e9d6b0'), 0, 16);   // the pastry case
      for (let k = 0; k < 8; k++) m.box(ow / 4 - 0.42 + k * 0.12, 1.4, Dd / 2 - 0.32 + (k % 2 ? 0.06 : -0.06), 0.045, 0.025, 0.035, col('#d9a24c'));
      m.box(0, H + 0.06, 0, W / 2 + 0.3, 0.06, Dd / 2 + 0.3, mul(th.trim, 0.95)); m.box(0, H + 0.14, 0, W / 2 + 0.1, 0.03, Dd / 2 + 0.1, col('#9a8a78'), 0, 16);
      // the name board along the front under the roof, and the striped awning over the counter
      m.box(0, H - 0.2, Dd / 2 + 0.06, W / 2 - 0.05, 0.2, 0.03, th.board, 0, 1 | 4 | 8 | 16 | 32); letters(m, it.name, 0, H - 0.2, Dd / 2 + 0.095, Math.min(0.045, (W - 0.3) / (it.name.length * 4 - 1)), th.ink);
      const ns = 10; for (let j = 0; j < ns; j++) { const x0 = -ow / 2 - 0.15 + (ow + 0.3) * j / ns, x1 = -ow / 2 - 0.15 + (ow + 0.3) * (j + 1) / ns, c = j % 2 ? th.trim : th.awn;
        m.qf([x0, 2.32, Dd / 2 + 0.1], [x1, 2.32, Dd / 2 + 0.1], [x1, 1.98, Dd / 2 + 1.05], [x0, 1.98, Dd / 2 + 1.05], c, [0, 0.9, 0.4], false); m.qf([x0, 1.98, Dd / 2 + 1.05], [x1, 1.98, Dd / 2 + 1.05], [x1, 1.82, Dd / 2 + 1.07], [x0, 1.82, Dd / 2 + 1.07], mul(c, 0.9), [0, 0, 1], false); }
      // a lamp each side of the opening (they glow after dark), a menu board on the wall: a cup and CAFFE
      for (const sx of [-1, 1]) { m.box(sx * (ow / 2 + 0.3), 2.1, Dd / 2 + 0.08, 0.05, 0.07, 0.05, IRON); kindOf(m, 3); m.box(sx * (ow / 2 + 0.3), 1.98, Dd / 2 + 0.1, 0.06, 0.07, 0.06, col('#ffd79a')); kindOf(m, 0); }
      { const T = m.T, wp = m.w([W / 2 + 0.005, 0, 0]); m.frame(wp[0], T.y, wp[2], Math.atan2(T.sn, T.c) + Math.PI / 2);
        m.box(0, 1.45, 0.02, 0.4, 0.5, 0.02, col('#27302d'), 0, 1); picture(m, CUP, 0, 1.62, 0.045, 0.045, col('#efe7d6')); letters(m, 'CAFFE', 0, 1.18, 0.045, 0.03, col('#efe7d6')); m.T = T; }
      break; }
    case 'pstore': { const L = it.L, Dd = it.d, H = it.h, n = it.n, cw = it.cw, WALL = col('#d6d3ca'), STEEL = col('#a9adb0'), BLUE = col('#2a4a6a');
      m.box(0, H / 2, 0, L / 2, H / 2, Dd / 2, WALL, 0, 1 | 2 | 4 | 8); m.box(0, 0.45, 0, L / 2 + 0.02, 0.45, Dd / 2 + 0.02, col('#3d6584'), 0, 1 | 2 | 4 | 8);   // rendered blockwork over a painted blue plinth
      m.box(0, H - 0.12, 0, L / 2 + 0.03, 0.12, Dd / 2 + 0.03, col('#b7b4ab'), 0, 1 | 2 | 4 | 8);
      // fish crates stacked by the end doors, a hose on its reel
      for (const [cx2, k0] of [[-L / 2 + 0.55, 5], [L / 2 - 0.6, 3]]) for (let k = 0; k < k0; k++) m.box(cx2, 0.13 + k * 0.25, Dd / 2 + 0.45, 0.3, 0.12, 0.2, k % 2 ? col('#2f6fa0') : col('#d9dde0'), 0, 1 | 4 | 8 | 16);
      m.cyl(-L / 2 + 0.2 + 2.5 * cw - 0.2, 1.1, Dd / 2 + 0.12, 0.25, 0.25, 0.12, col('#3f6f3a'), 10);
      // a low-pitched roof of corrugated sheet over the cells
      { const yE = H + 0.05, yR = H + 0.55, o = 0.35; for (const sd of [1, -1]) m.qf([-L / 2 - o, yE, sd * (Dd / 2 + o)], [L / 2 + o, yE, sd * (Dd / 2 + o)], [L / 2 + o, yR, 0], [-L / 2 - o, yR, 0], col('#7a7f82'), [0, 1, sd * 0.4], false);
        for (const sx of [-1, 1]) { const a = [sx * L / 2, H, Dd / 2], b = [sx * L / 2, H, -Dd / 2], c = [sx * L / 2, yR - 0.05, 0]; if (sx > 0) m.tri(a, b, c, WALL); else m.tri(b, a, c, WALL); } }
      for (let k = 0; k < n; k++) { const x = -L / 2 + 0.2 + (k + 0.5) * cw;
        // an insulated door on its rail, a CELLA board over it, a bulkhead lamp
        m.box(x, 1.15, Dd / 2 + 0.06, 0.68, 1.15, 0.05, col('#c3d0d6')); m.box(x, 1.15, Dd / 2 + 0.115, 0.6, 1.07, 0.004, col('#b5c4cb'), 0, 1);
        m.box(x + 0.5, 1.1, Dd / 2 + 0.13, 0.025, 0.12, 0.02, STEEL); m.box(x, 2.38, Dd / 2 + 0.08, 0.9, 0.04, 0.06, STEEL);
        m.box(x, 2.72, Dd / 2 + 0.03, 0.62, 0.17, 0.02, col('#f4f4f0')); letters(m, 'CELLA ' + (k + 1), x, 2.72, Dd / 2 + 0.054, 0.028, BLUE);
        m.box(x - 0.95, 2.55, Dd / 2 + 0.05, 0.06, 0.05, 0.05, IRON); kindOf(m, 3); m.box(x - 0.95, 2.48, Dd / 2 + 0.07, 0.07, 0.04, 0.06, col('#fff2d0')); kindOf(m, 0);
        // the cooling unit on the back wall
        m.box(x + 1.3, 2.4, -Dd / 2 - 0.3, 0.45, 0.35, 0.3, col('#cfd3d5')); m.cyl(x + 1.3, 2.4, -Dd / 2 - 0.62, 0.26, 0.26, 0.02, col('#3c4246'), 10); }
      // the ice hatch at the back of the slip's cell, a chute to the quay
      { const x = -L / 2 + 0.2 + (it.slip + 0.5) * cw; m.box(x, 1.5, -Dd / 2 - 0.03, 0.6, 0.6, 0.03, STEEL); m.box(x, 1.5, -Dd / 2 - 0.065, 0.5, 0.5, 0.006, mul(STEEL, 0.85), 0, 2);
        for (const sx of [-0.45, 0.45]) m.box(x + sx, 1.5, -Dd / 2 - 0.09, 0.03, 0.08, 0.03, IRON);
        m.qf([x - 0.55, 0.9, -Dd / 2 - 0.05], [x + 0.55, 0.9, -Dd / 2 - 0.05], [x + 0.55, 0.12, -Dd / 2 - 1.2], [x - 0.55, 0.12, -Dd / 2 - 1.2], STEEL, [0, 0.8, -0.6], false);
        letters(m, 'CELLA 3', x, 2.25, -Dd / 2 - 0.004, 0.026, BLUE); }
      // the side wall's name, painted in the render
      { const T = m.T, wp = m.w([-L / 2 - 0.005, 0, 0]); m.frame(wp[0], T.y, wp[2], Math.atan2(T.sn, T.c) - Math.PI / 2); letters(m, 'CELLE FRIGO', 0, 2.6, 0.004, 0.06, BLUE); m.T = T; }
      break; }
    case 'pgate': { const w = it.w, h = it.h, ST = col('#cdbf9f');   // stone posts with caps, an iron gate open into the garden
      for (const sx of [-1, 1]) { m.box(sx * (w / 2 + 0.22), h / 2 - 0.2, 0, 0.22, h / 2 + 0.2, 0.24, ST); m.box(sx * (w / 2 + 0.22), h + 0.05, 0, 0.27, 0.06, 0.29, mul(ST, 1.08)); m.cyl(sx * (w / 2 + 0.22), h + 0.11, 0, 0.12, 0.05, 0.18, mul(ST, 1.05), 8); }
      for (const sx of [-1, 1]) { const lw = w / 2 - 0.02, a = sx > 0 ? 1.15 : 1.35, hx = sx * w / 2, dx = -sx * Math.cos(a), dz = -Math.sin(a), P = (t, yy) => [hx + dx * t, yy, dz * t];
        for (const yy of [0.12, h * 0.5, h - 0.15]) m.qf(P(0, yy - 0.02), P(lw, yy - 0.02), P(lw, yy + 0.02), P(0, yy + 0.02), IRON, [dz, 0, -dx], false);
        for (let t = 0.02; t <= lw; t += 0.12) { const p = P(t, 0); m.box(p[0], 0.08 + (h - 0.1) / 2, p[2], 0.009, (h - 0.1) / 2, 0.009, IRON, 0, 15); m.box(p[0], h - 0.02, p[2], 0.018, 0.04, 0.018, IRON, 0, 31); } }
      break; }
    case 'pkeysafe': { const y = it.y1, ST = col('#4a4f53'), PL = col('#f2efe7'), INK = col('#1f4e79');   // a new key safe screwed to the wall, the agency's card plate under it
      m.box(0, y, 0.035, 0.055, 0.07, 0.035, ST, 0, 1 | 4 | 8 | 16 | 32); m.box(0, y + 0.012, 0.071, 0.042, 0.045, 0.002, mul(ST, 1.35), 0, 1);
      for (let r = 0; r < 3; r++) for (let c2 = 0; c2 < 3; c2++) m.box((c2 - 1) * 0.022, y + 0.035 - r * 0.022, 0.074, 0.006, 0.006, 0.002, col('#c9ccce'), 0, 1);
      m.box(0, y - 0.05, 0.072, 0.03, 0.006, 0.003, col('#2a2d30'), 0, 1);   // the shackle's slot
      const py = y - 0.22; m.box(0, py, 0.012, 0.16, 0.075, 0.01, PL, 0, 1 | 4 | 8 | 16 | 32); m.box(0, py + 0.052, 0.023, 0.15, 0.012, 0.002, INK, 0, 1);
      letters(m, it.text, 0, py + 0.012, 0.024, 0.0058, INK); letters(m, it.sub, 0, py - 0.038, 0.024, 0.0058, mul(INK, 1.3));
      break; }
    case 'pbin': { const G = col('#2f6b3a'), L2 = col('#24522c');   // a wheeled communal bin against the wall, its lid shut
      m.box(0, 0.55, 0, 0.34, 0.5, 0.28, G); m.box(0, 1.07, -0.01, 0.36, 0.035, 0.3, L2); m.box(0, 1.0, -0.29, 0.3, 0.02, 0.02, IRON);
      for (const sx of [-1, 1]) m.box(sx * 0.37, 0.09, -0.2, 0.03, 0.09, 0.09, IRON, 0, 1 | 2 | 4 | 8 | 16); m.box(0, 0.62, 0.285, 0.18, 0.08, 0.004, mul(G, 1.25), 0, 1);
      break; }
    case 'pstall': { const W = it.w, Dd = it.d, STEEL = col('#b9bec2'), ICE = col('#e6f0f3'), BLUE = col('#2a5d8a'), WH = col('#f4f4f0');   // the quay fishmonger: a counter of ice under a striped awning
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * (W / 2 - 0.06), 0.42, sz * (Dd / 2 - 0.06), 0.03, 0.42, 0.03, STEEL, 0, 15);
      m.box(0, 0.86, 0, W / 2, 0.05, Dd / 2, STEEL); m.box(0, 0.93, 0.02, W / 2 - 0.08, 0.03, Dd / 2 - 0.1, ICE, 0, 16);
      m.box(0, 0.47, Dd / 2 - 0.02, W / 2 - 0.02, 0.36, 0.015, BLUE, 0, 1); m.box(0, 0.2, Dd / 2 + 0.002, W / 2 - 0.1, 0.012, 0.004, WH, 0, 1);
      for (let k = 0; k < 14; k++) { const fx = -W / 2 + 0.3 + ((k * 0.37) % 1) * (W - 0.6), fz = -Dd / 2 + 0.25 + ((k * 0.61) % 1) * (Dd - 0.5); m.box(fx, 0.975, fz, 0.13, 0.022, 0.035, k % 3 ? col('#a9b4bb') : col('#5d6a72'), (k * 0.9) % 3.1, 61); }
      for (let k = 0; k < 4; k++) m.box(W / 2 + 0.38, 0.13 + k * 0.25, -0.1, 0.3, 0.12, 0.2, k % 2 ? BLUE : WH, 0, 1 | 4 | 8 | 16);
      const yb = 2.35, yf = 2.05, zb = -Dd / 2 - 0.05, zf = Dd / 2 + 0.5;
      for (const sx of [-1, 1]) { m.box(sx * (W / 2 + 0.02), yb / 2, zb, 0.025, yb / 2, 0.025, IRON, 0, 15); m.box(sx * (W / 2 + 0.02), yf / 2, zf, 0.025, yf / 2, 0.025, IRON, 0, 15); }
      for (let k = 0; k < 8; k++) { const x0 = -W / 2 - 0.1 + (W + 0.2) * k / 8, x1 = -W / 2 - 0.1 + (W + 0.2) * (k + 1) / 8, c = k % 2 ? WH : BLUE;
        m.qf([x0, yb, zb], [x1, yb, zb], [x1, yf, zf], [x0, yf, zf], c, [0, 1, 0.3], false); m.qf([x0, yf, zf], [x1, yf, zf], [x1, yf - 0.18, zf + 0.01], [x0, yf - 0.18, zf + 0.01], c, [0, 0, 1], false); }
      m.box(0, 1.55, zb + 0.02, W * 0.36, 0.13, 0.015, WH, 0, 1); letters(m, it.name, 0, 1.55, zb + 0.037, Math.min(0.03, (W * 0.72 - 0.1) / (it.name.length * 4 - 1)), BLUE);
      break; }
    case 'pcave': { m.frame(it.x, 0, it.z, it.yaw); caveRock(m, it); break; }   // (drawn from sea level; it.y is the seabed at its face)
    case 'prock': { rock(m, it.s, Math.max(0, -it.y - it.s * 0.7), it.top - it.y, -it.y, it.x * 7.1 + it.z * 3.3); break; }   // (the frame is at the seabed, it.y: a boulder round the waterline)
    // ---- missions 9 and 10 ----
    case 'pstage': { const W = it.w / 2, Dd = it.d / 2, T = it.top, bk = it.bk, bh = it.bh, n = it.n, rz = T / n, tr = it.tread, BOARD = col('#8a6a46'), SKIRT = col('#24283a'), NAVY = col('#1d4a7e'), SEA2 = col('#3f9cc4'), GOLD = col('#f4cf6a'), WH = col('#f3efe6'), RED = col('#9e2f2a');
      // the platform: boards on top (the stage lights' glow after dark: kind 3), a dark skirt to the paving, the steps at its end
      kindOf(m, 3); m.box(0, T - 0.02, 0, W, 0.02, Dd, mul(BOARD, 0.75), 0, 16); kindOf(m, 0);
      for (let x = -W + 0.5; x < W - 0.1; x += 1.0) m.box(x, T + 0.001, 0, 0.006, 0.002, Dd, mul(BOARD, 0.35), 0, 16);
      m.box(0, (T - 0.5) / 2, 0, W, (T + 0.5) / 2, Dd, SKIRT, 0, 1 | 2 | 4 | 8); m.box(0, T - 0.06, Dd + 0.005, W, 0.04, 0.005, GOLD, 0, 1);
      for (let k = 1; k < n; k++) { const x0 = W + (n - 1 - k) * tr; m.box(x0 + tr / 2, (k * rz - 0.4) / 2, Dd - 0.8, tr / 2, (k * rz + 0.4) / 2, it.sw / 2, mul(BOARD, 0.7 + 0.05 * k), 0, 63 - 32); }
      // footlights along the front edge
      kindOf(m, 3); for (let x = -W + 0.4; x < W; x += 0.8) m.box(x, T + 0.05, Dd - 0.08, 0.09, 0.05, 0.05, col('#fff1cf'), 0, 1 | 16); kindOf(m, 0);
      // the painted backdrop: a sea-blue board in a white frame, waves at its foot, SAGRA DEL MARE in gold (lit after dark)
      const z0 = -Dd + 0.06, y0 = T, y1 = T + bh;
      kindOf(m, 3); m.box(0, (y0 + y1) / 2, z0 - 0.04, W, bh / 2, 0.04, mul(NAVY, 0.8), 0, 1);
      for (let i = 0; i < 16; i++) { const xa = -W + (2 * W) * i / 16, xb = -W + (2 * W) * (i + 1) / 16, ym = y0 + 0.42, yt = ym + 0.18; m.qf([xa, y0 + 0.02, z0 + 0.002], [xb, y0 + 0.02, z0 + 0.002], [xb, ym, z0 + 0.002], [xa, ym, z0 + 0.002], mul(SEA2, 0.75), [0, 0, 1], false);
        m.tri([xa, ym, z0 + 0.002], [xb, ym, z0 + 0.002], [(xa + xb) / 2, yt, z0 + 0.002], mul(SEA2, 0.75)); }
      letters(m, 'SAGRA DEL MARE', 0, y0 + bh * 0.6, z0 + 0.004, Math.min(0.14, (2 * W - 0.6) / 55), GOLD); kindOf(m, 0);
      m.box(0, (y0 + y1) / 2, z0 - 0.04, W, bh / 2, 0.04, col('#3a3530'), 0, 2 | 4 | 8 | 16);
      for (const [x, y, hx, hy] of [[0, y1, W + 0.06, 0.06], [0, y0 + 0.03, W + 0.06, 0.03], [-W, (y0 + y1) / 2, 0.06, bh / 2], [W, (y0 + y1) / 2, 0.06, bh / 2]]) m.box(x, y, z0 - 0.02, hx, hy, 0.06, WH, 0, 63 - 32);
      for (const x of [-W + 0.6, W - 0.6]) { m.box(x, y1 / 2, z0 - 0.14, 0.05, y1 / 2, 0.05, col('#5a4a3a')); m.box(x, y1 * 0.4, z0 - 0.6, 0.03, 0.03, 0.5, col('#5a4a3a'), 0, 63); }   // posts and braces behind
      // backstage: a fabric screen on poles closing the dressing space, a rail of silk costumes, a stool and a mirror
      const zs = -Dd - bk; m.box(0, 1.15, zs, W + 0.5, 1.05, 0.02, mul(RED, 0.8)); for (const x of [-W - 0.5, 0, W + 0.5]) m.box(x, 1.1, zs, 0.03, 1.1, 0.03, IRON);
      { const zr = -Dd - bk * 0.55, x0 = -W + 0.5, SILK = ['#d8b4e2', '#f2d16b', '#c0392b', '#7fb3d5', '#f5ece0', '#e59866'].map(col);
        m.box(x0 + 1.0, 1.75, zr, 1.05, 0.015, 0.015, IRON); for (const x of [x0 - 0.05, x0 + 2.05]) m.box(x, 0.88, zr, 0.02, 0.88, 0.02, IRON);
        for (let k = 0; k < 6; k++) { const x = x0 + 0.15 + k * 0.34, c = SILK[k]; m.box(x, 1.32, zr, 0.02, 0.4, 0.17, c, 0, 63 - 32); m.box(x, 1.12, zr, 0.025, 0.12, 0.21, mul(c, 0.92), 0, 63 - 32); m.box(x + 0.022, 1.38, zr, 0.004, 0.15, 0.1, GOLD, 0, 4); } }
      m.box(W - 1.2, 0.23, -Dd - bk * 0.5, 0.17, 0.23, 0.17, col('#6b4a30')); m.box(W - 0.6, 0.9, -Dd - bk + 0.12, 0.3, 0.6, 0.02, col('#c9d6dc'), 0, 2);
      break; }
    case 'pchairs': { const per = it.per, half = per / 2, R = it.rows, gp = it.gap, PL = col('#ece9e2'), LEG = col('#8d9296');   // plain folding chairs facing the stage (local -z)
      for (let r = 0; r < R; r++) for (let i = 0; i < per; i++) { const sd = i < half ? -1 : 1, j = i % half, x = sd * (0.85 + j * 0.55), z = -(R - 1) * gp / 2 + r * gp;
        m.box(x, 0.44, z, 0.21, 0.015, 0.2, PL, 0, 63 - 32); m.box(x, 0.72, z + 0.2, 0.21, 0.13, 0.012, PL, 0, 63 - 32);
        for (const [lx, lz] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.18], [0.18, 0.18]]) m.box(x + lx, 0.22, z + lz, 0.012, 0.22, 0.012, LEG, 0, 15); m.box(x - 0.19, 0.6, z + 0.19, 0.01, 0.17, 0.01, LEG, 0, 15); m.box(x + 0.19, 0.6, z + 0.19, 0.01, 0.17, 0.01, LEG, 0, 15); }
      break; }
    case 'pfestoon': { const a = [it.a[0] - it.x, it.a[1] - it.y, it.a[2] - it.z], b = [it.b[0] - it.x, it.b[1] - it.y, it.b[2] - it.z], L = Math.hypot(b[0] - a[0], b[2] - a[2]), N = Math.max(2, Math.round(L / it.gap));   // a sagging wire, a bulb every gap
      const P = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - it.sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], BULB = ['#fff0c2', '#fff0c2', '#ffd27a', '#ff8a6a', '#fff0c2', '#9fd3ff'].map(col);
      const segs = Math.max(4, Math.round(L / 1.5)); for (let k = 0; k < segs; k++) { const p = P(k / segs), q = P((k + 1) / segs); m.quad([p[0], p[1] - 0.008, p[2]], [q[0], q[1] - 0.008, q[2]], q, p, IRON); m.quad(p, q, [q[0], q[1] - 0.008, q[2]], [p[0], p[1] - 0.008, p[2]], IRON); }
      kindOf(m, 3); for (let k = 1; k < N; k++) { const p = P(k / N); m.box(p[0], p[1] - 0.07, p[2], 0.035, 0.045, 0.035, BULB[k % BULB.length], 0, 63); } kindOf(m, 0);
      break; }
    case 'pbarrier': { const hl = it.L / 2 - 0.04, ST = col('#a3a9ac');   // a steel crowd barrier section on its two feet, along local x
      for (const y of [1.08, 0.2]) m.box(0, y, 0, hl, 0.02, 0.02, ST); for (const x of [-hl, hl]) { m.box(x, 0.55, 0, 0.022, 0.55, 0.022, ST, 0, 15); m.box(x, 0.02, 0, 0.03, 0.02, 0.32, mul(ST, 0.8)); }
      for (let x = -hl + 0.14; x < hl - 0.07; x += 0.14) m.box(x, 0.64, 0, 0.008, 0.43, 0.008, ST, 0, 15);
      m.box(0, 0.86, 0.025, 0.25, 0.09, 0.004, col('#f2efe7'), 0, 1); letters(m, 'PRIVATO', 0, 0.86, 0.03, 0.018, col('#b5362c'));
      break; }
    case 'pseastep': { const n = it.n, tr = it.tread, rz = it.riser, hw = it.w / 2, ST = col('#a89a84'), WET = col('#5b5648');   // quay steps down the wall's face, toward local -x, into the water
      for (let k = 1; k <= n; k++) { const y = -(k - 1) * rz, yb = -it.y - 0.6, x1 = -(k - 1) * tr + tr / 2, x0 = x1 - tr, under = y > -it.y + 0.3 ? ST : WET; m.box((x0 + x1) / 2, (y + yb) / 2, 0, (x1 - x0) / 2, (y - yb) / 2, hw, under, 0, 63 - 32);
        m.box((x0 + x1) / 2, y - 0.01, 0, (x1 - x0) / 2 + 0.01, 0.012, hw + 0.01, mul(under, 1.1), 0, 16); }
      m.box(tr / 2 - 0.1, -0.1, hw - 0.05, 0.03, 0.3, 0.03, IRON);   // the iron hand-hold at the head (the item stands on the top tread)
      break; }
    case 'pbackstep': { const GR = col('#56685c'), ST = col('#cfc6b4');   // the back door of the pavilion, a stone step, crates of pastry trays, a lamp
      m.box(0, 1.03, 0.012, 0.47, 1.03, 0.012, GR, 0, 1); m.box(0, 2.1, 0.02, 0.55, 0.05, 0.02, col('#f7f3ec')); for (const x of [-0.5, 0.5]) m.box(x, 1.05, 0.02, 0.05, 1.05, 0.02, col('#f7f3ec'));
      m.box(0.3, 1.0, 0.03, 0.02, 0.06, 0.01, col('#c8c8c4'));
      m.box(0, 0.08, 0.2, 0.55, 0.08, 0.2, ST, 0, 63 - 32);
      kindOf(m, 3); m.box(0, 2.3, 0.08, 0.07, 0.09, 0.07, col('#ffd79a')); kindOf(m, 0); m.box(0, 2.42, 0.06, 0.09, 0.03, 0.09, IRON);
      for (const [y, c] of [[0.0, '#2f6e9e'], [0.28, '#3f8f5a'], [0.56, '#2f6e9e']]) m.box(-0.95, y + 0.14, 0.3, 0.3, 0.13, 0.22, col(c), 0, 63 - 32);
      m.box(-0.95, 0.85, 0.3, 0.26, 0.02, 0.18, col('#e9dcc0'), 0, 16);
      break; }
    case 'pterrace': { m.frame(...m.w([0, 0, it.oz]), it.yaw); const hw = it.w / 2, hd = it.d / 2, T = it.top, sd = it.sd, tr = it.tread, DECK = col('#9a7a55'), POST = col('#efe9dc'), GREEN = col('#2f6b4f'), CREAM = col('#f3efe4');   // Tano's raised terrace
      m.box(0, (T - 0.4) / 2, 0, hw, (T + 0.4) / 2, hd, mul(col('#cfc6b4'), 0.9), 0, 1 | 2 | 4 | 8); m.box(0, T - 0.02, 0, hw + 0.03, 0.02, hd + 0.03, DECK, 0, 63 - 32);
      for (let x = -hw + 0.15; x < hw; x += 0.15) m.box(x, T + 0.001, 0, 0.004, 0.002, hd, mul(DECK, 0.7), 0, 16);
      const sx = sd * (hw - 0.75); for (let k = 1; k < 3; k++) m.box(sx, (k * T / 3 - 0.3) / 2, hd + (3 - k - 0.5) * tr, 0.7, (k * T / 3 + 0.3) / 2, tr / 2, mul(col('#cfc6b4'), 0.95 + 0.04 * k), 0, 63 - 32);
      // the rail: posts and a top rail along the back, the outer end and the front (a gap for the steps)
      const rail = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.1)); m.box((ax + bx) / 2, T + 0.92, (az + bz) / 2, Math.abs(bx - ax) / 2 + 0.03, 0.03, Math.abs(bz - az) / 2 + 0.03, POST);
        m.box((ax + bx) / 2, T + 0.45, (az + bz) / 2, Math.abs(bx - ax) / 2 + 0.01, 0.015, Math.abs(bz - az) / 2 + 0.01, POST); for (let k = 0; k <= n; k++) m.box(ax + (bx - ax) * k / n, T + 0.46, az + (bz - az) * k / n, 0.03, 0.46, 0.03, POST, 0, 15); };
      rail(-hw, -hd, hw, -hd); rail(sd * hw, -hd, sd * hw, hd); rail(-sd * hw, hd, sx - sd * 0.72, hd);
      // the awning: four posts, a striped canvas falling toward the front
      for (const [x, z] of [[-hw + 0.1, -hd + 0.1], [hw - 0.1, -hd + 0.1], [-hw + 0.1, hd - 0.1], [hw - 0.1, hd - 0.1]]) m.box(x, T + 1.2, z, 0.04, 1.2, 0.04, mul(GREEN, 0.8), 0, 15);
      const ns = 10; for (let j = 0; j < ns; j++) { const xa = -hw - 0.15 + (2 * hw + 0.3) * j / ns, xb = -hw - 0.15 + (2 * hw + 0.3) * (j + 1) / ns, c = j % 2 ? CREAM : GREEN;
        for (const sg of [1, -1]) {   // (both faces: it is seen from under it on the terrace and from above on the slope)
          m.qf([xa, T + 2.55, -hd - 0.15], [xb, T + 2.55, -hd - 0.15], [xb, T + 2.3, hd + 0.2], [xa, T + 2.3, hd + 0.2], mul(c, sg > 0 ? 1 : 0.8), [0, sg, 0.1 * sg], false); m.qf([xa, T + 2.3, hd + 0.2], [xb, T + 2.3, hd + 0.2], [xb, T + 2.12, hd + 0.22], [xa, T + 2.12, hd + 0.22], mul(c, 0.9), [0, 0, sg], false); } }
      break; }
    case 'plemon': { const h = it.h; m.cyl(0, -0.02, 0, 0.08, 0.05, h * 0.55, BARK, 6, false); m.cyl(0, -0.02, 0, 0.45, 0.45, 0.04, SOIL, 9);
      for (let k = 0; k < 16; k++) { const a = k * 2.399, r = 0.35 + 0.3 * ((k * 7) % 5) / 5, yy = h * 0.5 + 0.15 + 0.6 * ((k * 3) % 7) / 7; m.box(Math.cos(a) * r, yy, Math.sin(a) * r, 0.045, 0.05, 0.045, k % 5 ? col('#f2d33b') : col('#e7c22a'), a, 63); }
      break; }
  }
}

export function createDressing(scene, D) {
  // ---- materials ----
  const tex = (id, metres) => { const t = polyHaven(id); return { t, s: 1 / metres }; };
  const quayT = tex('seaworn_sandstone_brick', 3), paveT = tex('sandstone_blocks_08', 2.4), concT = tex('concrete_floor_worn_001', 4);
  const U = { uTime: { value: 0 }, uClose: { value: 0 }, uNight: { value: 0 }, uBlinkG: { value: 0 }, uBlinkR: { value: 0 } };
  const mats = {
    quay: new THREE.MeshStandardMaterial({ ...quayT.t, vertexColors: true, roughness: 1 }),
    pave: new THREE.MeshStandardMaterial({ ...paveT.t, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    conc: new THREE.MeshStandardMaterial({ ...concT.t, vertexColors: true, roughness: 1 }),
    props: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 }),
    small: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 }),
    boats: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
  };
  mats.props.onBeforeCompile = mats.small.onBeforeCompile = propsShader(U); mats.boats.onBeforeCompile = boatShader(U);
  mats.props.customProgramCacheKey = mats.small.customProgramCacheKey = () => 'dress-props'; mats.boats.customProgramCacheKey = () => 'dress-boats';
  for (const m of Object.values(mats)) applyLampLight(m);
  const EXTRAS = { quay: {}, pave: {}, conc: {}, props: { aAnim: 4, aKind: 1 }, small: { aAnim: 4, aKind: 1 }, boats: BOAT_EXTRAS };
  const UVS = { quay: quayT.s, pave: paveT.s, conc: concT.s, props: 0, small: 0, boats: 0 };
  // small things (bollards, chairs, tables, lanterns, pots, paint) go in a batch that casts no shadow
  const SMALL = new Set(['bollard', 'bollard30', 'chair', 'table', 'lantern', 'pot', 'potbig', 'sign']);

  // ---- builders per chunk ----
  // a chunk's tag: '' (every day), an event ('m09': only on that mission's day) or '!' and an event (every day but that one)
  const chunks = new Map(), evOn = {}, tagOf = (it) => (it.ev ? it.ev : it.off ? '!' + it.off : ''), shown = (tag) => !tag || (tag[0] === '!' ? !evOn[tag.slice(1)] : !!evOn[tag]);
  const chunkKey = (x, z, tag = '') => (tag ? tag + '|' : '') + Math.floor(x / DCHUNK) + ',' + Math.floor(z / DCHUNK);
  const mb = (x, z, m, tag = '') => { const k = chunkKey(x, z, tag); if (!chunks.has(k)) { const i = Math.floor(x / DCHUNK), j = Math.floor(z / DCHUNK); chunks.set(k, { i, j, tag, cx: (i + 0.5) * DCHUNK, cz: (j + 0.5) * DCHUNK, mb: {}, plants: [] }); } const c = chunks.get(k); if (!c.mb[m]) c.mb[m] = new MB(EXTRAS[m], UVS[m]); return c.mb[m]; };
  const QUAY = col('#a89a84'), COPE = col('#d8d0c0'), KERB = col('#b9b2a4'), PAVE = mul(col('#f4ece0'), 1.12), CONC = col('#bdb7ad'), STAIN = col('#4d4a3c'), WEED = col('#2c3428');
  const wallCols = (yTop) => [[yTop, QUAY], [0.5, QUAY], [0.3, mul(STAIN, 1.2)], [0.05, WEED], [-2.5, WEED]].filter(([y], i) => i === 0 || y < yTop);
  // a vertical masonry wall face from a to b (world xz), top heights ya and yb, down to the sea floor, with the
  // waterline's stain and weed bands
  const seaWall = (m, ax, az, ya, bx, bz, yb, out) => { const bands = wallCols(Math.max(ya, yb)); for (let i = 0; i < bands.length - 1; i++) { const y0 = bands[i + 1][0], y1 = i === 0 ? null : bands[i][0];
      m.qf([ax, y0, az], [bx, y0, bz], [bx, y1 === null ? yb : y1, bz], [ax, y1 === null ? ya : y1, az], [bands[i + 1][1], bands[i + 1][1], bands[i][1], bands[i][1]], out); } };
  const UP = [0, 1, 0];

  // promenade deck, kerb, quay wall and coping
  { const R = D.prom.rows, C = D.prom.cols, pt = (r, j) => [r[j * 3], r[j * 3 + 1], r[j * 3 + 2]];
    for (let i = 0; i < R.length - 1; i++) {
      const a = R[i], b = R[i + 1], mx = (a[0] + a[C * 3 - 3]) / 2, mz = (a[2] + a[C * 3 - 1]) / 2, pv = mb(mx, mz, 'pave'), qw = mb(mx, mz, 'quay');
      for (let j = 0; j < C - 1; j++) { const k = j === 0 ? KERB : mul(PAVE, 0.92 + 0.12 * hash(a[j * 3], a[j * 3 + 2])); pv.qf(pt(a, j), pt(a, j + 1), pt(b, j + 1), pt(b, j), k, UP); }
      const ka = pt(a, 0), kb = pt(b, 0), drop = 0.137, ea = pt(a, C - 1), eb = pt(b, C - 1);
      const ux = ea[0] - pt(a, C - 2)[0], uz = ea[2] - pt(a, C - 2)[2], ul = Math.hypot(ux, uz) || 1, ox = ux / ul, oz = uz / ul, SEA = [ox, 0, oz], LAND = [-ox, 0, -oz];
      qw.qf([kb[0], kb[1] - drop - 0.02, kb[2]], [ka[0], ka[1] - drop - 0.02, ka[2]], ka, kb, KERB, LAND);   // kerb face toward the road
      seaWall(qw, eb[0], eb[2], eb[1], ea[0], ea[2], ea[1], SEA);
      // coping along the edge
      const c0 = [ea[0] - ox * 0.45, ea[1] + 0.07, ea[2] - oz * 0.45], c1 = [eb[0] - ox * 0.45, eb[1] + 0.07, eb[2] - oz * 0.45], c2 = [eb[0] + ox * 0.05, eb[1] + 0.07, eb[2] + oz * 0.05], c3 = [ea[0] + ox * 0.05, ea[1] + 0.07, ea[2] + oz * 0.05];
      pv.qf(c0, c3, c2, c1, mul(PAVE, 0.95), UP); qw.qf([c3[0], c3[1] - 0.2, c3[2]], [c2[0], c2[1] - 0.2, c2[2]], c2, c3, COPE, SEA);
      qw.qf([c1[0], c1[1] - 0.08, c1[2]], [c0[0], c0[1] - 0.08, c0[2]], c0, c1, COPE, LAND);
    }
    // the deck's two ends, down to the sea floor
    for (const [r, sgn] of [[R[0], -1], [R[R.length - 1], 1]]) { const m = mb(r[0], r[2], 'quay');
      const r2 = sgn < 0 ? R[1] : R[R.length - 2], tx = (r[0] - r2[0]), tz = (r[2] - r2[2]), tl = Math.hypot(tx, tz) || 1;
      for (let j = 0; j < C - 1; j++) { const p = pt(r, j), q = pt(r, j + 1); m.qf([q[0], -2.5, q[2]], [p[0], -2.5, p[2]], p, q, QUAY, [tx / tl, 0, tz / tl]); } }
  }
  // parapets on the cliff roads: masonry with a lighter cope
  for (const run of D.walls) for (let i = 0; i < run.length - 1; i++) {
    const [ax, az, at, ab] = run[i], [bx, bz, bt, bb] = run[i + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * 0.225, nz = (bx - ax) / L * 0.225, m = mb((ax + bx) / 2, (az + bz) / 2, 'quay'), y0 = Math.min(ab, bb);
    for (const sg of [-1, 1]) m.qf([ax + nx * sg, y0, az + nz * sg], [bx + nx * sg, y0, bz + nz * sg], [bx + nx * sg, bt, bz + nz * sg], [ax + nx * sg, at, az + nz * sg], [mul(QUAY, 0.8), mul(QUAY, 0.8), QUAY, QUAY], [nx * sg, 0, nz * sg]);
    m.qf([ax - nx * 1.15, at + 0.06, az - nz * 1.15], [bx - nx * 1.15, bt + 0.06, bz - nz * 1.15], [bx + nx * 1.15, bt + 0.06, bz + nz * 1.15], [ax + nx * 1.15, at + 0.06, az + nz * 1.15], COPE, UP);
    for (const sg of [-1, 1]) m.qf([ax + nx * sg * 1.15, at - 0.02, az + nz * sg * 1.15], [bx + nx * sg * 1.15, bt - 0.02, bz + nz * sg * 1.15], [bx + nx * sg * 1.15, bt + 0.06, bz + nz * sg * 1.15], [ax + nx * sg * 1.15, at + 0.06, az + nz * sg * 1.15], COPE, [nx * sg, 0, nz * sg]);
    if (i === 0 || i === run.length - 2) { const [ex, ez, et, eb] = i === 0 ? run[0] : run[run.length - 1], d = i === 0 ? -1 : 1, tx = (bx - ax) / L * d, tz = (bz - az) / L * d;
      m.qf([ex - nx, eb, ez - nz], [ex + nx, eb, ez + nz], [ex + nx, et, ez + nz], [ex - nx, et, ez - nz], QUAY, [tx, 0, tz]); }
  }
  // moles and the jetty: deck, coping, walls
  for (const d of D.decks) {
    const pt = (a, c, y) => [d.x + d.ux * a - d.uz * c, y, d.z + d.uz * a + d.ux * c], yAt = (a) => (d.kind === 'mole' && a < 15 ? d.y0 + (d.y - d.y0) * Math.max(0, a) / 15 : d.kind === 'slip' ? d.y0 + (d.y - d.y0) * Math.max(0, a) / d.L : d.y);
    const top = d.kind === 'mole' || d.kind === 'slip' ? 'conc' : 'pave', tc = d.kind === 'mole' || d.kind === 'slip' ? CONC : PAVE, hw = d.W / 2;
    for (let a = 0; a < d.L - 1e-6; a += 5) { const b = Math.min(d.L, a + 5), mid = pt((a + b) / 2, 0, 0), m = mb(mid[0], mid[2], top), q = mb(mid[0], mid[2], 'quay'), ya = yAt(a), yb = yAt(b);
      for (let c = -hw; c < hw - 1e-6; c += Math.min(hw, 6)) { const c2 = Math.min(hw, c + Math.min(hw, 6)); m.qf(pt(a, c, ya + 0.02), pt(a, c2, ya + 0.02), pt(b, c2, yb + 0.02), pt(b, c, yb + 0.02), mul(tc, 0.94 + 0.1 * hash(a, c)), UP); }
      for (const sd of [-1, 1]) { const p = pt(a, sd * hw, 0), r = pt(b, sd * hw, 0), out = [-d.uz * sd, 0, d.ux * sd]; seaWall(q, p[0], p[2], ya, r[0], r[2], yb, out);
        const i0 = pt(a, sd * (hw - 0.4), ya + 0.09), i1 = pt(b, sd * (hw - 0.4), yb + 0.09), o0 = pt(a, sd * (hw + 0.05), ya + 0.09), o1 = pt(b, sd * (hw + 0.05), yb + 0.09);
        mb((i0[0] + i1[0]) / 2, (i0[2] + i1[2]) / 2, 'pave').qf(i0, o0, o1, i1, mul(PAVE, 0.95), UP); q.qf([o0[0], o0[1] - 0.25, o0[2]], [o1[0], o1[1] - 0.25, o1[2]], o1, o0, COPE, out); }
    }
    const e0 = pt(d.L, -hw, 0), e1 = pt(d.L, hw, 0), m = mb(e0[0], e0[2], 'quay'); seaWall(m, e1[0], e1[2], d.y, e0[0], e0[2], d.y, [d.ux, 0, d.uz]);
  }
  // the breakwater: concrete cap with the inner quay face, crown wall, armour of cubes, roundhead
  { const B = D.bw, [p, q] = B.pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, sx = B.sx, sz = B.sz;
    const pt = (a, c, y) => [p[0] + ux * a + sx * c, y, p[1] + uz * a + sz * c], hc = B.capW / 2, w0 = hc, w1 = hc + B.wallW;
    for (let a = 0; a < L - 1e-6; a += 8) { const b = Math.min(L, a + 8), mid = pt((a + b) / 2, 0, 0), m = mb(mid[0], mid[2], 'conc'), k = mul(CONC, 0.95 + 0.08 * hash(a, 3));
      const SEA = [sx, 0, sz], IN = [-sx, 0, -sz];
      m.qf(pt(a, -hc, B.capY), pt(a, w0, B.capY), pt(b, w0, B.capY), pt(b, -hc, B.capY), k, UP);
      m.qf(pt(a, w0, B.wallY), pt(a, w1, B.wallY), pt(b, w1, B.wallY), pt(b, w0, B.wallY), k, UP);
      m.qf(pt(b, w0, B.capY), pt(a, w0, B.capY), pt(a, w0, B.wallY), pt(b, w0, B.wallY), mul(k, 0.96), IN);
      m.qf(pt(a, w1, B.wallY - 3), pt(b, w1, B.wallY - 3), pt(b, w1, B.wallY), pt(a, w1, B.wallY), mul(k, 0.9), SEA);
      const qw = mb(mid[0], mid[2], 'quay'), i0 = pt(a, -hc, 0), i1 = pt(b, -hc, 0); seaWall(qw, i0[0], i0[2], B.capY, i1[0], i1[2], B.capY, IN);
    }
    { const e = (c, y) => pt(L, c, y), m = mb(e(0, 0)[0], e(0, 0)[2], 'conc'), F = [ux, 0, uz]; m.qf(e(-hc, -2.5), e(w0, -2.5), e(w0, B.capY), e(-hc, B.capY), CONC, F); m.qf(e(w0, B.capY), e(w1, B.capY), e(w1, B.wallY), e(w0, B.wallY), CONC, F); }
    for (const [x, y, z, s, yaw, tilt] of B.blocks) { const m = mb(x, z, 'conc'); m.frame(x, y, z, yaw); const hs = s / 2, k = mul(CONC, 0.82 + 0.22 * hash(x, z));
      // a cube tipped by `tilt` about its own x axis: corners turned in the local frame
      const ct = Math.cos(tilt), st = Math.sin(tilt), P = (a, b, c) => [a * hs, b * hs * ct - c * hs * st, b * hs * st + c * hs * ct];
      m.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), k); m.quad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), k); m.quad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), k);
      m.quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), k); m.quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), mul(k, 1.06)); m.frame(); }
  }
  // stepped passages: a block per tread (paving on top, masonry riser and sides down into the ground)
  for (const st of D.steps) {
    const dx = st.b.x - st.a.x, dz = st.b.z - st.a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, vx = -uz, vz = ux, hw = st.W / 2;
    const pt = (s, c, y) => [st.a.x + ux * s + vx * c, y, st.a.z + uz * s + vz * c];
    st.treads.forEach(([s0, s1, y, yb], k) => { const mid = pt((s0 + s1) / 2, 0, 0), top = mb(mid[0], mid[2], 'pave'), side = mb(mid[0], mid[2], 'quay'), nose = 0.02;
      top.qf(pt(s0 - nose, -hw, y), pt(s0 - nose, hw, y), pt(s1, hw, y), pt(s1, -hw, y), mul(PAVE, 0.86 + 0.1 * hash(s0, k)), UP);
      side.qf(pt(s0 - nose, hw, yb), pt(s0 - nose, -hw, yb), pt(s0 - nose, -hw, y), pt(s0 - nose, hw, y), mul(QUAY, 0.9), [-ux, 0, -uz]);
      side.qf(pt(s0, -hw, yb), pt(s1, -hw, yb), pt(s1, -hw, y), pt(s0, -hw, y), QUAY, [-vx, 0, -vz]);
      side.qf(pt(s1, hw, yb), pt(s0, hw, yb), pt(s0, hw, y), pt(s1, hw, y), QUAY, [vx, 0, vz]); });
  }

  // ---- props ----
  const setKind = (m, k, a = [0, 0, 0, 0]) => { m.cur.aKind[0] = k; m.cur.aAnim[0] = a[0]; m.cur.aAnim[1] = a[1]; m.cur.aAnim[2] = a[2]; m.cur.aAnim[3] = a[3]; };
  // the registered sizes (js/sim/world/dressing.js): bollards, bench, bistro table and chair, parasol, pots
  const [b20h, b20w, b20b] = pv('bollard20'), [b30h, b30w, b30b] = pv('bollard30'), seatH = pv('bench_seat_h'), benL = pv('bench_len'), benD = pv('bench_depth');
  const [tabH, tabD] = pv('table_size'), [chH, chW, chD, chS] = pv('chair_size'), [paD, paH] = pv('parasol_size'), [p0d, p0h, p1d, p1h] = pv('pot_sizes');
  for (const it of D.items) {
    if (it.t === 'pwall') { const q = mb(it.x, it.z, 'quay'); q.frame(it.x, it.y, it.z, it.yaw); const L = it.L / 2, w = it.w / 2, c0 = it.kind === 'garden' || it.kind === 'terrace' ? col('#d6c4a0') : QUAY;   // the places' walls: masonry with a cope
      q.box(0, (it.base + it.h) / 2, 0, L, (it.h - it.base) / 2, w, c0, 0, 1 | 2 | 4 | 8); q.box(0, it.h + 0.04, 0, L + 0.01, 0.04, w + 0.06, COPE, 0, 31); q.frame(); continue; }
    const m = mb(it.x, it.z, SMALL.has(it.t) ? 'small' : 'props', tagOf(it)); m.frame(it.x, it.y, it.z, it.yaw); setKind(m, 0);
    const cc = CAFE[Math.floor(hash(Math.round(it.x / 12), Math.round(it.z / 12)) * CAFE.length)];
    switch (it.t) {
      case 'bollard': case 'bollard30': { const [h, w, b] = it.t === 'bollard' ? [b20h, b20w, b20b] : [b30h, b30w, b30b];
        m.box(0, 0.02, 0, b / 2, 0.02, b / 2, IRON, 0, 31); m.cyl(0, 0.04, 0, w * 0.3, w * 0.26, h - 0.1, IRON, 7, false); m.cyl(0, h - 0.06, 0, w / 2, w / 2, 0.06, mul(IRON, 1.15), 8); break; }
      case 'bench': { const W = benL / 2, hd = benD / 2, G = col('#2f4537'), lx = W - 0.18; for (const sx of [-lx, lx]) { m.box(sx, (seatH - 0.02) / 2, hd * 0.65, 0.03, (seatH - 0.02) / 2, 0.025, G); m.box(sx, (seatH - 0.02) / 2, -hd * 0.65, 0.03, (seatH - 0.02) / 2, 0.025, G); m.box(sx, seatH - 0.045, 0, 0.03, 0.025, hd * 0.9, G); m.box(sx, seatH + 0.145, -hd * 0.9, 0.03, 0.18, 0.02, G); }
        for (let k = 0; k < 4; k++) m.box(0, seatH - 0.015, -hd * 0.72 + k * hd * 0.47, W, 0.015, 0.045, WOOD);
        for (let k = 0; k < 3; k++) m.box(0, seatH + 0.105 + k * 0.11, -hd * 0.93 - k * 0.012, W, 0.04, 0.012, WOOD); break; }
      case 'table': m.cyl(0, tabH - 0.02, 0, tabD / 2, tabD / 2, 0.02, cc, 9); m.cyl(0, 0.02, 0, 0.025, 0.025, tabH - 0.04, IRON, 4, false); m.box(0, 0.015, 0, tabD * 0.4, 0.015, 0.025, IRON, 0, 31); m.box(0, 0.015, 0, 0.025, 0.015, tabD * 0.4, IRON, 0, 31); break;
      case 'chair': { const hw = chW / 2, hd = chD / 2, bh = (chH - chS) / 2; m.box(0, chS - 0.01, 0, hw, 0.012, hd, cc, 0, 63 - 32);
        for (const [lx, lz] of [[-hw + 0.03, -hd + 0.025], [hw - 0.03, -hd + 0.025], [-hw + 0.03, hd - 0.025], [hw - 0.03, hd - 0.025]]) m.box(lx, (chS - 0.02) / 2, lz, 0.012, (chS - 0.02) / 2, 0.012, cc, 0, 15);
        m.box(0, chH - bh * 0.7, -hd - 0.005, hw - 0.01, bh * 0.7, 0.01, cc, 0, 1 | 2 | 16); break; }
      case 'umbrella': { const pc = PARASOL[Math.floor(hash(Math.round(it.x / 12) + 3, Math.round(it.z / 12)) * PARASOL.length)], top = paH, rimY = paH - 0.38, R = paD / 2, seg = 8;
        m.cyl(0, 0, 0, 0.03, 0.025, top, col('#d8d8d4'), 6); m.cyl(0, 0, 0, 0.25, 0.22, 0.06, mul(IRON, 1.2), 8);
        const apexW = m.w([0, top + 0.05, 0]), axisX = it.x, axisZ = it.z;
        for (let k = 0; k < seg; k++) { const a0 = (k / seg) * 6.2832, a1 = ((k + 1) / seg) * 6.2832, shade = k % 2 ? 1 : 0.88, cl = mul(pc, shade);
          const r0 = m.w([Math.cos(a0) * R, rimY, Math.sin(a0) * R]), r1 = m.w([Math.cos(a1) * R, rimY, Math.sin(a1) * R]);
          // folded: the rim gathers round the pole a metre and a quarter below the top
          const fold = (q) => [axisX + (q[0] - axisX) * 0.07, it.y + top - 1.25, axisZ + (q[2] - axisZ) * 0.07];
          const tri = (A, B2, C2, n, c2) => { for (const q of [A, B2, C2]) { const f = q === A ? [q[0], q[1], q[2]] : fold(q); setKind(m, 1, [f[0], f[1], f[2], 1]); m.I.push(m.v(q, n, c2, true)); } };
          const nx = Math.cos((a0 + a1) / 2) * 0.35, nz = Math.sin((a0 + a1) / 2) * 0.35, nl = Math.hypot(nx, 0.94, nz), n = m.wn([nx / nl, 0.94 / nl, nz / nl]);
          tri(apexW, r1, r0, n, cl); tri(apexW, r0, r1, [-n[0], -n[1], -n[2]], mul(cl, 0.7)); }
        setKind(m, 0); break; }
      case 'lantern': setKind(m, 3); m.cyl(0, 0, 0, 0.045, 0.045, 0.11, col('#ffcf80'), 5); setKind(m, 0); m.cyl(0, 0.11, 0, 0.055, 0.02, 0.04, IRON, 5, false); break;
      case 'pot': case 'potbig': { const [d, h] = it.t === 'pot' ? [p0d, p0h] : [p1d, p1h], tc = mul(TERRA, 0.85 + 0.25 * hash(it.x, it.z));
        m.cyl(0, 0, 0, d * 0.36, d / 2, h, tc, 7, false); m.cyl(0, h - 0.04, 0, d / 2 - 0.01, d / 2 - 0.01, 0.001, SOIL, 7); break; }
      case 'tree': m.cyl(0, -0.02, 0, 0.17, 0.1, it.h * 0.62, BARK, 6, false); m.box(0, 0.005, 0, 0.55, 0.005, 0.55, mul(IRON, 1.3), 0, 16); break;
      case 'kiosk': if (it.hut) { hireHut(m, pv('kiosk_side') / 2); break; } { const k = pv('kiosk_side') / 2, G = col('#2f4a3a'), Gl = col('#1c2a30');   // a news kiosk: green steel, a roof that overhangs, the open front
        m.box(0, 1.25, 0, k, 1.25, k, G, 0, 31); m.box(0, 2.58, 0, k + 0.35, 0.08, k + 0.35, mul(G, 0.8)); m.box(0, 1.55, k + 0.01, k - 0.15, 0.55, 0.02, Gl, 0, 1);
        m.box(0, 0.95, k + 0.12, k - 0.1, 0.04, 0.14, mul(WOOD, 1.2)); for (let j = 0; j < 5; j++) m.box(-k + 0.35 + j * (2 * k - 0.7) / 4, 1.55, k + 0.03, 0.12, 0.17, 0.01, PARASOL[j % PARASOL.length], 0, 1); break; }
      case 'booth': { const hl = pv('booth_len') / 2, W2 = col('#e9ecec'), B2 = col('#27607a');   // a ticket booth: white panels, blue band, window
        m.box(0, 1.2, 0, hl, 1.2, 0.9, W2, 0, 31); m.box(0, 2.45, 0, hl + 0.15, 0.06, 1.05, B2); m.box(0, 1.45, 0.91, hl - 0.3, 0.45, 0.01, col('#1b252c'), 0, 1); m.box(0, 2.1, 0.92, hl, 0.12, 0.01, B2, 0, 1); break; }
      case 'shelter': { const hl = pv('shelter_len') / 2, P2 = col('#9aa3a6');   // posts, a back screen, a roof and a bench
        for (const x of [-hl + 0.1, hl - 0.1]) for (const z of [-0.9, 0.9]) m.box(x, 1.25, z, 0.05, 1.25, 0.05, P2, 0, 15);
        m.box(0, 2.55, 0, hl + 0.2, 0.05, 1.15, mul(P2, 0.9)); m.box(0, 1.35, -0.92, hl - 0.1, 1.05, 0.015, col('#41525a'), 0, 3);
        m.box(0, pv('bench_seat_h'), -0.55, hl - 0.4, 0.03, 0.22, WOOD); m.box(0, pv('bench_seat_h') / 2, -0.55, hl - 0.6, pv('bench_seat_h') / 2, 0.02, P2, 0, 3); break; }
      case 'sign': m.cyl(0, 0, 0, 0.04, 0.04, 2.6, col('#c8c8c4'), 5, false); m.box(0, 2.35, 0.05, 0.3, 0.22, 0.02, col('#1f4fa8')); m.box(0, 2.45, 0.075, 0.24, 0.05, 0.005, col('#e2b33a'), 0, 1); break;
      default: placeItem(m, it);   // the story's places
    }
    m.frame();
  }
  // harbour lights: a painted round tower, a gallery and the lantern that flashes
  for (const l of D.lights) { const m = mb(l.x, l.z, 'props'), paint = l.color === 'G' ? col('#2e7a4c') : col('#b23a2e'), topY = l.y - 0.55; m.frame(l.x, 0, l.z, 0); setKind(m, 0);
    m.cyl(0, l.base - 0.5, 0, 1.0, 0.85, topY - l.base + 0.5, paint, 14); m.cyl(0, topY, 0, 1.15, 1.15, 0.12, IRON, 14); m.cyl(0, topY + 0.12, 0, 0.12, 0.12, 0.1, IRON, 6);
    setKind(m, l.color === 'G' ? 4 : 5); m.cyl(0, topY + 0.2, 0, 0.36, 0.36, 0.7, l.color === 'G' ? col('#6dff9a') : col('#ff6a55'), 12, false); setKind(m, 0); m.cyl(0, topY + 0.9, 0, 0.42, 0.05, 0.35, IRON, 12); m.frame(); }
  // pole-top lanterns on the jetty, the moles and the promenade's walk (the deck lanterns' pools are added below)
  for (const l of D.lamps) { const m = mb(l.x, l.z, 'props'); m.frame(l.x, l.y, l.z, 0); setKind(m, 0); m.cyl(0, -0.05, 0, 0.08, 0.06, l.h + 0.05, IRON, 6, false); m.box(0, l.h + 0.03, 0, 0.25, 0.03, 0.25, IRON);
    setKind(m, 3); m.box(0, l.h - 0.2, 0, 0.15, 0.21, 0.15, col('#fff0c8')); setKind(m, 0); m.box(0, l.h + 0.08, 0, 0.18, 0.05, 0.18, IRON); m.frame(); }
  // the ferry's ramp area: a yellow box with hatching, painted on the mole
  { const F = D.ferry, m = mb(F.x, F.z, 'small'); m.frame(F.x, F.y + 0.025, F.z, F.yaw); setKind(m, 0); const Y = col('#e2b33a'), hw = F.w / 2, hl = F.l / 2;
    for (const [x0, z0, x1, z1] of [[-hw, -hl, hw, -hl + 0.15], [-hw, hl - 0.15, hw, hl], [-hw, -hl, -hw + 0.15, hl], [hw - 0.15, -hl, hw, hl]]) m.qf([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], Y, [0, 1, 0], false);
    for (let k = -hw + 1; k < hw - 1; k += 1.6) m.qf([k, 0, -hl + 1.2], [k + 0.25, 0, -hl + 1.2], [k + 1.25, 0, hl - 1.2], [k + 1.0, 0, hl - 1.2], Y, [0, 1, 0], false); m.frame(); }
  // parking bays and the minibus and taxi stop: lines of the registered width painted on the deck (following its slope)
  { const lw = pv('bay_line') / 2, WHT = col('#e8e6de'), YEL = col('#e2b33a');
    const line = (m, ax, az, bx, bz, cl) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 1.2)), nx = -(bz - az) / L * lw, nz = (bx - ax) / L * lw, y = (x, z) => (surfaceAt(D, x, z) ?? 0) + 0.02;
      for (let k = 0; k < n; k++) { const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n, y0 = y(x0, z0), y1 = y(x1, z1);
        m.qf([x0 - nx, y0, z0 - nz], [x1 - nx, y1, z1 - nz], [x1 + nx, y1, z1 + nz], [x0 + nx, y0, z0 + nz], cl, UP); } };
    const box = (b, cl, sides) => { const c = Math.cos(b.yaw), sn = -Math.sin(b.yaw), fx = c, fz = sn, rx = -fz, rz = fx, hl = b.l / 2, hw = b.w / 2, m = mb(b.x, b.z, 'small'), P = (a, w) => [b.x + fx * a + rx * w, b.z + fz * a + rz * w];
      const C = [P(-hl, -hw), P(hl, -hw), P(hl, hw), P(-hl, hw)]; for (const k of sides) line(m, C[k][0], C[k][1], C[(k + 1) % 4][0], C[(k + 1) % 4][1], cl); return { m, P, hl, hw }; };
    // a bay is open at the road end (the vehicle's back, -l/2): lines down both sides and across its head
    for (const b of D.bays) box(b, WHT, [0, 1, 2]);
    for (const st of D.stops) { if (st.kind === 'taxi') { box(st, YEL, [0, 1, 2]); continue; }
      const { m, P, hl, hw } = box(st, YEL, [0, 1, 2, 3]); for (let a = -hl + 1; a < hl - 1; a += 2.2) { const p0 = P(a, -hw), p1 = P(a + 1.4, hw); line(m, p0[0], p0[1], p1[0], p1[1], YEL); } }
  }
  // laundry: a sagging line and cloths that sway across it
  for (const ln of D.laundry) {
    const [ax, ay, az] = ln.a, [bx, by, bz] = ln.b, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, m = mb((ax + bx) / 2, (az + bz) / 2, 'props'), sag = 0.04 * L;
    const yAt = (t) => ay + (by - ay) * t / L - sag * 4 * (t / L) * (1 - t / L), P = (t, dy = 0) => [ax + ux * t, yAt(t) + dy, az + uz * t];
    setKind(m, 0); for (let k = 0; k < 4; k++) { const t0 = (k / 4) * L, t1 = ((k + 1) / 4) * L, a = P(t0), b = P(t1); m.quad([a[0], a[1] - 0.012, a[2]], [b[0], b[1] - 0.012, b[2]], b, a, IRON, true); m.quad(a, b, [b[0], b[1] - 0.012, b[2]], [a[0], a[1] - 0.012, a[2]], IRON, true); }
    for (const [t, w, h, c] of ln.cloths) { const cl = col(c), ph = hash(t + ax, az) * 6.28, a = P(t), b = P(t + w), nx = -uz, nz = ux;
      const vtx = (p, wt, n, cc) => { setKind(m, 2, [nx, nz, wt, ph]); return m.v(p, n, cc, true); };
      const a2 = [a[0], a[1] - h, a[2]], b2 = [b[0], b[1] - h, b[2]];
      let o = [vtx(a, 0, [nx, 0, nz], cl), vtx(b, 0, [nx, 0, nz], cl), vtx(b2, 1, [nx, 0, nz], cl), vtx(a2, 1, [nx, 0, nz], cl)]; m.I.push(o[0], o[2], o[1], o[0], o[3], o[2]);
      o = [vtx(a, 0, [-nx, 0, -nz], mul(cl, 0.85)), vtx(b, 0, [-nx, 0, -nz], mul(cl, 0.85)), vtx(b2, 1, [-nx, 0, -nz], mul(cl, 0.85)), vtx(a2, 1, [-nx, 0, -nz], mul(cl, 0.85))]; m.I.push(o[0], o[1], o[2], o[0], o[2], o[3]); }
    setKind(m, 0);
  }

  // ---- boats: a lofted hull (outside, inside, gunwale), floor, thwarts and fittings by kind, at two levels of detail:
  // within BOAT_NEAR of the camera the fine hull (more sections, rubbing strake, cabin with windows and windscreen),
  // beyond it the coarse one; each boat is its own geometry in the boats batch, so the swap is per boat ----
  const buildBoat = boatGeometry;
  const boatGeos = D.boats.concat(D.evboats || []).map((bt) => ({ bt, hi: buildBoat(bt, true), lo: buildBoat(bt, false) }));   // (Valli's launch: on m09's day only)

  // ---- plants: leaf cards like js/render/flora.js, in one instanced mesh streamed by chunk ----
  for (const p of D.plants) { const k = chunkKey(p.x, p.z); if (!chunks.has(k)) mb(p.x, p.z, 'props'); chunks.get(k).plants.push(p); }
  const leafMat = applyLampLight(new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, roughness: 0.85, alphaTest: 0.5, side: THREE.DoubleSide }));
  const CAP = 1600, leaves = new THREE.InstancedMesh(leafCluster(16, 17), leafMat, CAP); leaves.count = 0; leaves.castShadow = true; leaves.receiveShadow = true; leaves.frustumCulled = false; leaves.layers.set(1); leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  leaves.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(leaves);
  const BOUG = ['#c2267a', '#d43b8e', '#a81f6b', '#e05a9a'].map((h) => new THREE.Color(h)), GREENS = ['#3d5a2a', '#4a6b32', '#2f4a25', '#55703a'].map((h) => new THREE.Color(h)), BLOOM = ['#c23a3a', '#e07aa0', '#f2efe6'].map((h) => new THREE.Color(h)), OAK = new THREE.Color('#2e4426'), LEMONG = new THREE.Color('#2c5a24');

  // ---- one BatchedMesh per material: a geometry and an instance per chunk ----
  // the sea reflects the masonry, concrete and boats; boats, small props and paving cast no shadow worth drawing
  const batches = {}, layerOf = { quay: 0, conc: 0, boats: 0, props: 2, small: 2, pave: 2 }, casts = { quay: true, conc: true, props: true };
  let verts = 0;
  for (const name of Object.keys(mats)) {
    const list = [];
    if (name === 'boats') { for (const b of boatGeos) { const tag = tagOf(b.bt); list.push([{ boat: b.bt, lod: 1, cx: b.bt.x, cz: b.bt.z, tag }, b.hi]); list.push([{ boat: b.bt, lod: 0, cx: b.bt.x, cz: b.bt.z, tag }, b.lo]); } }
    else for (const c of chunks.values()) if (c.mb[name] && c.mb[name].I.length) list.push([c, c.mb[name].geometry()]);
    if (!list.length) continue;
    const nv = list.reduce((a, [, g]) => a + g.attributes.position.count, 0), ni = list.reduce((a, [, g]) => a + g.index.count, 0); verts += nv;
    const bm = new THREE.BatchedMesh(list.length, nv, ni, mats[name]); bm.sortObjects = false; bm.perObjectFrustumCulled = false;   // no per-pass culling: the draw lists (and their small texture) only change when chunks show or hide
    bm.frustumCulled = false;
    bm.castShadow = !!casts[name]; bm.receiveShadow = true; bm.layers.set(layerOf[name]); bm.renderOrder = -1;   // drawn before the ground it covers (early depth rejection)
    const inst = [];
    for (const [c, g] of list) { const gid = bm.addGeometry(g), id = bm.addInstance(gid); bm.setVisibleAt(id, false); inst.push([c, id]); g.dispose(); }
    scene.add(bm); batches[name] = { bm, inst };
  }
  for (const c of chunks.values()) c.mb = null;   // the builders are no longer needed
  const batchList = Object.values(batches).filter((B) => B !== batches.boats);
  let boatCx = Infinity, boatCz = Infinity;
  // ---- glows at night: halos round the harbour lights (flashing) and the table lanterns ----
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const hl = new THREE.BufferGeometry(); hl.setAttribute('position', new THREE.Float32BufferAttribute(D.lights.flatMap((l) => [l.x, l.y, l.z]), 3)); hl.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(D.lights.length * 3), 3));
  const halos = new THREE.Points(hl, new THREE.PointsMaterial({ map: glowTex, vertexColors: true, size: 7, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const lan = D.items.filter((i) => i.t === 'lantern' && !i.ev), lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lan.flatMap((l) => [l.x, l.y + 0.06, l.z]), 3));
  const lanterns = new THREE.Points(lg, new THREE.PointsMaterial({ map: glowTex, color: new THREE.Color(1.0, 0.7, 0.35), size: 0.7, sizeAttenuation: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  for (const p of [halos, lanterns]) { p.frustumCulled = false; p.layers.set(2); scene.add(p); }
  const lightCol = D.lights.map((l) => (l.color === 'G' ? [0.3, 1.0, 0.5] : [1.0, 0.25, 0.18]));
  // the deck lanterns: glows at the heads and warm pools on the decks below (the street lamps' recipe, js/render/lamps.js)
  const dl = new THREE.BufferGeometry(); dl.setAttribute('position', new THREE.Float32BufferAttribute(D.lamps.flatMap((l) => [l.x, l.y + l.h - 0.2, l.z]), 3));
  const deckGlow = new THREE.Points(dl, new THREE.PointsMaterial({ map: glowTex, color: new THREE.Color(1.0, 0.72, 0.42), size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [o, a] of [[0, 1], [0.35, 0.6], [0.7, 0.18], [1, 0]]) gr.addColorStop(o, `rgba(255,255,255,${a})`); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  // each pool is clipped to its deck, so it never lights the water or the boats beside it
  const PP = [], PU = [], PI = []; for (const l of D.lamps) { if (!l.pool) continue; const d = D.decks[l.deck], R = l.h * 1.7, o = PP.length / 3, y = l.y + 0.06, rx = -d.uz, rz = d.ux, la = (l.x - d.x) * d.ux + (l.z - d.z) * d.uz, lc = (l.x - d.x) * rx + (l.z - d.z) * rz;
    const a0 = Math.max(0, la - R), a1 = Math.min(d.L, la + R), c0 = Math.max(-d.W / 2, lc - R), c1 = Math.min(d.W / 2, lc + R);
    for (const [a, c] of [[a0, c0], [a1, c0], [a1, c1], [a0, c1]]) { PP.push(d.x + d.ux * a + rx * c, y, d.z + d.uz * a + rz * c); PU.push(0.5 + (a - la) / (2 * R), 0.5 + (c - lc) / (2 * R)); }
    PI.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(PP, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(PU, 2)); pg.setIndex(PI);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: new THREE.Color(0, 0, 0), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const pools = new THREE.Mesh(pg, poolMat); pools.frustumCulled = false;
  for (const p of [deckGlow, pools]) { p.frustumCulled = false; p.layers.set(2); scene.add(p); }
  const warmCol = new THREE.Color(1.0, 0.62, 0.32);

  let lastCx = Infinity, lastCz = Infinity, lastPk = null, time = 0, warm = true, shownChunks = 0, plantsShown = 0;
  const o3 = new THREE.Object3D(), cTmp = new THREE.Color();
  const rebuildPlants = (ci, cj, px, pz) => {
    let n = 0;
    for (const c of chunks.values()) { if (Math.abs(c.i - ci) > PLANT_R || Math.abs(c.j - cj) > PLANT_R) continue;
      for (const p of c.plants) { if (n >= CAP) break; if (Math.abs(p.x - px) > PLANT_D || Math.abs(p.z - pz) > PLANT_D || (p.off && evOn[p.off])) continue;
        o3.position.set(p.x, p.y, p.z); o3.rotation.set(0, p.yaw, 0); o3.scale.set(p.w, p.h, p.d); o3.updateMatrix(); leaves.setMatrixAt(n, o3.matrix);
        const h = hash(p.x, p.z); if (p.t === 'boug') cTmp.copy(p.w < 0.4 ? GREENS[1] : BOUG[Math.floor(h * 4)]); else if (p.t === 'tree') cTmp.copy(OAK).multiplyScalar(0.85 + 0.3 * h); else if (p.t === 'lemon') cTmp.copy(LEMONG).multiplyScalar(0.85 + 0.3 * h); else cTmp.copy(h < 0.22 ? BLOOM[Math.floor(h * 13.6) % 3] : GREENS[Math.floor(h * 16) % 4]);
        leaves.setColorAt(n, cTmp); n++; } }
    leaves.count = n; plantsShown = n; leaves.instanceMatrix.needsUpdate = true; if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  };
  return {
    batches, leaves, chunkCount: chunks.size,
    update(camera, darkness, dt, shut = 0) {   // shut: the weather closes the parasols (0..1, rain or wind)
      time += dt; U.uTime.value = time;
      const cx = camera.position.x, cz = camera.position.z;
      // boats: the fine hull within BOAT_NEAR (a few metres of hysteresis), the coarse one out to the chunks' range
      if (batches.boats && Math.hypot(cx - boatCx, cz - boatCz) > 2) { boatCx = cx; boatCz = cz; const B = batches.boats;
        for (let k = 0; k < B.inst.length; k++) { const [c, id] = B.inst[k], d = Math.hypot(c.cx - cx, c.cz - cz), near = c.near = c.near ? d < BOAT_NEAR + 4 : d < BOAT_NEAR - 4, far = d < VIS_R + DCHUNK * 0.71;
          B.bm.setVisibleAt(id, shown(c.tag) && (c.lod ? near : !near && far)); } }
      if (Math.hypot(cx - lastCx, cz - lastCz) > 12) {
        lastCx = cx; lastCz = cz; shownChunks = 0;
        for (let b = 0; b < batchList.length; b++) { const B = batchList[b]; for (let k = 0; k < B.inst.length; k++) { const c = B.inst[k][0]; B.bm.setVisibleAt(B.inst[k][1], shown(c.tag) && Math.hypot(c.cx - cx, c.cz - cz) < VIS_R + DCHUNK * 0.71); } }
        for (const c of chunks.values()) if (shown(c.tag) && Math.hypot(c.cx - cx, c.cz - cz) < VIS_R + DCHUNK * 0.71) shownChunks++;
      }
      const ci = Math.floor(cx / DCHUNK), cj = Math.floor(cz / DCHUNK), pk = Math.floor(cx / 32) * 65536 + Math.floor(cz / 32); if (pk !== lastPk) { lastPk = pk; rebuildPlants(ci, cj, cx, cz); }
      // parasols close as the dark comes; harbour lights run from dusk to dawn, flashing their characters
      const night = Math.min(1, Math.max(0, (darkness - 0.15) / 0.35)); U.uNight.value = night; U.uClose.value = Math.max(shut, Math.min(1, Math.max(0, (darkness - 0.25) / 0.3)));
      U.uBlinkG.value = 0; U.uBlinkR.value = 0;
      const ca = hl.attributes.color.array;
      for (let i = 0; i < D.lights.length; i++) { const l = D.lights[i], on = (time % l.period) < l.flash ? 1 : 0, k = on * night; if (l.color === 'G') U.uBlinkG.value = on; else U.uBlinkR.value = on; ca[i * 3] = lightCol[i][0] * k; ca[i * 3 + 1] = lightCol[i][1] * k; ca[i * 3 + 2] = lightCol[i][2] * k; }
      hl.attributes.color.needsUpdate = true;
      if (!warm) { halos.visible = lanterns.visible = deckGlow.visible = night > 0; pools.visible = false;   /* the lamp map lights the decks (lampmap.js) */ lanterns.material.opacity = 0.9 * night; deckGlow.material.opacity = 0.75 * night; poolMat.color.copy(warmCol).multiplyScalar(0.42 * night); }
    },
    // the night-only glows stay in the scene until the shell has compiled their programs
    warmed() { warm = false; },
    // a mission's day: its things shown (ev), what they stand over hidden (off); the chunks and plants re-shown at once
    event(name, on) { if (!!evOn[name] === !!on) return; evOn[name] = !!on; lastCx = lastCz = boatCx = boatCz = Infinity; lastPk = null; },
    stats: () => ({ dressChunks: shownChunks, dressPlants: plantsShown, dressVerts: verts }),
  };
}
