// World streaming: on the fixed step, the ground and building colliders around the played lead (the physics takes a
// chunk's heights from the renderer's full-detail grid and computes one itself only if the ground under the player is
// missing); each frame, the sky, sea, ground detail, town, plants and street lamps around the camera.
// The shell builds all of these (js/game/shell.js: ctx.terrain, walls, env, land, town, flora, lamps) so that they
// exist before the cars and people; this system moves them with the player and the camera.
// Publishes: ctx.streamAt(x, z) (everything around a point at once: after a load or a teleport)
// Reads: ctx.player() (systems/leads.js), ctx.focus (systems/camera.js), ctx.clock (the lamps dim late at night).
import { lampLevel } from '../../sim/world/lamps.js';

export function create(ctx) {
  const { terrain, walls, land, town, flora, lamps, env, camera } = ctx;
  let maxBuilt = 0;
  const heightsFor = (i, j) => land.heights(i, j);
  ctx.streamAt = (x, z) => { terrain.update(x, z, 99); walls.update(x, z); land.update(x, z, true); };
  return {
    step() {
      const pp = ctx.player();
      maxBuilt = Math.max(maxBuilt, terrain.update(pp.x, pp.z, terrain.has(pp.x, pp.z) ? 0 : 1, heightsFor)); walls.update(pp.x, pp.z);
    },
    frame(dt) {
      const focus = ctx.focus, cx = camera.position.x, cz = camera.position.z;
      env.update(dt, focus, camera); land.update(focus.x, focus.z); town.update(cx, cz); if (flora) flora.update(cx, cz); lamps.update(camera, env.night, lampLevel(ctx.clock));
    },
    stats: () => ({ worstBuildsPerStep: maxBuilt, ...town.stats(), ...(flora ? flora.stats() : {}), buildingChunks: walls.count() }),
  };
}
