// Plants the vegetation of one chunk off the main thread. Message in: { ci, cj }.
// Message out: { ci, cj, plants } with plants a Float32Array of (species, x, y, z, height, crown radius, tint).
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { chunkFlora, footprintIndex } from '../sim/world/flora.js';

const isl = buildIsland(ISLAND), blocked = footprintIndex(unpackTown(TOWN));
onmessage = (e) => {
  const { ci, cj } = e.data, L = chunkFlora(isl, blocked, ci, cj), plants = new Float32Array(L.length * 7);
  L.forEach((p, i) => plants.set([p.k, p.x, p.y, p.z, p.h, p.r, p.t], i * 7));
  postMessage({ ci, cj, plants }, [plants.buffer]);
};
