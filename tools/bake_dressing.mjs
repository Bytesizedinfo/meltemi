// Bakes the set dressing (js/sim/world/dressing.js: the harbour works, boats, stepped passages, laundry, furniture,
// plants) to data/dressing.js, so the game loads it instead of placing it on start-up (about 4 s), and so the ferry
// ramp, seats and paths stay put for missions. Run after changing data/island.js, the island or town generators,
// data/town.js, js/sim/world/lamps.js or js/sim/world/dressing.js:   node tools/bake_dressing.mjs
// The test dressing_bake_current fails while the baked copy is stale.
import { writeFileSync } from 'node:fs';
import { ISLAND } from '../data/island.js';
import { buildIsland } from '../js/sim/world/island.js';
import { TOWN } from '../data/town.js';
import { unpackTown } from '../js/sim/world/town.js';
import { buildDressing } from '../js/sim/world/dressing.js';

const t0 = performance.now(), D = buildDressing(buildIsland(ISLAND), unpackTown(TOWN));
const head = `// Baked by tools/bake_dressing.mjs from the island, the baked town and js/sim/world/dressing.js. Do not edit.\n`;
const body = `export const DRESSING = {\n${Object.entries(D).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n};\n`;
writeFileSync(new URL('../data/dressing.js', import.meta.url), head + body);
console.log(`baked ${D.items.length} items, ${D.boats.length} boats, ${D.steps.length} stepped passages, ${D.laundry.length} lines in ${((performance.now() - t0) / 1000).toFixed(1)} s, ${((head.length + body.length) / 1024).toFixed(0)} KB`);
