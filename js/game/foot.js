// On foot: a Rapier kinematic character controller (a capsule 1.8 m tall) that walks and runs over the streamed
// ground, steps up kerbs and stairs, and stops at walls. Walking speeds are measured pedestrian speeds; the
// animation plays at the rate that matches, so the feet do not slide. Pure physics: the look is attached elsewhere.
//   const w = createWalker(RAPIER, world, { x, y, z, yaw, sex: 'f' | 'm' })
//   w.step(dt, { fx, fz, run })   fx, fz: wanted direction in the world (length 0..1)
//   w.feet() -> { x, y, z }; w.state.yaw, w.state.speed; w.setEnabled(bool); w.place(x, y, z, yaw)
import { register, S, C, pv } from '../sim/params.js';

register({
  nyc_ped: { t: 'New York City Department of City Planning (2006), Pedestrian Level of Service Study, ch. 5: speeds of 8,871 pedestrians in Lower Manhattan (research notes, traffic and pedestrians)', u: 'https://www.nyc.gov/assets/planning/download/pdf/plans/transportation/td_pedloschapterfive.pdf' },
  plos_flight: { t: 'PLoS ONE (2018): speeds of 134 people fleeing indoors during earthquakes, lognormal, mean 2.21 m/s (research report)', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6010270/' },
}, {
  walk_speed_m: S(1.35, 'm/s', 'nyc_ped', 'men, mean walking speed'),
  walk_speed_f: S(1.25, 'm/s', 'nyc_ped', 'women, mean walking speed'),
  run_speed: C(3.1, 'm/s', 'plos_flight', 'ESTIMATE: a jog, the run clips\' own pace; above the 2.21 m/s mean of people fleeing indoors', [2.21, 4.0]),
});

export const GROUP_CHARACTER = 0x0004;
const R = 0.28, HH = 0.62;   // capsule radius and half the cylinder: 1.80 m from feet to crown
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function createWalker(RAPIER, world, { x, y, z, yaw = 0, sex = 'f' }) {
  const ctrl = world.createCharacterController(0.02);
  ctrl.setUp({ x: 0, y: 1, z: 0 });
  ctrl.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  ctrl.setMinSlopeSlideAngle((55 * Math.PI) / 180);
  ctrl.enableAutostep(0.36, 0.12, true);   // kerbs and stair risers up to 36 cm
  ctrl.enableSnapToGround(0.45);
  ctrl.setApplyImpulsesToDynamicBodies(true);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y + HH + R + 0.02, z));
  // its own collision group, so the car's wheel rays (ground only) never treat a person as road
  const col = world.createCollider(RAPIER.ColliderDesc.capsule(HH, R).setCollisionGroups((GROUP_CHARACTER << 16) | 0xffff), body);
  const state = { yaw, speed: 0, vy: 0, grounded: false };
  const walk = pv(sex === 'm' ? 'walk_speed_m' : 'walk_speed_f'), mv = { x: 0, y: 0, z: 0 };
  return {
    body, col, state, walk,
    step(dt, input) {
      const len = Math.min(1, Math.hypot(input.fx, input.fz)), target = len > 0.1 ? (input.run ? pv('run_speed') : walk) * len : 0;
      state.speed += (target - state.speed) * Math.min(1, dt * (target > state.speed ? 6 : 9));
      if (len > 0.1) { const d = wrap(Math.atan2(input.fx, input.fz) - state.yaw), turn = 10 * dt; state.yaw = wrap(state.yaw + Math.max(-turn, Math.min(turn, d))); }
      // no downward push while grounded: it would stop the controller stepping up kerbs; snapping keeps feet on slopes
      state.vy = state.grounded ? 0 : Math.max(-30, state.vy - 9.81 * dt);
      mv.x = Math.sin(state.yaw) * state.speed * dt; mv.y = state.vy * dt; mv.z = Math.cos(state.yaw) * state.speed * dt;
      ctrl.computeColliderMovement(col, mv);
      const m = ctrl.computedMovement(), t = body.translation();
      body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
      state.grounded = ctrl.computedGrounded();
      if (state.grounded && state.vy < 0) state.vy = 0;
    },
    feet() { const t = body.translation(); return { x: t.x, y: t.y - HH - R, z: t.z }; },
    place(px, py, pz, pyaw = state.yaw) { body.setTranslation({ x: px, y: py + HH + R + 0.02, z: pz }, true); body.setNextKinematicTranslation({ x: px, y: py + HH + R + 0.02, z: pz }); state.yaw = pyaw; state.speed = 0; state.vy = 0; },
    setEnabled(on) { col.setEnabled(on); },
    free() { world.removeRigidBody(body); world.removeCharacterController(ctrl); },
  };
}
