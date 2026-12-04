// The five play styles of docs/story-bible.md 5.6, as choice policies for the Node bot (tests_story.js): each picks
// options by their authored index at the nodes that matter and otherwise scores the options by their effects. They
// see only what a player sees (the options on screen); the state is read only to stay in character.
import { SCENES } from '../../data/dialogue/index.js';

const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
// score an option's effects for a style: warmth and trust given and gained, lies and flags
function score(c, style) {
  const d = c.do || {}; let s = 0;
  for (const k of ['trust', 'warmth', 'commitment']) for (const n of Object.values(d[k] || {})) s += n;
  if (style === 'cold') s = -s;
  if (d.lie) s += style === 'cold' ? 4 : -6;
  if (d.confess) s += style === 'cold' ? -2 : 3;
  return s;
}

// preferred authored indices by 'scene:node' (the first one on screen wins)
const COMMON = {
  'm01_archive:k': [0], 'm01_marta:b': [0], 'm01_procession:e': [0], 'm01_dismantle:h': [0], 'm01_coffee:j': [0], 'm02_lena_marisa:k': [0],
  'm02_townhall:e': [0], 'm02_workshop:g': [0], 'm02_ciro:h': [1], 'm03_inside:k': [0], 'm07_cave:e': [0], 'm08_valli:d': [0], 'm09_marisa:c': [0],
  'm11_coldstore:k': [2, 1], 'm11_cliffs:d': [0], 'm11_valli:e': [0], 'm12_expose:f': [0], 'm06_job:d': [0], 'm08_ramp:c': [0], 'm06_delivery:d': [2, 0],
};
export const POLICIES = {
  // warm and honest: together, Expose, "ti amo" at Christmas
  warm: { style: 'warm', pick: { ...COMMON,
    'm01_teresa:d': [0], 'm01_marisa_bar:f': [0], 'm01_wall:e': [2, 1], 'm01_after:c': [0, 2], 'm02_lena_marisa:h': [0], 'm02_collide:l': [0], 'm03_quay:g': [0],
    'm03_patrol:e': [2], 'm03_after:m': [0], 'm04_feast:i': [0], 'm04_steps:j': [0], 'm04_davide_coffee:f2': [0], 'm05_titina:e': [0], 'm05_titina:j': [2],
    'm05_bebe:e': [0], 'm05_after_fight:b': [0], 'm05_hideout:e': [0], 'm06_assunta:q': [1], 'm06_letter:h': [0, 2], 'm06_beach:d1': [0], 'm07_brief:c2': [0],
    'm07_brief:f': [0], 'm07_rhib:g': [0], 'm07_rocks:c': [0], 'm07_after:b1': [3], 'm08_call:e': [0], 'm09_parade:g': [2], 'm09_midnight:a': [0], 'm09_jetty:k': [0],
    'm10_offer_nico:d': [0], 'm10_offer_lena:g': [0], 'm10_tell_nico:a': [0], 'm10_tell_lena:a': [0], 'm10_davide:c3': [0], 'm10_marisa:b': [1], 'm11_decide:i': [0],
    'm12_jetty:t6': [0], 'm12_epilogue:c': [0], 'phone_nico_first:c': [1], 'phone_lena_sunday:b': [0], 'phone_nico_storm:b': [1, 0] },
    stub: (b) => Object.keys(b.out).find((k) => b.out[k] !== 'retry' && !/lost|spotted|missed|late|arrested|stopped|half/.test(k)) },
  // pursues the other love interests: Lena with Davide, Nico with Marisa, the leads friends, Take over
  others: { style: 'warm', pick: { ...COMMON,
    'm01_teresa:d': [0], 'm01_marisa_bar:f': [0], 'm01_wall:e': [1], 'm01_after:c': [0, 2], 'm02_collide:l': [1], 'm03_quay:g': [0], 'm03_patrol:e': [2],
    'm03_after:m': [1], 'm04_feast:i': [0, 1], 'm04_steps:j': [3], 'm04_davide_coffee:f2': [0], 'm05_titina:e': [0], 'm05_titina:j': [2], 'm05_bebe:e': [0],
    'm05_after_fight:b': [0], 'm05_hideout:e': [1], 'm06_assunta:q': [0], 'm06_letter:h': [1], 'm06_beach:d1': [1], 'm07_brief:c2': [0], 'm07_brief:f': [0],
    'm07_rhib:g': [0], 'm07_cave:e': [1, 0], 'm07_rocks:c': [1, 0], 'm07_after:b1': [0], 'm07_dinner:e': [0], 'm07_dinner:i': [0], 'm08_call:e': [0],
    'm09_parade:g': [0], 'm09_marisa_kiss:e': [0], 'm09_midnight:a': [1], 'm09_mole:e': [0], 'm10_offer_nico:d': [0], 'm10_offer_lena:g': [0],
    'm10_tell_nico:a': [0], 'm10_tell_lena:a': [0], 'm10_davide:c3': [0], 'm10_marisa:b': [1], 'm11_decide:i': [1], 'phone_davide:b': [2, 0],
    'phone_marisa:c': [0], 'phone_nico_first:c': [2], 'phone_lena_sunday:b': [2] },
    stub: (b) => Object.keys(b.out).find((k) => b.out[k] !== 'retry' && !/lost|spotted|missed|late|arrested|stopped|half/.test(k)) },
  // cold play with lies: the jar breaks at the Sagra, estranged, Take over
  cold: { style: 'cold', pick: { ...COMMON,
    'm01_teresa:d': [1], 'm01_marta:b': [2], 'm01_marisa_bar:f': [2], 'm01_wall:e': [0], 'm01_after:c': [1, 3], 'm02_lena_marisa:h': [2], 'm02_collide:l': [2],
    'm03_quay:g': [1], 'm03_after:m': [1], 'm04_feast:i': [2], 'm04_steps:j': [3], 'm05_titina:e': [1], 'm05_titina:j': [0, 1], 'm05_bebe:e': [1],
    'm05_after_fight:b': [1], 'm05_marshal:b': [1], 'm05_hideout:e': [1], 'm06_assunta:q': [0], 'm06_letter:h': [1], 'm06_beach:d1': [1], 'm07_brief:c2': [2],
    'm07_brief:f': [1], 'm07_cave:e': [0], 'm07_after:a1': [2], 'm07_rocks:c': [2, 0], 'm08_call:e': [1], 'm08_take:f': [1], 'm09_parade:g': [2], 'm09_midnight:a': [0],
    'm10_offer_nico:d': [1], 'm10_offer_lena:g': [1], 'm10_tell_nico:a': [1], 'm10_tell_lena:a': [1], 'm11_quarrel_lena:b': [1], 'm11_quarrel_lena:d2': [1],
    'm11_quarrel_nico:b': [1], 'm11_quarrel_nico:d2': [1], 'm11_decide:i': [1], 'm12_jetty:br': [1], 'm12_takeover:g': [1] },
    stub: (b) => ({ lane_fight: 'lost', search: 'arrested', ferry_race: 'missed' }[b.stub]) || Object.keys(b.out).find((k) => b.out[k] !== 'retry') },
  // crosses Tonino in m06: Lena is tempted, pretends to accept and tells Nico at once; together, Expose
  cross: { style: 'warm', pick: {},
    stub: null },
  // warm, but "not yet" at the Sagra: together at the jetty in September (the second-chance kiss), Expose
  slow: { style: 'warm', pick: {}, stub: null },
};
POLICIES.cross.pick = { ...POLICIES.warm.pick, 'm06_job:d': [2], 'm10_offer_lena:g': [1], 'm10_tell_lena:a': [2] };
POLICIES.cross.stub = POLICIES.warm.stub;
POLICIES.slow.pick = { ...POLICIES.warm.pick, 'm09_jetty:k': [1], 'm12_jetty:t6': [0], 'm12_epilogue:c': [1] };
POLICIES.slow.stub = POLICIES.warm.stub;

// a chooser for the engine's bot: (event, runner) -> display position
export function chooser(name, trace) {
  const P = POLICIES[name];
  return (e, r) => {
    const want = P.pick[r.id + ':' + e.node];
    if (want) for (const i of want) { const o = e.options.find((x) => x.index === i); if (o) { if (trace) trace.push(`${r.id}:${e.node}=${i}`); return o.pos; } }
    const node = SCENES[r.id].nodes[e.node];
    let best = 0, bs = -Infinity;
    for (const o of e.options) { const s = score(node.choices[o.index], P.style) - o.index * 0.01; if (s > bs) { bs = s; best = o.pos; } }
    if (trace) trace.push(`${r.id}:${e.node}~${e.options[best].index}`);
    return best;
  };
}
export const stubber = (name) => (b) => (POLICIES[name].stub && POLICIES[name].stub(b)) || Object.keys(b.out).find((k) => b.out[k] !== 'retry');
export { arr };
