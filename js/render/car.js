// Grey-box car for the driving core: body and cabin boxes sized from the vehicle spec, lights, four wheels that
// follow the simulated suspension, steering and spin. The styled body from the look mockup replaces it in P2b.
import * as THREE from 'three';

export function createCarVisual(scene, spec, paint = 0x2f8f86) {
  const root = new THREE.Group(), b = spec.body, yBase = -spec.cgHeight;          // body frame origin is the centre of mass
  const M = (o) => new THREE.MeshStandardMaterial(o);
  const bodyMat = M({ color: paint, roughness: 0.4, metalness: 0.3 }), glass = M({ color: 0x0f1c24, roughness: 0.1, metalness: 0.8 }), dark = M({ color: 0x141618, roughness: 0.8 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; root.add(m); return m; };
  const lowH = 0.62, cabH = b.height - b.groundClearance - lowH;
  add(new THREE.BoxGeometry(b.length, lowH, b.width), bodyMat, 0, yBase + b.groundClearance + lowH / 2, 0);
  add(new THREE.BoxGeometry(b.length * 0.56, cabH, b.width * 0.9), glass, -b.length * 0.06, yBase + b.groundClearance + lowH + cabH / 2, 0);
  add(new THREE.BoxGeometry(b.length * 0.5, 0.05, b.width * 0.86), bodyMat, -b.length * 0.06, yBase + b.height, 0);
  add(new THREE.BoxGeometry(0.06, 0.16, b.width * 0.9), dark, b.length / 2, yBase + b.groundClearance + 0.12, 0);
  const tail = M({ color: 0x8a1014, emissive: 0xff1a12, emissiveIntensity: 0 }), head = M({ color: 0xf2efe4, emissive: 0xfff0cc, emissiveIntensity: 0.2 });
  for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.05, 0.14, 0.3), tail, -b.length / 2, yBase + b.groundClearance + 0.42, s * (b.width / 2 - 0.2)); add(new THREE.BoxGeometry(0.05, 0.14, 0.3), head, b.length / 2, yBase + b.groundClearance + 0.4, s * (b.width / 2 - 0.2)); }
  const wg = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, 0.18, 18); wg.rotateX(Math.PI / 2);
  const hub = new THREE.BoxGeometry(spec.wheelR * 1.5, 0.07, 0.19), rim = M({ color: 0xb5b8bd, roughness: 0.4, metalness: 0.6 });
  const wheels = [0, 1, 2, 3].map(() => { const steer = new THREE.Group(), spin = new THREE.Group(), tyre = new THREE.Mesh(wg, dark), bar = new THREE.Mesh(hub, rim); tyre.castShadow = true; spin.add(tyre, bar); steer.add(spin); root.add(steer); return { steer, spin }; });
  scene.add(root);
  return {
    root,
    // p, q: interpolated centre-of-mass position and orientation; car: the simulated Vehicle
    update(p, q, car) {
      root.position.copy(p); root.quaternion.copy(q);
      car.wheels.forEach((w, i) => { const v = wheels[i]; v.steer.position.set(w.mount.x, w.mount.y - (spec.susp.restLen - (w.contact ? w.x : 0)), w.mount.z); v.steer.rotation.y = -w.steer; v.spin.rotation.z = -w.angle; });
      tail.emissiveIntensity = car.input.brake > 0.05 && car.gear > 0 ? 2.5 : 0;
    },
  };
}
