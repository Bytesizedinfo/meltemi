// The cars' look. A body is lofted from side, plan and section profiles swept along the length (the approved
// mockup's construction), with a canvas texture for windows, wheel arches, door lines and lamps, clear-coat paint,
// textured rims and number plates. Two styles:
//   hatch  the mockup's hatchback (its hand-placed texture), for the supermini
//   boxy   a short upright 4x4, its texture painted from the body's own geometry (each texel is classified by
//          where it lands on the body), with round headlamps and a spare wheel on the tailgate
// Stations along the body map piecewise so the wheel arches sit over the simulated axles. The wheels follow the
// suspension, steering and spin; brake lamps follow the pedal and the lamps come on after dark (with a beam).
//   const view = createCarVisual(scene, spec); view.update(p, q, car); view.setNight(0..1, lampsOn)
// A police car (spec.look.police = 'CARABINIERI' | 'POLIZIA LOCALE'): the hatch in a generic livery (dark blue, a white
// band along the sides with the word in plain type; no crest, badge or real logo) and a light bar on the roof whose two
// blue lenses flash in turn: view.setBeacon(on, seconds). Built lean, as there can be three about: the shell's parts
// are merged into the body (the bumpers read a black texel of its map; the lamps are the ones painted on it), leaving
// the body, the plates and the light bar; the four wheels are one instanced mesh with one material; the plates and the
// bar and the wheels sit on layer 2 (not in the sea's reflection) and only the body casts a shadow; the paint is a plain
// standard material; there is no headlamp beam (a light in every shader). Four draws in view, one in the shadow pass,
// one in the reflection.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyLampLight } from './lampmap.js';   // street lamps and shopfronts light the cars after dark

function spline(pts) {
  const s = new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(p[0], p[1]))).getPoints(240);
  return (u) => { let i = 1; while (i < s.length - 1 && s[i].x < u) i++; const a = s[i - 1], b = s[i], t = b.x === a.x ? 0 : (u - a.x) / (b.x - a.x); return a.y + (b.y - a.y) * Math.min(1, Math.max(0, t)); };
}
// u runs from the front (0) to the back (1); heights in metres with the floor at 0; hw is the half-width profile
// (0.865 = full width). axles: the stations of the arch centres.
const STYLES = {
  hatch: { L: 3.95, W: 1.72, H: 1.46, corner: 0.2, tumble: 0.2, belt: (u) => 0.9 + 0.06 * u, axles: [0.2, 0.78],
    top: spline([[0, 0.70], [0.03, 0.79], [0.25, 0.90], [0.31, 0.95], [0.46, 1.42], [0.62, 1.46], [0.86, 1.43], [0.965, 0.99], [1, 0.95]]),
    bot: spline([[0, 0.30], [0.04, 0.2], [0.5, 0.19], [0.96, 0.2], [1, 0.30]]),
    hw: spline([[0, 0.74], [0.05, 0.83], [0.2, 0.86], [0.5, 0.865], [0.8, 0.86], [0.95, 0.845], [1, 0.78]]) },
  // Suzuki Jimny outline (AMS: 3.48 x 1.645 x 1.705 m, 205 mm clearance; short overhangs, upright screen)
  boxy: { L: 3.48, W: 1.645, H: 1.705, corner: 0.07, tumble: 0.08, belt: () => 1.07, axles: [0.178, 0.825],
    top: spline([[0, 0.86], [0.02, 0.93], [0.08, 0.98], [0.26, 1.02], [0.30, 1.08], [0.355, 1.62], [0.40, 1.70], [0.93, 1.70], [0.975, 1.66], [1, 1.52]]),
    bot: spline([[0, 0.44], [0.04, 0.32], [0.12, 0.27], [0.5, 0.26], [0.88, 0.27], [0.96, 0.34], [1, 0.44]]),
    hw: spline([[0, 0.80], [0.03, 0.85], [0.1, 0.865], [0.5, 0.865], [0.9, 0.865], [0.97, 0.86], [1, 0.84]]) },
};

// the cross-section at station u: v in [0, 1] runs round it (bottom, right side, top, left side); returns [y, z]
function section(S, u, v) {
  const t = S.top(u), b = S.bot(u), a = S.hw(u) * S.W / 2 / 0.865, hb = (t - b) / 2, mid = (t + b) / 2, r = Math.min(S.corner, hb * 0.6), belt = S.belt(u);
  const segs = [a - r, Math.PI * r / 2, 2 * hb - 2 * r, Math.PI * r / 2, 2 * a - 2 * r, Math.PI * r / 2, 2 * hb - 2 * r, Math.PI * r / 2, a - r], per = segs.reduce((q, w) => q + w, 0);
  let s = v * per, z, y;
  const arc = (cz, cy, a0, q) => { const an = a0 + q / r; z = cz + Math.cos(an) * r; y = cy + Math.sin(an) * r; };
  if (s < segs[0]) { z = s; y = -hb; } else if ((s -= segs[0]) < segs[1]) arc(a - r, -hb + r, -Math.PI / 2, s);
  else if ((s -= segs[1]) < segs[2]) { z = a; y = -hb + r + s; } else if ((s -= segs[2]) < segs[3]) arc(a - r, hb - r, 0, s);
  else if ((s -= segs[3]) < segs[4]) { z = a - r - s; y = hb; } else if ((s -= segs[4]) < segs[5]) arc(-a + r, hb - r, Math.PI / 2, s);
  else if ((s -= segs[5]) < segs[6]) { z = -a; y = hb - r - s; } else if ((s -= segs[6]) < segs[7]) arc(-a + r, -hb + r, Math.PI, s);
  else { s -= segs[7]; z = -a + r + s; y = -hb; }
  y += mid; if (y > belt && t > belt + 0.08) z *= 1 - S.tumble * Math.min(1, (y - belt) / (t - belt));   // tumblehome above the belt
  return [y, z];
}

function bodyGeometry(S, xOf) {
  const NU = 44, NV = 40, P = [], U = [], I = [];
  for (let i = 0; i <= NU; i++) { const u = i / NU; for (let j = 0; j <= NV; j++) { const [y, z] = section(S, u, j / NV); P.push(xOf(u), y, z); U.push(u, j / NV); } }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1, d = a + 1, c = b + 1; I.push(a, d, b, b, d, c); }
  const c0 = P.length / 3; P.push(xOf(0), (S.top(0) + S.bot(0)) / 2, 0); U.push(0.6, 0.5); for (let j = 0; j < NV; j++) I.push(c0, j + 1, j);
  const c1 = P.length / 3, o = NU * (NV + 1); P.push(xOf(1), (S.top(1) + S.bot(1)) / 2, 0); U.push(0.6, 0.5); for (let j = 0; j < NV; j++) I.push(c1, o + j, o + j + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// the hatch: paint, glass, arches, door lines, handles and lamps laid out by hand on its (u, v) map (the mockup's)
function hatchTexture(paint, emissive, over = null) {
  return canvasTex(1024, 512, (g, w, h) => {
    const Ux = (u) => u * w, Vy = (v) => (1 - v) * h, R = (u0, v0, u1, v1) => g.fillRect(Ux(u0), Vy(v1), Ux(u1) - Ux(u0), Vy(v0) - Vy(v1));
    const poly = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(Ux(p[0]), Vy(p[1])) : g.moveTo(Ux(p[0]), Vy(p[1])))); g.closePath(); g.fill(); };
    g.fillStyle = emissive ? '#000' : paint; g.fillRect(0, 0, w, h);
    for (const m of [0, 1]) {
      const f = (v) => (m ? 1 - v : v), lo = (a, b) => (m ? [1 - b, 1 - a] : [a, b]);
      if (!emissive) {
        g.fillStyle = '#131517'; const [a, b] = lo(0, 0.115); R(0, a, 1, b); const [c, d] = lo(0.115, 0.16); R(0, c, 0.04, d); R(0.96, c, 1, d);
        for (const uu of [0.2, 0.78]) { g.beginPath(); g.ellipse(Ux(uu), Vy(f(0.14)), Ux(0.088), h * 0.088, 0, 0, 7); g.fill(); }
        g.fillStyle = '#0c181f';
        poly([[0.40, f(0.296)], [0.47, f(0.274)], [0.585, f(0.274)], [0.585, f(0.336)], [0.47, f(0.336)], [0.405, f(0.318)]]);
        poly([[0.605, f(0.274)], [0.84, f(0.274)], [0.925, f(0.292)], [0.92, f(0.305)], [0.855, f(0.336)], [0.605, f(0.336)]]);
        g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 2; for (const uu of [0.355, 0.595, 0.8]) { g.beginPath(); g.moveTo(Ux(uu), Vy(f(0.125))); g.lineTo(Ux(uu), Vy(f(0.272))); g.stroke(); }
        g.fillStyle = '#101214'; for (const uu of [0.555, 0.76]) { const [p, q] = lo(0.252, 0.26); R(uu, p, uu + 0.028, q); }
      }
      g.fillStyle = emissive ? '#fff3d6' : '#f4f1e6'; { const [a, b] = lo(0.19, 0.255); R(0, a, 0.05, b); }
      g.fillStyle = emissive ? '#ff1a12' : '#a8151a'; { const [a, b] = lo(0.225, 0.265); R(0.975, a, 1, b); }
    }
    if (!emissive) { g.fillStyle = '#0c181f'; poly([[0.318, 0.42], [0.318, 0.58], [0.452, 0.568], [0.452, 0.432]]); poly([[0.875, 0.41], [0.875, 0.59], [0.957, 0.6], [0.957, 0.4]]); }
    if (over) over(g, w, h, Ux, Vy, R);
  }, !emissive);
}
// the police livery on the hatch's map: a white band along each side below the windows, the word on it in plain dark
// type, read the right way round from either side, and a white roof panel
function policeLivery(word) {
  return (g, w, h, Ux, Vy, R) => {
    for (const m of [0, 1]) {
      const f = (v) => (m ? 1 - v : v), v0 = m ? f(0.25) : 0.205, v1 = m ? f(0.205) : 0.25;
      g.fillStyle = '#f2f1ec'; R(0.05, v0, 0.955, v1);
      g.save(); const cx = Ux(0.6), cy = (Vy(v0) + Vy(v1)) / 2; g.translate(cx, cy); if (m === 0) g.scale(-1, 1); else g.scale(1, -1);
      g.fillStyle = '#14223c'; g.font = '700 21px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, 0, 1); g.restore();
    }
    g.fillStyle = '#e9e8e2'; R(0.47, 0.455, 0.85, 0.545);
  };
}
// the light bar: a dark base and two lenses, one mesh. The lenses' emissive map has columns on, off, on, off... and its
// offset steps by one column to swap which lens is lit (one draw, no new material at run time)
function lightBar() {
  const tex = (emis) => { const t = canvasTex(64, 8, (g) => { for (let k = 0; k < 8; k++) { g.fillStyle = emis ? (k === 0 || k === 2 ? '#fff' : '#000') : k < 3 ? '#2a4f9e' : '#1c1f24'; g.fillRect(k * 8, 0, 8, 8); } }, !emis); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  const parts = [[new THREE.BoxGeometry(0.28, 0.05, 1.18), 0.6875, -0.01, 0], [new THREE.BoxGeometry(0.22, 0.1, 0.5), 0.0625, 0.03, 0.29], [new THREE.BoxGeometry(0.22, 0.1, 0.5), 0.1875, 0.03, -0.29]];
  const geo = mergeGeometries(parts.map(([b, u, y, z]) => { const uv = b.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u, 0.5); b.translate(0, y + 0.035, z); return b; }));
  const emis = tex(true), mat = applyLampLight(new THREE.MeshStandardMaterial({ map: tex(false), emissiveMap: emis, emissive: 0x1f4dff, emissiveIntensity: 0, roughness: 0.35 }));
  return { geo, mat, emis };
}
// one wheel, one material: the tyre's tread reads the dark half of the map, the caps the rim drawn on the other half
let WHEEL_MAT = null;
function leanWheel(spec) {
  const g = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, 0.19, 22), uv = g.attributes.uv, idx = g.index.array;
  for (const gr of g.groups) for (let k = gr.start; k < gr.start + gr.count; k++) { const i = idx[k]; if (gr.materialIndex === 0) uv.setXY(i, 0.25, 0.5); else uv.setXY(i, 0.5 + 0.5 * uv.getX(i), uv.getY(i)); }
  g.clearGroups(); g.rotateX(Math.PI / 2);
  if (!WHEEL_MAT) WHEEL_MAT = applyLampLight(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.35, map: canvasTex(256, 128, (c) => { c.fillStyle = '#121314'; c.fillRect(0, 0, 256, 128); c.translate(192, 64); c.fillStyle = '#b9bdc2'; c.beginPath(); c.arc(0, 0, 42, 0, 7); c.fill(); c.fillStyle = '#1c1d1f';
    for (let i = 0; i < 5; i++) { c.rotate(Math.PI * 2 / 5); c.beginPath(); c.moveTo(9, -8); c.lineTo(37, -15); c.lineTo(37, 15); c.lineTo(9, 8); c.closePath(); c.fill(); }
    c.fillStyle = '#8d9196'; c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill(); }) }));
  return g;
}
// the boxy body: every texel is classified by the point of the body it lands on
function paintedTexture(S, xOf, axleX, wheelR, paint, emissive) {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), base = new THREE.Color(paint).convertLinearToSRGB();
  const rgb = (hex) => { const k = new THREE.Color(hex).convertLinearToSRGB(); return [k.r * 255, k.g * 255, k.b * 255]; };
  const P = [base.r * 255, base.g * 255, base.b * 255], GLASS = rgb(0x0c181f), BLACK = rgb(0x121314), CLAD = rgb(0x2a2c2e), LINE = P.map((q) => q * 0.45);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const u = (px + 0.5) / W, v = 1 - (py + 0.5) / H, [y, z] = section(S, u, v), x = xOf(u), side = Math.abs(z) > S.W / 2 * 0.82, belt = S.belt(u), top = S.top(u);
    let col = P;
    if (!emissive) {
      for (const ax of axleX) { const d = Math.hypot(x - ax, y - wheelR); if (side && d < wheelR + 0.07) col = BLACK; else if (side && d < wheelR + 0.15 && y > 0.2) col = CLAD; }
      if (col === P) {
        if (y < S.bot(u) + 0.16 || ((u < 0.07 || u > 0.94) && y < 0.62)) col = CLAD;                                    // sills and bumpers
        else if (side && u > 0.36 && u < 0.955 && y > belt + 0.03 && y < top - 0.08 && Math.abs(u - 0.6) > 0.012) col = GLASS; // side windows, B pillar
        else if (!side && u > 0.3 && u < 0.352 && y > 1.12 && y < 1.58) col = GLASS;                                      // windscreen
        else if (side && y < belt && y > S.bot(u) + 0.2 && (Math.abs(u - 0.36) < 0.0025 || Math.abs(u - 0.62) < 0.0025)) col = LINE; // door shut lines
        else if (side && y > belt - 0.18 && y < belt - 0.15 && Math.abs(u - 0.57) < 0.02) col = BLACK;                    // door handle
      }
    } else col = [0, 0, 0];
    const k = (py * W + px) * 4; img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); if (!emissive) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const M = (o) => applyLampLight(new THREE.MeshStandardMaterial(o));
  const rimTex = canvasTex(128, 128, (g) => { g.fillStyle = '#121314'; g.fillRect(0, 0, 128, 128); g.translate(64, 64); g.fillStyle = '#b9bdc2'; g.beginPath(); g.arc(0, 0, 42, 0, 7); g.fill(); g.fillStyle = '#1c1d1f';
    for (let i = 0; i < 5; i++) { g.rotate(Math.PI * 2 / 5); g.beginPath(); g.moveTo(9, -8); g.lineTo(37, -15); g.lineTo(37, 15); g.lineTo(9, 8); g.closePath(); g.fill(); }
    g.fillStyle = '#8d9196'; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); });
  SHARED = { hatchEmis: hatchTexture('#000', true), tyre: M({ color: 0x121314, roughness: 0.9 }), rim: M({ map: rimTex, roughness: 0.4, metalness: 0.6 }), plastic: M({ color: 0x1c1e20, roughness: 0.8 }) };
  return SHARED;
}
const plateMat = (text) => applyLampLight(new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTex(128, 32, (g, w, h) => { g.fillStyle = '#f4f2ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f4fa8'; g.fillRect(0, 0, 12, h); g.fillStyle = '#16181a'; g.font = '700 23px Arial'; g.textBaseline = 'middle'; g.fillText(text, 17, 17); }) }));

export function createCarVisual(scene, spec) {
  const look = spec.look || { style: 'hatch', paint: '#2f8f86', plate: 'VS 417 KL' }, S = STYLES[look.style], SH = shared(), b = spec.body;
  const root = new THREE.Group(), shell = new THREE.Group();
  // Along the car, stations map piecewise so the arches (S.axles) sit over the simulated axles (x = a ahead of the
  // centre of mass, b behind); the overhangs share what the length leaves in the style's proportion. Height and
  // width scale to the spec; the floor (y = 0) drops to below the centre of mass.
  const [ua, ub] = S.axles, over = b.length - spec.wheelbase, ovF = over * ua / (ua + 1 - ub), ovR = over - ovF, xF = spec.a + ovF, xR = -spec.b - ovR;
  const xOf = (u) => (u <= ua ? xF + (spec.a - xF) * (u / ua) : u <= ub ? spec.a + (-spec.b - spec.a) * ((u - ua) / (ub - ua)) : -spec.b + (xR + spec.b) * ((u - ub) / (1 - ub)));
  const X = (mx) => xOf(0.5 - mx / S.L);   // a mockup x (metres from its middle) on this car
  shell.scale.set(1, b.height / S.H, b.width / S.W); shell.position.y = -spec.cgHeight; root.add(shell);
  const boxy = look.style === 'boxy', police = !boxy && look.police ? look.police : null;
  const map = boxy ? paintedTexture(S, xOf, [spec.a, -spec.b], spec.wheelR, look.paint, false) : hatchTexture(look.paint, false, police ? policeLivery(police) : null);
  // a police car's paint is a plain standard material (no clearcoat layer: a cheaper shader, and fleet paint is matt)
  const mat = police ? applyLampLight(new THREE.MeshStandardMaterial({ map, emissiveMap: SH.hatchEmis, emissive: 0xffffff, emissiveIntensity: 0, metalness: 0.3, roughness: 0.32 }))
    : applyLampLight(new THREE.MeshPhysicalMaterial({ map, emissiveMap: boxy ? null : SH.hatchEmis, emissive: boxy ? 0x000000 : 0xffffff, emissiveIntensity: 0, metalness: boxy ? 0.2 : 0.35, roughness: boxy ? 0.45 : 0.36, clearcoat: boxy ? 0.6 : 1, clearcoatRoughness: 0.08 }));
  const body = new THREE.Mesh(bodyGeometry(S, xOf), mat); body.castShadow = true; body.receiveShadow = true; shell.add(body);
  const add = (geo, m, x, y, z, ry = 0, rz = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.set(0, ry, rz); q.castShadow = true; shell.add(q); return q; };
  const tail = applyLampLight(new THREE.MeshStandardMaterial({ color: 0x8a1014, emissive: 0xff1a12, emissiveIntensity: 0, roughness: 0.3 })), head = applyLampLight(new THREE.MeshStandardMaterial({ color: 0xf2efe4, emissive: 0xfff0cc, emissiveIntensity: 0, roughness: 0.2 }));
  const plate = plateMat(look.plate || 'VS 000 AA'), pg = new THREE.PlaneGeometry(0.5, 0.115);
  if (boxy) {
    // round headlamps in a black grille, upright tail lamps, black bumpers, the spare wheel on the tailgate
    const lampG = new THREE.CylinderGeometry(0.095, 0.095, 0.05, 20); lampG.rotateZ(Math.PI / 2);
    for (const z of [0.56, -0.56]) { add(lampG, head, xF + 0.005, 0.8, z); add(new THREE.BoxGeometry(0.05, 0.22, 0.1), tail, xR - 0.005, 0.86, z * 1.18); }
    add(new THREE.BoxGeometry(0.04, 0.2, 0.86), SH.plastic, xF + 0.01, 0.8, 0);
    add(new THREE.BoxGeometry(0.12, 0.2, 1.6), SH.plastic, xF + 0.02, 0.46, 0); add(new THREE.BoxGeometry(0.12, 0.2, 1.6), SH.plastic, xR - 0.02, 0.46, 0);
    const spare = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, 0.2, 22); spare.rotateZ(Math.PI / 2);
    add(spare, [SH.tyre, SH.rim, SH.rim], xR - 0.13, 0.98, 0);
    add(pg, plate, xR - 0.03, 0.55, 0, -Math.PI / 2); add(pg, plate, xF + 0.09, 0.5, 0, Math.PI / 2);
  } else {
    const lg = new THREE.BoxGeometry(0.06, 0.17, 0.32), mg = new THREE.BoxGeometry(0.1, 0.1, 0.18), bg = new THREE.BoxGeometry(0.1, 0.2, 1.52), gg = new THREE.BoxGeometry(0.05, 0.13, 0.86);
    for (const z of [0.56, -0.56]) { add(lg, tail, X(-1.97), 0.8, z); add(lg, head, X(1.965), 0.6, z * 0.95); add(mg, mat, X(0.72), 0.99, z * 1.62); }
    add(bg, SH.tyre, X(-1.955), 0.4, 0); add(bg, SH.tyre, X(1.95), 0.38, 0); add(gg, SH.tyre, X(1.975), 0.59, 0);
    add(pg, plate, xR - 0.03, 0.62, 0, -Math.PI / 2); add(pg, plate, xF + 0.025, 0.4, 0, Math.PI / 2);
  }
  // the police car: a light bar on the roof, then every part of the shell merged per material (the body keeps its
  // shadow and its reflection; the small parts go to layer 2 and cast none)
  let bar = null;
  if (police) {
    bar = lightBar(); const ub = 0.62, bm = new THREE.Mesh(bar.geo, bar.mat); bm.position.set(xOf(ub), S.top(ub) - 0.012, 0); bm.scale.set(1, S.H / b.height, S.W / b.width); shell.add(bm);
    // the lamp clusters go (the lamps painted on the body glow from its emissive map); the black bumpers and grille
    // read a black texel of the body's own map and join the body
    const groups = new Map();
    for (const o of shell.children) {
      if (!o.isMesh || o.material === tail || o.material === head) continue;
      o.updateMatrix(); const g = o.geometry.clone().applyMatrix4(o.matrix);
      let m = o.material; if (m === SH.tyre) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.05); m = mat; }
      const k = m.uuid; if (!groups.has(k)) groups.set(k, { m, g: [] }); groups.get(k).g.push(g);
    }
    for (const o of [...shell.children]) if (o.isMesh) shell.remove(o);
    for (const { m, g } of groups.values()) {
      for (const x of g) for (const a of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(a)) x.deleteAttribute(a);
      const merged = new THREE.Mesh(mergeGeometries(g), m), main = m === mat;
      merged.castShadow = main; merged.receiveShadow = main; if (!main) merged.layers.set(2); shell.add(merged);
    }
  }
  // wheels at the simulated mounts (the body frame, not the scaled shell); a police car's are one instanced mesh
  const wheels = [0, 1, 2, 3].map(() => { const steer = new THREE.Group(), spin = new THREE.Group(); steer.add(spin); return { steer, spin }; });
  let leanWheels = null;
  // the body's shadow covers them; they are culled with the car (a sphere round it) and are not in the sea's reflection
  if (police) { const wgeo = leanWheel(spec); leanWheels = new THREE.InstancedMesh(wgeo, WHEEL_MAT, 4); leanWheels.castShadow = false; leanWheels.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), b.length / 2 + 0.5); leanWheels.layers.set(2); root.add(leanWheels); }
  else {
    const wg = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, boxy ? 0.2 : 0.19, 22); wg.rotateX(Math.PI / 2);
    for (const w of wheels) { const tyre = new THREE.Mesh(wg, [SH.tyre, SH.rim, SH.rim]); tyre.castShadow = true; w.spin.add(tyre); root.add(w.steer); }
  }
  const wq = new THREE.Quaternion(), we = new THREE.Euler(0, 0, 0, 'YZX'), w1 = new THREE.Vector3(1, 1, 1), wm = new THREE.Matrix4();
  // headlight beam: always present (switching lights on and off would recompile every lit material), dark until used;
  // a police car has none (its lamps still glow)
  const beam = police ? null : new THREE.SpotLight(0xfff1d6, 0, 60, 0.5, 0.55, 1.6);
  if (beam) { beam.position.set(xF - 0.1, 0.1, 0); beam.target.position.set(xF + 12, -spec.cgHeight - 0.3, 0); root.add(beam, beam.target); }
  scene.add(root);
  let night = 0, lamps = false;
  return {
    root,
    // n: darkness 0..1; on: whether somebody is driving (parked cars keep their lamps off)
    setNight(n, on = true) { night = n; lamps = on && n > 0.3; mat.emissiveIntensity = lamps && !boxy ? 1.2 : 0; head.emissiveIntensity = lamps ? 3 : 0; if (beam) beam.intensity = lamps ? 40 : 0; },
    // the light bar (police cars): lenses flashing in turn about twice a second, brighter after dark
    setBeacon(on, t = 0) { if (!bar) return; bar.mat.emissiveIntensity = on ? (night > 0.3 ? 3 : 2.2) : 0; bar.emis.offset.x = on && Math.floor(t * 2.6) % 2 ? 0.125 : 0; },
    // the top of the light bar in the world (for the glow the police system puts there)
    barTop(out) { if (!bar) return null; out.set(xOf(0.62), S.top(0.62) * b.height / S.H - spec.cgHeight + 0.12, 0); return root.localToWorld(out); },
    // p, q: interpolated centre-of-mass position and orientation; car: the simulated Vehicle
    update(p, q, car) {
      root.position.copy(p); root.quaternion.copy(q);
      car.wheels.forEach((w, i) => {
        const v = wheels[i]; v.steer.position.set(w.mount.x, w.mount.y - (spec.susp.restLen - (w.contact ? w.x : 0)), w.mount.z); v.steer.rotation.y = -w.steer; v.spin.rotation.z = -w.angle;
        if (leanWheels) { we.set(0, -w.steer, -w.angle); wq.setFromEuler(we); wm.compose(v.steer.position, wq, w1); leanWheels.setMatrixAt(i, wm); }
      });
      if (leanWheels) leanWheels.instanceMatrix.needsUpdate = true;
      tail.emissiveIntensity = car.input.brake > 0.05 && car.gear > 0 && lamps ? 2.8 : car.input.brake > 0.05 && car.gear > 0 && car.input.handbrake < 0.5 ? 2.8 : lamps ? 0.8 : 0;
    },
  };
}
