// Builds the detailed facades of one town chunk off the main thread. Message in: { ci, cj }.
// Message out: { ci, cj, parts } with parts = { wall, trim, shut, glass, rail } typed arrays (see facades.js).
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { chunkFacades } from './facades.js';

const byChunk = new Map();
for (const b of unpackTown(TOWN)) { const k = b.chunk[0] + ',' + b.chunk[1]; if (!byChunk.has(k)) byChunk.set(k, []); byChunk.get(k).push(b); }
onmessage = (e) => {
  const t0 = performance.now(), { ci, cj } = e.data, parts = chunkFacades(byChunk.get(ci + ',' + cj) || []), transfer = [], ms = performance.now() - t0;
  for (const a of Object.values(parts)) if (a) for (const arr of Object.values(a)) if (arr && arr.buffer) transfer.push(arr.buffer);
  postMessage({ ci, cj, parts, ms }, transfer);
};
