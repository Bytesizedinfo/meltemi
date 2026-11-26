// Builds terrain chunk geometry off the main thread. Message in: { ci, cj, lod, n }. Message out: the same
// fields plus the arrays from chunkArrays (or empty: true for a chunk under the sea).
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { chunkArrays } from './chunk_geom.js';

const isl = buildIsland(ISLAND);
onmessage = (e) => {
  const { ci, cj, lod, n } = e.data, a = chunkArrays(isl, ci, cj, n);
  if (!a) { postMessage({ ci, cj, lod, empty: true }); return; }
  // copy the views into their own buffers so they can be transferred
  const P = a.P.slice(), N = a.N.slice(), K = a.K.slice(), U = a.U.slice(), A = a.A.slice();
  postMessage({ ci, cj, lod, P, N, K, U, A, I: a.I, H: a.H }, [P.buffer, N.buffer, K.buffer, U.buffer, A.buffer, a.I.buffer, a.H.buffer]);
};
