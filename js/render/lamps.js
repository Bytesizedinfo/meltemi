// Street lamps on screen. Following the research ("lamps beyond a handful near the camera should be emissive meshes,
// glow sprites and baked pools of light"): every lamp is an instanced fitting (iron pole or wall bracket and a
// lantern), a glow sprite, and a pool of warm light draped over the ground beneath it (one merged mesh). Their light
// on walls, ground, people and cars comes from the lamp map (js/render/lampmap.js, driven by js/game/systems/light.js):
// the pools then show only beyond the map's window, far from the camera. Under ?nolampmap the three lamps nearest the
// camera are real lights instead, as before. Colour 3000 K; output follows darkness and Campania's late-night dimming
// (js/sim/world/lamps.js).
//   const L = createLamps(scene, lamps, isl); L.update(camera, darkness, level)
//   L.list   the lamps, each with its lantern's centre (hx, hy, hz);  L.keepPools(on)  pools inside the map's window too
import * as THREE from 'three';
import { pv } from '../sim/params.js';
import { LAMPMAP_ON, LAMP_U } from './lampmap.js';

// Tanner Helland's fit of black-body colour (sRGB, 0..1)
export function kelvin(K) {
  const t = K / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [r, g, b].map((v) => Math.min(255, Math.max(0, v)) / 255);
}
function radialTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, a] of stops) gr.addColorStop(o, `rgba(255,255,255,${a})`); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function createLamps(scene, lamps, isl) {
  const warm = new THREE.Color().setRGB(...kelvin(pv('lamp_cct')), THREE.SRGBColorSpace), P1 = pv('lux_p')[0];
  // ---- fittings ----
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d2326, roughness: 0.6, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xd9d4c6, roughness: 0.3, emissive: warm, emissiveIntensity: 0 });
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 1, 6).translate(0, 0.5, 0), armGeo = new THREE.BoxGeometry(0.05, 0.05, 0.6).translate(0, 0, 0.3), headGeo = new THREE.BoxGeometry(0.3, 0.42, 0.3);
  const poles = lamps.filter((l) => !l.wall), arms = lamps.filter((l) => l.wall);
  const im = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = n; m.castShadow = false; m.receiveShadow = true; scene.add(m); return m; };
  const poleM = im(poleGeo, iron, poles.length), armM = im(armGeo, iron, arms.length), headM = im(headGeo, glass, lamps.length);
  const o = new THREE.Object3D(), heads = [];
  poles.forEach((l, i) => { o.position.set(l.x, l.y - 0.1, l.z); o.rotation.set(0, 0, 0); o.scale.set(1, l.h + 0.1, 1); o.updateMatrix(); poleM.setMatrixAt(i, o.matrix); });
  arms.forEach((l, i) => { o.position.set(l.x, l.y + l.h + 0.25, l.z); o.rotation.set(0, l.yaw, 0); o.scale.set(1, 1, 1); o.updateMatrix(); armM.setMatrixAt(i, o.matrix); });
  lamps.forEach((l, i) => {
    const hx = l.wall ? l.x + Math.sin(l.yaw) * 0.6 : l.x, hz = l.wall ? l.z + Math.cos(l.yaw) * 0.6 : l.z, hy = l.y + l.h + (l.wall ? 0.05 : 0.2);
    o.position.set(hx, hy, hz); o.rotation.set(0, l.yaw, 0); o.scale.set(1, 1, 1); o.updateMatrix(); headM.setMatrixAt(i, o.matrix); heads.push([hx, hy, hz]);
  });
  // ---- glow sprites at the lanterns ----
  const gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.Float32BufferAttribute(heads.flat(), 3));
  const glowMat = new THREE.PointsMaterial({ map: radialTexture([[0, 1], [0.2, 0.55], [1, 0]]), color: warm, size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const glow = new THREE.Points(gp, glowMat); glow.layers.set(2); glow.frustumCulled = false; scene.add(glow);
  // ---- pools of light, draped over the ground (7 x 7 grid each), brightness by lighting class ----
  const N = 7, Pp = [], Up = [], Kp = [], Ip = [];
  for (const l of lamps) {
    const R = l.h * 1.7, w = l.lux / P1, base = Pp.length / 3;
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const u = a / (N - 1), v = b / (N - 1), x = l.fx + (u - 0.5) * 2 * R, z = l.fz + (v - 0.5) * 2 * R; Pp.push(x, isl.height(x, z) + 0.07, z); Up.push(u, v); Kp.push(w, w, w); }
    for (let a = 0; a < N - 1; a++) for (let b = 0; b < N - 1; b++) { const i0 = base + a * N + b; Ip.push(i0, i0 + 1, i0 + N, i0 + 1, i0 + N + 1, i0 + N); }
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(Up, 2)); pg.setAttribute('color', new THREE.Float32BufferAttribute(Kp, 3)); pg.setIndex(Ip);
  const poolMat = new THREE.MeshBasicMaterial({ map: radialTexture([[0, 1], [0.35, 0.6], [0.7, 0.18], [1, 0]]), vertexColors: true, color: new THREE.Color(0, 0, 0), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const pools = new THREE.Mesh(pg, poolMat); pools.layers.set(2); pools.frustumCulled = false; scene.add(pools);
  // with the lamp map, a pool fades out over its last 16 m inside the map's window (the map lights the ground there),
  // unless keepPools(true): some ground the pools fall on does not take the lamp term yet
  const keep = { value: 0 };
  if (LAMPMAP_ON) poolMat.onBeforeCompile = (sh) => {
    sh.uniforms.uLampWin = LAMP_U.uLampWin; sh.uniforms.uPoolKeep = keep;
    sh.vertexShader = 'varying vec2 vPoolW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPoolW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = 'uniform vec4 uLampWin; uniform float uPoolKeep; varying vec2 vPoolW;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 c = vPoolW / uLampWin.w - uLampWin.xy; float m = min(min(c.x, c.y), min(uLampWin.z - c.x, uLampWin.z - c.y)); diffuseColor.rgb *= max(uPoolKeep, clamp(1.0 - m / 16.0, 0.0, 1.0)); }`);
  };
  // ---- without the lamp map: three real lights at the lamps nearest the camera ----
  const lights = LAMPMAP_ON ? [] : [0, 1, 2].map(() => { const pl = new THREE.PointLight(warm, 0, 24, 2); scene.add(pl); return pl; });
  let tick = 0;
  return {
    count: lamps.length, poolMesh: pools, keepPools(on) { keep.value = on ? 1 : 0; }, list: lamps.map((l, i) => ({ ...l, hx: heads[i][0], hy: heads[i][1], hz: heads[i][2] })),
    // darkness 0..1 (the sky's), level: the share of full output (late-night dimming)
    update(camera, darkness, level) {
      const on = darkness > 0.12 ? Math.min(1, (darkness - 0.12) / 0.25) * level : 0;
      glass.emissiveIntensity = 2.6 * on; glowMat.opacity = 0.75 * on; poolMat.color.copy(warm).multiplyScalar(0.42 * on);
      glow.visible = pools.visible = on > 0;
      if (on <= 0) { for (const pl of lights) pl.intensity = 0; return; }
      if (!lights.length || tick++ % 10) return;
      // the nearest three lamps (a plain scan: a few hundred lamps, every tenth frame)
      const cx = camera.position.x, cz = camera.position.z, best = [];
      lamps.forEach((l, i) => { const d = (l.x - cx) ** 2 + (l.z - cz) ** 2; if (d < 3600) best.push([d, i]); });
      best.sort((a, b) => a[0] - b[0]);
      lights.forEach((pl, k) => { const e = best[k]; if (!e) { pl.intensity = 0; return; } const l = lamps[e[1]], hd = heads[e[1]]; pl.position.set(hd[0], hd[1] - 0.25, hd[2]); pl.intensity = 0.55 * (l.lux / P1) * l.h * l.h * on; });
    },
  };
}
