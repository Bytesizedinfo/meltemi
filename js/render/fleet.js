// The traffic's look: every vehicle type (supermini hatch, small boxy 4x4, small van, three-wheeler, classic 125 cc
// step-through scooter with a seated rider, about three in four helmeted) in a few BatchedMeshes, whatever the number
// of vehicles:
//   moving   the vehicles on the road, written every frame (bodies, spinning wheels, riders, helmets)
//   near     parked vehicles within about 28 m of the camera at full detail; they cast the sun's shadow
//   far      parked vehicles beyond, as low-detail meshes (a few hundred triangles each)
// Parked vehicles are static: an instance is written when a vehicle comes into range, changes detail or goes, never
// per frame. Low detail is taken from the full mesh itself (the lofted bodies keep the stations and rings of their
// grid that the shape needs, with the same normals and texture coordinates; the riders are vertex-clustered), so the
// swap at the detail distance does not show.
//   const fleet = await createFleet(scene, { riders: ['m01', 'f17', 'm20'] })
//   fleet.begin(); fleet.moving(kind, x, y, z, yaw, pitch, paint, spin, brake, helmet, rider, far); fleet.end(night)
//   fleet.parkedBegin(); fleet.parked(rec, far); fleet.parkedEnd()     rec: { x, y, z, yaw, pitch, kind, paint }
// Bodies: the hatch and the 4x4 are the player cars' own (js/render/car.js builds them once; their parts are merged
// here), the van and the three-wheeler are lofted the same way with painted textures, the scooter is lofted from
// sections (monocoque rear with side cowls, leg shield, headset with headlamp, seat and rack, 10 in wheels on a fork).
// One texture atlas holds every body's paint mask (alpha 0 takes the instance's paint), the trims, rims, a plate and
// the riders' Rocketbox atlases (cut-out hair); a second atlas holds roughness, metalness and clearcoat.
// Riders are Rocketbox avatars posed in the background after start (the sit_idle clip, the trunk leaned to the bars,
// the hands closed on the grips and the feet on the floorboard by two-bone IK), baked into static meshes, each with
// an open-face jet helmet fitted to its head. Lamps are a second batch of emissive quads (MeshBasicMaterial: no lights
// are added). Kinds follow js/sim/traffic/traffic.js: 0 hatch, 1 suv, 2 van, 3 ape (three-wheeler), 4 scooter.
import * as THREE from 'three';
import { pv } from '../sim/params.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCarVisual } from './car.js';
import { loadCharacter } from './characters.js';
import { supermini, jimny } from '../sim/vehicle/specs.js';
import { kindDims } from '../sim/traffic/traffic.js';
import { polyHaven } from './world.js';
import { applyLampLight } from './lampmap.js';   // street lamps and shopfronts light the traffic and the connector strips after dark
import { fbm } from '../sim/rng.js';

// The lane connectors (js/sim/traffic/lanes.js) paved like the lanes they continue: ribbons with js/render/world.js's
// road materials (Poly Haven asphalt or cobbles, the same texture scale, tint and polygon offset), laid on the ground a
// little above it, one mesh (a group per surface) in the ground-detail layer.
export function createConnectorStrips(scene, isl, connectors) {
  const SURF = { asphalt: { P: [], K: [], U: [], I: [], s: 0.3 }, cobble: { P: [], K: [], U: [], I: [], s: 0.5 } };
  for (const c of connectors) {
    const M = SURF[c.surface] || SURF.asphalt, hw = c.width / 2 + 0.15, pts = c.pts, n = pts.length, tint = c.surface === 'cobble' ? 1.15 : 1.0;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], tx = b[0] - a[0], tz = b[1] - a[1], L = Math.hypot(tx, tz) || 1, nx = -tz / L, nz = tx / L, [x, z] = pts[i];
      if (i) s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      const o = M.P.length / 3, k = (0.9 + 0.2 * fbm(x / 6, z / 6, 2)) * tint;
      for (const side of [-1, 1]) { const px = x + nx * hw * side, pz = z + nz * hw * side; M.P.push(px, isl.height(px, pz) + 0.035, pz); M.U.push(side * hw * M.s, s * M.s); M.K.push(k, k, k); }
      if (i) M.I.push(o - 2, o, o - 1, o - 1, o, o + 1);
    }
  }
  const g = new THREE.BufferGeometry(), P = [], K = [], U = [], I = [], mats = [];
  for (const [name, M] of Object.entries(SURF)) {
    if (!M.I.length) continue;
    const o = P.length / 3; P.push(...M.P); K.push(...M.K); U.push(...M.U); g.addGroup(I.length, M.I.length, mats.length); for (const q of M.I) I.push(q + o);
    mats.push(applyLampLight(new THREE.MeshStandardMaterial({ ...polyHaven(name === 'cobble' ? 'cobblestone_pavement' : 'asphalt_02'), vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
  }
  if (!I.length) return null;
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mats); mesh.receiveShadow = true; mesh.layers.set(2); scene.add(mesh);
  return mesh;
}

const AW = 2048, AH = 1024;   // the colour atlas; riders fill its lower half (uv v < 0.5)
const PAINT_A = 102;          // alpha of a fully bright paint texel (0.4)
const RG = {   // atlas regions in canvas pixels [x, y, w, h]
  hatch: [0, 0, 1024, 512], suv: [1024, 0, 512, 256], van: [1536, 0, 512, 256], ape: [1024, 256, 512, 256],
  rim: [1536, 256, 128, 128], plate: [1664, 256, 128, 32], sw: [1536, 384, 512, 128], rider: [0, 512, 512, 512],
};
// swatches: name -> [colour, roughness, metalness, clearcoat]; 'paint' and 'helmet' take the instance's colour
const SW = { tyre: ['#121314', 0.9, 0, 0], plastic: ['#1c1e20', 0.8, 0, 0], trim: ['#131517', 0.7, 0, 0], lensW: ['#e9e6dc', 0.15, 0.1, 1], lensR: ['#8a1014', 0.2, 0, 1],
  chrome: ['#9aa0a6', 0.25, 0.9, 0], seat: ['#24201d', 0.75, 0, 0], glass: ['#0c181f', 0.05, 0.1, 1], grey: ['#6c7074', 0.6, 0.2, 0], paint: ['#ffffff', 0.32, 0.35, 1], wood: ['#5a4632', 0.85, 0, 0],
  helmet: ['#ffffff', 0.36, 0.0, 0.7], liner: ['#2b2724', 0.95, 0, 0], rubber: ['#1a1b1c', 0.85, 0, 0], alu: ['#b8bcc0', 0.35, 0.8, 0] };
const SWN = Object.keys(SW), PAINTED = ['paint', 'helmet'];
const uvRect = (r) => [r[0] / AW, 1 - (r[1] + r[3]) / AH, r[2] / AW, r[3] / AH];   // u0, v0, du, dv
function swUV(name) { const i = SWN.indexOf(name), r = RG.sw, x = r[0] + 8 + (i % 16) * 32, y = r[1] + 8 + Math.floor(i / 16) * 32; return [(x + 8) / AW, 1 - (y + 8) / AH]; }

// ---- geometry helpers ----
// every geometry in a batch must have the same attributes: position, normal, uv, indexed
function clean(g) {
  if (!g.index) { const n = g.attributes.position.count, idx = []; for (let i = 0; i < n; i++) idx.push(i); g.setIndex(idx); }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}
const mapUV = (g, rect) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, rect[0] + uv.getX(i) * rect[2], rect[1] + uv.getY(i) * rect[3]); return g; };
const flatUV = (g, name) => { clean(g); const [u, v] = swUV(name), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v); return g; };
// a geometry whose groups take different swatches or regions: split by group and remap each
function byGroups(g, fns) {
  const parts = [];
  for (const gr of g.groups.length ? g.groups : [{ start: 0, count: g.index.count, materialIndex: 0 }]) {
    const sub = g.clone(), idx = g.index.array.slice(gr.start, gr.start + gr.count); sub.setIndex(Array.from(idx)); sub.clearGroups();
    parts.push(fns(sub, gr.materialIndex));
  }
  return parts;
}
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const merge = (list) => { const m = mergeGeometries(list.map((g) => { clean(g); g.clearGroups(); return g; }), false); m.clearGroups(); return m; };
const tris = (g) => g.index.count / 3;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }); return c; }

// a wheel: tyre tread on the side, the rim texture on the caps (axle along z)
const RIM_UV = () => uvRect([RG.rim[0] + 2, RG.rim[1] + 2, RG.rim[2] - 4, RG.rim[3] - 4]);
function wheelGeo(r, w, seg = 18) {
  const g = new THREE.CylinderGeometry(r, r, w, seg); g.rotateX(Math.PI / 2);
  clean(g); return merge(byGroups(g, (sub, mi) => (mi === 0 ? flatUV(sub, 'tyre') : mapUV(sub, RIM_UV()))));
}

// ---- low detail ----
// A lofted grid ((NU + 1) stations of (NV + 1) ring points, then the two cap centres) reduced to the nu stations and nv
// rings its shape needs: the vertices dropped first are those best predicted by their kept neighbours (interpolated at
// their own texture parameter, so the paint stays where it was). The kept vertices are the full mesh's own.
function decimateGrid(g, NU, NV, nu, nv) {
  const P = g.attributes.position.array, Nn = g.attributes.normal.array, T = g.attributes.uv.array, R = NV + 1, vid = (i, j) => i * R + j;
  function choose(n, m, idx, par, count) {
    const kept = Array.from({ length: n }, (_, k) => k);
    const err = (q) => {
      const a = kept[q - 1], k = kept[q], b = kept[q + 1], pa = par(a), pb = par(b), t = Math.abs(pb - pa) > 1e-9 ? (par(k) - pa) / (pb - pa) : (k - a) / (b - a); let e = 0;
      for (let l = 0; l < m; l++) { const A = idx(a, l) * 3, K = idx(k, l) * 3, B = idx(b, l) * 3, dx = P[A] + (P[B] - P[A]) * t - P[K], dy = P[A + 1] + (P[B + 1] - P[A + 1]) * t - P[K + 1], dz = P[A + 2] + (P[B + 2] - P[A + 2]) * t - P[K + 2]; e = Math.max(e, dx * dx + dy * dy + dz * dz); }
      return e;
    };
    while (kept.length > count) { let bq = -1, be = Infinity; for (let q = 1; q < kept.length - 1; q++) { const e = err(q); if (e < be) { be = e; bq = q; } } kept.splice(bq, 1); }
    return kept;
  }
  const us = choose(NU + 1, NV + 1, (k, l) => vid(k, l), (k) => T[vid(k, 0) * 2], nu);
  const vs = choose(NV + 1, NU + 1, (k, l) => vid(l, k), (k) => T[vid(0, k) * 2 + 1], nv);
  const pos = [], nor = [], uv = [], ix = [], W = vs.length, put = (v) => { pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nor.push(Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2]); uv.push(T[v * 2], T[v * 2 + 1]); };
  for (const i of us) for (const j of vs) put(vid(i, j));
  for (let a = 0; a < us.length - 1; a++) for (let b = 0; b < W - 1; b++) { const p = a * W + b, q = p + W; ix.push(p, p + 1, q, q, p + 1, q + 1); }
  const base = (NU + 1) * R;
  if (P.length / 3 >= base + 2) for (const [c, row, back] of [[base, 0, false], [base + 1, us.length - 1, true]]) {
    const ci = pos.length / 3; put(c);
    for (let b = 0; b < W - 1; b++) { const p = row * W + b; if (back) ix.push(ci, p, p + 1); else ix.push(ci, p + 1, p); }
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setIndex(ix);
  return out;
}
// vertex clustering (cells of `cell` metres, kept apart across texture seams): for the riders
function cluster(g, cell) {
  const P = g.attributes.position, UV = g.attributes.uv, I = g.index.array, n = P.count, map = new Int32Array(n), key = new Map(), acc = [], uv = [], cnt = [];
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), u = UV.getX(i), v = UV.getY(i);
    const k = `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)},${Math.round(u * 32)},${Math.round(v * 16)}`;
    let id = key.get(k); if (id === undefined) { id = cnt.length; key.set(k, id); acc.push(0, 0, 0); uv.push(u, v); cnt.push(0); }
    map[i] = id; acc[id * 3] += x; acc[id * 3 + 1] += y; acc[id * 3 + 2] += z; cnt[id]++;
  }
  for (let id = 0; id < cnt.length; id++) for (let c = 0; c < 3; c++) acc[id * 3 + c] /= cnt[id];
  const ix = [], seen = new Set();
  for (let t = 0; t < I.length; t += 3) {
    const a = map[I[t]], b = map[I[t + 1]], c = map[I[t + 2]]; if (a === b || b === c || a === c) continue;
    const s = [a, b, c].sort((p, q) => p - q).join(','); if (seen.has(s)) continue; seen.add(s); ix.push(a, b, c);
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(acc, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setIndex(ix); out.computeVertexNormals();
  return out;
}

// ---- the player cars' bodies, merged: paint (body texture into its atlas region), trims, lenses, plate ----
const CAR_NU = 44, CAR_NV = 40;   // js/render/car.js's body grid
function harvestCar(spec, style, region) {
  const host = new THREE.Group(), v = createCarVisual(host, { ...spec, look: { style, paint: '#ff00ff', plate: 'VS 000 AA' } });
  v.root.updateMatrixWorld(true);
  const shell = v.root.children[0], parts = [], small = [], head = [], tail = [];
  let tex = null, loftGeo = null;
  shell.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const add = (q) => { parts.push(q); return q; };
    if (Array.isArray(m)) { clean(g); for (const q of byGroups(g, (sub, mi) => (mi === 0 ? flatUV(sub, 'tyre') : mapUV(sub, RIM_UV())))) small.push(add(q)); return; }
    if (m.isMeshPhysicalMaterial) {   // the body (its lofted grid) and its mirrors
      tex = m.map; const q = add(mapUV(clean(g), uvRect(region)));
      if (q.attributes.position.count === (CAR_NU + 1) * (CAR_NV + 1) + 2) loftGeo = q; else small.push(q);
      return;
    }
    const em = m.emissive ? m.emissive.getHex() : 0;
    if (em === 0xfff0cc) { small.push(add(flatUV(g.clone(), 'lensW'))); head.push(g.clone()); return; }
    if (em === 0xff1a12) { small.push(add(flatUV(g.clone(), 'lensR'))); tail.push(g.clone()); return; }
    if (m.map) { small.push(add(mapUV(clean(g), uvRect(RG.plate)))); return; }
    small.push(add(flatUV(g, m.color.getHex() === 0x1c1e20 ? 'plastic' : 'trim')));
  });
  const lodGeo = merge([decimateGrid(loftGeo, CAR_NU, CAR_NV, 14, 13), ...small.map((q) => q.clone())]);
  // the car's origin is its centre of mass: move it to the ground under the middle of the body
  const body = merge(parts); body.computeBoundingBox();
  const bb = body.boundingBox, cx = (bb.min.x + bb.max.x) / 2, shift = new THREE.Matrix4().makeTranslation(-cx, spec.cgHeight, 0);
  body.applyMatrix4(shift); lodGeo.applyMatrix4(shift);
  const lamp = (L) => { const g = merge(L.map((q) => { q.computeBoundingBox(); const c = new THREE.Vector3(); q.boundingBox.getCenter(c); return q.applyMatrix4(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)).applyMatrix4(new THREE.Matrix4().makeScale(1.1, 1.08, 1.08)).applyMatrix4(new THREE.Matrix4().makeTranslation(c.x + Math.sign(c.x) * 0.01, c.y, c.z)); })); g.applyMatrix4(shift); return g; };
  const wheels = [[spec.a - cx, spec.track / 2], [spec.a - cx, -spec.track / 2], [-spec.b - cx, spec.track / 2], [-spec.b - cx, -spec.track / 2]].map(([x, z]) => [x, spec.wheelR, z]);
  return { body, lod: lodGeo, head: lamp(head), tail: lamp(tail), tex: tex.image, wheels, wheelR: spec.wheelR, wheelW: style === 'boxy' ? 0.2 : 0.19 };
}

// ---- lofted bodies for the van and the three-wheeler (the construction of js/render/car.js, simplified) ----
function spline(pts) {
  const s = new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(p[0], p[1]))).getPoints(200), N = 512, tab = new Float32Array(N + 1);
  for (let k = 0, i = 1; k <= N; k++) { const u = k / N; while (i < s.length - 1 && s[i].x < u) i++; const a = s[i - 1], b = s[i], t = b.x === a.x ? 0 : (u - a.x) / (b.x - a.x); tab[k] = a.y + (b.y - a.y) * Math.min(1, Math.max(0, t)); }
  return (u) => { const f = Math.min(N, Math.max(0, u * N)), k = Math.min(N - 1, Math.floor(f)), t = f - k; return tab[k] + (tab[k + 1] - tab[k]) * t; };
}
// a rounded-rectangle section at station u (v runs bottom, right side, top, left side): [y, z]
function section(P, u, v) {
  const t = P.top(u), b = P.bot(u), a = P.hw(u), hb = (t - b) / 2, mid = (t + b) / 2, r = Math.min(P.corner, hb * 0.6, a * 0.6);
  const segs = [a - r, Math.PI * r / 2, 2 * hb - 2 * r, Math.PI * r / 2, 2 * a - 2 * r, Math.PI * r / 2, 2 * hb - 2 * r, Math.PI * r / 2, a - r], per = segs.reduce((q, w) => q + w, 0);
  let s = v * per, z, y;
  const arc = (cz, cy, a0, q) => { const an = a0 + q / r; z = cz + Math.cos(an) * r; y = cy + Math.sin(an) * r; };
  if (s < segs[0]) { z = s; y = -hb; } else if ((s -= segs[0]) < segs[1]) arc(a - r, -hb + r, -Math.PI / 2, s);
  else if ((s -= segs[1]) < segs[2]) { z = a; y = -hb + r + s; } else if ((s -= segs[2]) < segs[3]) arc(a - r, hb - r, 0, s);
  else if ((s -= segs[3]) < segs[4]) { z = a - r - s; y = hb; } else if ((s -= segs[4]) < segs[5]) arc(-a + r, hb - r, Math.PI / 2, s);
  else if ((s -= segs[5]) < segs[6]) { z = -a; y = hb - r - s; } else if ((s -= segs[6]) < segs[7]) arc(-a + r, -hb + r, Math.PI, s);
  else { s -= segs[7]; z = -a + r + s; y = -hb; }
  return [y + mid, z];
}
// the body from x0 (front, u = 0) to x1 (back, u = 1)
function loft(P, x0, x1, NU = 36, NV = 32) {
  const pos = [], uv = [], idx = [], X = (u) => x0 + (x1 - x0) * u;
  for (let i = 0; i <= NU; i++) { const u = i / NU; for (let j = 0; j <= NV; j++) { const [y, z] = section(P, u, j / NV); pos.push(X(u), y, z); uv.push(u, j / NV); } }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const [u, flip] of [[0, false], [1, true]]) {   // end caps
    const c = pos.length / 3, t = P.top(u), bt = P.bot(u); pos.push(X(u), (t + bt) / 2, 0); uv.push(u, 0.5);
    const o = u ? NU * (NV + 1) : 0; for (let j = 0; j < NV; j++) if (flip) idx.push(c, o + j, o + j + 1); else idx.push(c, o + j + 1, o + j);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// paint a lofted body's texture by classifying every texel by the point of the body it lands on; alpha 0 = paint
const RGB = new Map();
function paintLoft(P, x0, x1, region, rule) {
  const [, , W, H] = region, c = canvas(W, H), g = c.getContext('2d'), img = g.createImageData(W, H);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const u = (px + 0.5) / W, v = 1 - (py + 0.5) / H, [y, z] = section(P, u, v), x = x0 + (x1 - x0) * u, side = Math.abs(z) > P.hw(u) * 0.82;
    const col = rule(u, x, y, z, side), k = (py * W + px) * 4;
    if (!col) { img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = PAINT_A; }
    else { let cc = RGB.get(col); if (!cc) { const c3 = new THREE.Color(col); cc = [c3.r * 255, c3.g * 255, c3.b * 255]; RGB.set(col, cc); } img.data[k] = cc[0]; img.data[k + 1] = cc[1]; img.data[k + 2] = cc[2]; img.data[k + 3] = 255; }
  }
  g.putImageData(img, 0, 0); return c;
}

// a small van (Doblo-sized, no badges): short bonnet, tall box, sliding-door line, front side windows only
function vanParts(D) {
  const [L, W, H] = D, hw = W / 2;
  const P = { corner: 0.12,
    top: spline([[0, 0.78], [0.04, 0.9], [0.16, 1.02], [0.24, 1.70], [0.3, H], [0.96, H], [1, H - 0.08]]),
    bot: spline([[0, 0.32], [0.04, 0.24], [0.5, 0.22], [0.96, 0.24], [1, 0.3]]),
    hw: spline([[0, hw * 0.88], [0.05, hw * 0.98], [0.5, hw], [0.95, hw], [1, hw * 0.97]]) };
  const x0 = L / 2, x1 = -L / 2, axF = x0 - 0.78, axR = axF - D[3], wr = 0.31;
  const shell = mapUV(loft(P, x0, x1), uvRect(RG.van));
  const tex = paintLoft(P, x0, x1, RG.van, (u, x, y, z, side) => {
    for (const ax of [axF, axR]) { const d = Math.hypot(x - ax, y - wr); if (side && d < wr + 0.06) return '#121314'; if (side && d < wr + 0.12 && y > 0.18) return '#2a2c2e'; }
    if (y < P.bot(u) + 0.14 || ((u < 0.05 || u > 0.97) && y < 0.55)) return '#2a2c2e';                                         // bumpers
    if (!side && u > 0.15 && u < 0.24 && y > 1.06 && y < 1.62) return '#0c181f';                                               // windscreen
    if (side && u > 0.2 && u < 0.36 && y > 1.12 && y < P.top(u) - 0.1) return '#0c181f';                                       // front door windows
    if (!side && u > 0.97 && y > 1.15 && y < H - 0.15 && Math.abs(z) < hw * 0.8) return '#0c181f';                             // rear windows
    if (side && Math.abs(u - 0.37) < 0.003 && y > P.bot(u) + 0.15) return null;                                               // door line (paint, darker below)
    if (side && y > 0.95 && y < 0.98 && u > 0.38 && u < 0.9) return '#3a3d40';                                                 // sliding-door rail
    if (!side && u < 0.03 && y > 0.6 && y < 0.78) return Math.abs(z) > hw * 0.55 ? '#e9e6dc' : '#1c1e20';                     // lamps, grille
    if (!side && u > 0.985 && y > 0.75 && y < 1.1 && Math.abs(z) > hw * 0.7) return '#8a1014';
    return null;
  });
  const head = merge([-1, 1].map((s) => new THREE.BoxGeometry(0.04, 0.14, 0.26).applyMatrix4(M4(x0 + 0.005, 0.69, s * hw * 0.72))));
  const tail = merge([-1, 1].map((s) => new THREE.BoxGeometry(0.04, 0.3, 0.12).applyMatrix4(M4(x1 - 0.005, 0.92, s * hw * 0.86))));
  const plate = mapUV(new THREE.PlaneGeometry(0.5, 0.115).applyMatrix4(M4(x1 - 0.02, 0.5, 0, 0, -Math.PI / 2)), uvRect(RG.plate));
  const lod = merge([decimateGrid(shell, 36, 32, 13, 12), plate.clone()]);
  return { body: merge([shell, plate]), lod, head, tail, tex, wheels: [[axF, wr, hw - 0.1], [axF, wr, -hw + 0.1], [axR, wr, hw - 0.1], [axR, wr, -hw + 0.1]], wheelR: wr, wheelW: 0.2 };
}

// a three-wheeler: a small rounded cab with a single front wheel and a box body over the rear axle
function apeParts(D) {
  const [L, W, H] = D, hw = W / 2, cabL = 1.05, x0 = L / 2, xc = x0 - cabL;
  const P = { corner: 0.14,
    top: spline([[0, 0.55], [0.08, 0.95], [0.22, 1.25], [0.42, H - 0.02], [0.9, H], [1, H - 0.02]]),
    bot: spline([[0, 0.28], [0.1, 0.22], [0.9, 0.22], [1, 0.24]]),
    hw: spline([[0, hw * 0.62], [0.2, hw * 0.88], [0.5, hw * 0.96], [1, hw * 0.98]]) };
  const cab = mapUV(loft(P, x0, xc, 24, 28), [uvRect(RG.ape)[0], uvRect(RG.ape)[1], uvRect(RG.ape)[2] * 0.5, uvRect(RG.ape)[3]]);
  const tex = canvas(RG.ape[2], RG.ape[3]), g = tex.getContext('2d');
  const cabTex = paintLoft(P, x0, xc, [0, 0, RG.ape[2] / 2, RG.ape[3]], (u, x, y, z, side) => {
    if (!side && u > 0.12 && u < 0.36 && y > 0.85 && y < H - 0.12) return '#0c181f';                       // windscreen
    if (side && u > 0.42 && u < 0.92 && y > 0.95 && y < H - 0.14) return '#0c181f';                        // door windows
    if (y < P.bot(u) + 0.1) return '#1c1e20';
    if (!side && u < 0.06 && y > 0.55 && y < 0.7 && Math.abs(z) < 0.12) return '#e9e6dc';                 // single headlamp
    return null;
  });
  g.drawImage(cabTex, 0, 0);
  // the box body's side: paint with a darker frame (right half of the region)
  const ix = RG.ape[2] / 2; g.clearRect(ix, 0, ix, RG.ape[3]);
  const id = g.getImageData(ix, 0, ix, RG.ape[3]); for (let i = 0; i < id.data.length; i += 4) { id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; id.data[i + 3] = PAINT_A; } g.putImageData(id, ix, 0);
  g.fillStyle = 'rgba(70,70,70,1)'; g.fillRect(ix, 0, ix, 6); g.fillRect(ix, RG.ape[3] - 6, ix, 6); g.fillRect(ix, 0, 6, RG.ape[3]); g.fillRect(RG.ape[2] - 6, 0, 6, RG.ape[3]);
  const boxR = uvRect(RG.ape), boxRect = [boxR[0] + boxR[2] * 0.5, boxR[1], boxR[2] * 0.5, boxR[3]];
  const boxL = L - cabL - 0.05, box = mapUV(new THREE.BoxGeometry(boxL, H - 0.45, W).applyMatrix4(M4(xc - 0.05 - boxL / 2, 0.45 + (H - 0.45) / 2, 0)), boxRect);
  const chassis = flatUV(new THREE.BoxGeometry(L - 0.3, 0.12, W * 0.8).applyMatrix4(M4(-0.1, 0.3, 0)), 'trim');
  const fork = flatUV(new THREE.BoxGeometry(0.08, 0.4, 0.1).applyMatrix4(M4(x0 - 0.18, 0.32, 0)), 'trim');
  const head = new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14).applyMatrix4(M4(x0 + 0.01, 0.62, 0, 0, 0, Math.PI / 2));
  const tail = merge([-1, 1].map((s) => new THREE.BoxGeometry(0.04, 0.12, 0.1).applyMatrix4(M4(xc - 0.05 - boxL - 0.01, 0.55, s * hw * 0.85))));
  const plate = mapUV(new THREE.PlaneGeometry(0.34, 0.1).applyMatrix4(M4(xc - 0.05 - boxL - 0.02, 0.4, 0, 0, -Math.PI / 2)), uvRect(RG.plate));
  const wr = 0.22, axR = xc - 0.05 - boxL * 0.55;
  const lod = merge([decimateGrid(cab, 24, 28, 10, 12), box.clone(), chassis.clone(), fork.clone(), plate.clone()]);
  return { body: merge([cab, box, chassis, fork, plate]), lod, head, tail, tex, wheels: [[x0 - 0.2, wr, 0], [axR, wr, hw - 0.12], [axR, wr, -hw + 0.12]], wheelR: wr, wheelW: 0.13 };
}

// ---- the scooter ----
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// a surface from fn(u, v) -> [x, y, z] over [0, 1]^2; closed sections (v wraps) can be capped at u = 0 and 1
function surf(NU, NV, fn, caps = false) {
  const pos = [], idx = [], R = NV + 1;
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(...fn(i / NU, j / NV));
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * R + j, b = a + R; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  if (caps) for (const [i, back] of [[0, false], [NU, true]]) {
    let cx = 0, cy = 0, cz = 0; for (let j = 0; j < NV; j++) { const k = (i * R + j) * 3; cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2]; }
    const c = pos.length / 3; pos.push(cx / NV, cy / NV, cz / NV); for (let j = 0; j < NV; j++) { const a = i * R + j; if (back) idx.push(c, a, a + 1); else idx.push(c, a + 1, a); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return clean(g);
}
const tube = (pts, r, n, radial) => clean(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, radial, false));
const ell = (rx, ry, rz, m, ws = 16, hs = 10, ...seg) => new THREE.SphereGeometry(1, ws, hs, ...seg).applyMatrix4(new THREE.Matrix4().makeScale(rx, ry, rz)).applyMatrix4(m);
const cylX = (r, len, seg, x, y, z) => new THREE.CylinderGeometry(r, r, len, seg).applyMatrix4(M4(x, y, z, 0, 0, Math.PI / 2));   // along x
const cylZ = (r, len, seg, x, y, z) => new THREE.CylinderGeometry(r, r, len, seg).applyMatrix4(M4(x, y, z, Math.PI / 2));         // along z

// a 10 in scooter wheel: a lathed tyre (3.50 in section), a pressed rim with the rim texture on its faces, the hub
function scooterWheel(R, rimR, seg) {
  const w = 0.0445, prof = [[rimR, -0.036], [rimR + 0.03, -w], [R - 0.022, -w + 0.002], [R - 0.006, -0.03], [R, -0.012], [R, 0.012], [R - 0.006, 0.03], [R - 0.022, w - 0.002], [rimR + 0.03, w], [rimR, 0.036]];
  const tyre = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg); tyre.rotateX(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(rimR, rimR, 0.07, seg); rim.rotateX(Math.PI / 2); clean(rim);
  const hub = new THREE.CylinderGeometry(0.058, 0.058, 0.105, Math.max(6, seg >> 1)); hub.rotateX(Math.PI / 2);
  return merge([flatUV(tyre, 'tyre'), ...byGroups(rim, (sub, mi) => (mi === 0 ? flatUV(sub, 'grey') : mapUV(sub, RIM_UV()))), flatUV(hub, 'trim')]);
}
// A classic 125 cc step-through (no brand) to the cited spec sheet (scooter_dims: 1.78 x 0.75 x 1.11 m, 1.25 m wheelbase;
// scooter_seat_h; 10 in wheels, scooter_tyre_r): a pressed-steel monocoque rear with side cowls bulging over the engine
// and the rear wheel, a flat floorboard with rubber runners, a leg shield curving forward round the legs with a bright
// rolled edge, the fork cover from the headset to the mudguard over the front wheel, a fork with two legs, a headset
// carrying the headlamp, speedometer, bars, grips, levers and mirrors, a long seat with a chrome rack behind, the tail
// lamp and plate. x forward from the middle of the wheelbase, y up from the ground, z to the right.
export function scooterParts(D, lod = false) {
  const [, W, , WB] = D, R = pv('scooter_tyre_r'), seatH = pv('scooter_seat_h'), xf = WB / 2, xr = -WB / 2, rimR = 0.127;
  const q = (n) => Math.max(3, Math.round(lod ? n / 4 : n));
  const S = { paint: [], trim: [], seat: [], chrome: [], grey: [], rubber: [], plastic: [], lensW: [], lensR: [], glass: [], alu: [] };
  // rear body: a superellipse section, narrowing at the top to the seat's width, so the cowls bulge below it
  const topB = spline([[0, 0.262], [0.05, 0.33], [0.13, 0.5], [0.22, 0.645], [0.32, 0.698], [0.55, 0.715], [0.82, 0.7], [0.94, 0.65], [1, 0.57]]);
  const botB = spline([[0, 0.2], [0.1, 0.203], [0.3, 0.235], [0.5, 0.285], [0.72, 0.305], [0.9, 0.37], [1, 0.46]]);
  const hwB = spline([[0, 0.125], [0.12, 0.15], [0.3, 0.212], [0.5, 0.246], [0.72, 0.232], [0.88, 0.172], [1, 0.08]]);
  const body = (u, v) => {
    const th = -Math.PI / 2 + v * 2 * Math.PI, s = Math.sin(th), c = Math.cos(th), t = topB(u), b = botB(u), mid = (t + b) / 2, hb = (t - b) / 2;
    const ys = Math.sign(s) * Math.abs(s) ** (s < 0 ? 0.5 : 0.8), zs = Math.sign(c) * Math.abs(c) ** 0.7, narrow = 1 - 0.4 * sstep(0.05, 1, s);
    return [-0.05 - 0.83 * u, mid + hb * ys, hwB(u) * narrow * zs];
  };
  S.paint.push(surf(lod ? 9 : 26, lod ? 8 : 22, body, true));
  // the cowls' bright beading along their lower edge
  if (!lod) for (const side of [1, -1]) { const pts = []; for (let k = 0; k <= 10; k++) { const u = 0.24 + 0.6 * k / 10, p = body(u, side > 0 ? 0.11 : 0.89); pts.push([p[0], p[1] + 0.004, p[2] * 1.012]); } S.alu.push(tube(pts, 0.005, 12, 4)); }
  // floorboard, its rubber runners and aluminium edges
  S.paint.push(loft({ corner: 0.02, top: () => 0.255, bot: () => 0.2, hw: spline([[0, 0.172], [1, 0.19]]) }, 0.37, -0.1, q(6), q(16)));
  if (!lod) { for (let k = -2; k <= 2; k++) S.rubber.push(new THREE.BoxGeometry(0.44, 0.009, 0.022).applyMatrix4(M4(0.14, 0.259, k * 0.06))); for (const z of [-0.183, 0.183]) S.alu.push(new THREE.BoxGeometry(0.47, 0.014, 0.012).applyMatrix4(M4(0.135, 0.258, z))); }
  // leg shield: rising and leaning back from the floor's front, its sides curving back round the legs; the steering
  // column runs inside the ridge down its middle (the 'tie'), from the headset to the fork's crown below the shield
  const shW = spline([[0, 0.2], [0.3, 0.24], [0.65, 0.232], [0.88, 0.18], [1, 0.11]]);
  const colX = (y) => 0.3 + 0.075 * (0.94 - y) / 0.54, shX = (t) => 0.39 - 0.12 * t - 0.02 * Math.sin(Math.PI * t);
  const sh = (t, s) => {
    const sx = 2 * s - 1, y = 0.225 + 0.675 * t, z = sx * shW(t), ridge = Math.max(0, colX(Math.max(0.4, y)) + 0.035 - shX(t)) * Math.exp(-((z / 0.055) ** 2));
    return [shX(t) - 0.12 * sx * sx * (1 - 0.35 * t) + ridge, y, z];
  };
  S.paint.push(surf(q(14), q(22), sh));
  { const e = []; for (let k = 0; k <= 12; k++) e.push(sh(k / 12, 0)); for (let k = 1; k <= 8; k++) e.push(sh(1, k / 8)); for (let k = 11; k >= 0; k--) e.push(sh(k / 12, 1)); S.alu.push(tube(e, 0.0105, lod ? 8 : 36, lod ? 3 : 4)); }
  // the horn grille high on the shield, a bright strip down its middle
  if (!lod) { const p = sh(0.83, 0.5); S.plastic.push(ell(0.012, 0.045, 0.06, M4(p[0] + 0.006, p[1], 0, 0, 0, -0.14), 12, 8)); S.alu.push(tube([sh(0.76, 0.5), sh(0.05, 0.5)].map((r) => [r[0] + 0.004, r[1], 0]), 0.006, 6, 4)); }
  // the fork: a crown at the column's foot, two legs down to the axle either side of the wheel
  const kx = colX(0.4) + 0.01, ky = 0.395;
  S.trim.push(new THREE.BoxGeometry(0.07, 0.04, 0.17).applyMatrix4(M4(kx + 0.01, ky, 0)));
  for (const z of [-0.072, 0.072]) { S.trim.push(tube([[kx, ky, z], [xf + 0.006, R - 0.02, z]], 0.021, 1, q(10))); S.chrome.push(cylZ(0.024, 0.02, q(10), xf, R, z * 1.12)); }
  // front mudguard: a U-section arc over the wheel, carried on the fork
  const Rm = 0.258;
  S.paint.push(surf(q(14), q(8), (u, v) => { const ph = (24 + 112 * u) * Math.PI / 180, a = (v - 0.5) * Math.PI, r = Rm - 0.045 * (1 - Math.cos(a)); return [xf + r * Math.cos(ph), R + r * Math.sin(ph), 0.088 * Math.sin(a)]; }));
  // headset: headlamp in front, speedometer on top, the bars with rubber grips, levers, bar ends and round mirrors
  S.paint.push(loft({ corner: 0.06, top: spline([[0, 0.988], [0.25, 1.017], [1, 1.03]]), bot: spline([[0, 0.905], [1, 0.895]]), hw: spline([[0, 0.078], [0.25, 0.106], [0.7, 0.12], [1, 0.114]]) }, 0.405, 0.17, q(14), q(16)));
  const lampY = 0.947, lampR = 0.052;
  const lens = new THREE.CircleGeometry(lampR, q(20)).applyMatrix4(M4(0.409, lampY, 0, 0, Math.PI / 2)); S.lensW.push(lens);
  if (!lod) S.chrome.push(new THREE.TorusGeometry(lampR + 0.003, 0.0065, 3, 16).applyMatrix4(M4(0.407, lampY, 0, 0, Math.PI / 2)));
  if (!lod) S.glass.push(new THREE.CircleGeometry(0.042, 18).applyMatrix4(M4(0.23, 1.033, 0, -Math.PI / 2, 0, 0)));
  const gx = 0.235, gy = 0.985, gz = W / 2 - 0.065;
  for (const s of [-1, 1]) {
    S.chrome.push(tube([[0.27, gy + 0.006, s * 0.1], [gx + 0.008, gy, s * (gz - 0.065)]], 0.011, 1, q(8)));
    S.rubber.push(cylZ(0.018, 0.115, q(12), gx, gy, s * gz));
    if (!lod) S.chrome.push(cylZ(0.019, 0.012, 12, gx, gy, s * (gz + 0.063)));
    if (!lod) {
      S.alu.push(tube([[gx + 0.03, gy + 0.012, s * (gz - 0.075)], [gx + 0.055, gy - 0.002, s * (gz - 0.02)], [gx + 0.05, gy - 0.008, s * (gz + 0.045)]], 0.0055, 8, 4));
      S.chrome.push(tube([[0.255, 1.02, s * 0.1], [0.22, 1.06, s * 0.2], [0.21, 1.07, s * 0.235]], 0.0055, 8, 4));
      S.chrome.push(ell(0.012, 0.04, 0.05, M4(0.205, 1.068, s * 0.255, 0, 0.2 * s, 0), 8, 6));
    }
  }
  // seat, rack, tail lamp and plate
  S.seat.push(loft({ corner: 0.05, top: spline([[0, seatH - 0.045], [0.12, seatH - 0.01], [0.5, seatH], [0.9, seatH - 0.002], [1, seatH - 0.025]]), bot: () => 0.7, hw: spline([[0, 0.1], [0.25, 0.135], [1, 0.14]]) }, -0.2, -0.79, q(16), q(14)));
  S.chrome.push(tube([[-0.78, 0.745, -0.1], [-0.9, 0.745, -0.1], [-0.922, 0.745, -0.07], [-0.922, 0.745, 0.07], [-0.9, 0.745, 0.1], [-0.78, 0.745, 0.1]], 0.0085, lod ? 6 : 22, lod ? 3 : 4));
  if (!lod) for (const x of [-0.84, -0.885]) S.chrome.push(tube([[x, 0.745, -0.1], [x, 0.745, 0.1]], 0.006, 1, 5));
  if (!lod) for (const z of [-0.09, 0.09]) S.chrome.push(tube([[-0.905, 0.745, z], [-0.875, 0.66, z * 0.85]], 0.0075, 1, 5));
  S.paint.push(ell(0.05, 0.045, 0.075, M4(-0.86, 0.6, 0), q(10), q(7)));
  const tailL = new THREE.BoxGeometry(0.012, 0.045, 0.1).applyMatrix4(M4(-0.908, 0.6, 0)); S.lensR.push(tailL);
  if (!lod) S.trim.push(new THREE.BoxGeometry(0.02, 0.07, 0.19).applyMatrix4(M4(-0.885, 0.49, 0, 0, 0, -0.25)));
  const plate = mapUV(new THREE.PlaneGeometry(0.17, 0.0425).applyMatrix4(M4(-0.897, 0.49, 0, 0, -Math.PI / 2, 0)), uvRect(RG.plate));
  // engine, exhaust and the rear shock, below the cowls
  S.trim.push(new THREE.BoxGeometry(0.26, 0.12, 0.17).applyMatrix4(M4(-0.45, 0.2, 0.05)));
  S.grey.push(cylX(0.05, 0.3, q(14), -0.62, 0.21, 0.165));
  if (!lod) { S.grey.push(cylX(0.016, 0.08, 8, -0.8, 0.2, 0.17)); S.trim.push(tube([[-0.42, 0.42, -0.125], [-0.6, 0.24, -0.12]], 0.02, 1, 8)); S.trim.push(cylZ(0.035, 0.06, 12, xr, R, -0.08)); }
  const parts = [plate];
  for (const [name, list] of Object.entries(S)) for (const g of list) parts.push(flatUV(g, name));
  const head = new THREE.CircleGeometry(lampR * 1.04, 14).applyMatrix4(M4(0.413, lampY, 0, 0, Math.PI / 2));
  const tail = new THREE.BoxGeometry(0.014, 0.05, 0.105).applyMatrix4(M4(-0.911, 0.6, 0));
  return { body: merge(parts), head, tail, tex: null, wheels: [[xf, R, 0], [xr, R, 0]], wheelR: R, wheelW: 0.09, wheelGeo: lod ? wheelGeo(R, 0.09, 8) : scooterWheel(R, rimR, 16),
    // where the rider sits (the pelvis over the front of the seat), holds on (the grips) and puts the feet (the floorboard)
    seat: [-0.3, seatH, 0], grips: [gx, gy, gz], floor: [0.12, 0.257, 0.115] };
}

// ---- riders: a Rocketbox avatar seated (sit_idle), the trunk leaned to the bars, the hands closed on the grips and
// the feet on the floorboard (two-bone IK), baked into a static mesh, with an open-face jet helmet fitted to the head ----
const V3 = () => new THREE.Vector3();
function rotateWorld(bone, q) {
  const qw = new THREE.Quaternion(), qp = new THREE.Quaternion(); bone.getWorldQuaternion(qw); bone.parent.getWorldQuaternion(qp);
  bone.quaternion.copy(qp.invert().multiply(q.clone().multiply(qw))); bone.updateMatrixWorld(true);
}
const wp = (b) => b.getWorldPosition(V3());
const aim = (bone, from, to) => rotateWorld(bone, new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()));
// upper, lower, end: a limb's bones (their origins are the joints); the middle joint bends toward the pole
function twoBone(a, b, c, target, pole) {
  const A = wp(a), B = wp(b), C = wp(c), l1 = A.distanceTo(B), l2 = B.distanceTo(C);
  const d = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, A.distanceTo(target))), dir = target.clone().sub(A).normalize();
  const pl = pole.clone().sub(A); pl.sub(dir.clone().multiplyScalar(pl.dot(dir))).normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const E = A.clone().addScaledVector(dir, x).addScaledVector(pl, h);
  aim(a, B.clone().sub(A), E.clone().sub(A));
  const B2 = wp(b), C2 = wp(c); aim(b, C2.clone().sub(B2), A.clone().addScaledVector(dir, d).sub(B2));
}
async function bakeRider(id, sc, region) {
  const ch = await loadCharacter(id, {}, { extras: true });
  ch.play('sit_idle', 0); ch.mixer.update(0.6);
  const root = ch.root; root.updateMatrixWorld(true);
  const bones = new Map(); root.traverse((o) => { if (o.isBone) bones.set(o.name, o); });
  const bone = (n) => bones.get(n) || null;
  const pelvis = bone('Bip01_Pelvis'), head = bone('Bip01_Head'), neck = bone('Bip01_Neck'), spine = bone('Bip01_Spine1') || bone('Bip01_Spine');
  const P = wp(pelvis), lift = 0.09, qHead0 = head.getWorldQuaternion(new THREE.Quaternion());
  // the scooter's frame (x forward, y up, z right) to the character's (it faces +z, its left is +x), about the pelvis
  const toC = (x, y, z) => new THREE.Vector3(P.x - z, P.y + (y - sc.seat[1] - lift), P.z + (x - sc.seat[0]));
  const X = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
  // the trunk leans toward the bars; the neck turns the face back to the road ahead
  const lean = 0.3;
  if (spine) rotateWorld(spine, new THREE.Quaternion().setFromAxisAngle(X, lean));
  if (neck) rotateWorld(neck, new THREE.Quaternion().setFromAxisAngle(X, -lean * 0.85));
  // feet flat on the floorboard, knees forward
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const th = bone(`Bip01_${side}_Thigh`), ca = bone(`Bip01_${side}_Calf`), ft = bone(`Bip01_${side}_Foot`), toe = bone(`Bip01_${side}_Toe0`); if (!th || !ca || !ft) continue;
    const ank = toC(sc.floor[0], sc.floor[1] + 0.085, -s * sc.floor[2]);
    twoBone(th, ca, ft, ank, wp(th).add(new THREE.Vector3(s * 0.15, 0.4, 1)));
    if (toe) { const f = wp(toe).sub(wp(ft)), want = new THREE.Vector3(f.x, 0, f.z).normalize().multiplyScalar(Math.hypot(f.x, f.z)); want.y = -0.075; aim(ft, f, want); }
  }
  // hands: the wrist placed so the bar lies in the curled fingers; palm down, fingers forward and down over the bar,
  // knuckles along it; forearms angled down to the bars (the elbows bend outward and down)
  const fingers = ['1', '2', '3', '4'];
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const up = bone(`Bip01_${side}_UpperArm`), fore = bone(`Bip01_${side}_Forearm`), hand = bone(`Bip01_${side}_Hand`); if (!up || !fore || !hand) continue;
    const F = (n) => bone(`Bip01_${side}_Finger${n}`), G = toC(sc.grips[0], sc.grips[1], -s * sc.grips[2]);
    const Ldes = FWD.clone().multiplyScalar(0.8).addScaledVector(UP, -0.6).normalize(), Kdes = X.clone().multiplyScalar(-s);   // long axis; knuckle axis (index side inward)
    Kdes.sub(Ldes.clone().multiplyScalar(Kdes.dot(Ldes))).normalize();
    let wrist = G.clone().addScaledVector(Ldes, -0.075).addScaledVector(UP, 0.035);
    const rest = new Map(); for (const f of ['0', '01', '02', ...fingers.flatMap((n) => [n, n + '1', n + '2'])]) { const b = F(f); if (b) rest.set(b, b.quaternion.clone()); }
    for (let it = 0; it < 4; it++) {
      for (const [b, qq] of rest) b.quaternion.copy(qq);
      twoBone(up, fore, hand, wrist, wp(up).add(new THREE.Vector3(s * 0.6, -0.55, -0.35)));
      // orient the hand: long axis (wrist to middle knuckle), then roll so the knuckles lie along the bar
      if (F('2')) { aim(hand, wp(F('2')).sub(wp(hand)), Ldes); const k = F('1') && F('4') ? wp(F('1')).sub(wp(F('4'))) : null; if (k) { k.sub(Ldes.clone().multiplyScalar(k.dot(Ldes))).normalize(); const ang = Math.atan2(k.clone().cross(Kdes).dot(Ldes), k.dot(Kdes)); rotateWorld(hand, new THREE.Quaternion().setFromAxisAngle(Ldes, ang)); } }
      // curl the fingers round the bar (the sign that closes the hand: tips toward the thumb's base)
      const axis = Kdes.clone();
      for (const n of fingers) {
        const ch3 = [F(n), F(n + '1'), F(n + '2')]; if (ch3.some((b) => !b)) continue;
        const base = F('0') ? wp(F('0')) : wp(hand), test = ch3[0].quaternion.clone();
        rotateWorld(ch3[0], new THREE.Quaternion().setFromAxisAngle(axis, 0.4)); const dp = wp(ch3[2]).distanceTo(base); ch3[0].quaternion.copy(test); ch3[0].updateMatrixWorld(true);
        rotateWorld(ch3[0], new THREE.Quaternion().setFromAxisAngle(axis, -0.4)); const dm = wp(ch3[2]).distanceTo(base); ch3[0].quaternion.copy(test); ch3[0].updateMatrixWorld(true);
        const sg = dp < dm ? 1 : -1;
        [1.15, 1.3, 0.85].forEach((a, i) => rotateWorld(ch3[i], new THREE.Quaternion().setFromAxisAngle(axis, sg * a)));
      }
      // the thumb round under the bar
      if (F('0') && F('01')) {
        const t0 = F('0'), tq = t0.quaternion.clone(), tip = () => wp(F('02') || F('01'));
        rotateWorld(t0, new THREE.Quaternion().setFromAxisAngle(Ldes, 0.5)); const yp = tip().y; t0.quaternion.copy(tq); t0.updateMatrixWorld(true);
        rotateWorld(t0, new THREE.Quaternion().setFromAxisAngle(Ldes, -0.5)); const ym = tip().y; t0.quaternion.copy(tq); t0.updateMatrixWorld(true);
        rotateWorld(t0, new THREE.Quaternion().setFromAxisAngle(Ldes, (yp < ym ? 1 : -1) * 0.7));
      }
      // where the bar actually is in the hand: halfway between the knuckles and the middle joints' far ends
      const kn = V3(), tp = V3(); let nk = 0;
      for (const n of fingers) { if (!F(n) || !F(n + '2')) continue; kn.add(wp(F(n))); tp.add(wp(F(n + '2'))); nk++; }
      if (!nk) break;
      const grip = kn.add(tp).multiplyScalar(0.5 / nk);
      wrist.add(G.clone().sub(grip));
    }
  }
  root.updateMatrixWorld(true);
  // bake the skinned meshes (the pelvis at the origin, still in the character's frame)
  const meshes = []; root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const headBones = new Set(); head.traverse((o) => { if (o.isBone) headBones.add(o); });
  const qd = head.getWorldQuaternion(new THREE.Quaternion()).multiply(qHead0.clone().invert()), qdi = qd.clone().invert(), Hb = wp(head);
  const v = V3(), geos = [], hv = [];
  let tex = null, flipY = true;
  for (const m of meshes) {
    const src = m.geometry, n = src.attributes.position.count, pos = new Float32Array(n * 3), uv = src.attributes.uv.array.slice(), si = src.attributes.skinIndex, sw = src.attributes.skinWeight;
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld);
      // the head's own vertices (the head and the face's bones), in an upright head frame, for the helmet's fit
      let bw = 0, bi = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
      if (headBones.has(m.skeleton.bones[bi])) hv.push(v.clone().sub(Hb).applyQuaternion(qdi));
      pos[i * 3] = v.x - P.x; pos[i * 3 + 1] = v.y - P.y; pos[i * 3 + 2] = v.z - P.z;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(src.index.clone()); g.computeVertexNormals();
    geos.push(g); if (!tex && m.material.map) { tex = m.material.map; flipY = tex.flipY; }
  }
  const g = merge(geos), r = uvRect(region), uva = g.attributes.uv;
  for (let i = 0; i < uva.count; i++) uva.setXY(i, r[0] + uva.getX(i) * r[2], flipY ? r[1] + uva.getY(i) * r[3] : r[1] + (1 - uva.getY(i)) * r[3]);
  const lm = (n) => { const b = bone(n); return b ? wp(b).sub(Hb).applyQuaternion(qdi) : null; };
  const fit = { verts: hv, brow: lm('Bip01_MMiddleEyebrow'), jaw: lm('Bip01_LMasseter'), chin: lm('Bip01_MBottomLip') };
  const toWorld = new THREE.Matrix4().makeRotationFromQuaternion(qd).setPosition(Hb.x - P.x, Hb.y - P.y, Hb.z - P.z);
  const helmet = helmetGeo(fit, false).applyMatrix4(toWorld), helmetLod = helmetGeo(fit, true).applyMatrix4(toWorld);
  // seat it: pelvis over the seat, facing +x (the vehicles' forward)
  const place = new THREE.Matrix4().makeTranslation(sc.seat[0], sc.seat[1] + lift, sc.seat[2]).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  g.applyMatrix4(place); helmet.applyMatrix4(place); helmetLod.applyMatrix4(place);
  const lod = cluster(g, 0.07);
  // wait for the atlas image to arrive
  for (let k = 0; k < 200 && !(tex && tex.image && (tex.image.complete !== false) && tex.image.width); k++) await new Promise((res) => setTimeout(res, 25));
  return { geo: g, lod, helmet, helmetLod, image: tex && tex.image };
}

// An open-face jet helmet fitted to a head (fit.verts: the head's vertices in an upright frame at the head bone, x to its
// left, y up, z forward; brow, jaw, chin landmarks): an ellipsoid shell 3 cm over the cranium and the hair, open from the
// brow down at the front and coming down over the ears to the jaw and to the nape behind; a dark liner inside, a rubber
// edge band joining them, a short dark peak over the brow and a chin strap.
function helmetGeo(fit, lod) {
  const H = fit.verts, brow = fit.brow ? fit.brow.y : 0.1, jaw = fit.jaw ? fit.jaw.y : 0.02;
  let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity, mnz = Infinity, mxz = -Infinity;
  for (const p of H) { if (p.y > brow - 0.025) { mnx = Math.min(mnx, p.x); mxx = Math.max(mxx, p.x); mnz = Math.min(mnz, p.z); mxz = Math.max(mxz, p.z); } mxy = Math.max(mxy, p.y); mny = Math.min(mny, p.y); }
  const T = 0.026, cx = (mnx + mxx) / 2, cz = (mnz + mxz) / 2 - 0.006, cy = brow - 0.025;
  const rx = (mxx - mnx) / 2 + T, rz = (mxz - mnz) / 2 + T, ry = mxy - cy + T;
  const phiAt = (yy) => Math.acos(Math.max(-0.95, Math.min(0.95, (yy - cy) / ry)));
  const phF = phiAt(brow + 0.012), phS = Math.min(0.8 * Math.PI, phiAt(jaw - 0.005)), phB = Math.min(0.8 * Math.PI, phiAt(jaw - 0.02));
  const edge = (th) => { const a = Math.abs(th); return phF + (phS - phF) * sstep(0.62, 1.2, a) + (phB - phS) * sstep(1.7, 3.0, a); };
  const NU = lod ? 14 : 40, NV = lod ? 4 : 12;
  // an ellipsoid above its equator; below it the sides come straight down over the ears, closing in only a little
  const wide = (ph) => (ph <= Math.PI / 2 ? Math.sin(ph) : 1 - 0.22 * ((ph - Math.PI / 2) / (Math.PI / 2)) ** 2);
  const at = (th, ph, d) => [cx + (rx - d) * wide(ph) * Math.sin(th), cy + (ry - d) * Math.cos(ph), cz + (rz - d) * wide(ph) * Math.cos(th)];
  const shell = (d) => surf(NU, NV, (u, v) => { const th = -Math.PI + 2 * Math.PI * u; return at(th, v * edge(th), d); });
  const parts = [flatUV(shell(0), 'helmet')];
  if (!lod) parts.push(flatUV(shell(0.022), 'liner'));
  // the edge band (the shell's thickness, rolled)
  parts.push(flatUV(surf(NU, 2, (u, v) => { const th = -Math.PI + 2 * Math.PI * u, ph = edge(th) + 0.04 * Math.sin(Math.PI * v); return at(th, ph, 0.022 * v); }), 'rubber'));
  if (!lod) {
    // the peak: a short dark brim over the brow
    parts.push(flatUV(surf(16, 2, (u, v) => { const th = -0.75 + 1.5 * u, p = at(th, edge(th), 0), out = 0.045 * v * (1 - 0.6 * Math.abs(th) / 0.75); return [p[0] + Math.sin(th) * out, p[1] - 0.006 * v, p[2] + Math.cos(th) * out]; }), 'plastic'));
    // the chin strap: from in front of the ears down under the chin
    const chinY = fit.chin ? fit.chin.y - 0.05 : jaw - 0.07, chinZ = fit.chin ? fit.chin.z - 0.03 : cz + 0.05, e1 = at(1.25, edge(1.25), 0.012), e2 = at(-1.25, edge(-1.25), 0.012);
    parts.push(flatUV(tube([e1, [cx + 0.045, chinY + 0.02, chinZ - 0.01], [cx, chinY, chinZ], [cx - 0.045, chinY + 0.02, chinZ - 0.01], e2], 0.0055, 20, 4), 'rubber'));
  }
  return merge(parts);
}

// ---- the atlases ----
function swatchCanvas(g) {
  for (const n of SWN) { const i = SWN.indexOf(n), x = RG.sw[0] + 8 + (i % 16) * 32, y = RG.sw[1] + 8 + Math.floor(i / 16) * 32; g.fillStyle = SW[n][0]; g.fillRect(x, y, 16, 16); }
  // painted swatches: white with the paint alpha (they take the instance colour)
  for (const n of PAINTED) { const i = SWN.indexOf(n), x = RG.sw[0] + 8 + (i % 16) * 32, y = RG.sw[1] + 8 + Math.floor(i / 16) * 32;
    const id = g.getImageData(x - 4, y - 4, 24, 24); for (let k = 0; k < id.data.length; k += 4) { id.data[k] = id.data[k + 1] = id.data[k + 2] = 255; id.data[k + 3] = PAINT_A; } g.putImageData(id, x - 4, y - 4); }
  // rim: five spokes on a dark ground; plate: white with a blue band
  const [rx, ry, rw] = RG.rim; g.save(); g.fillStyle = '#121314'; g.fillRect(rx, ry, rw, rw); g.translate(rx + rw / 2, ry + rw / 2); g.fillStyle = '#b9bdc2'; g.beginPath(); g.arc(0, 0, rw * 0.33, 0, 7); g.fill(); g.fillStyle = '#1c1d1f';
  for (let k = 0; k < 5; k++) { g.rotate(Math.PI * 2 / 5); g.beginPath(); g.moveTo(rw * 0.07, -rw * 0.06); g.lineTo(rw * 0.29, -rw * 0.12); g.lineTo(rw * 0.29, rw * 0.12); g.lineTo(rw * 0.07, rw * 0.06); g.closePath(); g.fill(); }
  g.restore();
  const [px, py, pw, ph] = RG.plate; g.fillStyle = '#f4f2ea'; g.fillRect(px, py, pw, ph); g.fillStyle = '#1f4fa8'; g.fillRect(px, py, 12, ph); g.fillStyle = '#3a3c40'; g.fillRect(px + 20, py + 11, pw - 30, 10);
}
// the paint mask: magenta texels become paint. A canvas keeps no colour under alpha 0, so paint is coded in the alpha:
// PAINT_A times how bright the paint is there (shut lines are darker); alpha over a half is the texel's own colour
function maskPaint(g, r) {
  const d = g.getImageData(r[0], r[1], r[2], r[3]), a = d.data;
  for (let i = 0; i < a.length; i += 4) { const m = Math.min(a[i], a[i + 2]) - a[i + 1]; if (m > 60) { const k = Math.max(a[i], a[i + 2]) / 255; a[i] = a[i + 1] = a[i + 2] = 255; a[i + 3] = Math.max(8, Math.round(PAINT_A * k)); } }
  g.putImageData(d, r[0], r[1]);
}
// roughness (G), metalness (B), clearcoat (R) from the colour atlas, at half resolution
function ormCanvas(col) {
  const W = AW / 2, H = AH / 2, c = canvas(W, H), g = c.getContext('2d'); g.drawImage(col, 0, 0, W, H);
  const src = col.getContext('2d').getImageData(0, 0, AW, AH).data, d = g.getImageData(0, 0, W, H), o = d.data;
  const swAt = new Map(); for (const n of SWN) { const i = SWN.indexOf(n), x = RG.sw[0] + 8 + (i % 16) * 32, y = RG.sw[1] + 8 + Math.floor(i / 16) * 32; swAt.set(n, [x, y]); }
  const inR = (x, y, r) => x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x * 2, Y = y * 2, k = (Y * AW + X) * 4, r = src[k], gg = src[k + 1], b = src[k + 2], al = src[k + 3], lum = (r + gg + b) / 765;
    let cc = 0, ro = 0.7, me = 0;
    if (Y >= 512) { ro = 0.75; }
    else if (inR(X, Y, RG.rim)) { ro = 0.35; me = 0.75; }
    else if (inR(X, Y, RG.sw)) { for (const [n, [sx, sy]] of swAt) if (X >= sx - 6 && X < sx + 22 && Y >= sy - 6 && Y < sy + 22) { cc = SW[n][3]; ro = SW[n][1]; me = SW[n][2]; } }
    else if (al < 128) { cc = 1; ro = 0.32; me = 0.35; }
    else if (b > r + 4 && lum < 0.16) { cc = 1; ro = 0.05; me = 0.1; }
    else if (lum < 0.22) { ro = 0.8; }
    else { cc = 0.5; ro = 0.3; me = 0.1; }
    const q = (y * W + x) * 4; o[q] = cc * 255; o[q + 1] = ro * 255; o[q + 2] = me * 255; o[q + 3] = 255;
  }
  g.putImageData(d, 0, 0); return c;
}

// the island's scooter colours (pastels of the harbour front, a red, a cream, the sea's blues), picked by the paint
const SCOOTER_PAINTS = [0x8fb9c9, 0x9ccab3, 0xe6dcc0, 0xc4553f, 0xe1b64c, 0xefebe3, 0x8ea47d, 0x5f93bf, 0xd98c6c, 0x2f6f73];
const HELMETS = [0x17191b, 0xe9e7e1, 0x8c2f2a, 0x3a3f45, 0x2d5f8a, 0xd9a441, 0x17191b, 0x6c7074];
const mix = (n) => { let h = Math.imul(n ^ (n >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return (h ^ (h >>> 16)) >>> 0; };
// a scooter's colour from its paint, or (parked ones) from where it stands, so a row of them is not all one colour
const paintOf = (kind, paint, x, z) => (kind !== 4 ? paint : SCOOTER_PAINTS[mix(x === undefined ? paint | 0 : (Math.round(x * 7) * 73856093) ^ (Math.round(z * 7) * 19349663)) % SCOOTER_PAINTS.length]);
export const FAR_SHADOWS = true;   // far parked vehicles cast the sun's shadow with their low-detail meshes (cheap)

export async function createFleet(scene, opts = {}) {
  const dims = kindDims(), riderIds = opts.riders || ['m01', 'f17', 'm20'];
  // ---- parts of every kind ----
  const TM = {}, tk = (k, t0) => { TM[k] = Math.round(performance.now() - t0); return performance.now(); }; let t0 = performance.now();
  const hatch = harvestCar(supermini(), 'hatch', RG.hatch); t0 = tk('hatch', t0); const suv = harvestCar(jimny(), 'boxy', RG.suv); t0 = tk('suv', t0); const van = vanParts(dims[2]); t0 = tk('van', t0); const ape = apeParts(dims[3]); t0 = tk('ape', t0);
  const sco = scooterParts(dims[4]), scoLod = scooterParts(dims[4], true); sco.lod = scoLod.body; sco.wheelLod = scoLod.wheelGeo; t0 = tk('scooter', t0);
  const KINDS = [hatch, suv, van, ape, sco];
  // ---- the colour atlas ----
  const atlas = canvas(AW, AH), g = atlas.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, AW, AH);
  g.drawImage(hatch.tex, ...RG.hatch); g.drawImage(suv.tex, ...RG.suv); maskPaint(g, RG.hatch); maskPaint(g, RG.suv);
  g.clearRect(...RG.van); g.drawImage(van.tex, RG.van[0], RG.van[1]); g.clearRect(...RG.ape); g.drawImage(ape.tex, RG.ape[0], RG.ape[1]);
  swatchCanvas(g);
  const riders = [];
  t0 = tk('atlas', t0);
  const map = new THREE.CanvasTexture(atlas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const orm = new THREE.CanvasTexture(ormCanvas(atlas)); orm.anisotropy = 4; t0 = tk('orm', t0);
  const mat = new THREE.MeshPhysicalMaterial({ map, roughnessMap: orm, metalnessMap: orm, clearcoatMap: orm, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  if ( vMapUv.y < 0.5 ) { if ( sampledDiffuseColor.a < 0.45 ) discard; diffuseColor.rgb *= sampledDiffuseColor.rgb; }
  else diffuseColor.rgb *= mix( vColor.rgb * clamp( sampledDiffuseColor.a / 0.4, 0.0, 1.0 ), sampledDiffuseColor.rgb, smoothstep( 0.42, 0.6, sampledDiffuseColor.a ) );
#endif`)
      .replace('#include <color_fragment>', '');
  };
  applyLampLight(mat);
  // ---- geometries ----
  const at3 = (geo, [x, y, z]) => geo.clone().applyMatrix4(M4(x, y, z));
  const wheelGeos = KINDS.map((k) => k.wheelGeo || wheelGeo(k.wheelR, k.wheelW, 18));
  const wheelLods = KINDS.map((k) => k.wheelLod || wheelGeo(k.wheelR, k.wheelW, 10));
  const nearGeos = KINDS.map((k, i) => merge([k.body.clone(), ...k.wheels.map((w) => at3(wheelGeos[i], w))]));
  const farGeos = KINDS.map((k, i) => merge([k.lod.clone(), ...k.wheels.map((w) => at3(wheelLods[i], w))]));
  TM.tris = { near: nearGeos.map(tris), far: farGeos.map(tris) };
  const sum = (list, f) => list.reduce((q, x) => q + f(x), 0), nv = (x) => x.attributes.position.count, ni = (x) => x.index.count;
  // moving: bodies, wheels and the far meshes, room for the riders (each: full, far, helmet, far helmet)
  const RV = 11000, RI = 52000, bodyGeos = KINDS.map((k) => k.body), movAll = [...bodyGeos, ...wheelGeos, ...farGeos];
  const CAP = opts.capacity || 700;
  const A = new THREE.BatchedMesh(CAP, sum(movAll, nv) + RV * riderIds.length, sum(movAll, ni) + RI * riderIds.length, mat); A.castShadow = true; A.receiveShadow = true; A.sortObjects = false; A.frustumCulled = false;
  const G = { body: bodyGeos.map((x) => A.addGeometry(x)), wheel: wheelGeos.map((x) => A.addGeometry(x)), far: farGeos.map((x) => A.addGeometry(x)), rider: [], riderLod: [], helmet: [], helmetLod: [] };
  // parked: static batches, near (full meshes, shadow casting) and far (low detail)
  const PCAP = opts.parkedCapacity || 640;
  const PN = new THREE.BatchedMesh(PCAP, sum(nearGeos, nv), sum(nearGeos, ni), mat); PN.castShadow = true; PN.receiveShadow = true;
  const PF = new THREE.BatchedMesh(PCAP, sum(farGeos, nv), sum(farGeos, ni), mat); PF.castShadow = FAR_SHADOWS; PF.receiveShadow = true;
  const GN = nearGeos.map((x) => PN.addGeometry(x)), GF = farGeos.map((x) => PF.addGeometry(x));
  for (const b of [PN, PF]) { b.sortObjects = false; b.frustumCulled = false; }
  if (opts.riders !== false) {
    Promise.all(riderIds.slice(0, 4).map((id, i) => bakeRider(id, sco, [RG.rider[0] + i * 512, RG.rider[1], 512, 512]).catch((e) => { console.warn('fleet: rider not baked', id, e); return null; })))
      .then((list) => {
        list.forEach((r, i) => {
          if (!r) return;
          const parts = [r.geo, r.lod, r.helmet, r.helmetLod];
          if (sum(parts, nv) > RV || sum(parts, ni) > RI) { console.warn('fleet: rider too large', riderIds[i], sum(parts, nv), sum(parts, ni)); return; }
          g.clearRect(RG.rider[0] + i * 512, RG.rider[1], 512, 512); if (r.image) g.drawImage(r.image, RG.rider[0] + i * 512, RG.rider[1], 512, 512);
          G.rider.push(A.addGeometry(r.geo)); G.riderLod.push(A.addGeometry(r.lod)); G.helmet.push(A.addGeometry(r.helmet)); G.helmetLod.push(A.addGeometry(r.helmetLod)); riders.push(r);
          TM.rider = TM.rider || []; TM.rider.push([riderIds[i], tris(r.geo), tris(r.lod), tris(r.helmet), tris(r.helmetLod)]);
        });
        map.needsUpdate = true; TM.ridersAt = Math.round(performance.now());
      });
  }
  // lamps: head and tail of every kind, emissive by instance colour
  const lampGeos = []; for (const k of KINDS) { lampGeos.push(clean(k.head)); lampGeos.push(clean(k.tail)); }
  for (const lg of lampGeos) flatUV(lg, 'lensW');
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const B = new THREE.BatchedMesh(260, sum(lampGeos, nv), sum(lampGeos, ni), lampMat); B.sortObjects = false; B.frustumCulled = false;
  const LG = lampGeos.map((lg) => B.addGeometry(lg));
  // instance pools: created now (every instance gets a colour, so the shader is built with instance colours from the start)
  const white = new THREE.Color(1, 1, 1), M = new THREE.Matrix4(), W = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YZX'), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), C = new THREE.Color();
  for (let i = 0; i < CAP; i++) { const id = A.addInstance(G.wheel[0]); A.setColorAt(id, white); A.setVisibleAt(id, false); }
  for (let i = 0; i < 260; i++) { const id = B.addInstance(LG[0]); B.setColorAt(id, white); B.setVisibleAt(id, false); }
  const free = [[], []];
  for (const [bi, b, gl] of [[0, PN, GN], [1, PF, GF]]) for (let i = 0; i < PCAP; i++) { const id = b.addInstance(gl[0]); b.setColorAt(id, white); b.setVisibleAt(id, false); if (i) free[bi].push(id); }
  // one instance of each batch stays visible far below the island, so the shaders are compiled at start
  for (const b of [A, B, PN, PF]) { b.setVisibleAt(0, true); b.setMatrixAt(0, M.makeTranslation(0, -500, 0)); }
  // headlamp pools on the road at night (the player cars light theirs with a spot lamp; the traffic may add no lights):
  // an additive quad ahead of each moving vehicle, one more batch, drawn in the main pass only (layer 2)
  const poolTex = (() => { const c = canvas(64, 128), q = c.getContext('2d'), d = q.createImageData(64, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = (x + 0.5) / 64 - 0.5, v = (y + 0.5) / 128, w = Math.max(0, 1 - (Math.abs(u) / (0.18 + 0.32 * v)) ** 2) * Math.sin(Math.PI * Math.min(1, v * 1.15)) ** 1.5 * (1 - v * 0.55), k = (y * 64 + x) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = 255 * w; d.data[k + 3] = 255; }
    q.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const poolGeos = KINDS.map((k) => { k.body.computeBoundingBox(); const front = k.body.boundingBox.max.x, w = k.wheelW < 0.15 ? 2.2 : 3.4, pg = new THREE.PlaneGeometry(w, 9); pg.rotateX(-Math.PI / 2); pg.rotateY(-Math.PI / 2); pg.translate(front + 4.6, 0.07, 0); return clean(pg); });
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffe2b0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const Cb = new THREE.BatchedMesh(100, sum(poolGeos, nv), sum(poolGeos, ni), poolMat); Cb.sortObjects = false; Cb.frustumCulled = false; Cb.layers.set(2);
  const PG = poolGeos.map((pg) => Cb.addGeometry(pg));
  for (let i = 0; i < 100; i++) { const id = Cb.addInstance(PG[0]); Cb.setColorAt(id, white); Cb.setVisibleAt(id, false); }
  Cb.setVisibleAt(0, true); Cb.setMatrixAt(0, M.makeTranslation(0, -500, 0));
  // layer 1: drawn in the main pass and the sun's shadow, not in the sea's reflection (as the crowd and the plants)
  for (const m of [A, B, PN, PF]) m.layers.set(1);
  scene.add(A, B, Cb, PN, PF); tk('batches', t0);

  let na = 1, nb = 1, nc = 1, pa = 1, pb = 1, pc = 1, night = 0;   // instance 0 of each pool is the start-up one
  const lampOn = () => night > 0.3;
  function put(geom, m, col) { if (na >= CAP) return; A.setGeometryIdAt(na, geom); A.setMatrixAt(na, m); if (col) A.setColorAt(na, col); A.setVisibleAt(na, true); na++; }
  function lamp(geom, m, r, gg, b) { if (nb >= 260) return; B.setGeometryIdAt(nb, geom); B.setMatrixAt(nb, m); C.setRGB(r, gg, b); B.setColorAt(nb, C); B.setVisibleAt(nb, true); nb++; }
  const base = (x, y, z, yaw, pitch) => { E.set(0, yaw, pitch); Q.setFromEuler(E); V.set(x, y, z); return M.compose(V, Q, S1); };
  // parked: one instance per vehicle in range, in the near or the far batch
  const slots = new Map(); let stamp = 0, nNear = 0, nFar = 0;
  function release(s) { const b = s.far ? PF : PN; b.setVisibleAt(s.id, false); free[s.far ? 1 : 0].push(s.id); if (s.far) nFar--; else nNear--; }
  function acquire(rec, far) {
    const fl = free[far ? 1 : 0]; if (!fl.length) return null;
    const id = fl.pop(), b = far ? PF : PN; base(rec.x, rec.y, rec.z, rec.yaw, rec.pitch);
    b.setGeometryIdAt(id, (far ? GF : GN)[rec.kind]); b.setMatrixAt(id, M); b.setColorAt(id, C.setHex(paintOf(rec.kind, rec.paint, rec.x, rec.z))); b.setVisibleAt(id, true);
    if (far) nFar++; else nNear++;
    return { id, far, stamp };
  }
  return {
    kinds: KINDS.length, timings: TM,
    begin() { na = 1; nb = 1; nc = 1; },
    // a moving vehicle: spin (m travelled, for the wheels), brake lamps, helmet and rider for scooters; far: low detail
    moving(kind, x, y, z, yaw, pitch, paint, spin, brake, helm, rider, back, far = false) {
      const k = KINDS[kind]; base(x, y, z, yaw, pitch);
      if (far) put(G.far[kind], M, C.setHex(paintOf(kind, paint)));
      else {
        put(G.body[kind], M, C.setHex(paintOf(kind, paint)));
        const ang = -spin / k.wheelR;
        for (const [wx, wy, wz] of k.wheels) { W.makeRotationZ(ang).setPosition(wx, wy, wz); W.premultiply(M); put(G.wheel[kind], W, null); }
      }
      if (kind === 4 && riders.length) {
        const ri = rider % riders.length; put((far ? G.riderLod : G.rider)[ri], M, null);
        if (helm) put((far ? G.helmetLod : G.helmet)[ri], M, C.setHex(HELMETS[(rider + (paint & 7)) % HELMETS.length]));
      }
      const on = lampOn(), hk = on ? 9.0 : 0.55, tk2 = brake ? 3.2 : on ? 1.1 : 0.32;
      lamp(LG[kind * 2], M, hk, hk * 0.94, hk * (on ? 0.8 : 0.9)); lamp(LG[kind * 2 + 1], M, tk2, tk2 * 0.05, tk2 * 0.04);
      if (on && nc < 100) { const k2 = kind === 4 || kind === 3 ? 0.7 : 1.25; Cb.setGeometryIdAt(nc, PG[kind]); Cb.setMatrixAt(nc, M); C.setRGB(k2, k2, k2); Cb.setColorAt(nc, C); Cb.setVisibleAt(nc, true); nc++; }
    },
    // a standing vehicle drawn this frame only (review shots)
    still(kind, x, y, z, yaw, pitch, paint) { const k = KINDS[kind]; base(x, y, z, yaw, pitch); put(G.body[kind], M, C.setHex(paintOf(kind, paint))); for (const [wx, wy, wz] of k.wheels) { W.makeTranslation(wx, wy, wz).premultiply(M); put(G.wheel[kind], W, null); } },
    end(n) {
      night = n;
      for (let i = na; i < pa; i++) A.setVisibleAt(i, false);
      for (let i = nb; i < pb; i++) B.setVisibleAt(i, false);
      for (let i = nc; i < pc; i++) Cb.setVisibleAt(i, false);
      pa = na; pb = nb; pc = nc;
    },
    // the parked vehicles in range: between parkedBegin and parkedEnd, call parked(rec, far) for each; the others go
    parkedBegin() { stamp++; },
    parked(rec, far) {
      let s = slots.get(rec);
      if (s && s.far !== far) { release(s); slots.delete(rec); s = null; }
      if (!s) { s = acquire(rec, far); if (!s) return; slots.set(rec, s); }
      s.stamp = stamp;
    },
    parkedEnd() { for (const [rec, s] of slots) if (s.stamp !== stamp) { release(s); slots.delete(rec); } },
    isFar: (rec) => { const s = slots.get(rec); return s ? s.far : null; },
    setNight(n) { night = n; },
    stats: () => ({ instances: na - 1, lamps: nb - 1, parkedNear: nNear, parkedFar: nFar }),
    meshes: [A, B, Cb, PN, PF],
  };
}

// ---- the rideable scooter (js/render/rides.js) is this model: its parts at full detail, the jet helmet fitted to a
// head, the parked colour by place, and a material like the fleet's over a small atlas: the corner of the fleet's atlas
// that the scooter and the helmet use (rim, plate and swatches: canvas pixels 1536-2048 x 256-512), so their texture
// coordinates are remapped into it ----
const KIT = [1536, 256, 512, 256];
export function scooterKit() {
  const parts = scooterParts(kindDims()[4]);
  const c = canvas(KIT[2], KIT[3]), g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, KIT[2], KIT[3]);
  g.save(); g.translate(-KIT[0], -KIT[1]); swatchCanvas(g); g.restore();
  // (the painted swatches' alpha is written with image data, which the translation does not move: again, here)
  for (const n of PAINTED) { const i = SWN.indexOf(n), x = RG.sw[0] + 8 + (i % 16) * 32 - KIT[0], y = RG.sw[1] + 8 + Math.floor(i / 16) * 32 - KIT[1];
    const id = g.getImageData(x - 4, y - 4, 24, 24); for (let k = 0; k < id.data.length; k += 4) { id.data[k] = id.data[k + 1] = id.data[k + 2] = 255; id.data[k + 3] = PAINT_A; } g.putImageData(id, x - 4, y - 4); }
  // roughness (G), metalness (B), clearcoat (R) per swatch, as the fleet's second atlas; the rim is metal
  const o = canvas(KIT[2], KIT[3]), og = o.getContext('2d'); og.fillStyle = 'rgb(0,178,0)'; og.fillRect(0, 0, KIT[2], KIT[3]);
  for (const n of SWN) { const i = SWN.indexOf(n), x = RG.sw[0] + 8 + (i % 16) * 32 - KIT[0], y = RG.sw[1] + 8 + Math.floor(i / 16) * 32 - KIT[1]; og.fillStyle = `rgb(${Math.round(SW[n][3] * 255)},${Math.round(SW[n][1] * 255)},${Math.round(SW[n][2] * 255)})`; og.fillRect(x - 6, y - 6, 28, 28); }
  og.fillStyle = 'rgb(0,89,191)'; og.fillRect(RG.rim[0] - KIT[0], RG.rim[1] - KIT[1], RG.rim[2], RG.rim[3]);
  const remap = (geo) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - 0.75) * 4, (uv.getY(i) - 0.5) * 4); uv.needsUpdate = true; return geo; };
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const orm = new THREE.CanvasTexture(o); orm.anisotropy = 4;
  // (a standard material, not the fleet's physical one with clearcoat: a few rides close to the camera, so cheaper pixels)
  const mat = new THREE.MeshStandardMaterial({ map, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  diffuseColor.rgb *= mix( vColor.rgb * clamp( sampledDiffuseColor.a / 0.4, 0.0, 1.0 ), sampledDiffuseColor.rgb, smoothstep( 0.42, 0.6, sampledDiffuseColor.a ) );
#endif`)
      .replace('#include <color_fragment>', '');
  };
  mat.customProgramCacheKey = () => 'ride-scooter';
  applyLampLight(mat);
  const lamp = (geo) => flatUV(clean(geo.clone()), 'lensW');
  return { body: remap(parts.body), wheel: remap(parts.wheelGeo), head: remap(lamp(parts.head)), tail: remap(flatUV(clean(parts.tail.clone()), 'lensR')), wheels: parts.wheels, wheelR: parts.wheelR,
    seat: parts.seat, grips: parts.grips, floor: parts.floor, material: mat, helmet: (fit) => remap(helmetGeo(fit, false)),
    paintAt: (x, z) => paintOf(4, 0, x, z), paints: SCOOTER_PAINTS, helmets: HELMETS };
}
