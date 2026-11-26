// Finds a drivable line for a road between two points on the island's natural ground and prints control points for
// data/island.js. A road may climb at most spec.maxGrade (12 %); where the ground is steeper, a straight line ends up
// in a deep cutting, so the search allows each step only a small climb above that grade, and the shortest path that
// obeys it winds across the slope (hairpins emerge where they must). The cost adds the cut or fill a step would need
// beyond 1.5 m and a little for turning, so the line hugs the terrain and stays smooth.
//   node tools/route_road.mjs x0 z0 x1 z1 [cell=8] [margin=350]
import { ISLAND } from '../data/island.js';
import { buildIsland } from '../js/sim/world/island.js';

const [x0, z0, x1, z1] = process.argv.slice(2, 6).map(Number), cell = +(process.argv[6] || 8), margin = +(process.argv[7] || 350);
const isl = buildIsland({ ...ISLAND, roads: ISLAND.roads.filter((r) => r.id === ISLAND.spawn.road), zones: [] });   // only the terrain matters here
const G = ISLAND.maxGrade, minX = Math.min(x0, x1) - margin, minZ = Math.min(z0, z1) - margin, W = Math.ceil((Math.max(x0, x1) + margin - minX) / cell), H = Math.ceil((Math.max(z0, z1) + margin - minZ) / cell);
const h = new Float32Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) h[j * W + i] = isl.natural(minX + i * cell, minZ + j * cell);
// 16 directions (king and knight moves); state = cell x heading
const D = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]];
const cellOf = (x, z) => [Math.round((x - minX) / cell), Math.round((z - minZ) / cell)];
const [si, sj] = cellOf(x0, z0), [ti, tj] = cellOf(x1, z1);
const N = W * H * 16, cost = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), yAt = new Float32Array(N);
// binary heap of [f, state]
const heap = []; const push = (f, s) => { heap.push([f, s]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
const hEst = (i, j) => Math.hypot(i - ti, j - tj) * cell;
for (let d = 0; d < 16; d++) { const s = (sj * W + si) * 16 + d; cost[s] = 0; yAt[s] = h[sj * W + si]; push(hEst(si, sj), s); }
let goal = -1, it = 0;
while (heap.length && it++ < 6e6) {
  const [, s] = pop(), c = s >> 4, d = s & 15, i = c % W, j = (c / W) | 0;
  if (i === ti && j === tj) { goal = s; break; }
  for (let nd = 0; nd < 16; nd++) {
    const turn = Math.min(Math.abs(nd - d), 16 - Math.abs(nd - d)); if (turn > 3) continue;   // at most about 67 degrees per step
    const ni = i + D[nd][0], nj = j + D[nd][1]; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
    const nh = h[nj * W + ni]; if (nh < 2.0) continue;                                         // stay off the shore
    const len = Math.hypot(D[nd][0], D[nd][1]) * cell, y0 = yAt[s];
    // the road's own height follows the ground, but may change by at most the grade over the step
    const y = Math.min(Math.max(nh, y0 - G * len), y0 + G * len), dev = Math.abs(y - nh);
    const step = len * (1 + 0.25 * turn) + Math.max(0, dev - 1.5) * len * 0.8;
    const ns = (nj * W + ni) * 16 + nd, nc = cost[s] + step;
    if (nc < cost[ns]) { cost[ns] = nc; from[ns] = s; yAt[ns] = y; push(nc + hEst(ni, nj), ns); }
  }
}
if (goal < 0) { console.log('no route found'); process.exit(1); }
const path = []; for (let s = goal; s >= 0; s = from[s]) { const c = s >> 4; path.push([minX + (c % W) * cell, minZ + ((c / W) | 0) * cell, yAt[s] - h[c]]); }
path.reverse(); path[0][0] = x0; path[0][1] = z0; path[path.length - 1][0] = x1; path[path.length - 1][1] = z1;
// thin to control points every ~3 cells, keeping turns
const out = [path[0]]; for (let k = 3; k < path.length - 1; k += 3) out.push(path[k]); out.push(path[path.length - 1]);
let worst = 0; for (const p of path) worst = Math.max(worst, Math.abs(p[2]));
console.log(`length ${(cost[goal]).toFixed(0)} (cost)  steps ${path.length}  worst cut/fill on the grid ${worst.toFixed(1)} m`);
console.log('pts: ' + JSON.stringify(out.map(([x, z]) => [Math.round(x), Math.round(z)])));
