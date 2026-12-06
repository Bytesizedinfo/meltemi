// The leads' hair dye and accessories (js/sim/economy/looks.js; drawn by js/render/accessories.js and
// js/render/characters.js setHair). Above the line, authored: the dye colours (sRGB, the colour the dyed hair averages
// to), the accessories (name, slot, the data/prices.js row), which trades sell what, the UV rectangles of the atlas the
// dye leaves alone (brows, lashes and eyes: real dye is put on the hair of the head only) and each lead's head as the
// accessories are fitted to it: centimetres in the head frame (the head bone's rest position, the character's own axes:
// +x to the lead's left, +y up, +z forward). Below the line, baked by
// tools/fitcheck.py: every accessory on each lead, posed through walk, run, idle and talk (Nico: listen), measured
// against the thresholds registered in js/sim/economy/looks.js. Names are invented; no real brand is meant.

// dye id: [name, sRGB colour, price row]; lighter than the leads' own dark hair needs bleaching first
export const DYES = {
  black: ['Black', '#141110', 'hair_colour'],
  dark_brown: ['Dark brown', '#2e1d14', 'hair_colour'],
  chestnut: ['Chestnut', '#55301d', 'hair_colour'],
  auburn: ['Auburn', '#5e2618', 'hair_colour'],
  blonde: ['Blonde', '#a88a5e', 'hair_bleach'],
  grey: ['Silver grey', '#87847f', 'hair_bleach'],
};
// accessory id: [name, slot ('face' | 'head'), price row]
export const ACCESSORIES = {
  shades_round: ['Round sunglasses', 'face', 'acc_sunglasses'],
  shades_square: ['Square sunglasses', 'face', 'acc_sunglasses_thick'],
  cap: ['Baseball cap', 'head', 'acc_cap'],
  sunhat: ['Straw sun hat', 'head', 'acc_sunhat'],
  bandana: ['Bandana', 'head', 'acc_bandana'],
};
// where each is sold: shop type or trade (js/sim/economy/shops.js)
export const SOLD_AT = { dye: ['hairdresser'], face: ['optician'], head: ['clothes', 'haberdasher'] };

// atlas UV rectangles [u0, v0, u1, v1] the dye leaves alone (tools/fitcheck.html?probe found the lashes; the brows and
// eyes, nose, mouth, ears and Nico's stubble are read off the atlas): Lena's lashes are cards in the hair cell, the brows of
// both are painted on the face
export const KEEP = {
  f07: [[0.38, 0.1, 0.5, 0.165], [0.66, 0.77, 0.84, 0.9], [0.6, 0.78, 0.65, 0.86], [0.85, 0.78, 0.9, 0.86], [0.5, 0.5, 0.69, 0.71]],
  m08: [[0.66, 0.77, 0.84, 0.905], [0.6, 0.78, 0.65, 0.86], [0.85, 0.78, 0.9, 0.86], [0.5, 0.5, 0.69, 0.71], [0.56, 0.5, 0.94, 0.785], [0.5, 0.5, 0.56, 0.735], [0.94, 0.5, 1, 0.735]],   // and Nico's stubble and neck
};

// each lead's head as the accessories are fitted to it (cm, head frame; tools/fitcheck.html?probe measured it).
// eye: the height and depth of the eyes' front (Lena's lashes; Nico's from his nose bridge); ipd: between the pupils;
// skull: the ellipsoid a hat presses the hair into (centre, radii), kept inside the scalp so pressed hair hides under
// it. js/render/accessories.js fits every shell to the head's own vertices: a hat's crown, band and a bandana are the
// head's outline above the band plus the ease, a frame's lenses stand the clearance in front of the face inside their
// outline, its arms the clearance off the side of the head. Per accessory, the offsets: hats [band height at the
// forehead above the eyes, tilt in degrees (up at the back: Lena's hats and bandana keep above her bun), ease];
// sunglasses [lens centre above the eyes, clearance].
export const HEADS = {
  f07: { eye: [8.4, 10.0], ipd: 6.2, skull: [0, 7.6, 0.8, 7.6, 12.0, 9.8],
    fit: { cap: [4.6, 11, 0.5], sunhat: [5.4, 11, 0.45], bandana: [5.0, -14, 0.25], shades_round: [0.3, 0.35], shades_square: [0.3, 0.35] } },
  m08: { eye: [9.4, 11.3], ipd: 6.4, skull: [0, 9.5, 1.5, 8.0, 12.8, 9.8],
    fit: { cap: [5.8, 2, 0.5], sunhat: [5.6, 2, 0.45], bandana: [6.3, -22, 0.25], shades_round: [0.3, 0.35], shades_square: [0.3, 0.35] } },
};
// bump when js/render/accessories.js builds or presses differently (the bake records it; a stale bake fails a test)
export const GEO_V = 1;

// ---- baked by tools/fitcheck.py: do not edit below this line ----
export const FIT = {
  v: 1, key: "{\"GEO_V\":1,\"HEADS\":{\"f07\":{\"eye\":[8.4,10],\"ipd\":6.2,\"skull\":[0,7.6,0.8,7.6,12,9.8],\"fit\":{\"cap\":[4.6,11,0.5],\"sunhat\":[5.4,11,0.45],\"bandana\":[5,-14,0.25],\"shades_round\":[0.3,0.35],\"shades_square\":[0.3,0.35]}},\"m08\":{\"eye\":[9.4,11.3],\"ipd\":6.4,\"skull\":[0,9.5,1.5,8,12.8,9.8],\"fit\":{\"cap\":[5.8,2,0.5],\"sunhat\":[5.6,2,0.45],\"bandana\":[6.3,-22,0.25],\"shades_round\":[0.3,0.35],\"shades_square\":[0.3,0.35]}}}}", limits: {"looks_fit_poke": 0.3, "looks_fit_gap": 1.5},
  leads: {
    f07: {
      clips: ["walk", "run", "idle", "talk"],
      list: [
        {"id": "shades_round", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 0.49, "pass": true},
        {"id": "shades_square", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 0.43, "pass": true},
        {"id": "cap", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 1.25, "pass": true},
        {"id": "sunhat", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 1.44, "pass": true},
        {"id": "bandana", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 0.78, "pass": true},
      ],
    },
    m08: {
      clips: ["walk", "run", "idle", "listen"],
      list: [
        {"id": "shades_round", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 0.64, "pass": true},
        {"id": "shades_square", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 0.56, "pass": true},
        {"id": "cap", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 1.07, "pass": true},
        {"id": "sunhat", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 1.2, "pass": true},
        {"id": "bandana", "poke": 0, "pokeSkin": 0, "pokeHair": 0, "gap": 0.82, "pass": true},
      ],
    },
  },
};
