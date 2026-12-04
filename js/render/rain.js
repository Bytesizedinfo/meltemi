// Rain: streaks falling through a box round the camera, one draw call (instanced quads) on layer 2, so the sea's
// reflection pass never draws it, and no shadow. Each streak is a thin quad along the drop's velocity (the fall speed of a
// 2 mm drop, js/sim/weather.js wx_drop_v from Gunn and Kinzer, plus the wind), as long as the drop moves in a 1/40 s
// exposure, turned to face the camera. The streaks' places wrap round the box in the vertex shader as the camera moves and
// time passes (nothing is moved on the CPU). The number drawn follows the rain; they take the sky's brightness by day and
// the street lamps' light after dark (the lamp map at the streak, js/render/lampmap.js lampPoint), so at night they show
// where the lamps are. The mesh leaves the scene when it is dry (it costs nothing then).
//   const R = createRain(scene)   R.update(camera, rain 0..1, wind { speed, dir }, skyLight, dt)   R.mesh, R.stats()
import * as THREE from 'three';
import { pv } from '../sim/params.js';
import { LAMP_POINT_GLSL, LAMP_U, LAMPMAP_ON } from './lampmap.js';

const MAX = 9000, BOX = [34, 24, 34];
export function createRain(scene) {
  const base = new THREE.InstancedBufferGeometry();
  base.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); base.setIndex([0, 1, 2, 1, 3, 2]);
  const seed = new Float32Array(MAX * 4); let s = 12345; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < MAX; i++) { seed[i * 4] = rnd() * BOX[0]; seed[i * 4 + 1] = rnd() * BOX[1]; seed[i * 4 + 2] = rnd() * BOX[2]; seed[i * 4 + 3] = rnd(); }
  base.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); base.instanceCount = 0;
  const U = { uBox: { value: new THREE.Vector3(...BOX) }, uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(0, -pv('wx_drop_v'), 0) }, uT: { value: 0 }, uSky: { value: 0.5 }, uA: { value: 0.3 } };
  if (LAMPMAP_ON) for (const k of ['tLampIdx', 'tLampSrc', 'uLampWin', 'uLampLv', 'uLampCol']) U[k] = LAMP_U[k];
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,   // (a streak's winding depends on the view)
    vertexShader: `uniform vec3 uBox, uCam, uVel; uniform float uT, uSky; attribute vec4 aSeed; varying float vA; varying vec3 vC;
    ${LAMPMAP_ON ? LAMP_POINT_GLSL : ''}
    void main() {
      vec3 v = uVel * (0.85 + 0.3 * aSeed.w), o = uCam - vec3(0.5, 0.4, 0.5) * uBox, p = o + mod(aSeed.xyz + v * uT - o, uBox);
      float len = length(v) / 25.0; vec3 dv = v / max(length(v), 1e-3), toCam = cameraPosition - p; float dc = length(toCam);
      vec3 side = normalize(cross(dv, toCam / max(dc, 1e-3))) * (0.005 + 0.0016 * dc);   // a little wider far off, so a far streak is still a pixel
      vec3 w = p + side * position.x - dv * len * position.y;
      vA = (1.0 - position.y * 0.7) * smoothstep(0.8, 2.5, dc) * (1.0 - smoothstep(12.0, 17.0, dc)) * (0.55 + 0.45 * aSeed.w);
      vC = vec3(uSky * 1.35) ${LAMPMAP_ON ? '+ lampPoint(p) * 0.35' : ''};
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`,
    fragmentShader: `uniform float uA; varying float vA; varying vec3 vC;
    void main() { gl_FragColor = vec4(vC * vec3(0.92, 0.95, 1.0), vA * uA);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Mesh(base, mat); mesh.frustumCulled = false; mesh.layers.set(2); mesh.renderOrder = 20; mesh.name = 'rain';
  scene.add(mesh);   // at start, so the shell compiles its program; it leaves the scene when the rain stops
  let inScene = true, t = 0, warm = 3;
  return {
    mesh,
    update(camera, rain, wind, sky, dt) {
      const n = Math.round(MAX * Math.min(1, Math.max(0, rain)));
      if (warm > 0) warm--;
      const on = n > 0 || warm > 0;
      if (on !== inScene) { if (on) scene.add(mesh); else scene.remove(mesh); inScene = on; }
      if (!on) return;
      base.instanceCount = n; t = (t + dt) % 1000;
      U.uT.value = t; U.uCam.value.copy(camera.position);
      const wv = wind ? Math.min(25, wind.speed) * 0.9 : 0, wd = wind ? wind.dir : 0;   // drops ride the wind
      U.uVel.value.set(Math.cos(wd) * wv, -pv('wx_drop_v'), Math.sin(wd) * wv);
      U.uSky.value = sky; U.uA.value = 0.2 + 0.25 * Math.min(1, rain);
    },
    stats: () => ({ rainStreaks: inScene ? base.instanceCount : 0 }),
  };
}
