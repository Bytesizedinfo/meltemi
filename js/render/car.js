// The cars' look. A body is lofted from side, plan and section profiles swept along the length (the approved
// mockup's construction), with a canvas texture for windows, wheel arches, door lines and lamps, clear-coat paint,
// textured rims and number plates. Two styles:
//   hatch  the mockup's hatchback (its hand-placed texture), for the supermini
//   boxy   a short upright 4x4, its texture painted from the body's own geometry (each texel is classified by
//          where it lands on the body), with round headlamps and a spare wheel on the tailgate
// Stations along the body map piecewise so the wheel arches sit over the simulated axles. The wheels follow the
// suspension, steering and spin; brake lamps follow the pedal and the lamps come on after dark (with a beam).
//   const view = createCarVisual(scene, spec); view.update(p, q, car); view.setNight(0..1, lampsOn)
import * as THREE from 'three';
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
function hatchTexture(paint, emissive) {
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
  }, !emissive);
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
  const boxy = look.style === 'boxy';
  const map = boxy ? paintedTexture(S, xOf, [spec.a, -spec.b], spec.wheelR, look.paint, false) : hatchTexture(look.paint, false);
  const mat = applyLampLight(new THREE.MeshPhysicalMaterial({ map, emissiveMap: boxy ? null : SH.hatchEmis, emissive: boxy ? 0x000000 : 0xffffff, emissiveIntensity: 0, metalness: boxy ? 0.2 : 0.35, roughness: boxy ? 0.45 : 0.36, clearcoat: boxy ? 0.6 : 1, clearcoatRoughness: 0.08 }));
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
  // wheels at the simulated mounts (the body frame, not the scaled shell)
  const wg = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, boxy ? 0.2 : 0.19, 22); wg.rotateX(Math.PI / 2);
  const wheels = [0, 1, 2, 3].map(() => { const steer = new THREE.Group(), spin = new THREE.Group(), tyre = new THREE.Mesh(wg, [SH.tyre, SH.rim, SH.rim]); tyre.castShadow = true; spin.add(tyre); steer.add(spin); root.add(steer); return { steer, spin }; });
  // headlight beam: always present (switching lights on and off would recompile every lit material), dark until used
  const beam = new THREE.SpotLight(0xfff1d6, 0, 60, 0.5, 0.55, 1.6); beam.position.set(xF - 0.1, 0.1, 0); beam.target.position.set(xF + 12, -spec.cgHeight - 0.3, 0); root.add(beam, beam.target);
  scene.add(root);
  let night = 0, lamps = false;
  return {
    root,
    // n: darkness 0..1; on: whether somebody is driving (parked cars keep their lamps off)
    setNight(n, on = true) { night = n; lamps = on && n > 0.3; mat.emissiveIntensity = lamps && !boxy ? 1.2 : 0; head.emissiveIntensity = lamps ? 3 : 0; beam.intensity = lamps ? 40 : 0; },
    // p, q: interpolated centre-of-mass position and orientation; car: the simulated Vehicle
    update(p, q, car) {
      root.position.copy(p); root.quaternion.copy(q);
      car.wheels.forEach((w, i) => { const v = wheels[i]; v.steer.position.set(w.mount.x, w.mount.y - (spec.susp.restLen - (w.contact ? w.x : 0)), w.mount.z); v.steer.rotation.y = -w.steer; v.spin.rotation.z = -w.angle; });
      tail.emissiveIntensity = car.input.brake > 0.05 && car.gear > 0 && lamps ? 2.8 : car.input.brake > 0.05 && car.gear > 0 && car.input.handbrake < 0.5 ? 2.8 : lamps ? 0.8 : 0;
    },
  };
}
