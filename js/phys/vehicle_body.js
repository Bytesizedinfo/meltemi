// Rapier adapter for js/sim/vehicle/vehicle.js. RAPIER is passed in (the page loads it through the import map,
// the Node tests import the vendored file directly).
import { GROUND_ONLY } from './buildings.js';
// The body origin is the centre of mass; mass and principal inertia come from the spec (roll about x, yaw about y,
// pitch about z), and the box collider is massless so it does not change them.
export function createVehicleBody(RAPIER, world, spec, pos, yaw = 0, surfaceAt = null) {
  const s = spec, hy = (s.body.height - s.body.groundClearance) / 2, cy = (s.body.groundClearance + s.body.height) / 2 - s.cgHeight;
  const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  const desc = RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(q)
    .setAdditionalMassProperties(s.mass, { x: 0, y: 0, z: 0 }, { x: s.inertia.roll, y: s.inertia.yaw, z: s.inertia.pitch }, { x: 0, y: 0, z: 0, w: 1 })
    .setCanSleep(false).setCcdEnabled(true);
  const rb = world.createRigidBody(desc);
  world.createCollider(RAPIER.ColliderDesc.cuboid(s.body.length / 2, hy, s.body.width / 2).setTranslation(0, cy, 0).setDensity(0).setFriction(0.5).setRestitution(0.1), rb);
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  // Rapier applies gravity across its internal solver substeps, so the velocity it reports after a step carries
  // (n - 1) / 2n of a step's gravity that the position never followed (a parked car reads -0.061 m/s). Removing
  // that bias matters: tyres integrate contact-patch velocity, and a phantom velocity on a slope makes a car creep.
  const gBias = () => { const n = world.integrationParameters.numSolverIterations || 4, k = (n - 1) / (2 * n) * world.timestep, gv = world.gravity; return { x: -gv.x * k, y: -gv.y * k, z: -gv.z * k }; };
  return {
    rb,
    state() { const v = rb.linvel(), b = gBias(); return { p: rb.translation(), q: rb.rotation(), v: { x: v.x + b.x, y: v.y + b.y, z: v.z + b.z }, w: rb.angvel() }; },
    castDown(o, d, L) {
      ray.origin = o; ray.dir = d;
      // the wheels look for the ground only: a wheel against a wall must not climb the building's collider
      const hit = world.castRayAndGetNormal(ray, L, true, undefined, GROUND_ONLY, undefined, rb);
      if (!hit) return null;
      const p = { x: o.x + d.x * hit.timeOfImpact, y: o.y + d.y * hit.timeOfImpact, z: o.z + d.z * hit.timeOfImpact };
      return { dist: hit.timeOfImpact, normal: hit.normal, surface: surfaceAt ? surfaceAt(p.x, p.z, hit.collider) : (hit.collider.surface || 'asphalt') };
    },
    applyImpulse(J) { rb.applyImpulse(J, true); },
    applyAngularImpulse(H) { rb.applyTorqueImpulse(H, true); },
  };
}
