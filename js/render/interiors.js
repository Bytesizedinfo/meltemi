// The rooms behind the story places' doors on screen (placement: js/sim/world/places.js rooms; the system:
// js/game/systems/interiors.js). A room is one mesh, one draw call: floor, walls with their window and door openings,
// ceiling and the kit's furniture (shelves of files, desk, chairs, lamps, cabinets, crates, chilled tubs, pallets, a
// clock, tube lights), merged and lit by baked light only: an ambient term with the corners darker, the room's own
// lamps (their shades and tubes glow) and, by day, the window. No lights are added; the shader mixes the three terms by
// uniforms the system sets from the time of day. Layer 2 (not reflected), no shadows.
//   const R = createRoomMeshes(rooms)   -> { meshes: { id: Mesh }, material, set(id, day 0..1, lampsOn 0..1), lampColour(id) }
//   ROOM_DIM.value 0..1   the rooms' light under smoke (1: clear; systems/setpieces.js lowers it while Cella 3 burns, m11)
//   softDot()             a soft round 32 x 32 texture (white, alpha from the middle out): spray, flames, smoke
//   const F = fireQuads(tex)   -> { flames, smoke (InstancedMesh: two draws, layer 2, additive flames, dark smoke),
//       update(R, heater { x, z } room-local, k 0..1 grown, t s, camera) }: billboards round the heater and under the ceiling
import * as THREE from 'three';

const col = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
// a room's palettes: floor, walls, lower walls, ceiling, skirting, the light of its lamps (linear, multiplied)
const LOOK = {
  archive: { floor: ['#9a5a3c', '#8c5034'], wall: '#d9cdb4', dado: '#c9bb9e', ceil: '#e6dcc8', skirt: '#6b4a32', beams: '#5a3e2a', lamp: [1.25, 0.95, 0.6], amb: [0.95, 0.92, 0.86], win: [0.9, 0.96, 1.05] },
  townhall_back: { floor: ['#8e9488', '#858b80'], wall: '#d8dccf', dado: '#9fae9a', ceil: '#eef0ea', skirt: '#4f5a50', lamp: [1.05, 1.05, 1.0], amb: [0.92, 0.94, 0.92], win: [0.9, 0.96, 1.05] },
  teresa_kitchen: { floor: ['#b0653f', '#9c5634'], wall: '#efe3c8', dado: '#cfdcd0', ceil: '#f2ead8', skirt: '#7a5a3a', lamp: [1.2, 0.98, 0.7], amb: [0.96, 0.92, 0.85], win: [0.95, 0.97, 1.03] },
  cella3: { floor: ['#7d8183', '#767a7c'], wall: '#e4e8ea', dado: '#cfd6da', ceil: '#dfe4e6', skirt: '#9aa2a6', lamp: [0.82, 0.95, 1.12], amb: [0.78, 0.86, 0.95], win: [0, 0, 0] },
};

// ---- geometry with baked light: position, colour (albedo) and aLight (ambient, lamps, window) per vertex ----
class RB {
  constructor(R) { this.R = R; this.P = []; this.K = []; this.L = []; this.I = []; this.c = Math.cos(R.yaw); this.s = Math.sin(R.yaw); this.lamps = []; this.win = []; this.f = null; }
  // a sub-frame inside the room (local x, y, z and a turn about y), for the kit's pieces
  at(x, y, z, yaw) { this.f = { x, y, z, c: Math.cos(yaw), s: Math.sin(yaw) }; return this; }
  done() { this.f = null; }
  loc(p) { const f = this.f; return f ? [f.x + p[0] * f.c + p[2] * f.s, f.y + p[1], f.z - p[0] * f.s + p[2] * f.c] : p; }
  locN(n) { const f = this.f; return f ? [n[0] * f.c + n[2] * f.s, n[1], -n[0] * f.s + n[2] * f.c] : n; }
  light(p, n, glow) {
    if (glow) return [0.05, glow, 0];
    const R = this.R, hw = R.w / 2, hd = R.d / 2, wd = Math.min(hw - Math.abs(p[0]), hd - Math.abs(p[2]), p[1] + 0.2, R.h - p[1] + 0.2);
    const ao = 0.62 + 0.38 * Math.min(1, Math.max(0, wd / 0.7)), amb = ao * (0.78 + 0.22 * p[1] / R.h) * (n[1] < -0.5 ? 0.85 : n[1] > 0.5 ? 1.0 : 0.92);
    let lamp = 0; for (const q of this.lamps) { const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], d = Math.hypot(dx, dy, dz) || 1, nl = (n[0] * dx + n[1] * dy + n[2] * dz) / d; lamp += q[3] * (0.3 + 0.7 * Math.max(0, nl)) / (1 + (d * d) / (q[4] * q[4])); }
    let win = 0; for (const q of this.win) { const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], d = Math.hypot(dx, dy, dz) || 1, nl = (n[0] * dx + n[1] * dy + n[2] * dz) / d; win += (0.25 + 0.75 * Math.max(0, nl)) / (1 + (d * d) / 6); }
    return [amb, lamp, win];
  }
  v(p, n, cl, glow) { const q = this.loc(p), m = this.locN(n), L = this.light(q, m, glow), R = this.R;
    this.P.push(R.x + q[0] * this.c + q[2] * this.s, R.y + q[1], R.z - q[0] * this.s + q[2] * this.c); this.K.push(cl[0], cl[1], cl[2]); this.L.push(L[0], L[1], L[2]); return this.P.length / 3 - 1; }
  quad(a, b, c, d, cl, n, glow = 0) { const o = [a, b, c, d].map((p, i) => this.v(p, n, Array.isArray(cl[0]) ? cl[i] : cl, glow)); this.I.push(o[0], o[1], o[2], o[0], o[2], o[3]); }
  // a box from its centre and half sizes (in the current frame); faces as js/render/dressing.js: 1 +z, 2 -z, 4 +x, 8 -x, 16 +y, 32 -y
  box(cx, cy, cz, hx, hy, hz, cl, faces = 63, glow = 0) {
    const p = (a, b, d) => [cx + a * hx, cy + b * hy, cz + d * hz];
    if (faces & 1) this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), cl, [0, 0, 1], glow);
    if (faces & 2) this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), cl, [0, 0, -1], glow);
    if (faces & 4) this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), cl, [1, 0, 0], glow);
    if (faces & 8) this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), cl, [-1, 0, 0], glow);
    if (faces & 16) this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), cl, [0, 1, 0], glow);
    if (faces & 32) this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), cl, [0, -1, 0], glow);
  }
  cyl(cx, y0, cz, r0, r1, h, cl, seg = 10, glow = 0) { for (let i = 0; i < seg; i++) { const a0 = i / seg * 6.2832, a1 = (i + 1) / seg * 6.2832, n = [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)];
    this.quad([cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0], [cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0], [cx + Math.cos(a0) * r1, y0 + h, cz + Math.sin(a0) * r1], [cx + Math.cos(a1) * r1, y0 + h, cz + Math.sin(a1) * r1], cl, n, glow); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.K, 3)); g.setAttribute('aLight', new THREE.Float32BufferAttribute(this.L, 3));
    g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere(); return g; }
}

// a wall from local (x0, z0) to (x1, z1), wound to face inward (along x up), with openings [{ t (metres from (x0, z0)), w, y0, y1 }]
function wall(m, x0, z0, x1, z1, h, n, openings, P) {
  const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, pt = (t, y) => [x0 + ux * t, y, z0 + uz * t];
  const ops = openings.map((o) => ({ a: o.t - o.w / 2, b: o.t + o.w / 2, y0: o.y0, y1: o.y1 })).sort((p, q) => p.a - q.a);
  let t = 0; const strips = [];
  for (const o of ops) { if (o.a > t) strips.push([t, o.a, null]); strips.push([o.a, o.b, o]); t = o.b; } if (t < L) strips.push([t, L, null]);
  const band = (ta, tb, ya, yb) => { if (yb - ya < 1e-3 || tb - ta < 1e-3) return;
    // skirting, lower wall, upper wall
    const segs = [[ya, Math.min(yb, 0.12), P.skirt], [Math.max(ya, 0.12), Math.min(yb, P.dadoH), P.dado], [Math.max(ya, 0.12, P.dadoH), yb, P.wall]];
    for (const [y0, y1, c] of segs) if (y1 > y0 + 1e-3) for (let s = ta; s < tb - 1e-3; s += 1.0) { const s1 = Math.min(tb, s + 1.0); for (let y = y0; y < y1 - 1e-3; y += 0.9) { const yy = Math.min(y1, y + 0.9); m.quad(pt(s, y), pt(s1, y), pt(s1, yy), pt(s, yy), mul(c, 0.97 + 0.05 * hash(s, y)), n); } } };
  for (const [ta, tb, o] of strips) { if (!o) band(ta, tb, 0, h); else { band(ta, tb, 0, o.y0); band(ta, tb, o.y1, h); } }
  return { pt, ux, uz, L };
}

function buildRoom(R) {
  const P0 = LOOK[R.id] || LOOK.archive, m = new RB(R), hw = R.w / 2, hd = R.d / 2, h = R.h;
  const P = { wall: col(P0.wall), dado: col(P0.dado), skirt: col(P0.skirt), dadoH: R.id === 'townhall_back' ? 1.1 : R.id === 'cella3' ? 0.9 : R.id === 'teresa_kitchen' ? 1.0 : 0.0 };
  // the lamps first (their light is baked into everything after): pendant and desk lamps, tubes
  for (const k of R.kit) if (k.k === 'lamp' || k.k === 'tube') m.lamps.push([k.x, k.k === 'tube' ? k.y - 0.1 : k.var === 'desk' ? k.y + 0.35 : k.y - 0.1, k.z, k.k === 'tube' ? 0.9 : k.var === 'desk' ? 0.55 : 0.9, k.k === 'tube' ? 2.6 : k.var === 'desk' ? 1.0 : 2.3]);
  // walls run so that (along) x (up) is the inward normal; an opening's `at` is its local x (n, s walls) or z (e, w walls)
  const sideOf = (w) => ({ n: [[hw, hd, -hw, hd], [0, 0, -1]], s: [[-hw, -hd, hw, -hd], [0, 0, 1]], e: [[hw, -hd, hw, hd], [-1, 0, 0]], w: [[-hw, hd, -hw, -hd], [1, 0, 0]] }[w]);
  const tOf = (o) => ({ n: hw - o.at, s: hw + o.at, e: hd + o.at, w: hd - o.at }[o.wall]);
  for (const o of R.win) o.t = tOf(o);
  for (const o of R.win) { const [[x0, z0, x1, z1], n] = sideOf(o.wall), L = Math.hypot(x1 - x0, z1 - z0), t = o.t; m.win.push([x0 + (x1 - x0) * t / L + n[0] * 0.3, (o.y0 + o.y1) / 2, z0 + (z1 - z0) * t / L + n[2] * 0.3]); }
  // floor (tiles in the archive, terrazzo in the office, concrete in the cell) and ceiling
  const F = P0.floor.map(col), tiles = R.id === 'archive' || R.id === 'teresa_kitchen', T = tiles ? 0.4 : 1.0;
  for (let x = -hw; x < hw - 1e-3; x += T) for (let z = -hd; z < hd - 1e-3; z += T) { const x1 = Math.min(hw, x + T), z1 = Math.min(hd, z + T), k = tiles ? ((Math.round(x / T) + Math.round(z / T)) & 1) : 0;
    m.quad([x, 0, z1], [x1, 0, z1], [x1, 0, z], [x, 0, z], mul(F[k], 0.92 + 0.12 * hash(x, z)), [0, 1, 0]); }
  m.quad([-hw, h, -hd], [hw, h, -hd], [hw, h, hd], [-hw, h, hd], col(P0.ceil), [0, -1, 0]);
  if (P0.beams) for (let x = -hw + 0.6; x < hw; x += 0.9) m.box(x, h - 0.09, 0, 0.07, 0.09, hd, col(P0.beams), 4 | 8 | 32);
  // walls with the windows cut out (doors are closed leaves drawn on the wall)
  for (const side of ['n', 's', 'e', 'w']) { const [[x0, z0, x1, z1], n] = sideOf(side); wall(m, x0, z0, x1, z1, h, n, R.win.filter((o) => o.wall === side), P); }
  // windows: a frame round the opening, a sill, a mullion, the shutters folded back inside
  for (const o of R.win) { const [[x0, z0, x1, z1], n] = sideOf(o.wall), L = Math.hypot(x1 - x0, z1 - z0), t = o.t, cx = x0 + (x1 - x0) * t / L, cz = z0 + (z1 - z0) * t / L, yaw = Math.atan2(n[0], n[2]);
    m.at(cx, 0, cz, yaw); const FR = col('#e9e3d6'), w2 = o.w / 2;
    for (const sx of [-1, 1]) m.box(sx * (w2 + 0.05), (o.y0 + o.y1) / 2, 0.03, 0.05, (o.y1 - o.y0) / 2 + 0.05, 0.05, FR, 1 | 4 | 8);
    m.box(0, o.y1 + 0.05, 0.03, w2 + 0.1, 0.05, 0.05, FR, 1 | 32); m.box(0, o.y0 - 0.03, 0.09, w2 + 0.12, 0.03, 0.11, col('#cfc3a8'), 1 | 16 | 4 | 8);
    for (let k = 0; k < 2; k++) m.box(0, o.y0 + (o.y1 - o.y0) * (k ? 0.62 : 0.0) + 0.02, -0.15, w2, 0.02, 0.02, FR, 1 | 16);   // the casement's bars, out at the facade
    m.box(0, (o.y0 + o.y1) / 2, -0.15, 0.025, (o.y1 - o.y0) / 2, 0.02, FR, 1 | 4 | 8);
    for (const sx of [-1, 1]) m.box(sx * (w2 + 0.42), (o.y0 + o.y1) / 2, 0.06, 0.3, (o.y1 - o.y0) / 2 - 0.05, 0.02, col('#7a5a3c'), 1 | 4 | 8);
    m.done(); }
  // doors: the leaf, its frame, a handle (and a hatch for the ice)
  for (const d of R.doors) { const side = Math.abs(Math.abs(d.z) - hd) < 0.01 ? (d.z > 0 ? 'n' : 's') : (d.x > 0 ? 'e' : 'w'), n = sideOf(side)[1], yaw = Math.atan2(n[0], n[2]);
    m.at(d.x, 0, d.z, yaw); const w2 = d.w / 2;
    if (d.hatch) { m.box(0, 1.5, 0.03, 0.55, 0.55, 0.03, col('#a9adb0')); m.box(0, 1.5, 0.065, 0.45, 0.45, 0.005, col('#8e9396'), 1); m.box(0.4, 1.5, 0.08, 0.03, 0.12, 0.03, col('#2a2d30')); m.box(0, 1.5 - 0.6, 0.15, 0.6, 0.03, 0.15, col('#a9adb0'), 1 | 16); }
    else { const leaf = R.id === 'cella3' ? col('#eef0ee') : R.id === 'archive' || R.id === 'teresa_kitchen' ? col('#6b4a2e') : col('#c9c2b0'), fr = R.id === 'cella3' ? col('#a9adb0') : col('#5a3d28');
      for (const sx of [-1, 1]) m.box(sx * (w2 + 0.05), 1.07, 0.035, 0.05, 1.07, 0.035, fr, 1 | 4 | 8); m.box(0, 2.17, 0.035, w2 + 0.1, 0.05, 0.035, fr, 1 | 32 | 4 | 8);
      m.box(0, 1.06, 0.02, w2, 1.06, 0.02, leaf, 1); m.box(-w2 + 0.12, 1.0, 0.06, 0.06, 0.015, 0.03, col('#b08d3c'));
      if (R.id !== 'cella3') for (const py of [0.55, 1.5]) m.box(0, py, 0.045, w2 - 0.12, 0.32, 0.006, mul(leaf, 1.12), 1);
      else { m.box(0, 2.3, 0.08, w2 + 0.3, 0.05, 0.08, col('#a9adb0')); m.box(w2 - 0.12, 1.05, 0.08, 0.025, 0.25, 0.03, col('#2a2d30')); } }
    m.done(); }
  for (const k of R.kit) piece(m, k, R);
  if (R.id === 'cella3') for (let x = -hw + 0.6; x < hw; x += 1.2) for (const [z, f] of [[hd - 0.004, 2], [-hd + 0.004, 1]]) m.box(x, (0.9 + h) / 2, z, 0.01, (h - 0.9) / 2, 0.002, col('#b9c0c4'), f);   // the insulated panels' seams
  return m;
}

const SPINES = ['#7a2e2e', '#2f4a6b', '#3d5a3a', '#8a6a3a', '#5a4a6a', '#a8875a', '#6b6b62'].map(col), BINDERS = ['#2f4a6b', '#8a2e2e', '#2f5a3a', '#3a3a3a', '#a07a2a'].map(col);
function piece(m, k, R) {
  m.at(k.x, k.y, k.z, k.yaw); const w2 = k.w / 2, d2 = k.d / 2, WOOD = col('#6b4a32'), STEEL = col('#9aa0a3');
  switch (k.k) {
    case 'shelf': { const fr = k.var === 'ledgers' ? STEEL : WOOD, shelves = Math.max(3, Math.round(k.h / 0.42));
      for (const sx of [-1, 1]) m.box(sx * (w2 - 0.02), k.h / 2, 0, 0.02, k.h / 2, d2, fr, 1 | 2 | 4 | 8 | 16);
      if (k.var === 'files2') m.box(0, k.h + 0.01, 0, w2, 0.012, d2, fr, 16);   // its top
      const both = k.var === 'files2'; m.box(0, k.h / 2, both ? 0 : -d2 + 0.01, w2, k.h / 2, 0.01, mul(fr, 0.8), both ? 3 : 1);
      for (let i = 0; i <= shelves; i++) { const y = i * (k.h - 0.04) / shelves + 0.02; m.box(0, y, 0, w2 - 0.03, 0.015, d2, fr, 1 | 2 | 16 | 32);
        if (i === shelves) break; const top = (k.h - 0.04) / shelves - 0.05;
        // files, binders or ledgers standing on the shelf (a gap where something was taken)
        let x = -w2 + 0.06; let j = 0;
        while (x < w2 - 0.08) { const fw = k.var === 'binders' ? 0.07 : 0.045 + 0.04 * hash(k.x + i, j), hh = top * (0.72 + 0.25 * hash(j, k.z + i)); j++;
          if (k.var === 'files' && hash(i * 7 + k.x, j * 3 + k.z) < 0.06) { x += 0.2; continue; }
          const c = k.var === 'binders' ? BINDERS[(i + j) % BINDERS.length] : k.var === 'ledgers' ? (j % 3 ? col('#3a2a22') : col('#5a2e2e')) : SPINES[Math.floor(hash(j, i + k.z) * SPINES.length)];
          m.box(x + fw / 2, y + 0.015 + hh / 2, both ? 0 : d2 * 0.1, fw / 2 - 0.004, hh / 2, both ? d2 * 0.95 : d2 * 0.82, mul(c, 0.9 + 0.2 * hash(j, i)), both ? 31 : 1 | 4 | 8 | 16); if (k.var !== 'binders' && k.var !== 'ledgers' && j % 2) m.box(x + fw / 2, y + 0.015 + hh * 0.7, d2 * 0.93, fw / 2 - 0.012, 0.025, 0.002, col('#efe9da'), 1);
          x += fw; }
        if (k.var === 'files2') m.box(w2 - 0.25, y + 0.1, d2 * 0.1, 0.18, 0.08, d2 * 0.7, col('#c8b48a'), 1 | 4 | 8 | 16); }
      break; }
    case 'desk': { const top = k.h; m.box(0, top - 0.02, 0, w2, 0.02, d2, k.var ? STEEL : col('#7d5a3c'), 63);
      for (const sx of [-1, 1]) m.box(sx * (w2 - 0.25), (top - 0.04) / 2, 0, 0.22, (top - 0.04) / 2, d2 - 0.03, mul(col('#7d5a3c'), 0.85), 1 | 2 | 4 | 8);
      for (const sx of [-1, 1]) for (const py of [0.55, 0.3]) m.box(sx * (w2 - 0.25), py, d2 - 0.025, 0.18, 0.09, 0.005, mul(col('#7d5a3c'), 1.1), 1);
      for (let i = 0; i < 5; i++) m.box(-0.2 + i * 0.03, top + 0.005 + i * 0.006, -0.05 + 0.02 * hash(i, 1), 0.15, 0.003, 0.21, col('#f2eee4'), 16 | 1 | 4 | 8);   // papers
      m.box(0.25, top + 0.02, 0.1, 0.14, 0.02, 0.1, col('#4a3a2a'));   // a ledger
      break; }
    case 'chair': { const seat = 0.46, c = k.var === 'office' ? col('#2e3438') : col('#5a3d28');
      m.box(0, seat, 0, w2, 0.025, d2, c); for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.box(lx * (w2 - 0.03), seat / 2, lz * (d2 - 0.03), 0.018, seat / 2, 0.018, mul(c, 0.8), 15);
      m.box(0, seat + 0.25, -d2 + 0.02, w2, 0.22, 0.02, c, 1 | 2 | 16); break; }
    case 'lamp': if (k.var === 'pendant') { m.box(0, k.h * 0.6, 0, 0.006, k.h * 0.4, 0.006, col('#202020'), 15); m.cyl(0, 0.0, 0, 0.22, 0.05, 0.18, col('#2f3a33')); m.cyl(0, -0.01, 0, 0.15, 0.15, 0.012, col('#fff4dc'), 10, 1.4); m.box(0, -0.005, 0, 0.12, 0.006, 0.12, col('#fff1d0'), 32, 1.6); }
      else { m.box(0, 0.015, 0, 0.08, 0.015, 0.08, col('#2a3a30')); m.box(0, 0.2, 0, 0.012, 0.19, 0.012, col('#2a3a30'), 15); m.cyl(0, 0.33, 0.04, 0.1, 0.04, 0.12, col('#2f5a3a')); m.box(0, 0.33, 0.04, 0.06, 0.005, 0.06, col('#fff1d0'), 32, 1.5); }
      break;
    case 'tube': m.box(0, 0, 0, w2, 0.03, d2, col('#d8dde0'), 1 | 2 | 4 | 8 | 32); m.box(0, -0.032, 0, w2 - 0.04, 0.004, d2 * 0.6, col('#f4fbff'), 32, k.var === 'cold' ? 1.6 : 1.5); break;
    case 'cabinet': { const c = k.var === 'registry' ? col('#6f7b6e') : k.var === 'dresser' ? col('#7a5638') : col('#8a9192');
      if (k.var === 'dresser') for (let i = 0; i < 4; i++) m.box(-w2 + 0.16 + i * (k.w - 0.32) / 3, k.h * 0.82, d2 + 0.03, 0.1, 0.1, 0.01, col('#f2eee4'), 1 | 4 | 8 | 16);   // plates on the rack
      m.box(0, k.h / 2, 0, w2, k.h / 2, d2, c); const n = k.var === 'registry' ? 6 : 3;
      for (let i = 0; i < n; i++) { const y = 0.08 + (i + 0.5) * (k.h - 0.16) / n; m.box(0, y, d2 + 0.004, w2 - 0.04, (k.h - 0.16) / n / 2 - 0.015, 0.004, mul(c, 1.08), 1); m.box(0, y + 0.03, d2 + 0.02, 0.07, 0.012, 0.012, col('#c8c8c4')); m.box(0, y - 0.04, d2 + 0.01, 0.05, 0.02, 0.002, col('#f2eee4'), 1); }
      if (k.var === 'registry') m.box(0, k.h + 0.06, 0, w2 - 0.05, 0.06, d2 - 0.05, col('#d2c49e'));   // boxes on top
      break; }
    // Teresa's kitchen: the table under an embroidered cloth with a tray of pastries, the stove, her sewing machine
    case 'table': { const top = k.h, W = col('#8a6440'); m.box(0, top - 0.02, 0, w2, 0.02, d2, W, 63);
      for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.box(lx * (w2 - 0.05), (top - 0.04) / 2, lz * (d2 - 0.05), 0.025, (top - 0.04) / 2, 0.025, mul(W, 0.8), 15);
      m.box(0, top + 0.002, 0, w2 * 0.8, 0.002, d2 * 0.75, col('#ece4d2'), 16); m.box(0.15, top + 0.025, -0.1, 0.14, 0.02, 0.1, col('#c9a26a'), 63 - 32);
      for (let i = 0; i < 6; i++) m.box(0.06 + (i % 3) * 0.09, top + 0.06, -0.15 + Math.floor(i / 3) * 0.09, 0.032, 0.016, 0.03, col('#d9a24c'));
      break; }
    case 'stove': { const S = col('#e9e6df'); m.box(0, k.h / 2, 0, w2, k.h / 2, d2, S, 63 - 32); m.box(0, k.h + 0.005, 0, w2, 0.005, d2, col('#2a2a2a'), 16);
      for (const [x, z] of [[-0.18, -0.14], [0.18, -0.14], [-0.18, 0.14], [0.18, 0.14]]) m.box(x, k.h + 0.02, z, 0.09, 0.01, 0.09, col('#3a3a3a'), 16);
      m.box(0, k.h * 0.42, d2 + 0.004, w2 - 0.06, k.h * 0.28, 0.004, col('#2e2e2e'), 1); m.box(0, k.h * 0.78, d2 + 0.012, w2 - 0.06, 0.015, 0.012, col('#c8c8c4'));
      m.box(-0.18, k.h + 0.1, -0.14, 0.11, 0.08, 0.11, col('#9aa0a3')); break; }
    case 'sewing': { const W = col('#6b4a32'), B = col('#1c1c1e'), y0 = k.h; m.box(0, y0 - 0.02, 0, w2, 0.02, d2, W); for (const sx of [-1, 1]) m.box(sx * (w2 - 0.04), (y0 - 0.04) / 2, 0, 0.03, (y0 - 0.04) / 2, d2 - 0.04, mul(W, 0.8), 1 | 2 | 4 | 8);
      m.box(-0.05, y0 + 0.04, 0, 0.2, 0.04, 0.09, B); m.box(0.12, y0 + 0.17, 0, 0.05, 0.13, 0.07, B); m.box(-0.02, y0 + 0.27, 0, 0.17, 0.04, 0.06, B); m.box(-0.17, y0 + 0.17, 0, 0.035, 0.11, 0.05, B);
      m.box(-0.02, y0 + 0.27, 0.062, 0.15, 0.004, 0.002, col('#c9a44a'), 1); m.box(0.18, y0 + 0.2, 0, 0.012, 0.07, 0.07, col('#3a3a3a'));
      m.box(-0.1, y0 + 0.005, 0.02, 0.22, 0.004, 0.16, col('#c0392b'), 16); m.box(0.3, y0 + 0.03, -0.1, 0.04, 0.03, 0.04, col('#d4a537')); break; }
    case 'crate': if (k.var === 'fish') { m.box(0, k.h / 2, 0, w2, k.h / 2, d2, col('#2f6fa0'), 1 | 2 | 4 | 8 | 16); m.box(0, k.h - 0.03, 0, w2 - 0.04, 0.005, d2 - 0.04, col('#d8e4ea'), 16); m.box(w2 - 0.002, k.h * 0.6, 0, 0.004, 0.04, 0.08, col('#f2f2f2'), 4); }
      else { m.box(0, k.h / 2, 0, w2, k.h / 2, d2, col('#b89a6a')); m.box(0, k.h * 0.6, d2 + 0.002, 0.12, 0.05, 0.002, col('#f2eee4'), 1); } break;
    case 'tub': m.box(0, k.h / 2, 0, w2, k.h / 2, d2, col('#3f86b8'), 1 | 2 | 4 | 8 | 32); m.box(0, k.h - 0.06, 0, w2 - 0.05, 0.005, d2 - 0.05, col('#e8f2f6'), 16);
      for (let i = 0; i < 9; i++) m.box(-w2 + 0.15 + (i % 3) * (k.w - 0.3) / 2, k.h - 0.045, -d2 + 0.15 + Math.floor(i / 3) * (k.d - 0.3) / 2, 0.07, 0.02, 0.07, i % 2 ? col('#f4fafc') : col('#2b2a2c'), 16 | 1 | 4 | 8);   // ice and the dark shells
      for (const [x, z, hx, hz] of [[0, d2, w2 + 0.02, 0.025], [0, -d2, w2 + 0.02, 0.025], [w2, 0, 0.025, d2], [-w2, 0, 0.025, d2]]) m.box(x, k.h + 0.01, z, hx, 0.014, hz, col('#356f98'), 16 | 4 | 8 | 1 | 2); break;   // the rim
    case 'pallet': for (let i = 0; i < 5; i++) m.box(-w2 + 0.1 + i * (k.w - 0.2) / 4, k.h - 0.012, 0, 0.05, 0.012, d2, col('#a88a5c'), 16 | 1 | 2 | 4 | 8); for (const sx of [-1, 0, 1]) m.box(sx * (w2 - 0.06), (k.h - 0.025) / 2, 0, 0.05, (k.h - 0.025) / 2, d2, col('#8a6e48'), 1 | 2 | 4 | 8); break;
    case 'clock': { const b = m.P.length / 3; for (let i = 0; i <= 16; i++) { const a = i / 16 * 6.2832; m.v([Math.cos(a) * w2, Math.sin(a) * w2, 0.03], [0, 0, 1], col('#f4f2ec')); } const ct = m.v([0, 0, 0.03], [0, 0, 1], col('#f4f2ec')); for (let i = 0; i < 16; i++) m.I.push(ct, b + i, b + i + 1);
      m.box(0, 0.05, 0.035, 0.008, 0.06, 0.002, col('#1c1c1c'), 1); m.box(0.035, -0.01, 0.036, 0.045, 0.006, 0.002, col('#1c1c1c'), 1); break; }
    case 'coat': m.box(0, k.h / 2, 0, 0.02, k.h / 2, 0.02, col('#3a2a22'), 15); m.box(0, 0.02, 0, 0.18, 0.02, 0.18, col('#3a2a22')); m.box(0.06, 1.25, 0.03, 0.14, 0.4, 0.08, col('#3d4a5a')); break;
    case 'board': m.box(0, 0, 0, w2, k.h / 2, 0.015, col('#f2f4f4')); m.box(0, 0.12, 0.018, 0.035, 0.22, 0.003, col('#c23a3a'), 1); for (let i = 0; i < 6; i++) m.box(-0.18, -0.2 + i * 0.08, 0.018, 0.08, 0.008, 0.002, col('#2a2d30'), 1); break;
    case 'door': { const leaf = col('#8a7a62'); for (const sx of [-1, 1]) m.box(sx * (w2 + 0.05), 1.07, 0.035, 0.05, 1.07, 0.035, col('#5a4a3a'), 1 | 4 | 8); m.box(0, 2.17, 0.035, w2 + 0.1, 0.05, 0.035, col('#5a4a3a'), 1 | 32);
      m.box(0, 1.06, 0.02, w2, 1.06, 0.02, leaf, 1); m.box(w2 - 0.12, 1.0, 0.06, 0.06, 0.015, 0.03, col('#9a9a92')); m.box(0, 1.2, 0.08, w2 * 0.8, 0.02, 0.04, col('#5a5a52')); break; }   // a bar across the back door
  }
  m.done();
}

export const ROOM_DIM = { value: 1 };
// ---- the fire in Cella 3 (m11): flames round the heater and smoke under the ceiling, camera-facing quads ----
export function softDot() {
  const n = 32, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2), a = Math.max(0, 1 - r) ** 1.6, o = (j * n + i) * 4; d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.round(255 * a); }
  const t = new THREE.DataTexture(d, n, n); t.needsUpdate = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; return t;
}
const FLAMES = 12, SMOKE = 16;
export function fireQuads(tex) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const flames = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, fog: false, toneMapped: false }), FLAMES);
  const smoke = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false }), SMOKE);
  for (const m of [flames, smoke]) { m.layers.set(2); m.frustumCulled = false; m.renderOrder = m === flames ? 3 : 2; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }   // (the flames over the smoke)
  const c = new THREE.Color(), M = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < FLAMES; i++) { const j = i % 3; flames.setColorAt(i, j === 0 ? c.setRGB(1, 0.82, 0.32) : j === 1 ? c.setRGB(1, 0.5, 0.08) : c.setRGB(0.92, 0.28, 0.04)); }   // a yellow core, orange, red edges
  for (let i = 0; i < SMOKE; i++) smoke.setColorAt(i, c.setRGB(0.09 + 0.03 * (i % 3), 0.085 + 0.03 * (i % 3), 0.08 + 0.03 * (i % 3)));
  const at = (R, lx, y, lz) => { const co = Math.cos(R.yaw), si = Math.sin(R.yaw); p.set(R.x + lx * co + lz * si, y, R.z - lx * si + lz * co); };
  return {
    flames, smoke,
    update(R, h, k, t, camera) {
      const q = camera.quaternion, g = 0.25 + 0.75 * k;   // the fire grows from the can to the wall and the floor beside it
      for (let i = 0; i < FLAMES; i++) {
        const j = i % 3, a = i * 2.39996, r = (0.1 + 0.5 * g * ((i * 0.37) % 1)) * (j === 0 ? 0.5 : 1), fl = 0.75 + 0.25 * Math.sin(t * (7 + i) + i * 1.7), up = (t * (1.1 + 0.13 * i) + i * 0.31) % 1;
        at(R, h.x + Math.cos(a) * r * 1.4, R.y + 0.15 + (0.2 + 0.8 * g) * up * (j === 0 ? 0.6 : 1), h.z + Math.sin(a) * r);
        const sz = (0.3 + 0.7 * g) * fl * (1 - 0.55 * up) * (j === 0 ? 0.7 : 1); s.set(sz * 0.6, sz * 1.5, 1); M.compose(p, q, s); flames.setMatrixAt(i, M);
      }
      for (let i = 0; i < SMOKE; i++) {   // a layer under the ceiling that spreads out from the heater and comes down as it fills
        const f = (i * 0.618) % 1, sp = Math.min(1, k * 1.6 + 0.08), lx = h.x + (((i * 0.43) % 1) - 0.5 + (h.x > 0 ? -0.5 : 0.5)) * R.w * sp, lz = h.z + (((i * 0.71) % 1) - 0.5 + (h.z > 0 ? -0.5 : 0.5)) * R.d * sp;
        at(R, lx + 0.25 * Math.sin(t * 0.4 + i), R.y + R.h - 0.3 - (0.15 + 1.4 * k) * f, lz + 0.25 * Math.cos(t * 0.33 + i));
        const sz = (1.1 + 2.0 * sp) * (0.8 + 0.2 * Math.sin(t * 0.5 + i * 2)); s.set(sz, sz * 0.75, 1); M.compose(p, q, s); smoke.setMatrixAt(i, M);
      }
      flames.instanceMatrix.needsUpdate = true; smoke.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createRoomMeshes(rooms) {
  const U = { uAmb: { value: 1 }, uLamp: { value: 1 }, uWin: { value: 1 }, uAmbC: { value: new THREE.Vector3(1, 1, 1) }, uLampC: { value: new THREE.Vector3(1, 1, 1) }, uWinC: { value: new THREE.Vector3(1, 1, 1) } };
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  // colour = albedo x (ambient + lamps + window), each term scaled by the time of day (set below)
  material.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.uniforms.uDim = ROOM_DIM;
    sh.vertexShader = 'attribute vec3 aLight; varying vec3 vLight;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLight = aLight;');
    sh.fragmentShader = 'uniform float uAmb, uLamp, uWin, uDim; uniform vec3 uAmbC, uLampC, uWinC; varying vec3 vLight;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= (vLight.x * uAmb * uAmbC + vLight.y * uLamp * uLampC + vLight.z * uWin * uWinC) * uDim;'); };
  material.customProgramCacheKey = () => 'interior-room';
  const meshes = {}, looks = {};
  for (const R of rooms) { const g = buildRoom(R).geometry(), mesh = new THREE.Mesh(g, material); mesh.layers.set(2); mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = -2; mesh.name = 'room:' + R.id; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    meshes[R.id] = mesh; looks[R.id] = LOOK[R.id] || LOOK.archive; }
  return {
    meshes, material,
    lampColour: (id) => (looks[id] || LOOK.archive).lamp,
    // day 0..1 (daylight at the windows and in the ambient), lamps 0..1; the room's own colours of light
    set(id, day, lamps) { const L = looks[id]; U.uAmb.value = 0.32 + 0.5 * day; U.uLamp.value = lamps; U.uWin.value = day * 1.1; U.uAmbC.value.set(...L.amb); U.uLampC.value.set(...L.lamp); U.uWinC.value.set(...L.win); },
  };
}
