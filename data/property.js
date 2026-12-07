// Homes, lets and property (js/sim/economy/property.js registers the numbers; js/game/systems/property.js plays them).
// HOMES: each lead's own home, a story place of js/sim/world/places.js (docs/story-bible.md: Lena lives at her mother
// Teresa's house in Terra Alta; the bible gives Nico no house, so his is the hire hut on the old jetty, the one place
// that is his). AREAS: the four parts of the island a flat is let in, with the rule that picks its street door and the
// location factor of its rent (prop_loc_<id>, a labelled estimate: no per-area rent was found). PLACES and BAR are
// baked by pickPlaces / pickBar (js/sim/economy/property.js; the test property_bake_current re-runs the rule):
//   PLACES: [{ id, area, label, b (building), x, z (a metre out from the street door), nx, nz (outward), y, gross
//     (footprint m2, times the floors for a whole house), m2 (gross x prop_net_share) }]
//   BAR: the town's bar for sale, a shop id of js/sim/economy/shops.js
export const HOMES = { lena: 'teresa_house', nico: 'nico_hut' };

// anchor: a zone of data/island.js (its centre) or a story feature of data/dialogue/state.js; highest: the door
// highest above the sea in place of the nearest; whole: the whole building (all its floors), else one floor
export const AREAS = [
  { id: 'harbour', label: 'Harbour-front flat', zone: 'Marina Grande', kinds: ['harbour'], minFloors: 2, whole: false,
    loc: [1.1, 0.9, 1.3, 'ESTIMATE: the harbour front over the start-of-day street: no per-area rent was found; the dearest street on the island asks 4,426 per m2 against 4,089 for the island (x 1.08), and the sources differ by about 25%'] },
  { id: 'oldtown', label: 'Old-town room', zone: 'Terra Alta', kinds: ['old'], minFloors: 2, whole: false,
    loc: [0.95, 0.8, 1.15, 'ESTIMATE: one room in an old house up the stepped lanes: no per-area rent was found; a little under the island\'s figure'] },
  { id: 'corricella', label: 'Corricella flat', feature: 'corricella_wall', kinds: ['old'], minFloors: 2, whole: false,
    loc: [1.2, 1.0, 1.4, 'ESTIMATE: over the Corricella amphitheatre, the view on the postcards: no per-area rent was found; the dearest of the four'] },
  { id: 'hill', label: 'House on the hill', highest: true, kinds: ['rural'], minFloors: 1, whole: true,
    loc: [0.85, 0.7, 1.0, 'ESTIMATE: a country house on the hill, far from the harbour: no per-area rent was found; under the island\'s figure'] },
];

export const PLACES = [
  {id: 'harbour', area: 'harbour', label: 'Harbour-front flat', b: 52, x: 90.89, z: -803.26, nx: 0.9777, nz: 0.2101, y: 3.03, gross: 149.7, m2: 120},
  {id: 'oldtown', area: 'oldtown', label: 'Old-town room', b: 682, x: 759.73, z: -487.41, nx: 0.8826, nz: 0.4702, y: 90.38, gross: 87.4, m2: 70},
  {id: 'corricella', area: 'corricella', label: 'Corricella flat', b: 1016, x: 899.11, z: -510.16, nx: -0.4691, nz: 0.8831, y: 82.2, gross: 128.4, m2: 103},
  {id: 'hill', area: 'hill', label: 'House on the hill', b: 242, x: -364, z: -52.5, nx: 0, nz: 1, y: 68.03, gross: 79.9, m2: 64},
];
export const BAR = 's1432_-8030';
