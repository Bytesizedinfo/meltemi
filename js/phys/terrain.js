// Streams Rapier heightfield colliders for the terrain chunks around a point (the player, or a test bot).
// Heightfield layout (probed on Rapier 0.21): rows run along z, columns along x, index = row + col * (rows + 1),
// centred on the body and spanning scale.x by scale.z.
export const CHUNK = 128, CELL = 2;

export function createTerrain(RAPIER, world, isl, radius = 1) {
  const live = new Map(), n = CHUNK / CELL, liveN = new Set(), nk = (i, j) => (i + 1024) * 4096 + j + 1024;   // liveN: the same chunks by number, so has() builds no string (asked every step for every car)
  function build(i, j, given = null) {
    const h = given || new Float32Array((n + 1) * (n + 1)), x0 = i * CHUNK, z0 = j * CHUNK;
    if (!given) for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) h[r + c * (n + 1)] = isl.height(x0 + c * CELL, z0 + r * CELL);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x0 + CHUNK / 2, 0, z0 + CHUNK / 2));
    world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, h, { x: CHUNK, y: 1, z: CHUNK }).setFriction(0.9), body);
    return { body, i, j };
  }
  return {
    // Make sure the chunks within `radius` of (x, z) exist, nearest first; drop chunks more than radius + 1 away.
    // A chunk whose heights `heightsFor(i, j)` can supply (the renderer's full-detail grid) is cheap to add; at most
    // `budget` others have their heights computed here. Returns how many were computed here.
    update(x, z, budget = 1, heightsFor = null) {
      const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), want = [];
      for (let di = -radius; di <= radius; di++) for (let dj = -radius; dj <= radius; dj++) want.push([ci + di, cj + dj, Math.abs(di) + Math.abs(dj)]);
      want.sort((a, b) => a[2] - b[2]);
      let built = 0;
      for (const [i, j] of want) {
        const k = i + ',' + j; if (live.has(k)) continue;
        const H = heightsFor ? heightsFor(i, j) : null;
        if (H) { live.set(k, build(i, j, H)); liveN.add(nk(i, j)); } else if (built < budget) { live.set(k, build(i, j)); liveN.add(nk(i, j)); built++; }
      }
      for (const [k, v] of live) if (Math.abs(v.i - ci) > radius + 1 || Math.abs(v.j - cj) > radius + 1) { world.removeRigidBody(v.body); live.delete(k); liveN.delete(nk(v.i, v.j)); }
      return built;
    },
    has(x, z) { return liveN.has(nk(Math.floor(x / CHUNK), Math.floor(z / CHUNK))); },
    count: () => live.size,
  };
}
