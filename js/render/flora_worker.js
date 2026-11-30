// Plants the vegetation of one chunk off the main thread. Message in: { ci, cj }.
// Message out: { ci, cj, plants } with plants a Float32Array of (species, x, y, z, height, crown radius, tint).
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { chunkFlora, footprintIndex, pathBlocker } from '../sim/world/flora.js';
import { DRESSING } from '../../data/dressing.js';
import { dressingCover } from '../sim/world/dressing.js';
import { buildLanes } from '../sim/traffic/lanes.js';

// nothing grows in a building, on the dressing's decks and stepped passages, or within a metre of the traffic's
// connectors (the short links it lays from dead-end lanes to nearby streets; read-only from its pure lane builder)
const isl = buildIsland(ISLAND), buildings = unpackTown(TOWN), inBuilding = footprintIndex(buildings), onDressing = dressingCover(DRESSING);
let onPath = () => false; try { onPath = pathBlocker(buildLanes(isl, { buildings }).connectors, 1.0); } catch (e) { /* no lanes: no connectors */ }
const blocked = (x, z, m = 0) => inBuilding(x, z, m) || onDressing(x, z, m) || onPath(x, z, m);
onmessage = (e) => {
  const { ci, cj } = e.data, L = chunkFlora(isl, blocked, ci, cj), plants = new Float32Array(L.length * 7);
  L.forEach((p, i) => plants.set([p.k, p.x, p.y, p.z, p.h, p.r, p.t], i * 7));
  postMessage({ ci, cj, plants }, [plants.buffer]);
};
