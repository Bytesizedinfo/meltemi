// Accessories the leads wear, built in code (no downloaded models): sunglasses in two frames (round wire with nose pads,
// square plastic), a baseball cap, a straw sun hat and a bandana; one on the face and one on the head. Each is fitted
// to the lead's own head: data/looks.js HEADS gives the offsets, and the shells are wrapped round the head's own
// vertices in the bind pose, in the head frame (the head bone's rest position with the character's axes: +x the lead's
// left, +y up, +z forward; metres here, centimetres in data/looks.js). A hat's crown is the head's outline above its
// band plane plus the ease (a grid of radii round the band's centre, each the farthest head point within 10 degrees,
// smoothed outward); a frame's lenses stand the clearance in front of everything inside their outline and its arms the
// clearance off the side of the head back to the ears. A hat presses the hair above its band into the head
// (js/render/characters.js setPress: pressed in, the strands pushed under the scalp are hidden by it).
// Everything a lead wears is one merged mesh, a child of the head bone: one draw call and its shadow, none when nothing
// is worn (hidden); one material per lead with the lamp light and the lead's own emissive colour (the interiors' fill).
//   headFrame(look) -> { bone, local, toHead, fromHead, pts, cell, idx, n }: the own mesh's head and hair points (bind
//     pose, head frame, m), their atlas cell (1 head, 2 hair) and vertex index
//   shellFor(look, av, id) -> the fitted shell (cached per look): { kind: 'hat', ... } or { kind: 'shades', ... }
//   pressFor(look, av, id) -> the press for setPress (hats) or null; pressPoint(press, v) presses a head-frame point
//   pokeOf(shell, x, y, z) -> cm a head point (head frame, m) stands outside the shell where it covers (else <= 0)
//   gapOf(shell, P, cell, n) -> cm the widest gap between the shell and the head points P (head frame, m)
//   buildAccessory(look, av, id) -> BufferGeometry (head frame, m: position, normal, uv)
//   createWorn(look, av) -> { mesh, set(head, face), key }: the accessory mesh under the head bone; set rebuilds it on a
//     change and sets the press; a stand-in triangle inside the head until then (so the shaders build at start)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyLampLight } from './lampmap.js';
import { ownMesh, setPress, lookMaterial } from './characters.js';
import { HEADS } from '../../data/looks.js';

const D2R = Math.PI / 180;
const cellOf = (u, v) => (u >= 0.5 ? 1 : v < 0.5 ? 2 : 0);

// ---- the head frame ----
const frames = new WeakMap();
export function headFrame(look) {
  let F = frames.get(look); if (F) return F;
  const mesh = ownMesh(look); look.root.updateMatrixWorld(true);
  const bones = mesh.skeleton.bones, hi = bones.findIndex((b) => b.name === 'Bip01_Head');
  const Mmr = new THREE.Matrix4().copy(look.root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const B = Mmr.clone().multiply(mesh.bindMatrix.clone().invert()).multiply(mesh.skeleton.boneInverses[hi].clone().invert());
  const o = new THREE.Vector3().setFromMatrixPosition(B);
  const toHead = new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z).multiply(Mmr), fromHead = toHead.clone().invert();
  const local = B.clone().invert().multiply(new THREE.Matrix4().makeTranslation(o.x, o.y, o.z));
  const g = mesh.geometry, P = g.attributes.position, UV = g.attributes.uv, I = g.index.array, c = new Int8Array(P.count).fill(-1);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], d = I[t + 2], k = cellOf((UV.getX(a) + UV.getX(b) + UV.getX(d)) / 3, (UV.getY(a) + UV.getY(b) + UV.getY(d)) / 3);
    for (const i of [a, b, d]) if (c[i] < 0 || k === 2) c[i] = k;
  }
  const idx = []; for (let i = 0; i < P.count; i++) if (c[i] >= 1) idx.push(i);
  const pts = new Float32Array(idx.length * 3), cell = new Uint8Array(idx.length), v = new THREE.Vector3();
  idx.forEach((i, k) => { v.fromBufferAttribute(P, i).applyMatrix4(toHead); pts[3 * k] = v.x; pts[3 * k + 1] = v.y; pts[3 * k + 2] = v.z; cell[k] = c[i]; });
  const dense = [], dc = [], w = new THREE.Vector3();   // for fitting: the vertices, and each triangle's centroid and edge midpoints
  for (let k = 0; k < idx.length; k++) { dense.push(pts[3 * k], pts[3 * k + 1], pts[3 * k + 2]); dc.push(cell[k]); }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], d = I[t + 2]; if (c[a] < 1 || c[b] < 1 || c[d] < 1) continue;
    for (const [i, j, k3] of [[a, b, d], [a, b, -1], [b, d, -1], [d, a, -1]]) {
      v.fromBufferAttribute(P, i).add(w.fromBufferAttribute(P, j)); if (k3 >= 0) v.add(w.fromBufferAttribute(P, k3)).divideScalar(3); else v.multiplyScalar(0.5);
      v.applyMatrix4(toHead); dense.push(v.x, v.y, v.z); dc.push(Math.max(c[i], c[j]));
    }
  }
  F = { bone: bones[hi], local, toHead, fromHead, pts, cell, idx: Int32Array.from(idx), n: idx.length, dense: Float32Array.from(dense), dcell: Uint8Array.from(dc), dn: dc.length, shells: new Map() };
  frames.set(look, F);
  return F;
}

// ---- the press (as js/render/characters.js does it in the vertex shader) ----
export function pressPoint(pr, v) {
  const h = pr.n.x * v.x + pr.n.y * v.y + pr.n.z * v.z - pr.d; if (h < -pr.soft) return v;
  const t = Math.min(1, Math.max(0, (h + pr.soft) / pr.soft)), w = t * t * (3 - 2 * t);
  const ex = (v.x - pr.c.x) / pr.r.x, ey = (v.y - pr.c.y) / pr.r.y, ez = (v.z - pr.c.z) / pr.r.z, s = Math.hypot(ex, ey, ez);
  if (w <= 0 || s <= pr.s) return v;
  const k = 1 + (pr.s / s - 1) * w;
  v.set(pr.c.x + (v.x - pr.c.x) * k, pr.c.y + (v.y - pr.c.y) * k, pr.c.z + (v.z - pr.c.z) * k); return v;
}
const isHat = (id) => id === 'cap' || id === 'sunhat' || id === 'bandana';
function bandOf(H, id) {
  const [front, tilt] = H.fit[id], t = tilt * D2R, n = new THREE.Vector3(0, Math.cos(t), Math.sin(t));
  return { n, d: n.y * (H.eye[0] + front) / 100 + n.z * (H.eye[1] / 100 + 0.01) };   // through the forehead, 1 cm ahead of the eyes
}
export function pressFor(look, av, id) {
  if (!isHat(id)) return null;
  const F = headFrame(look), H = HEADS[av], sk = H.skull.map((x) => x / 100), b = bandOf(H, id);
  return { toHead: F.toHead, fromHead: F.fromHead, c: new THREE.Vector3(sk[0], sk[1], sk[2]), r: new THREE.Vector3(sk[3], sk[4], sk[5]), n: b.n, d: b.d, soft: 0.01, s: 0.985 };
}

// ---- shells ----
const NP = 36, NT = 10, CONE = Math.cos(9 * D2R);   // the crown grid: 10 degrees in azimuth and in polar angle (0 top, 90 the band)
function hatDir(S, phi, th, out) {
  const s = Math.sin(th), cp = Math.cos(phi), sp = Math.sin(phi);
  return out.set(S.n.x * Math.cos(th) + s * (S.e1.x * cp + S.e2.x * sp), S.n.y * Math.cos(th) + s * (S.e1.y * cp + S.e2.y * sp), S.n.z * Math.cos(th) + s * (S.e1.z * cp + S.e2.z * sp));
}
// the head's outline round O: for each grid direction, the farthest point (pressed as the hat will press it) within the cone
function outline(S, P, n, pr) {
  const raw = new Float32Array(NP * NT).fill(-1), u = new THREE.Vector3(), v = new THREE.Vector3(), dirs = [];
  for (let j = 0; j < NT; j++) for (let i = 0; i < NP; i++) dirs.push(hatDir(S, (i / NP) * 2 * Math.PI, (j / (NT - 1)) * Math.PI / 2, new THREE.Vector3()));
  for (let k = 0; k < n; k++) {
    v.set(P[3 * k], P[3 * k + 1], P[3 * k + 2]); if (pr) pressPoint(pr, v);
    if (S.n.dot(v) - S.d < -0.004) continue;
    v.sub(S.O); const L = v.length(); if (L < 1e-4) continue; u.copy(v).divideScalar(L);
    for (let q = 0; q < dirs.length; q++) if (dirs[q].dot(u) > CONE && L > raw[q]) raw[q] = L;
  }
  return raw;
}
function hatShell(F, H, id) {   // (the crown's grid S.R is what the fit check measures against)
  const b = bandOf(H, id), sk = H.skull.map((x) => x / 100), c = new THREE.Vector3(sk[0], sk[1], sk[2]);
  const S = { kind: 'hat', id, n: b.n, d: b.d, e1: new THREE.Vector3(1, 0, 0), e2: new THREE.Vector3(0, -b.n.z, b.n.y), ease: H.fit[id][2] / 100 };
  S.O = c.clone().addScaledVector(S.n, S.d - S.n.dot(c));
  S.press = { c, r: new THREE.Vector3(sk[3], sk[4], sk[5]), n: S.n, d: S.d, soft: 0.01, s: 0.985 };
  const raw = outline(S, F.dense, F.dn, S.press), R = new Float32Array(NP * NT);
  for (let j = 0; j < NT; j++) for (let i = 0; i < NP; i++) {   // empty cones take their neighbours' (over the pole too)
    let r = raw[j * NP + i];
    for (let rad = 1; r < 0 && rad < 6; rad++) { let s = 0, k = 0; for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) { const jj = Math.min(NT - 1, Math.abs(j + dj)), x = raw[jj * NP + ((i + di + NP * 4) % NP)]; if (x > 0) { s += x; k++; } } if (k) r = s / k; }
    R[j * NP + i] = r;
  }
  let M = R.slice();   // smoothed outward, four times: the larger of the outline and the neighbours' mean
  for (let pass = 0; pass < 4; pass++) {
    const N2 = new Float32Array(NP * NT); let top = 0; for (let i = 0; i < NP; i++) top += M[NP + i] / NP;
    for (let j = 0; j < NT; j++) for (let i = 0; i < NP; i++) {
      let s = 0, k = 0; const rim = j === NT - 1;   // the band's row smoothed round the head only (the rows above are wider)
      for (let dj = rim ? 0 : -1; dj <= (rim ? 0 : 1); dj++) for (let di = -1; di <= 1; di++) { const jj = j + dj; if (jj < 0 || jj >= NT) continue; s += jj === 0 ? top : M[jj * NP + ((i + di + NP) % NP)]; k++; }
      N2[j * NP + i] = Math.max(R[j * NP + i], j === 0 ? Math.max(top, M[0]) : s / k);
    }
    M = N2;
  }
  for (let k = 0; k < NP * NT; k++) M[k] += S.ease;
  for (let i = 1; i < NP; i++) M[i] = M[0];   // one top
  // a made hat keeps its own shape where the head is smaller: the cap a dome over its band, the sun hat a crown with
  // upright sides and a rounded top (the radius of a superellipse of revolution through the band, H above it)
  const shape = id === 'cap' ? [2.2, 0.006] : id === 'sunhat' ? [4, 0.022] : null;
  if (shape) {
    const [e, up] = shape, H = M[0] + up;
    for (let j = 1; j < NT; j++) for (let i = 0; i < NP; i++) {
      const th = (j / (NT - 1)) * Math.PI / 2, r0 = M[(NT - 1) * NP + i], sn = Math.sin(th), cs = Math.cos(th);
      M[j * NP + i] = Math.max(M[j * NP + i], 1 / Math.pow(Math.pow(sn / r0, e) + Math.pow(cs / H, e), 1 / e));
    }
    for (let i = 0; i < NP; i++) M[i] = H;
  }
  S.R = M; S.raw = raw;
  return S;
}
// the crown radius at (phi, theta), bilinear on the grid
function crownR(S, phi, th) {
  const x = ((phi / (2 * Math.PI)) % 1 + 1) % 1 * NP, y = Math.min(NT - 1, Math.max(0, (th / (Math.PI / 2)) * (NT - 1)));
  const i0 = Math.floor(x) % NP, i1 = (i0 + 1) % NP, fx = x - Math.floor(x), j0 = Math.min(NT - 2, Math.floor(y)), fy = y - j0, R = S.R;
  return (R[j0 * NP + i0] * (1 - fx) + R[j0 * NP + i1] * fx) * (1 - fy) + (R[(j0 + 1) * NP + i0] * (1 - fx) + R[(j0 + 1) * NP + i1] * fx) * fy;
}
function hatAngles(S, x, y, z) {
  const qx = x - S.O.x, qy = y - S.O.y, qz = z - S.O.z, L = Math.hypot(qx, qy, qz) || 1e-9;
  const a = (qx * S.n.x + qy * S.n.y + qz * S.n.z) / L, e1 = (qx * S.e1.x + qy * S.e1.y + qz * S.e1.z), e2 = (qx * S.e2.x + qy * S.e2.y + qz * S.e2.z);
  return [Math.atan2(e2, e1), Math.acos(Math.max(-1, Math.min(1, a))), L];
}

function shadesShell(F, H, id) {
  const [dy, clear] = H.fit[id], round = id === 'shades_round', P = F.dense, n = F.dn, cl = F.dcell;
  const S = { kind: 'shades', id, round, cy: (H.eye[0] + dy) / 100, cx: H.ipd / 200, hw: round ? 0.0215 : 0.0235, hh: round ? 0.0205 : 0.0175, tw: Math.tan(7 * D2R), clear: clear / 100,
    rim: round ? 0.0013 : 0.0036, depth: round ? 0.0026 : 0.005, lensT: 0.0018 };
  const inLens = (x, y) => { const ax = (Math.abs(x) - S.cx) / (S.hw + S.rim), ay = (y - S.cy) / (S.hh + S.rim); return round ? ax * ax + ay * ay <= 1 : Math.pow(Math.abs(ax), 4) + Math.pow(Math.abs(ay), 4) <= 1; };
  S.inLens = inLens;
  let zL = -1, nose = -1;
  S.yb = S.cy + S.hh * 0.35;
  for (let k = 0; k < n; k++) {
    const x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2];
    if (inLens(x, y)) zL = Math.max(zL, z + (Math.abs(x) - S.cx) * S.tw + S.clear);
    if (cl[k] === 1 && Math.abs(x) < 0.006 && Math.abs(y - S.yb) < 0.006) nose = Math.max(nose, z);
  }
  S.zL = zL; S.nose = nose;
  S.bridgeZ = Math.max(zL - S.depth * 0.5, nose + 0.0015);   // the bridge's back: on the nose
  // the arms: from the hinge back to the ears (10.5 cm behind the eyes), at the hinge's height falling to the ear's
  const zH = zL - S.hw * S.tw, zE = H.eye[1] / 100 - 0.105, yH = S.cy + S.hh * 0.5, yE = H.eye[0] / 100 + 0.004, K = 14;
  S.arm = []; S.armHalf = round ? 0.0012 : 0.0022;
  for (let s = 0; s <= K; s++) {
    const f = s / K, z = zH + (zE - zH) * f, y = yH + (yE - yH) * f; let w = 0;
    for (let k = 0; k < n; k++) { if (cl[k] !== 1) continue; const yy = P[3 * k + 1], zz = P[3 * k + 2]; if (Math.abs(yy - y) < 0.008 && Math.abs(zz - z) < 0.008) w = Math.max(w, Math.abs(P[3 * k])); }
    S.arm.push([z, y, w]);
  }
  for (let s = 1; s <= K; s++) S.arm[s][2] = Math.max(S.arm[s][2], S.arm[s - 1][2] - 0.002);   // no step inward behind a bump
  for (const a of S.arm) a[2] = Math.max(a[2] + S.clear * 0.6 + S.armHalf, S.cx + S.hw + S.rim);
  S.hinge = [S.cx + S.hw + S.rim * 0.5, yH, zH];
  return S;
}

export function shellFor(look, av, id) {
  const F = headFrame(look), key = av + ':' + id; let S = F.shells.get(key);
  if (!S) { S = isHat(id) ? hatShell(F, HEADS[av], id) : shadesShell(F, HEADS[av], id); F.shells.set(key, S); }
  return S;
}

// ---- measures (cm) ----
export function pokeOf(S, x, y, z) {
  if (S.kind === 'hat') {
    if (S.n.x * x + S.n.y * y + S.n.z * z - S.d < 0) return -1;   // below the band: not covered
    const [phi, th, L] = hatAngles(S, x, y, z); return (L - crownR(S, phi, th)) * 100;
  }
  let p = -1;
  if (S.inLens(x, y)) p = Math.max(p, (z - (S.zL - (Math.abs(x) - S.cx) * S.tw)) * 100);
  if (Math.abs(x) < S.cx - S.hw && Math.abs(y - S.yb) < 0.004) p = Math.max(p, (z - S.bridgeZ) * 100);
  const A = S.arm, zH = A[0][0], zE = A[A.length - 1][0];
  if (z <= zH && z >= zE) {
    const f = (zH - z) / (zH - zE) * (A.length - 1), i = Math.min(A.length - 2, Math.floor(f)), t = f - i;
    const ay = A[i][1] + (A[i + 1][1] - A[i][1]) * t, ax = A[i][2] + (A[i + 1][2] - A[i][2]) * t;
    if (Math.abs(y - ay) < 0.003) p = Math.max(p, (Math.abs(x) - (ax - S.armHalf)) * 100);
  }
  return p;
}
export function gapOf(S, P, cell, n) {
  if (S.kind === 'hat') {   // the band off the head: the rim's radius less the head's outline there, now
    const raw = outline(S, P, n, S.press); let g = 0;
    for (let i = 0; i < NP; i++) { const r = raw[(NT - 1) * NP + i]; if (r > 0) g = Math.max(g, S.R[(NT - 1) * NP + i] - r); }
    return g * 100;
  }
  let nose = -1, side = 0; const A = S.arm, back = A.slice(Math.floor(A.length * 0.6));
  const sideMax = back.map(() => 0);
  for (let k = 0; k < n; k++) {
    if (cell[k] !== 1) continue; const x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2];
    if (Math.abs(x) < 0.006 && Math.abs(y - S.yb) < 0.006) nose = Math.max(nose, z);
    back.forEach((a, q) => { if (Math.abs(y - a[1]) < 0.008 && Math.abs(z - a[0]) < 0.008) sideMax[q] = Math.max(sideMax[q], Math.abs(x)); });
  }
  back.forEach((a, q) => { if (sideMax[q] > 0) side = Math.max(side, a[2] - S.armHalf - sideMax[q]); });
  const bridge = S.round ? 0.001 : S.bridgeZ - nose;   // the round frame rests on its pads (set on the nose's sides)
  return Math.max(0, bridge, side) * 100;
}

// ---- the texture: straw, cap cloth, bandana print, and swatches (colour map and a roughness/metal map) ----
const SW = { acetate: 0, wire: 1, lens: 2, ribbon: 3, navy: 4, under: 5, red: 6, pad: 7 };
const SWC = [[22, 20, 20, 0.35, 0], [196, 160, 92, 0.3, 1], [24, 30, 28, 0.06, 0], [58, 36, 26, 0.6, 0], [30, 42, 72, 0.9, 0], [74, 82, 76, 0.9, 0], [160, 30, 34, 0.85, 0], [225, 225, 220, 0.4, 0]];
const swUV = (k) => [0.5 + ((k % 4) + 0.5) * 0.125, ((Math.floor(k / 4)) + 0.5) * 0.125];
let TEX = null;
function textures() {
  if (TEX) return TEX;
  const N = 512, a = document.createElement('canvas'), m = document.createElement('canvas'); a.width = a.height = m.width = m.height = N;
  const c = a.getContext('2d'), r = m.getContext('2d');
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // straw (u 0-0.5, v 0.5-1 = canvas top-left): a plaited weave
  c.fillStyle = 'rgb(198,170,112)'; c.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 4) {
    const along = ((x + y) >> 2) & 1, l = 170 + rnd() * 50;
    c.fillStyle = `rgb(${l + 20 | 0},${l - 6 | 0},${l * 0.6 | 0})`;
    if (along) c.fillRect(x, y + 0.5, 4, 3); else c.fillRect(x + 0.5, y, 3, 4);
    c.fillStyle = 'rgba(90,64,30,0.4)'; if (along) c.fillRect(x, y + 3.5, 4, 0.5); else c.fillRect(x + 3.5, y, 0.5, 4);
  }
  // cap cloth (u 0.5-1, v 0.5-1 = top-right): navy twill, six panel seams (vertical: u is the azimuth), stitched
  c.fillStyle = 'rgb(30,42,72)'; c.fillRect(256, 0, 256, 256);
  c.strokeStyle = 'rgba(255,255,255,0.05)'; for (let k = -256; k < 256; k += 3) { c.beginPath(); c.moveTo(256 + k, 0); c.lineTo(256 + k + 256, 256); c.stroke(); }
  for (let s = 0; s < 6; s++) { const x = 256 + (s / 6) * 256; c.fillStyle = 'rgba(14,20,36,0.6)'; c.fillRect(x - 1, 0, 2, 256); c.fillStyle = 'rgba(160,170,190,0.35)'; for (let y = 4; y < 236; y += 6) { c.fillRect(x - 4, y, 1, 3); c.fillRect(x + 3, y, 1, 3); } }
  c.fillStyle = 'rgba(160,170,190,0.35)'; for (let x = 256; x < 512; x += 6) c.fillRect(x, 246, 3, 1);   // the band's stitching
  // bandana (u 0-0.5, v 0-0.5 = bottom-left): red with a white and black teardrop print and a border
  c.fillStyle = 'rgb(160,30,34)'; c.fillRect(0, 256, 256, 256);
  for (let k = 0; k < 260; k++) {
    const x = rnd() * 256, y = 256 + rnd() * 256, s = 2 + rnd() * 3, t = rnd() * 6.28;
    c.save(); c.translate(x, y); c.rotate(t); c.fillStyle = 'rgba(245,240,230,0.9)'; c.beginPath(); c.ellipse(0, 0, s, s * 0.6, 0, 0, 6.28); c.fill();
    c.fillStyle = 'rgb(160,30,34)'; c.beginPath(); c.ellipse(s * 0.15, 0, s * 0.55, s * 0.3, 0, 0, 6.28); c.fill();
    c.fillStyle = 'rgba(20,16,16,0.9)'; c.beginPath(); c.arc(s * 0.15, 0, s * 0.16, 0, 6.28); c.fill(); c.restore();
  }
  for (let k = 0; k < 500; k++) { c.fillStyle = 'rgba(245,240,230,0.85)'; c.beginPath(); c.arc(rnd() * 256, 256 + rnd() * 256, 0.7, 0, 6.28); c.fill(); }
  c.strokeStyle = 'rgba(245,240,230,0.9)'; c.lineWidth = 3; c.strokeRect(6, 262, 244, 244);
  // swatches (u 0.5-1, v 0-0.5 = bottom-right), 4 x 4 of 64 px
  r.fillStyle = 'rgb(0,230,0)'; r.fillRect(0, 0, 256, 256);   // straw: rough
  r.fillStyle = 'rgb(0,230,0)'; r.fillRect(256, 0, 256, 256); r.fillStyle = 'rgb(0,215,0)'; r.fillRect(0, 256, 256, 256);
  SWC.forEach(([R, G, B, rough, metal], k) => {
    const [u, v] = swUV(k), x = u * N - 32, y = (1 - v) * N - 32;
    c.fillStyle = `rgb(${R},${G},${B})`; c.fillRect(x, y, 64, 64);
    r.fillStyle = `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`; r.fillRect(x, y, 64, 64);
  });
  const map = new THREE.CanvasTexture(a), rm = new THREE.CanvasTexture(m);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; rm.anisotropy = 4;
  TEX = { map, rm }; return TEX;
}

// ---- geometry ----
function part(pos, uv, idx) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a grid of rows x cols vertices: f(i, j) -> [x, y, z, u, v]; closed wraps the columns
function grid(rows, cols, f, closed = false) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const p = f(i, j); pos.push(p[0], p[1], p[2]); uv.push(p[3], p[4]); }
  const C = closed ? cols : cols - 1;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < C; i++) { const a = j * cols + i, b = j * cols + ((i + 1) % cols), c = a + cols, d = b + cols; idx.push(a, c, b, b, c, d); }
  return part(pos, uv, idx);
}
// a tube along a path of [x, y, z] (square section, w across, h up)
function tube(path, w, h, k) {
  const [u, v] = swUV(k), up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Vector3();
  const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  return grid(path.length, 4, (i, j) => {
    const a = path[Math.max(0, j - 1)], b = path[Math.min(path.length - 1, j + 1)]; t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    s.crossVectors(t, up).normalize(); q.crossVectors(s, t).normalize(); const [x, y] = ring[i], p = path[j];
    return [p[0] + s.x * x * w / 2 + q.x * y * h / 2, p[1] + s.y * x * w / 2 + q.y * y * h / 2, p[2] + s.z * x * w / 2 + q.z * y * h / 2, u, v];
  }, true);
}
function blob(cx, cy, cz, rx, ry, rz, k, uvf) {
  const [u, v] = k >= 0 ? swUV(k) : [0, 0];
  return grid(9, 13, (i, j) => { const th = (j / 8) * Math.PI, ph = (i / 12) * 2 * Math.PI, x = cx + rx * Math.sin(th) * Math.cos(ph), y = cy + ry * Math.cos(th), z = cz + rz * Math.sin(th) * Math.sin(ph); return [x, y, z, ...(uvf ? uvf(i / 12, j / 8) : [u, v])]; });
}

function crown(S, { lift = 0, region, rows = 19, cols = 73 }) {
  const d = new THREE.Vector3();
  return grid(rows, cols, (i, j) => {
    const phi = (i / (cols - 1)) * 2 * Math.PI, th = (j / (rows - 1)) * Math.PI / 2, R = crownR(S, phi, th) + lift * Math.pow(Math.cos(th), 2);
    hatDir(S, phi, th, d); const p = d.multiplyScalar(R).add(S.O);
    return [p.x, p.y, p.z, ...region(i / (cols - 1), j / (rows - 1))];
  });
}
function rimPoint(S, phi, out, lift = 0) { hatDir(S, phi, Math.PI / 2, out).multiplyScalar(crownR(S, phi, Math.PI / 2)).add(S.O); return out.addScaledVector(S.n, lift); }
// outward in the horizontal (the head frame's), whatever the band's tilt: brims and visors keep level
function horiz(S, phi, out) { outward(S, phi, out); out.y = 0; return out.normalize(); }
function outward(S, phi, out) { const c = Math.cos(phi), s = Math.sin(phi); return out.set(S.e1.x * c + S.e2.x * s, S.e1.y * c + S.e2.y * s, S.e1.z * c + S.e2.z * s); }

function buildCap(S) {
  const parts = [crown(S, { region: (u, v) => [0.5 + u * 0.5, 0.52 + 0.47 * (1 - v)] })];
  const P = new THREE.Vector3(), H = new THREE.Vector3(), cols = 33, rows = 7, span = 78 * D2R, D = 0.07, pitch = Math.tan(17 * D2R);
  for (const side of [0, 1]) {   // the visor's top and underside, 3 mm apart
    const [u, v] = swUV(side ? SW.under : SW.navy);
    parts.push(grid(rows, cols, (i, j) => {
      const a = (i / (cols - 1)) * 2 - 1, phi = Math.PI / 2 + a * span, s = j / (rows - 1), depth = D * Math.sqrt(Math.max(0, 1 - a * a));
      rimPoint(S, phi, P, 0.003); horiz(S, phi, H);
      const dn = depth * s * pitch + 0.02 * a * a * s + 0.006 * s * s + (side ? 0.003 : 0);
      return [P.x + H.x * depth * s, P.y + H.y * depth * s - dn, P.z + H.z * depth * s, u + a * 0.04 * (1 - side), v + s * 0.04 * (1 - side)];
    }));
  }
  const top = hatDir(S, 0, 0, new THREE.Vector3()).multiplyScalar(crownR(S, 0, 0)).add(S.O);
  parts.push(blob(top.x, top.y, top.z, 0.007, 0.0035, 0.007, SW.navy), hem(S, 0.0018, SW.navy));
  return parts;
}
function buildSunhat(S, av) {
  const parts = [crown(S, { region: (u, v) => [u * 0.5, 0.5 + 0.5 * v] })];
  // the ribbon: the crown's lowest rows (70-90 degrees) again, 2 mm out
  const rib = crown(S, { region: () => swUV(SW.ribbon) }), p = rib.attributes.position, nn = rib.attributes.normal, C0 = 73, from = 14;
  for (let k = from * C0; k < p.count; k++) p.setXYZ(k, p.getX(k) + nn.getX(k) * 0.002, p.getY(k) + nn.getY(k) * 0.002, p.getZ(k) + nn.getZ(k) * 0.002);
  const I = rib.index.array, keep = []; for (let t = 0; t < I.length; t += 3) if (Math.min(I[t], I[t + 1], I[t + 2]) >= from * C0) keep.push(I[t], I[t + 1], I[t + 2]);
  rib.setIndex(keep); parts.push(rib);
  const P = new THREE.Vector3(), H = new THREE.Vector3(), cols = 97, rows = 8, W = av === 'f07' ? 0.1 : 0.08;
  parts.push(grid(rows, cols, (i, j) => {   // the brim: out from the band, drooping, a little wavy
    const phi = (i / (cols - 1)) * 2 * Math.PI, s = j / (rows - 1); rimPoint(S, phi, P, 0.001); horiz(S, phi, H);
    const w = W * (1 + 0.04 * Math.cos(2 * phi)), dn = w * s * Math.tan(4 * D2R) + 0.009 * s * s + 0.002 * Math.sin(3 * phi) * s;
    return [P.x + H.x * w * s, P.y + H.y * w * s - dn, P.z + H.z * w * s, 0.25 + 0.24 * s * Math.cos(phi), 0.75 + 0.24 * s * Math.sin(phi)];
  }));
  return parts;
}
function hem(S, r, k, uvf) {
  const P = new THREE.Vector3(), H = new THREE.Vector3(), path = [];
  for (let i = 0; i <= 72; i++) { const phi = (i / 72) * 2 * Math.PI; rimPoint(S, phi, P, r * 0.6); outward(S, phi, H); P.addScaledVector(H, r * 0.4); path.push([P.x, P.y, P.z]); }
  const g = tube(path, 2 * r, 2 * r, k); if (uvf) { const uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, ...uvf(q)); }
  return g;
}
function buildBandana(S) {
  const parts = [crown(S, { region: (u, v) => [0.02 + u * 0.46, 0.02 + 0.46 * v] }), hem(S, 0.0035, SW.red)];
  const P = new THREE.Vector3(), H = new THREE.Vector3(), back = 1.5 * Math.PI;
  rimPoint(S, back, P, -0.004); outward(S, back, H); P.addScaledVector(H, 0.008);
  const pr = (u, v) => [0.05 + u * 0.4, 0.05 + v * 0.4];
  parts.push(blob(P.x, P.y, P.z, 0.017, 0.012, 0.012, -1, pr));
  for (const side of [-1, 1]) {   // two tails from the knot, hanging down and back
    const pts = []; for (let k = 0; k <= 6; k++) { const s = k / 6; pts.push([P.x + side * (0.004 + 0.012 * s), P.y - 0.008 - 0.055 * s, P.z - 0.006 - 0.018 * s * s]); }
    parts.push(grid(7, 3, (i, j) => { const w = 0.03 * (1 - (j / 6) * 0.6), q = pts[j], a = (i - 1) * w / 2; return [q[0] + a * 0.9, q[1] + a * 0.15 * side, q[2] + Math.abs(a) * 0.15, ...pr(i / 2, j / 6)]; }));
  }
  return parts;
}
function buildShades(S) {
  const parts = [], segs = 40, [lu, lv] = swUV(SW.lens), fk = S.round ? SW.wire : SW.acetate;
  const outlineAt = (t, grow) => { const c = Math.cos(t), s = Math.sin(t); if (S.round) return [c * (S.hw + grow), s * (S.hh + grow)]; const e = 0.6, f = (x) => Math.sign(x) * Math.pow(Math.abs(x), e); return [f(c) * (S.hw + grow), f(s) * (S.hh + grow)]; };
  for (const side of [1, -1]) {
    const zAt = (x) => S.zL - (Math.abs(x) - S.cx) * S.tw;
    // the lens: front and back, a fan from the centre
    for (const face of [0, 1]) {
      const pos = [S.cx * side, S.cy, S.zL + (face ? S.lensT : 0)], uv = [lu, lv], idx = [];
      for (let k = 0; k <= segs; k++) { const [x, y] = outlineAt((k / segs) * 2 * Math.PI, S.rim * 0.3), X = side * (S.cx + x); pos.push(X, S.cy + y, zAt(X) + (face ? S.lensT : 0)); uv.push(lu, lv); }
      for (let k = 1; k <= segs; k++) face ? idx.push(0, k, k + 1) : idx.push(0, k + 1, k);
      parts.push(part(pos, uv, idx));
    }
    // the rim: a ring round the lens, rim wide, depth deep
    const [fu, fv] = swUV(fk);
    parts.push(grid(4, segs + 1, (i, j) => {
      const t = (i / segs) * 2 * Math.PI, back = j < 2 ? -0.0006 : S.depth;   // inner back, outer back, outer front, inner front
      const [x, y] = outlineAt(t, j === 0 || j === 3 ? 0 : S.rim), X = side * (S.cx + x);
      return [X, S.cy + y, zAt(X) + back, fu, fv];
    }));
    // the arm: hinge, along the side of the head, down behind the ear
    const A = S.arm, path = [[side * S.hinge[0], S.hinge[1], S.hinge[2] - 0.001]];
    for (const [z, y, x] of A) path.push([side * x, y, z]);
    const e = A[A.length - 1]; path.push([side * (e[2] - 0.002), e[1] - 0.012, e[0] - 0.008], [side * (e[2] - 0.004), e[1] - 0.026, e[0] - 0.011]);
    parts.push(tube(path, S.round ? 0.0016 : 0.003, S.round ? 0.0016 : 0.0045, fk));
    if (S.round) parts.push(blob(side * 0.0085, S.cy - 0.004, S.nose - 0.006 + 0.0015, 0.0022, 0.0042, 0.0012, SW.pad));   // nose pads
  }
  // the bridge between the lenses
  const x0 = S.cx - S.hw - S.rim * 0.5, zb = S.bridgeZ, zf = Math.max(zb + 0.002, S.zL + S.depth * 0.6), br = [];
  for (let k = 0; k <= 8; k++) { const t = k / 8, x = -x0 + 2 * x0 * t; br.push([x, S.yb + 0.003 * Math.sin(t * Math.PI), (zb + zf) / 2]); }
  parts.push(tube(br, Math.max(0.0016, zf - zb), S.round ? 0.0016 : 0.005, fk));
  return parts;
}
export function buildAccessory(look, av, id) {
  const S = shellFor(look, av, id);
  const parts = id === 'cap' ? buildCap(S) : id === 'sunhat' ? buildSunhat(S, av) : id === 'bandana' ? buildBandana(S) : buildShades(S);
  const g = mergeGeometries(parts, false); for (const p of parts) p.dispose();
  return g;
}

// ---- the worn mesh ----
export function createWorn(look, av) {
  const F = headFrame(look), own = ownMesh(look), lm = lookMaterial(look), T = textures();
  const mat = new THREE.MeshStandardMaterial({ map: T.map, roughnessMap: T.rm, metalnessMap: T.rm, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  if (lm.emissive) mat.emissive = lm.emissive;   // the lead's own Color: the interiors' fill lights the hat too
  if (lm.emissiveMap) mat.emissiveMap = T.map;
  applyLampLight(mat);
  const stand = part([0, 0.05, 0, 0.001, 0.05, 0, 0, 0.051, 0], [0, 0, 0, 0, 0, 0], [0, 1, 2]);   // inside the head
  const mesh = new THREE.Mesh(stand, mat);
  mesh.matrixAutoUpdate = false; mesh.matrix.copy(F.local); mesh.name = 'accessories';
  mesh.castShadow = own.castShadow; mesh.receiveShadow = own.receiveShadow; mesh.frustumCulled = false; mesh.layers.mask = own.layers.mask;
  F.bone.add(mesh);
  const W = { mesh, key: null, set(head, face) {
    const key = (head || '') + '|' + (face || ''); if (key === W.key) return false;
    W.key = key; const parts = [];
    for (const id of [head, face]) if (id) parts.push(buildAccessory(look, av, id));
    const old = mesh.geometry;
    if (parts.length) { mesh.geometry = parts.length > 1 ? mergeGeometries(parts, false) : parts[0]; if (parts.length > 1) for (const p of parts) p.dispose(); }
    mesh.visible = parts.length > 0; if (old !== mesh.geometry && parts.length) old.dispose();
    setPress(look, head ? pressFor(look, av, head) : null);
    return true;
  } };
  return W;
}
