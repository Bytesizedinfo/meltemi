// Simulation tests. The same code runs under Node (node js/test/node.mjs) and in the page (?test=all).
// Each test: { name, tag, covers?, run() -> { pass, info } }
//   tag 'V' verifies a model against an exact or analytic answer
//       'S' asserts a sourced real-world behaviour
//       'F' is a functional or consistency check
//   covers: ids from params.js whose sourced behaviour the test asserts
import { P, SRC } from '../sim/params.js';
import { makeRng, valueNoise } from '../sim/rng.js';
import { useRapier, rapier, near, within } from './util.js';
import { TESTS_VEHICLE } from './tests_vehicle.js';
import { TESTS_WORLD } from './tests_world.js';
import { TESTS_PEDS } from './tests_peds.js';
import { TESTS_TRAFFIC } from './tests_traffic.js';
import { TESTS_DRESSING } from './tests_dressing.js';
import { TESTS_LIGHT } from './tests_light.js';
import { TESTS_FIGHT } from './tests_fight.js';
import { TESTS_POLICE } from './tests_police.js';
import { TESTS_UI } from './tests_ui.js';
import { TESTS_DIALOGUE } from './tests_dialogue.js';
import { TESTS_RIDES } from './tests_rides.js';
import { TESTS_STORY } from './tests_story.js';
import { TESTS_WEATHER } from './tests_weather.js';
import { TESTS_PLACES } from './tests_places.js';
import { TESTS_PIECES } from './tests_pieces.js';
import { TESTS_ECONOMY } from './tests_economy.js';
import { TESTS_SHOPS } from './tests_shops.js';
import { TESTS_CLOTHES } from './tests_clothes.js';
import { TESTS_LOOKS } from './tests_looks.js';
import { TESTS_PROPERTY } from './tests_property.js';
export { useRapier, near, within };

const CORE = [
  {
    name: 'registry_sources', tag: 'F',
    run() {
      const bad = Object.entries(P).filter(([, p]) => !SRC[p.src] || !/^https?:\/\//.test(SRC[p.src].u)).map(([k]) => k);
      return { pass: bad.length === 0, info: { params: Object.keys(P).length, missingSource: bad } };
    },
  },
  {
    name: 'registry_calibrated_in_range', tag: 'F',
    run() {
      const bad = Object.entries(P).filter(([, p]) => p.kind === 'calibrated' && !(p.range && p.v >= p.range[0] && p.v <= p.range[1])).map(([k]) => k);
      return { pass: bad.length === 0, info: { outOfRangeOrNoRange: bad } };
    },
  },
  {
    name: 'registry_coverage', tag: 'F',
    run() {
      const covered = new Set(ALL().flatMap((t) => t.covers || []));
      const unknown = [...covered].filter((k) => !P[k]);
      const uncovered = Object.entries(P).filter(([k, p]) => p.kind !== 'constant' && !covered.has(k)).map(([k]) => k);
      return { pass: uncovered.length === 0 && unknown.length === 0, info: { uncovered, unknown } };
    },
  },
  {
    name: 'rng_deterministic', tag: 'F',
    run() {
      const a = makeRng(42), b = makeRng(42), c = makeRng(43);
      let same = true, diff = false, sum = 0, sq = 0; const n = 20000;
      for (let i = 0; i < 500; i++) { const x = a.next(); if (x !== b.next()) same = false; if (x !== c.next()) diff = true; }
      for (let i = 0; i < n; i++) { const z = a.normal(1.34, 0.26); sum += z; sq += z * z; }
      const mean = sum / n, sd = Math.sqrt(sq / n - mean * mean);
      const v = valueNoise(3.7, -2.2);
      return { pass: same && diff && near(mean, 1.34, 0.01) && near(sd, 0.26, 0.01) && v >= 0 && v <= 1, info: { mean: +mean.toFixed(4), sd: +sd.toFixed(4) } };
    },
  },
  {
    name: 'rapier_freefall', tag: 'V',
    async run() {
      const RAPIER = await rapier();
      const drop = () => {
        const w = new RAPIER.World({ x: 0, y: -P.g.v, z: 0 }); w.timestep = 1 / 60;
        const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 10, 0));
        w.createCollider(RAPIER.ColliderDesc.ball(0.5), b);
        for (let i = 0; i < 60; i++) w.step();
        const y = b.translation().y; w.free(); return y;
      };
      const y1 = drop(), y2 = drop(), exact = 10 - 0.5 * P.g.v;
      return { pass: near(y1, exact, 0.1) && y1 === y2, info: { y: +y1.toFixed(4), exact: +exact.toFixed(4), repeatable: y1 === y2, rapier: RAPIER.version() } };
    },
  },
];

// Test groups from later phases are appended here.
const GROUPS = [CORE, TESTS_VEHICLE, TESTS_WORLD, TESTS_PEDS, TESTS_TRAFFIC, TESTS_DRESSING, TESTS_LIGHT, TESTS_UI, TESTS_POLICE, TESTS_FIGHT, TESTS_DIALOGUE, TESTS_RIDES, TESTS_STORY, TESTS_WEATHER, TESTS_PLACES, TESTS_PIECES, TESTS_ECONOMY, TESTS_SHOPS, TESTS_CLOTHES, TESTS_LOOKS, TESTS_PROPERTY];
export function addTests(list) { GROUPS.push(list); }
import { TESTS_AUDIO } from './tests_audio.js'; addTests(TESTS_AUDIO);
import { TESTS_SETTINGS } from './tests_settings.js'; addTests(TESTS_SETTINGS);
import { TESTS_JUNCTIONS } from './tests_junctions.js'; addTests(TESTS_JUNCTIONS);
import { TESTS_FACADES } from './tests_facades.js'; addTests(TESTS_FACADES);
import { TESTS_SHOPFRONTS } from './tests_shopfronts.js'; addTests(TESTS_SHOPFRONTS);
const ALL = () => GROUPS.flat();

export async function runAll(write, filter) {
  const results = [];
  const clock = typeof performance !== 'undefined' ? performance : Date;
  for (const t of ALL()) {
    if (filter && !filter.test(t.name)) continue;
    const t0 = clock.now();
    let r;
    try { r = await t.run(); } catch (e) { r = { pass: false, info: { error: String((e && e.stack) || e) } }; }
    const ms = clock.now() - t0;
    results.push({ name: t.name, tag: t.tag, ...r, ms });
    write(`${r.pass ? 'PASS' : 'FAIL'} [${t.tag}] ${t.name} (${(ms / 1000).toFixed(1)} s) ${JSON.stringify(r.info)}`);
  }
  write(`SUMMARY ${results.filter((r) => r.pass).length}/${results.length} passed`);
  return results;
}
