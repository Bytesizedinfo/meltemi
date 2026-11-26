// Isola di Vessara (fictional). A low tuff table in the Procida mould: about 3 x 1.9 km, cliffs except where old
// craters open into bays, one harbour town on the north bay, an old town on a hill to the east, a beach bay to the
// south and a lighthouse cape to the west. World units are metres; +x east, -z north, y up, sea level y = 0.
// Shapes and heights are hand-authored here; the statistics they must reproduce are tested in tests_world.js.
export const ISLAND = {
  seed: 1907,
  // coastline in polar form around the origin: an ellipse, low-frequency wobble, and bays (positive depth) or capes (negative)
  coast: {
    a: 1520, b: 960, wobble: 0.10,
    bays: [
      { name: 'Marina Grande', theta: -1.28, width: 0.24, depth: 230, gentle: 1 },   // harbour bay (north)
      { name: 'Corricella', theta: -0.42, width: 0.16, depth: 150, gentle: 0.1 },    // crater bay below the old town: cliff amphitheatre
      { name: 'Chiaia', theta: 1.45, width: 0.26, depth: 150, gentle: 0.9, beach: true },   // beach bay (south): the only sand
      { name: 'Capo Faro', theta: 3.05, width: 0.13, depth: -150, gentle: 0 },       // lighthouse cape (west)
      { name: 'Punta Est', theta: 0.18, width: 0.12, depth: -70, gentle: 0 },
    ],
    // The numbers from here to `noise` were fitted by random search (.dev/tune_island.mjs) so the terrain's area,
    // highest point, elevation bands, slopes and coastal heights match Procida's (tests_world.js).
    cliff: 42,          // metres over which cliffs rise
    gentleSpan: 406,    // metres over which gentle shores rise
    cliffShare: 0.34,   // share of the shore that is cliff; on Procida 23 % of coastal cells stand 20 m or higher
  },
  plateau: 28,
  hills: [
    { name: 'Terra Alta (old town)', x: 760, z: -560, h: 72.7, r: 254, mesa: true },   // cliff-top old town: flat top, steep sides
    { name: 'Monte di Mezzo', x: -330, z: 140, h: 48.8, r: 349, mesa: true },
    { name: 'Serra Ovest', x: -980, z: -40, h: 15.2, r: 300 },
    { name: 'Conca Sud-Est', x: 520, z: 300, h: -25.1, r: 220 },
    { name: 'Marina hollow', x: -260, z: -700, h: -17.6, r: 330 },
    { name: 'Poggio Chiaia', x: 80, z: 720, h: 34.3, r: 300 },
  ],
  noise: [{ scale: 330, amp: 21 }, { scale: 128, amp: 5.8 }, { scale: 45, amp: 2.5 }],
  // roads: centreline control points (x, z), carriageway width (m), surface, limit (km/h)
  // car streets on Procida: median 6.5 m between facing buildings (research report); carriageways a little less
  roads: [
    // harbour front: along the cliff top from the west, down a ramp, then level round the low bay (the quay)
    { id: 'via_marina', name: 'Via Marina', width: 7.0, surface: 'asphalt', limit: 30, minY: 2.0,
      pts: [[-640, -880], [-500, -893], [-353, -885], [-258, -900], [-165, -912], [-72, -903], [19, -889], [103, -847], [175, -779], [251, -756], [330, -790], [376, -835]] },
    { id: 'via_roma', name: 'Via Roma', width: 6.5, surface: 'asphalt', limit: 50,
      pts: [[103, -847], [80, -740], [40, -620], [0, -480], [-30, -340], [-25, -180], [0, -20]] },
    { id: 'via_chiaia', name: 'Via Chiaia', width: 6.0, surface: 'asphalt', limit: 50,
      pts: [[0, -20], [40, 120], [90, 260], [120, 400], [120, 520], [95, 620], [60, 690]] },
    { id: 'salita_terra', name: 'Salita Terra Alta', width: 5.0, surface: 'cobble', limit: 30,
      pts: [[0, -20], [150, -60], [300, -130], [430, -230], [540, -330], [640, -430], [720, -510], [770, -560]] },
    { id: 'via_faro', name: 'Via del Faro', width: 6.0, surface: 'asphalt', limit: 50,
      pts: [[0, -20], [-180, 20], [-380, 60], [-600, 70], [-820, 40], [-1040, 0], [-1250, -20], [-1400, -35], [-1500, -45]] },
    { id: 'via_ovest', name: 'Via Ovest', width: 6.0, surface: 'asphalt', limit: 50,
      pts: [[-820, 40], [-800, -180], [-760, -400], [-720, -600], [-660, -780], [-640, -880]] },
    { id: 'via_marina_est', name: 'Via Marina Est', width: 6.0, surface: 'asphalt', limit: 50,
      pts: [[376, -835], [470, -800], [560, -720], [600, -610], [590, -480], [560, -390], [540, -330]] },   // joins the Salita lower down: a 12 % road cannot reach the higher junction
  ],
  maxGrade: 0.12,
  spawn: { road: 'via_marina', at: 0.68 },
  // test loop: harbour front -> Via Roma -> Via del Faro -> Via Ovest -> back along the cliff road to the harbour
  testLoop: [
    { road: 'via_roma', from: [103, -847], to: [0, -20] },
    { road: 'via_faro', from: [0, -20], to: [-820, 40] },
    { road: 'via_ovest', from: [-820, 40], to: [-640, -880] },
    { road: 'via_marina', from: [-640, -880], to: [103, -847] },
  ],
};
