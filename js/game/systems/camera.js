// The camera: behind the played lead's car, eased, looking a little ahead (further back for the taller 4x4); on foot,
// an orbit behind the lead's shoulder that the mouse turns (click for pointer lock) and that otherwise settles behind
// the walking direction.
// Publishes: ctx.cam { yaw, pitch, look, init } (walking is relative to cam.yaw; set cam.init = false to cut to the
//   new view instead of easing into it), ctx.focus (the point the camera follows: the scenery and the sun's shadows
//   follow it, systems/world.js)
// Reads: ctx.lead() (systems/leads.js) and its car's interpolated pose (systems/vehicles.js).
import * as THREE from 'three';

export function create(ctx) {
  const { isl, camera, canvas } = ctx;
  const cam = ctx.cam = { yaw: 0, pitch: 0.12, look: false, init: false };
  canvas.addEventListener('click', () => { if (canvas.requestPointerLock) canvas.requestPointerLock(); });
  document.addEventListener('pointerlockchange', () => { cam.look = document.pointerLockElement === canvas; });
  addEventListener('mousemove', (e) => { if (!cam.look) return; cam.yaw -= e.movementX * 0.0025; cam.pitch = Math.max(-0.35, Math.min(0.9, cam.pitch + e.movementY * 0.002)); });
  const fwd = new THREE.Vector3(), camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), want = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), feet = new THREE.Vector3();
  ctx.focus = feet;

  return {
    frame(dt) {
      const L = ctx.lead(), C = L.car;
      if (C) {
        // chase camera: behind and above, eased; looks a little ahead of the car (further back for the taller 4x4)
        fwd.set(1, 0, 0).applyQuaternion(C.iq); fwd.y = 0; fwd.normalize();
        const back = C.sim.gear < 0 && C.sim.vf < -1 ? -1 : 1, tall = C.spec.body.height > 1.6 ? 0.5 : 0;
        want.copy(C.ip).addScaledVector(fwd, -(6.4 + tall) * back).add({ x: 0, y: 2.5 + tall, z: 0 });
        const gnd = isl.height(want.x, want.z) + 0.6; if (want.y < gnd) want.y = gnd;
        if (!cam.init) { camPos.copy(want); cam.init = true; } else camPos.lerp(want, 1 - Math.exp(-dt * 5));
        camTgt.copy(C.ip).addScaledVector(fwd, 3 * back).add({ x: 0, y: 1.0 + tall, z: 0 });
        cam.yaw = Math.atan2(fwd.x, fwd.z);   // on getting out, the view keeps the car's heading
      } else {
        // on foot: orbit behind the lead's shoulder; the mouse turns it, otherwise it settles behind the walking direction
        feet.copy(L.look.root.position);
        if (!cam.look && L.walker.state.speed > 0.3) { const d = Math.atan2(Math.sin(L.walker.state.yaw - cam.yaw), Math.cos(L.walker.state.yaw - cam.yaw)); cam.yaw += d * Math.min(1, dt * 1.5); }
        const dist = 3.3, cy = Math.cos(cam.pitch);
        want.set(feet.x - Math.sin(cam.yaw) * dist * cy, feet.y + 1.65 + Math.sin(cam.pitch) * dist, feet.z - Math.cos(cam.yaw) * dist * cy);
        const gnd = isl.height(want.x, want.z) + 0.4; if (want.y < gnd) want.y = gnd;
        if (!cam.init) { camPos.copy(want); cam.init = true; } else camPos.lerp(want, 1 - Math.exp(-dt * 10));
        camTgt.set(feet.x + Math.sin(cam.yaw) * 0.6, feet.y + 1.45, feet.z + Math.cos(cam.yaw) * 0.6);
      }
      camera.position.copy(camPos); camera.up.copy(up); camera.lookAt(camTgt);
      ctx.focus = C ? C.ip : feet;
    },
  };
}
