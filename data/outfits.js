// The leads' outfits: every same-sex adult avatar's clothes (js/render/characters.js AVATARS, not the children, not the
// police uniforms) worn by Lena (f07) or Nico (m08) through loadCharacter's body graft. Above the line, authored: each
// candidate's original name, its kind (casual, smart, work, sport, judged by eye from the contact sheets
// docs/check-screens/clothes-sheet-*-p6.webp) and the data/prices.js rows of what it consists of (its price is their
// sum, js/sim/economy/outfits.js). Below the line, baked by tools/clipcheck.py: the clipping check's measurements on
// each lead, pass or fail against the thresholds registered in js/sim/economy/outfits.js, and the dominant clothes
// colour as one of the police's COLOURS (js/sim/police/knowledge.js). Names are invented; no real brand is meant.

// avatar id: [name, kind, price rows]; only the outfits that passed the check are named (the rest are never on sale)
export const OUTFIT_TABLE = {
  // Lena (f07)
  f02: ['Cream cardigan and denim skirt', 'smart', ['cl_jumper', 'cl_shirt', 'cl_skirt', 'cl_shoes_flat']],
  f15: ['Lavender blouse and black skirt', 'smart', ['cl_shirt', 'cl_skirt', 'cl_boots']],
  f01: ['Pink shirt and jeans', 'casual', ['cl_shirt', 'cl_jeans', 'cl_shoes_flat']],
  f05: ['Rose check blazer and jeans', 'smart', ['cl_blazer', 'cl_shirt', 'cl_jeans', 'cl_shoes_flat']],
  f14: ['Oatmeal wrap cardigan and dark jeans', 'casual', ['cl_jumper', 'cl_tshirt', 'cl_jeans', 'cl_boots']],
  chf01: ['Kitchen whites and apron', 'work', ['cl_chef_jacket', 'cl_apron', 'cl_trousers', 'cl_boots']],
  // Nico (m08)
  m03: ['Tweed jacket and wine shirt', 'smart', ['cl_blazer', 'cl_shirt', 'cl_trousers', 'cl_shoes_leather']],
  m14: ['Linen shirt and chinos', 'casual', ['cl_shirt', 'cl_trousers', 'cl_shoes_casual']],
  m20: ['Brown hoodie and jeans', 'sport', ['cl_jumper', 'cl_jeans', 'cl_trainers']],
  m09: ['Black T-shirt and faded jeans', 'casual', ['cl_tshirt', 'cl_jeans', 'cl_trainers']],
  m11: ['Olive short-sleeved shirt and jeans', 'casual', ['cl_shirt', 'cl_jeans', 'cl_shoes_casual']],
  m13: ['Argyle jumper and jeans', 'casual', ['cl_jumper', 'cl_jeans', 'cl_shoes_casual']],
  m16: ['Blue print T-shirt and jeans', 'sport', ['cl_tshirt', 'cl_jeans', 'cl_trainers']],
  bm06: ['White shirt and black trousers', 'work', ['cl_shirt', 'cl_trousers', 'cl_shoes_leather']],
};

// ---- baked by tools/clipcheck.py: do not edit below this line ----
export const CLIP = {
  v: 1, limits: {"clip_seam": 2.6, "clip_crack": 0.18, "clip_poke": 1.5, "clip_limb": 2.5, "clip_skin_de": 12, "clip_skin_class": 15},
  leads: {
    f07: {
      own: {"colour": "brown", "votes": {"brown": 0.93, "black": 0.06, "red": 0.01}, "seam": 0, "poke": 0, "crack": 0, "limb": 2.94, "handLab": [69.1, 15.6, 19.8], "neckLab": [59.6, 14.3, 24.6]}, clips: ["walk", "run", "idle", "talk"],
      list: [
        {"id": "f02", "seam": 2.51, "crack": 0, "poke": 1.23, "limb": 0.16, "hand": 6.1, "neck": null, "colour": "silver", "votes": {"silver": 0.65, "white": 0.23, "green": 0.09}, "pass": true},
        {"id": "f09", "seam": 1.4, "crack": 0.01, "poke": 2.56, "limb": 0, "hand": 5.1, "neck": 2, "colour": "brown", "votes": {"brown": 0.88, "grey": 0.06, "silver": 0.04}, "pass": false},
        {"id": "f15", "seam": 2.29, "crack": 0.16, "poke": 0.92, "limb": 0.66, "hand": 2.2, "neck": 3.8, "colour": "dark blue", "votes": {"dark blue": 0.51, "blue": 0.43, "black": 0.05}, "pass": true},
        {"id": "f17", "seam": 4.27, "crack": 4.27, "poke": 0, "limb": 0, "hand": 1.2, "neck": 7.8, "colour": "green", "votes": {"green": 0.95, "silver": 0.04, "white": 0}, "pass": false},
        {"id": "f01", "seam": 2.18, "crack": 0.18, "poke": 0.63, "limb": 0, "hand": 1.3, "neck": 1.8, "colour": "red", "votes": {"red": 0.82, "brown": 0.16, "beige": 0.01}, "pass": true},
        {"id": "f03", "seam": 5.15, "crack": 5.15, "poke": 0, "limb": 0, "hand": 2.5, "neck": 2.4, "colour": "red", "votes": {"red": 0.91, "brown": 0.07, "beige": 0.01}, "pass": false},
        {"id": "f04", "seam": 4.13, "crack": 0.2, "poke": 0, "limb": 0.49, "hand": 0.2, "neck": 2.9, "colour": "brown", "votes": {"brown": 0.97, "black": 0.03, "beige": 0}, "pass": false},
        {"id": "f05", "seam": 1, "crack": 0, "poke": 1.2, "limb": 0.95, "hand": 6.3, "neck": null, "colour": "beige", "votes": {"beige": 0.71, "brown": 0.13, "blue": 0.12}, "pass": true},
        {"id": "f11", "seam": 3.78, "crack": 0.32, "poke": 1.14, "limb": 0.05, "hand": 7.8, "neck": 5.9, "colour": "brown", "votes": {"brown": 0.74, "black": 0.26, "beige": 0}, "pass": false},
        {"id": "f13", "seam": 2.28, "crack": 0.32, "poke": 1.13, "limb": 0, "hand": 1.2, "neck": 7.3, "colour": "grey", "votes": {"grey": 0.77, "black": 0.23, "brown": 0}, "pass": false},
        {"id": "f14", "seam": 2.19, "crack": 0, "poke": 1.34, "limb": 0.76, "hand": 5.5, "neck": null, "colour": "beige", "votes": {"beige": 0.82, "brown": 0.16, "black": 0.01}, "pass": true},
        {"id": "chf01", "seam": 2.33, "crack": 0, "poke": 0.62, "limb": 2.07, "hand": 0.4, "neck": null, "colour": "white", "votes": {"white": 0.87, "silver": 0.09, "grey": 0.04}, "pass": true},
      ],
    },
    m08: {
      own: {"colour": "blue", "votes": {"blue": 0.98, "silver": 0.01, "grey": 0}, "seam": 0, "poke": 0, "crack": 0, "limb": 0, "handLab": [60.6, 19, 20.7], "neckLab": [56.8, 17.1, 25.8]}, clips: ["walk", "run", "idle", "listen"],
      list: [
        {"id": "m01", "seam": 3.57, "crack": 0, "poke": 0, "limb": 0, "hand": 2.8, "neck": null, "colour": "white", "votes": {"white": 0.39, "silver": 0.23, "beige": 0.18}, "pass": false},
        {"id": "m03", "seam": 0.57, "crack": 0, "poke": 0.43, "limb": 0, "hand": 1.1, "neck": null, "colour": "brown", "votes": {"brown": 0.7, "grey": 0.17, "black": 0.13}, "pass": true},
        {"id": "m14", "seam": 2.15, "crack": 0, "poke": 0, "limb": 0, "hand": 2.6, "neck": null, "colour": "grey", "votes": {"grey": 0.97, "black": 0.02, "green": 0.01}, "pass": true},
        {"id": "m20", "seam": 1.24, "crack": 0, "poke": 0, "limb": 0, "hand": 1.7, "neck": null, "colour": "brown", "votes": {"brown": 0.97, "black": 0.03}, "pass": true},
        {"id": "m04", "seam": 1.31, "crack": 0, "poke": 0, "limb": 1.33, "hand": 12.5, "neck": null, "colour": "black", "votes": {"black": 0.84, "green": 0.07, "grey": 0.06}, "pass": false},
        {"id": "m05", "seam": 1.5, "crack": 0, "poke": 0, "limb": 4.53, "hand": 7.1, "neck": null, "colour": "green", "votes": {"green": 0.52, "brown": 0.25, "beige": 0.16}, "pass": false},
        {"id": "m07", "seam": 0.3, "crack": 0, "poke": 2.08, "limb": 0.68, "hand": 8.4, "neck": null, "colour": "black", "votes": {"black": 0.5, "grey": 0.37, "brown": 0.13}, "pass": false},
        {"id": "m09", "seam": 1.22, "crack": 0, "poke": 0, "limb": 0, "hand": 7.7, "neck": null, "colour": "black", "votes": {"black": 0.97, "grey": 0.02, "brown": 0.01}, "pass": true},
        {"id": "m11", "seam": 0.96, "crack": 0, "poke": 0, "limb": 0, "hand": 11.5, "neck": null, "colour": "black", "votes": {"black": 0.5, "brown": 0.47, "blue": 0.02}, "pass": true},
        {"id": "m13", "seam": 1.7, "crack": 0, "poke": 0, "limb": 0, "hand": 2.1, "neck": null, "colour": "grey", "votes": {"grey": 0.72, "black": 0.22, "white": 0.04}, "pass": true},
        {"id": "m16", "seam": 1.33, "crack": 0, "poke": 0, "limb": 0, "hand": 7.7, "neck": null, "colour": "blue", "votes": {"blue": 0.8, "dark blue": 0.2, "grey": 0}, "pass": true},
        {"id": "bm06", "seam": 0.36, "crack": 0, "poke": 0, "limb": 0, "hand": 0.9, "neck": null, "colour": "white", "votes": {"white": 0.9, "silver": 0.06, "grey": 0.03}, "pass": true},
      ],
    },
  },
};
