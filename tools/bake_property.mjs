// bake data/property.js PLACES and BAR from the rules in js/sim/economy/property.js (node tools/bake_property.mjs [--write])
import { readFileSync, writeFileSync } from 'node:fs';
import { ISLAND } from '../data/island.js';
import { buildIsland } from '../js/sim/world/island.js';
import { TOWN } from '../data/town.js';
import { unpackTown } from '../js/sim/world/town.js';
import { shopLights, streetDoor } from '../js/render/facades.js';
import { buildShops } from '../js/sim/economy/shops.js';
import { DRESSING } from '../data/dressing.js';
import { FEATURES } from '../data/dialogue/state.js';
import { pickPlaces, pickBar } from '../js/sim/economy/property.js';

const isl = buildIsland(ISLAND), B = unpackTown(TOWN), shops = buildShops(shopLights(B));
const story = []; for (const p of Object.values(DRESSING.places)) { story.push([p.x, p.z]); for (const l of p.lets || []) story.push([l.x, l.z]); }
const anchors = (A) => (A.zone ? ISLAND.zones.find((z) => z.name === A.zone) : A.feature ? FEATURES[A.feature] : null);
const P = pickPlaces(B, isl, shops, story, anchors, streetDoor);
const centre = ISLAND.zones.find((z) => z.name === 'Marina Grande'), bar = pickBar(shops, story, centre);
for (const p of P) console.log(JSON.stringify(p));
const bs = shops.find((s) => s.id === bar); console.log('bar', bar, bs && bs.name, bs && Math.round(bs.x), bs && Math.round(bs.z));
const ag = shops.find((s) => s.trade === 'agency'); console.log('agency', ag && ag.id, ag && ag.name, ag && Math.round(ag.x), ag && Math.round(ag.z));
if (process.argv.includes('--write')) {
  const f = new URL('../data/property.js', import.meta.url), t = readFileSync(f, 'utf8');
  const body = 'export const PLACES = [\n' + P.map((p) => '  ' + JSON.stringify(p).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'").replace(/,(?=\w+: )/g, ', ')).join(',\n') + ',\n];\n' + `export const BAR = '${bar}';\n`;
  writeFileSync(f, t.replace(/export const PLACES = [\s\S]*$/, body)); console.log('written');
}
