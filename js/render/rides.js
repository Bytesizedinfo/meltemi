// The rides on screen: the rideable scooters (the traffic's own scooter model and material, js/render/fleet.js
// scooterKit), the boats (the set dressing's hull builder, js/render/dressing.js boatGeometry: the gozzi with a tiller,
// the coast guard RHIB with its tubes and the fast boat, both with a jockey seat at the console), the leads' open-face
// helmets on their head bones, the wakes, and the rider and helmsman poses on the Rocketbox characters.
// Draw calls: one batch for the scooters, their wheels and the helmets (main pass and the sun's shadow), one for the
// boats (main pass and the sea's reflection), one for all the wakes (main pass, layer 2): five, however many rides.
//   const RV = createRidesView(scene)
//   RV.addScooter() -> h; RV.addBoat(bt) -> h     bt: { kind: 'gozzo' | 'open', L, B, hull, accent, tubes?, jockey?, tiller? }
//   per frame: RV.begin(); RV.scooter(h, x, y, z, yaw, pitch, lean, spin, steer, colour); RV.boat(h, x, y, z, yaw, pitch, roll, far);
//     RV.helmet(look, colour) (a lead riding a scooter); RV.wake(slot, x, z, yaw, speed, beam, sternOff, now); RV.end(night)
//   await riderPose(look, kind, seat) -> pose     a seated, standing or astride pose, solved once per character and ride
//     kind ('scooter' | 'gozzo' | 'console') with two-bone reaches for hands and feet, kept inside the joint limits
//     (js/render/overlays.js clampRig); seat: the ride's own points (scooter: kit.seat, grips, floor; boats: from L)
//   putRider(look, pose, x, y, z, yaw, pitch, roll)   the character on the ride (bones from the pose, root on the seat)
// Nothing is allocated per frame.
import * as THREE from 'three';
import { scooterKit } from './fleet.js';
import { boatGeometry } from './dressing.js';
import { applyLampLight } from './lampmap.js';
import { loadClipFile } from './characters.js';
import { createClipBank, rigOf, clampRig } from './overlays.js';

const CAP_S = 48, CAP_B = 16, WAKES = 6, WN = 44;

export function createRidesView(scene) {
  const kit = scooterKit();
  // ---- the scooters' batch: body, wheel, room for two helmets ----
  const nv = (g) => g.attributes.position.count, ni = (g) => g.index.count;
  const probe = kit.helmet(dummyFit());
  const S = new THREE.BatchedMesh(CAP_S, nv(kit.body) + nv(kit.wheel) + nv(probe) * 4, ni(kit.body) + ni(kit.wheel) + ni(probe) * 4, kit.material);
  S.castShadow = true; S.receiveShadow = true; S.sortObjects = false; S.frustumCulled = false; S.layers.set(1);
  const gBody = S.addGeometry(kit.body), gWheel = S.addGeometry(kit.wheel), helmets = new Map();
  const white = new THREE.Color(1, 1, 1), C = new THREE.Color();
  for (let i = 0; i < CAP_S; i++) { const id = S.addInstance(gWheel); S.setColorAt(id, white); S.setVisibleAt(id, false); }
  // ---- the boats' batch (vertex colours; reflected in the sea, no shadow, as the moored boats) ----
  const bmat = applyLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
  const boatGeo = (bt, hi = true) => { const g = boatGeometry({ x: 0, z: 0, yaw: 0, ph: 0, lines: [], ...bt }, hi); g.deleteAttribute('aBob'); g.deleteAttribute('aBobW'); return g; };
  const sizeRef = boatGeo({ kind: 'open', L: 7, B: 2.6, hull: '#ffffff', accent: '#888888', tubes: '#333333', jockey: true });
  const B = new THREE.BatchedMesh(CAP_B * 2, Math.ceil(nv(sizeRef) * CAP_B * 1.5), Math.ceil(ni(sizeRef) * CAP_B * 1.5), bmat);
  B.castShadow = false; B.receiveShadow = true; B.sortObjects = false; B.frustumCulled = false; B.layers.set(0);
  const gStand = B.addGeometry(sizeRef);
  for (let i = 0; i < CAP_B; i++) { const id = B.addInstance(gStand); B.setColorAt(id, white); B.setVisibleAt(id, false); }
  // ---- the wakes: one ribbon per moving boat, in one mesh ----
  // after the ribbons, two spray sheets per boat at the bow (four vertices each)
  const SP0 = WAKES * WN * 2, wv = SP0 + WAKES * 8 + 32 * 4, wpos = new Float32Array(wv * 3), wcol = new Float32Array(wv * 4), wuv = new Float32Array(wv * 2), widx = [];
  for (let w = 0; w < WAKES; w++) for (let k = 0; k < WN - 1; k++) { const a = (w * WN + k) * 2; widx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (let w = 0; w < WAKES; w++) for (let q = 0; q < 2; q++) { const a = SP0 + w * 8 + q * 4; widx.push(a, a + 1, a + 2, a, a + 2, a + 3); }
  for (let q = 0; q < 32; q++) { const a = SP0 + WAKES * 8 + q * 4; widx.push(a, a + 1, a + 2, a, a + 2, a + 3); }   // lamps
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wpos, 3).setUsage(THREE.DynamicDrawUsage)); wg.setAttribute('color', new THREE.BufferAttribute(wcol, 4).setUsage(THREE.DynamicDrawUsage)); wg.setAttribute('uv', new THREE.BufferAttribute(wuv, 2).setUsage(THREE.DynamicDrawUsage)); wg.setIndex(widx);
  wg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const wmat = new THREE.MeshBasicMaterial({ map: foamTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const W = new THREE.Mesh(wg, wmat); W.layers.set(2); W.frustumCulled = false; W.renderOrder = 2;
  const trail = []; for (let w = 0; w < WAKES; w++) trail.push({ x: new Float32Array(WN), z: new Float32Array(WN), t: new Float32Array(WN), hw: new Float32Array(WN), k: new Float32Array(WN), hx: new Float32Array(WN), hz: new Float32Array(WN), n: 0, head: 0, used: false, lx: 1e9, lz: 1e9 });
  scene.add(S, B, W);
  for (const m of [S, B, W]) { m.matrixAutoUpdate = false; m.updateMatrix(); }
  S.perObjectFrustumCulled = false; B.perObjectFrustumCulled = false;   // a handful of instances: no per-pass culling of each
  // stand-ins at start, far below the island, so the shell compiles the three programs
  const M = new THREE.Matrix4(), Mw = new THREE.Matrix4(), Mr = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YZX'), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), Qh = new THREE.Quaternion(), Vh = new THREE.Vector3();
  S.setVisibleAt(0, true); S.setMatrixAt(0, M.makeTranslation(0, -500, 0)); B.setVisibleAt(0, true); B.setMatrixAt(0, M.makeTranslation(0, -500, 0));
  for (let i = 0; i < 6; i++) { wpos[i * 3 + 1] = -500; wcol[i * 4 + 3] = 1; }
  const boats = [];   // [{ geom }]
  // every ride keeps its own instances; a matrix is written only when its pose has changed, an instance hidden only when
  // its ride is not drawn this frame (the batches' textures are then left alone)
  let nextS = 1, nextB = 1, frameNo = 0;
  const handles = [];
  const base = (x, y, z, yaw, pitch, roll) => { E.set(roll, yaw, pitch); Q.setFromEuler(E); V.set(x, y, z); return M.compose(V, Q, ONE); };
  const same = (h, a, b, c, d, e, f, g, k, l) => { const L = h.last; if (L[0] === a && L[1] === b && L[2] === c && L[3] === d && L[4] === e && L[5] === f && L[6] === g && L[7] === k && L[8] === l) return true; L[0] = a; L[1] = b; L[2] = c; L[3] = d; L[4] = e; L[5] = f; L[6] = g; L[7] = k; L[8] = l; return false; };
  const show = (h, on) => { if (h.vis === on) return; h.vis = on; const mesh = h.kind === 'boat' ? B : S; for (const id of h.ids) mesh.setVisibleAt(id, on); };
  const handle = (kind, n) => { const h = { kind, ids: [], last: new Float64Array(9).fill(NaN), vis: false, seen: -1 }; if ((kind === 'boat' ? nextB : nextS) + n <= (kind === 'boat' ? CAP_B : CAP_S)) for (let i = 0; i < n; i++) h.ids.push(kind === 'boat' ? nextB++ : nextS++); else console.warn('rides: no room to draw another', kind); handles.push(h); return h; };
  // lamps: small camera-facing emissive marks drawn with the wakes (head and tail lamps of a ridden scooter, a boat's
  // navigation lights under way: red to port, green to starboard, white astern); nothing is lit by them
  const LAMPS = 32, LP0 = SP0 + WAKES * 8, lampAt = new Float32Array(LAMPS * 7); let nLamp = 0, prevLamp = 0;
  const lamp = (x, y, z, r, g, b, size) => { if (nLamp >= LAMPS) return; const o = nLamp++ * 7; lampAt[o] = x; lampAt[o + 1] = y; lampAt[o + 2] = z; lampAt[o + 3] = r; lampAt[o + 4] = g; lampAt[o + 5] = b; lampAt[o + 6] = size; };
  const LV = new THREE.Vector3();
  const local = (x, y, z) => LV.set(x, y, z).applyMatrix4(M);
  let wakeLive = true;

  const RV = {
    kit, meshes: [S, B, W],
    addScooter() { return handle('scooter', 3); },
    addBoat(bt) { const g = boatGeo(bt), gl = boatGeo(bt, false); const h = handle('boat', 1); h.geom = B.addGeometry(g); h.lo = B.addGeometry(gl); h.far = -1; h.L = bt.L; h.B = bt.B; g.dispose(); gl.dispose(); boats.push(h); return h; },
    // a lead's helmet: fitted to that character's head once (the head's vertices in its standing pose)
    helmetFor(look) {
      let h = helmets.get(look); if (h) return h;
      const fit = headFit(look); let geom = -1;
      try { geom = S.addGeometry(kit.helmet(fit.fit)); } catch (e) { console.warn('rides: no room for another helmet', e); }   // room for four
      h = handle('helmet', 1); h.geom = geom; h.q0i = fit.q0i; h.head = geom >= 0 ? fit.head : null; if (geom >= 0) S.setGeometryIdAt(h.ids[0], geom); helmets.set(look, h); return h;
    },
    begin() { frameNo++; nLamp = 0; },
    // lampK: 0 off, else the lamps' strength (ridden: the dipped beam by day as the law asks, brighter after dark)
    scooter(h, x, y, z, yaw, pitch, lean, spin, steer, colour, lampK = 0, braking = false) {
      h.seen = frameNo; show(h, true);
      const moved = !same(h, x, y, z, yaw, pitch, lean, spin, steer, colour);
      if (moved || lampK) base(x, y, z, yaw, pitch, lean);
      if (moved) {
        S.setGeometryIdAt(h.ids[0], gBody); S.setMatrixAt(h.ids[0], M); S.setColorAt(h.ids[0], C.setHex(colour));
        const ang = -spin / kit.wheelR;
        for (let i = 0; i < 2; i++) { const w = kit.wheels[i]; Mw.makeRotationY(i === 0 ? -steer : 0).multiply(Mr.makeRotationZ(ang)); Mw.setPosition(w[0], w[1], w[2]); Mw.premultiply(M); S.setGeometryIdAt(h.ids[1 + i], gWheel); S.setMatrixAt(h.ids[1 + i], Mw); }
      }
      if (lampK) { const p = local(0.43, 0.947, 0); lamp(p.x, p.y, p.z, 1.3 * lampK, 1.22 * lampK, 1.0 * lampK, 0.11); const t = local(-0.93, 0.6, 0), tk = braking ? 1.6 : 1; lamp(t.x, t.y, t.z, 0.85 * Math.min(1, lampK) * tk, 0.02, 0.02, 0.07); }
    },
    helmet(look, colour) {
      const h = RV.helmetFor(look); if (!h.head) return;
      h.seen = frameNo; show(h, true);
      h.head.updateWorldMatrix(true, false); h.head.matrixWorld.decompose(Vh, Qh, V); Qh.multiply(h.q0i); M.compose(Vh, Qh, ONE); S.setMatrixAt(h.ids[0], M);
      if (h.colour !== colour) { h.colour = colour; S.setColorAt(h.ids[0], C.setHex(colour)); }
    },
    // far: the coarse hull (as the moored boats beyond about 40 m); lights: the navigation lights' strength (0 off)
    boat(h, x, y, z, yaw, pitch, roll, far = false, lights = 0) {
      h.seen = frameNo; show(h, true);
      const lod = far ? 1 : 0; if (lod !== h.far) { h.far = lod; B.setGeometryIdAt(h.ids[0], far ? h.lo : h.geom); }
      const moved = !same(h, x, y, z, yaw, pitch, roll, 0, 0, 0);
      if (moved || lights) base(x, y, z, yaw, pitch, roll);
      if (moved) B.setMatrixAt(h.ids[0], M);
      if (lights) { const L = h.L || 6, Bm = h.B || 2.5, k = lights;
        let p = local(L * 0.36, 0.95, -Bm * 0.42); lamp(p.x, p.y, p.z, 0.95 * k, 0.03 * k, 0.03 * k, 0.09);
        p = local(L * 0.36, 0.95, Bm * 0.42); lamp(p.x, p.y, p.z, 0.03 * k, 0.85 * k, 0.3 * k, 0.09);
        p = local(-L * 0.48, 1.1, 0); lamp(p.x, p.y, p.z, 1.2 * k, 1.15 * k, 1.05 * k, 0.09); }
    },
    // a boat's wake: samples dropped at the stern as it moves; each strip widens behind it (the Kelvin wedge) and fades
    wake(slot, x, z, yaw, speed, beam, sternOff, now, spray = 0, bowOff = 0) {
      const T = trail[slot]; if (!T) return; T.used = true;
      const fx = Math.cos(yaw), fz = -Math.sin(yaw), sx = x - fx * sternOff, sz = z - fz * sternOff;
      if (speed > 0.4 && Math.hypot(sx - T.lx, sz - T.lz) > 1.4) {
        const i = T.head; T.x[i] = sx; T.z[i] = sz; T.t[i] = now; T.hw[i] = beam * 0.5; T.k[i] = Math.min(1, speed / 6); T.hx[i] = fx; T.hz[i] = fz;
        T.head = (i + 1) % WN; T.n = Math.min(WN, T.n + 1); T.lx = sx; T.lz = sz;
      }
      T.now = now; T.sx = sx; T.sz = sz; T.fx = fx; T.fz = fz; T.speed = speed; T.beam = beam; T.spray = spray; T.bx = x + fx * bowOff * 0.55; T.bz = z + fz * bowOff * 0.55;
    },
    // night 0..1 (ctx.env.night): the foam is unlit white, so it is dimmed after dark
    // the scooters' batch casts the sun's shadow only while one of them is near the camera
    shadows(on) { S.castShadow = on; },
    end(night = 0, camera = null) {
      const lum = 1 - 0.85 * Math.min(1, Math.max(0, night));
      for (const h of handles) if (h.seen !== frameNo && h.vis) show(h, false);
      // the wakes, the spray and the lamps: rebuilt only while there is something to draw (and once more to clear it)
      let any = nLamp > 0 || prevLamp > 0; for (let w = 0; w < WAKES && !any; w++) { const T = trail[w]; if (T.used && (T.speed > 0.3 || (T.n && T.now - T.t[(T.head - 1 + WN) % WN] < 15))) any = true; }
      W.visible = any || wakeLive; if (!any && !wakeLive) { for (let w = 0; w < WAKES; w++) trail[w].used = false; return; }
      wakeLive = any; prevLamp = nLamp;
      // the wake ribbons, newest first (the first pair at the stern itself)
      for (let w = 0; w < WAKES; w++) {
        const T = trail[w], v0 = w * WN * 2; let along = 0, px = 0, pz = 0;
        for (let k = 0; k < WN; k++) {
          let x, z, hx, hz, hw, a;
          if (!T.used || k > T.n) { for (let s = 0; s < 2; s++) { const v = v0 + k * 2 + s; wpos[v * 3 + 1] = -500; wcol[v * 4 + 3] = 0; } continue; }
          if (k === 0) { x = T.sx; z = T.sz; hx = T.fx; hz = T.fz; hw = T.beam * 0.45; a = Math.min(1, T.speed / 5) * 0.8; }
          else { const i = (T.head - k + WN) % WN, age = T.now - T.t[i]; x = T.x[i]; z = T.z[i]; hx = T.hx[i]; hz = T.hz[i]; hw = T.hw[i] * 0.8 + age * (0.15 + 0.55 * T.k[i]); a = T.k[i] * Math.max(0, 1 - age / (5 + 9 * T.k[i])) * 0.75; }
          if (k) along += Math.hypot(x - px, z - pz); px = x; pz = z;
          for (let s = 0; s < 2; s++) { const sg = s ? 1 : -1, v = v0 + k * 2 + s; wpos[v * 3] = x - hz * hw * sg; wpos[v * 3 + 1] = 0.035; wpos[v * 3 + 2] = z + hx * hw * sg; wcol[v * 4] = wcol[v * 4 + 1] = wcol[v * 4 + 2] = lum; wcol[v * 4 + 3] = a; wuv[v * 2] = s; wuv[v * 2 + 1] = along / 7; }
        }
        // the spray: a sheet thrown out and back from each bow shoulder, as high and bright as the bow's spray
        for (let q = 0; q < 2; q++) { const sg = q ? 1 : -1, v0s = SP0 + w * 8 + q * 4, on = T.used && T.spray > 0.08, a = on ? Math.min(0.9, T.spray) : 0;
          const rx = -T.fz * sg, rz = T.fx * sg, bx = on ? T.bx + rx * T.beam * 0.42 : 0, bz = on ? T.bz + rz * T.beam * 0.42 : 0, out = 0.6 + 1.6 * a, back = 1.5 + 3 * a, up = 0.15 + 0.9 * a;
          const P = [[bx, 0.25, bz, 0, 0], [bx + rx * out * 0.5 - T.fx * back * 0.2, 0.25 + up, bz + rz * out * 0.5 - T.fz * back * 0.2, 1, 0], [bx + rx * out - T.fx * back, 0.05 + up * 0.4, bz + rz * out - T.fz * back, 1, 1], [bx - T.fx * back * 0.6, 0.05, bz - T.fz * back * 0.6, 0, 1]];
          for (let k = 0; k < 4; k++) { const v = v0s + k, p = P[k]; wpos[v * 3] = p[0]; wpos[v * 3 + 1] = on ? p[1] : -500; wpos[v * 3 + 2] = p[2]; wcol[v * 4] = wcol[v * 4 + 1] = wcol[v * 4 + 2] = lum; wcol[v * 4 + 3] = k === 0 ? a : a * 0.55; wuv[v * 2] = p[3] * 0.5; wuv[v * 2 + 1] = p[4] * 0.4 + T.now * 0.7; } }
        T.used = false;
      }
      // lamps: quads facing the camera
      const cx = camera ? camera.position.x : 0, cz = camera ? camera.position.z : 0;
      for (let i = 0; i < LAMPS; i++) {
        const v0 = LP0 + i * 4;
        if (i >= nLamp) { for (let k = 0; k < 4; k++) { wpos[(v0 + k) * 3 + 1] = -500; wcol[(v0 + k) * 4 + 3] = 0; } continue; }
        const o = i * 7, x = lampAt[o], y = lampAt[o + 1], z = lampAt[o + 2], sz = lampAt[o + 6];
        let dx = x - cx, dz = z - cz; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl; const rx = -dz * sz, rz = dx * sz;
        for (let k = 0; k < 4; k++) { const v = v0 + k, sx = k === 0 || k === 3 ? -1 : 1, sy = k < 2 ? -1 : 1; wpos[v * 3] = x + rx * sx; wpos[v * 3 + 1] = y + sz * sy; wpos[v * 3 + 2] = z + rz * sx; wcol[v * 4] = lampAt[o + 3]; wcol[v * 4 + 1] = lampAt[o + 4]; wcol[v * 4 + 2] = lampAt[o + 5]; wcol[v * 4 + 3] = 1; wuv[v * 2] = 0.5; wuv[v * 2 + 1] = 0.995; }
      }
      wg.attributes.position.needsUpdate = true; wg.attributes.color.needsUpdate = true; wg.attributes.uv.needsUpdate = true;
    },
    stats: () => ({ rideInstances: handles.filter((h) => h.vis).length, rideLamps: nLamp }),
  };
  return RV;
}

// ---- foam: soft streaks, white with alpha ----
function foamTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), d = g.createImageData(64, 128);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = new Float32Array(64 * 128); for (let k = 0; k < 160; k++) { const x = rnd() * 64, y = rnd() * 128, r = 1 + rnd() * 2.5; for (let j = -6; j <= 6; j++) for (let i = -4; i <= 4; i++) { const px = Math.floor(x + i) & 63, py = Math.floor(y + j) & 127, f = Math.max(0, 1 - (i * i) / (r * r) - (j * j) / (r * r * 4)); n[py * 64 + px] += f * 0.5; } }
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = (x + 0.5) / 64, edge = Math.sin(Math.PI * u) ** 0.6, v = Math.min(1, n[y * 64 + x]) * (0.45 + 0.55 * edge) * (0.55 + 0.45 * (1 - Math.abs(u - 0.5) * 1.2)), k = (y * 64 + x) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = 255; d.data[k + 3] = Math.round(255 * v); }
  for (let y = 0; y < 4; y++) for (let x = 0; x < 64; x++) d.data[(y * 64 + x) * 4 + 3] = 255;   // a solid strip at the top (v near 1): the lamps
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
// a head-sized ellipsoid of points (the helmet's vertex count does not depend on the head; this sizes the batch)
function dummyFit() { const v = []; for (let i = 0; i < 200; i++) { const a = i * 2.4, b = (i / 200) * Math.PI; v.push(new THREE.Vector3(Math.sin(b) * Math.cos(a) * 0.08, Math.cos(b) * 0.12 + 0.05, Math.sin(b) * Math.sin(a) * 0.1)); } return { verts: v, brow: new THREE.Vector3(0, 0.1, 0.09), jaw: new THREE.Vector3(0.06, 0.02, 0.03), chin: new THREE.Vector3(0, -0.05, 0.08) }; }

// ---- the head's fit for the helmet: the vertices the head bones carry, in an upright frame at the head bone, taken
// from the character standing as it is now (js/render/fleet.js's helmet builder works in that frame) ----
function headFit(look) {
  const root = look.root, save = { p: root.position.clone(), q: root.quaternion.clone() };
  root.position.set(0, 0, 0); root.quaternion.identity(); root.updateMatrixWorld(true);
  let head = null; look.model.traverse((o) => { if (o.isBone && /Bip0[12]_Head$/.test(o.name)) head = o; });
  const out = { fit: dummyFit(), q0i: new THREE.Quaternion(), head };
  if (head) {
    const Hb = head.getWorldPosition(new THREE.Vector3()), q0 = head.getWorldQuaternion(new THREE.Quaternion()), hv = [], v = new THREE.Vector3();
    const headBones = new Set(); head.traverse((o) => { if (o.isBone) headBones.add(o); });
    look.model.traverse((m) => { if (!m.isSkinnedMesh) return; const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, n = m.geometry.attributes.position.count;
      for (let i = 0; i < n; i++) { let bw = 0, bi = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } } if (!headBones.has(m.skeleton.bones[bi])) continue; m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); hv.push(v.clone().sub(Hb)); } });
    const lm = (n) => { let b = null; look.model.traverse((o) => { if (o.isBone && o.name.endsWith(n)) b = o; }); return b ? b.getWorldPosition(new THREE.Vector3()).sub(Hb) : null; };
    if (hv.length > 50) out.fit = { verts: hv, brow: lm('_MMiddleEyebrow'), jaw: lm('_LMasseter'), chin: lm('_MBottomLip') };
    out.q0i.copy(q0).invert();
  }
  root.position.copy(save.p); root.quaternion.copy(save.q); root.updateMatrixWorld(true);
  return out;
}

// ---- rider and helmsman poses ----
const banks = {};
const bankFor = (sex) => banks[sex] || (banks[sex] = loadClipFile(`anim_${sex}_fight`).then(createClipBank));
const V3 = () => new THREE.Vector3();
const wp = (b) => b.getWorldPosition(V3());
function rotateWorld(bone, q) { const qw = new THREE.Quaternion(), qp = new THREE.Quaternion(); bone.getWorldQuaternion(qw); bone.parent.getWorldQuaternion(qp); bone.quaternion.copy(qp.invert().multiply(q.clone().multiply(qw))); bone.updateMatrixWorld(true); }
const aim = (bone, from, to) => rotateWorld(bone, new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()));
function twoBone(a, b, c, target, pole) {
  const A = wp(a), Bp = wp(b), Cp = wp(c), l1 = A.distanceTo(Bp), l2 = Bp.distanceTo(Cp);
  const d = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, A.distanceTo(target))), dir = target.clone().sub(A).normalize();
  const pl = pole.clone().sub(A); pl.sub(dir.clone().multiplyScalar(pl.dot(dir))).normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), Ej = A.clone().addScaledVector(dir, x).addScaledVector(pl, h);
  aim(a, Bp.clone().sub(A), Ej.clone().sub(A)); const B2 = wp(b), C2 = wp(c); aim(b, C2.clone().sub(B2), A.clone().addScaledVector(dir, d).sub(B2));
}
// curl a hand's fingers round a bar (the sign that closes the hand found by trying both ways)
function grip(bone, side, axis) {
  for (const n of ['1', '2', '3', '4']) {
    const ch = [bone(`Bip01_${side}_Finger${n}`), bone(`Bip01_${side}_Finger${n}1`), bone(`Bip01_${side}_Finger${n}2`)]; if (ch.some((b) => !b)) continue;
    const base = wp(bone(`Bip01_${side}_Hand`)), q0 = ch[0].quaternion.clone();
    rotateWorld(ch[0], new THREE.Quaternion().setFromAxisAngle(axis, 0.4)); const dp = wp(ch[2]).distanceTo(base); ch[0].quaternion.copy(q0); ch[0].updateMatrixWorld(true);
    rotateWorld(ch[0], new THREE.Quaternion().setFromAxisAngle(axis, -0.4)); const dm = wp(ch[2]).distanceTo(base); ch[0].quaternion.copy(q0); ch[0].updateMatrixWorld(true);
    const sg = dp < dm ? 1 : -1; [1.1, 1.25, 0.8].forEach((a, i) => rotateWorld(ch[i], new THREE.Quaternion().setFromAxisAngle(axis, sg * a)));
  }
}

// kind 'scooter': seated (sit_idle), the trunk leaned to the bars, hands on the grips, feet on the floorboard;
// 'gozzo': standing at the tiller (idle), the right hand on it; 'console': astride the jockey seat, hands on the wheel.
// seat (ride frame: x forward, y up, z right): { pelvis: [x, y, z] (seated) or stand: [x, y, z] (feet), hands: [[x, y, z]
// left, right] (null: as the clip has it), feet: [[x, y, z] left, right] (null: as the clip), lean (trunk forward) }
export async function riderPose(look, kind, seat) {
  const sex = look.root.userData.avatar && look.root.userData.avatar[0] === 'f' ? 'f' : 'm';
  await look.loadExtras(); const bank = await bankFor(sex).catch(() => null);
  const root = look.root, save = { p: root.position.clone(), q: root.quaternion.clone(), vis: root.visible };
  root.position.set(0, 0, 0); root.quaternion.identity();
  const seated = kind !== 'gozzo';
  look.play(seated ? 'sit_idle' : 'idle', 0); look.mixer.update(0.6); look.mixer.update(0.01); root.updateMatrixWorld(true);
  const bones = new Map(); look.model.traverse((o) => { if (o.isBone) bones.set(o.name, o); }); const bone = (n) => bones.get(n) || null;
  const pelvis = bone('Bip01_Pelvis'), P = wp(pelvis), lfoot = bone('Bip01_L_Foot');
  // the ride frame to the character's (it faces +z, its left is +x): x_c = -z_r, z_c = x_r, about the root's offset
  let T;
  if (seated) T = new THREE.Vector3(seat.pelvis[0] - P.z, seat.pelvis[1] - P.y, seat.pelvis[2] + P.x);
  else { const fy = Math.min(wp(lfoot).y, wp(bone('Bip01_R_Foot')).y) - 0.08; T = new THREE.Vector3(seat.stand[0], seat.stand[1] - fy - 0.0, seat.stand[2]); }
  const toC = (p) => new THREE.Vector3(-(p[2] - T.z), p[1] - T.y, p[0] - T.x);
  const X = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
  const spine = bone('Bip01_Spine1') || bone('Bip01_Spine'), neck = bone('Bip01_Neck');
  if (seat.lean && spine) { rotateWorld(spine, new THREE.Quaternion().setFromAxisAngle(X, seat.lean)); if (neck) rotateWorld(neck, new THREE.Quaternion().setFromAxisAngle(X, -seat.lean * 0.85)); }
  if (seat.feet) for (const [side, i, s] of [['L', 0, 1], ['R', 1, -1]]) {
    const th = bone(`Bip01_${side}_Thigh`), ca = bone(`Bip01_${side}_Calf`), ft = bone(`Bip01_${side}_Foot`), toe = bone(`Bip01_${side}_Toe0`); if (!th || !ca || !ft) continue;
    twoBone(th, ca, ft, toC(seat.feet[i]), wp(th).add(new THREE.Vector3(s * (seat.astride ? 0.5 : 0.15), 0.4, 1)));
    if (toe) { const f = wp(toe).sub(wp(ft)), want = new THREE.Vector3(f.x, 0, f.z).normalize().multiplyScalar(Math.hypot(f.x, f.z)); want.y = -0.075; aim(ft, f, want); }
  }
  if (seat.hands) for (const [side, i, s] of [['L', 0, 1], ['R', 1, -1]]) {
    const G = seat.hands[i]; if (!G) continue;
    const up = bone(`Bip01_${side}_UpperArm`), fore = bone(`Bip01_${side}_Forearm`), hand = bone(`Bip01_${side}_Hand`); if (!up || !fore || !hand) continue;
    const g = toC(G), Ldes = FWD.clone().multiplyScalar(0.8).addScaledVector(UP, -0.6).normalize();
    twoBone(up, fore, hand, g.clone().addScaledVector(Ldes, -0.07).addScaledVector(UP, 0.03), wp(up).add(new THREE.Vector3(s * 0.6, -0.55, -0.35)));
    const f2 = bone(`Bip01_${side}_Finger2`); if (f2) aim(hand, wp(f2).sub(wp(hand)), Ldes);
    grip(bone, side, X.clone().multiplyScalar(-s));
  }
  root.updateMatrixWorld(true);
  if (bank) clampRig(rigOf(look, bank));
  // the snapshot: every bone's local rotation, and the root bone's position (the clip lowers the pelvis to sit)
  const list = [], q = [], bip = bone('Bip01');
  for (const b of bones.values()) { list.push(b); q.push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); }
  const pose = { kind, bones: list, q: new Float32Array(q), bipPos: bip ? bip.position.clone() : null, bip, T };
  root.position.copy(save.p); root.quaternion.copy(save.q); root.visible = save.vis; root.updateMatrixWorld(true);
  return pose;
}
// the character on the ride: bones from the pose, the root where the pose put it on the ride's frame at (x, y, z)
const RQ = new THREE.Quaternion(), RE = new THREE.Euler(0, 0, 0, 'YZX'), RV3 = new THREE.Vector3(), FACE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
export function putRider(look, pose, x, y, z, yaw, pitch, roll) {
  const L = pose.bones, qq = pose.q;
  for (let i = 0; i < L.length; i++) L[i].quaternion.set(qq[i * 4], qq[i * 4 + 1], qq[i * 4 + 2], qq[i * 4 + 3]);
  if (pose.bip && pose.bipPos) pose.bip.position.copy(pose.bipPos);
  RE.set(roll, yaw, pitch); RQ.setFromEuler(RE);
  RV3.copy(pose.T).applyQuaternion(RQ);
  look.root.position.set(x + RV3.x, y + RV3.y, z + RV3.z); look.root.quaternion.copy(RQ).multiply(FACE);
  look.root.updateMatrixWorld(true);
}
