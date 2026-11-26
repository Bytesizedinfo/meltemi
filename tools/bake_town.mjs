// Bakes the town layout to data/town.js so the game loads it instead of generating it (about 2 s) on start-up,
// and so building positions stay put for missions and saves. Run after changing data/island.js,
// js/sim/world/island.js or js/sim/world/town.js:   node tools/bake_town.mjs
// The test town_bake_current fails while the baked copy is stale.
import { writeFileSync } from 'node:fs';
import { ISLAND } from '../data/island.js';
import { buildIsland } from '../js/sim/world/island.js';
import { buildTown, packTown } from '../js/sim/world/town.js';

const t0 = performance.now(), T = packTown(buildTown(buildIsland(ISLAND)));
const head = `// Baked by tools/bake_town.mjs from data/island.js, js/sim/world/island.js and js/sim/world/town.js. Do not edit.\n`;
const body = `export const TOWN = {"v":${T.v},"fields":${JSON.stringify(T.fields)},"rows":[\n${T.rows.map((r) => JSON.stringify(r)).join(',\n')}\n]};\n`;
writeFileSync(new URL('../data/town.js', import.meta.url), head + body);
console.log(`baked ${T.rows.length} buildings in ${((performance.now() - t0) / 1000).toFixed(1)} s, ${((head.length + body.length) / 1024).toFixed(0)} KB`);
