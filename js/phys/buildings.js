// Static colliders for the buildings around a point (the player, or a test bot): one cuboid per building, from the
// foot of its walls to its parapet, streamed by chunk like the ground. Buildings sit in their own collision group so
// that wheel and foot rays, which look for the ground, pass through them (GROUND_ONLY).
import { CHUNK } from '../sim/world/town.js';

export const GROUP_BUILDING = 0x0002;
// interaction groups are 16 bits of membership then 16 bits of filter: a ray with this filter sees only colliders
// that are members of group 1, which every collider is by default except buildings
export const GROUND_ONLY = (0xffff << 16) | 0x0001;

export function createBuildingColliders(RAPIER, world, buildings, radius = 1) {
  const byChunk = new Map(), live = new Map(), key = (i, j) => i + ',' + j;
  for (const b of buildings) { const k = key(b.chunk[0], b.chunk[1]); if (!byChunk.has(k)) byChunk.set(k, []); byChunk.get(k).push(b); }
  const groups = (GROUP_BUILDING << 16) | 0xffff;
  const build = (i, j) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    for (const b of byChunk.get(key(i, j)) || []) {
      const hh = (b.height - b.y0) / 2, half = b.yaw / 2;
      world.createCollider(RAPIER.ColliderDesc.cuboid(b.w / 2, hh, b.d / 2).setTranslation(b.x, b.y0 + hh, b.z).setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
        .setFriction(0.6).setRestitution(0.1).setCollisionGroups(groups), body);
    }
    return { body, i, j };
  };
  return {
    update(x, z) {
      const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK);
      for (let di = -radius; di <= radius; di++) for (let dj = -radius; dj <= radius; dj++) { const k = key(ci + di, cj + dj); if (!live.has(k) && byChunk.has(k)) live.set(k, build(ci + di, cj + dj)); }
      for (const [k, v] of live) if (Math.abs(v.i - ci) > radius + 1 || Math.abs(v.j - cj) > radius + 1) { world.removeRigidBody(v.body); live.delete(k); }
    },
    count: () => live.size,
  };
}
