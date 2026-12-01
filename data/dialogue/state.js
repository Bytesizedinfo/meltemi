// The story's named things, shared by every dialogue module, the engines and tests_dialogue.js. Authored data, no code.
// docs/story-bible.md explains each list; this file is the canonical spelling.
//   CAST        speaker ids -> { name (subtitle label), full, age, role }
//   ZONES       allowed where.zone values (data/island.js zones plus 'Rural' and 'Sea')
//   FEATURES    named places -> { x, z, zone, note }  (metres, world frame; 'proposed' = not yet in the world)
//   START       starting relationship values (holder -> target), default T 0.5, W 0.3, C 0
//   STEP        one effect step in trust, warmth or commitment
//   EVIDENCE    id -> { links: ['sign'|'pay'|'lets'|'sea'|'past'], from: mission, what }
//   DISCLOSURES id -> { who, level 1-4, what }      (the disclosure ladder; id is 'who:topic')
//   LIES        id -> { liar, to, ceiling, what }   (a found lie caps holder->liar trust at ceiling for good)
//   FLAGS       id -> source: 'dialogue' (set by a scene's do) or 'engine' (set by the mission or social engine)
//   ACTS        stage directions a node may carry
//   ROMANCE     pairs that may kiss (each is a love-interest route)
//   DATES       named story dates for when.date
export const CAST = {
  lena: { name: 'Lena', full: 'Maddalena "Lena" Scotto', age: 28, role: 'lead: deck officer on the hydrofoils' },
  nico: { name: 'Nico', full: 'Nicola "Nico" Esposito', age: 32, role: 'lead: boat hire and fix-anything on the Marina' },
  davide: { name: 'Davide', full: 'Davide Schiano', age: 31, role: "coast guard petty officer; Lena's other love interest" },
  marisa: { name: 'Marisa', full: 'Marisa Costagliola', age: 30, role: "pastry bar on the Marina, runs the Sagra committee; Nico's other love interest" },
  tonino: { name: "Zi' Tonino", full: 'Antonio Mazzella', age: 71, role: 'the fixer' },
  valli: { name: 'Valli', full: 'Ing. Edoardo Valli', age: 39, role: "Ferrante Sviluppi's project manager" },
  russo: { name: "'O Russo", full: "Raffaele Scotto, 'o Russo", age: 58, role: "the poachers' skipper" },
  bebe: { name: 'Bebè', full: 'Pasquale "Bebè" Esposito', age: 35, role: "Tonino's heavy; Nico's cousin" },
  aldo: { name: 'Aldo', full: 'Geom. Aldo Costagliola', age: 54, role: 'clerk in the town technical office: the friendly signature' },
  ciro: { name: 'Ciro', full: 'Ciro Scotto', age: 19, role: "'o Russo's nephew, a float carrier" },
  teresa: { name: 'Teresa', full: 'Teresa Scotto', age: 57, role: "Lena's mother, seamstress" },
  assunta: { name: 'Nonna Assunta', full: 'Assunta Esposito', age: 86, role: "Nico's grandmother" },
  tano: { name: 'Tano', full: 'Gaetano Schiano', age: 63, role: "harbour bar by the ferry mole; Davide's uncle" },
  priest: { name: 'Don Salvatore', full: 'Don Salvatore Ambrosino', age: 68, role: 'parish priest of San Michele' },
  marshal: { name: 'Pellegrino', full: 'Maresciallo Rita Pellegrino', age: 46, role: 'commander of the island station (from Bari)' },
  marta: { name: 'Signora Marta', full: 'Marta Lubrano', age: 74, role: "Teresa's neighbour in Terra Alta; the balcony" },
  titina: { name: 'Titina', full: 'Concetta "Titina" Costagliola', age: 26, role: "Marisa's cousin; cleans the lets" },
  giulia: { name: 'Giulia', full: 'Giulia Esposito', age: 17, role: "Nico's niece; a Graziella finalist" },
  peppino: { name: 'Peppino', full: 'Giuseppe "Peppino" Schiano', age: 69, role: 'secretary of the float association; carried for 43 years' },
  comandante: { name: 'Comandante', full: 'Comandante Enzo Ambrosino', age: 61, role: "master of Lena's hydrofoil" },
  peppe: { name: 'Peppe', full: 'Peppe, ramp hand', age: 40, role: 'deckhand on the car ferry' },
  // the chorus without names: subtitle shows the role
  fisher: { name: 'Fisherman', role: 'chorus' },
  oldman: { name: 'Old man', role: 'chorus' },
  oldwoman: { name: 'Old woman', role: 'chorus' },
  boy: { name: 'Boy', role: 'chorus' },
  girl: { name: 'Girl', role: 'chorus' },
  visitor: { name: 'Visitor', role: 'chorus' },
  guest: { name: 'Guest', role: 'chorus: a holiday-let guest' },
  waiter: { name: 'Waiter', role: 'chorus' },
  vendor: { name: 'Fruit seller', role: 'chorus' },
  neighbour: { name: 'Neighbour', role: 'chorus' },
  carrier: { name: 'Carrier', role: 'chorus: an older float carrier' },
  officer: { name: 'Carabiniere', role: 'chorus' },
  radio: { name: 'Radio', role: 'coast guard or port radio' },
  announcer: { name: 'Announcer', role: 'Sagra stage' },
  driver: { name: 'Van driver', role: 'chorus' },
  crew: { name: 'Crewman', role: "chorus: one of 'o Russo's crew" },
};

export const LEADS = ['lena', 'nico'];

export const ZONES = ['Marina Grande', 'Terra Alta', 'Centro', 'Via Roma', 'Chiaia', 'Rural', 'Sea'];

export const FEATURES = {
  ferry_mole: { x: 87, z: -892, zone: 'Marina Grande', note: 'root of the ferry mole (head at 157, -979)' },
  ferry_ramp: { x: 129, z: -937, zone: 'Marina Grande', note: 'where the car ferry lands its stern ramp; the port checkpoint' },
  ticket_booths: { x: 92, z: -915, zone: 'Marina Grande', note: 'ferry ticket booths and the passenger shelter' },
  breakwater: { x: 221, z: -958, zone: 'Marina Grande', note: 'outer breakwater, 143,-981 to 299,-934; boats lie on its inner face' },
  old_jetty: { x: 238, z: -782, zone: 'Marina Grande', note: "Molo Vecchio, 37.5 m; Nico's boats" },
  lee_mole: { x: 351, z: -847, zone: 'Marina Grande', note: 'lee mole, 71.5 m; the coast guard berth' },
  cold_stores: { x: 290, z: -800, zone: 'Marina Grande', note: 'proposed: on the quay seaward of Via Marina between the old jetty and the lee mole; Cella 3 has a slip' },
  piazza_marina: { x: 112, z: -852, zone: 'Marina Grande', note: 'the square where Via Roma meets the quay: procession end, Sagra stage' },
  tano_bar: { x: 98, z: -866, zone: 'Marina Grande', note: "proposed: Tano's harbour bar facing the ferry mole" },
  marisa_bar: { x: 178, z: -806, zone: 'Marina Grande', note: "proposed: Marisa's pastry bar on the promenade" },
  nico_hut: { x: 232, z: -772, zone: 'Marina Grande', note: "proposed: Nico's hire hut at the root of the old jetty" },
  workshop: { x: 722, z: -522, zone: 'Terra Alta', note: 'proposed: the old palazzo; float workshop below, amnesty archive above' },
  abbey: { x: 762, z: -560, zone: 'Terra Alta', note: 'San Michele, the abbey church and its square at the top of the Salita' },
  corricella_wall: { x: 905, z: -500, zone: 'Terra Alta', note: 'proposed: the parapet over the Corricella amphitheatre, head of the cliff stair' },
  corricella_landing: { x: 989, z: -465, zone: 'Rural', note: 'the stone landing at the foot of the cliff stair' },
  teresa_house: { x: 812, z: -470, zone: 'Terra Alta', note: "proposed: Teresa's house on the lane above Corricella" },
  marta_balcony: { x: 728, z: -512, zone: 'Terra Alta', note: 'proposed: opposite the workshop door' },
  lets: { x: 690, z: -470, zone: 'Terra Alta', note: 'proposed: the four lets in the lanes west of the abbey' },
  town_hall: { x: -22, z: -62, zone: 'Centro', note: 'proposed: town hall, technical office on the ground floor' },
  station: { x: 30, z: -100, zone: 'Centro', note: 'the Carabinieri station (placed and registered by the police package)' },
  aldo_house: { x: -14, z: -418, zone: 'Via Roma', note: "proposed: the clerk's house with a walled lemon garden" },
  assunta_house: { x: 70, z: 600, zone: 'Chiaia', note: "proposed: Nonna Assunta's house above the beach" },
  chiaia_beach: { x: 70, z: 690, zone: 'Chiaia', note: 'the beach at the end of Via Chiaia, where small boats haul out' },
  valli_villa: { x: 130, z: 700, zone: 'Chiaia', note: 'proposed: the rented villa on Poggio Chiaia' },
  punta_est_cave: { x: 1500, z: 170, zone: 'Sea', note: 'proposed: sea cave under the Punta Est cliffs (the stash)' },
  capo_faro: { x: -1500, z: -45, zone: 'Rural', note: 'the lighthouse cape at the end of Via del Faro' },
};

// relationship starting values: holder -> target (what holder feels about target). Unlisted pairs: T 0.5, W 0.3, C 0.
export const START = {
  'nico>lena': { trust: 0.5, warmth: 0.2, commitment: 0 },
  'lena>nico': { trust: 0.5, warmth: 0.2, commitment: 0 },
  'davide>lena': { trust: 0.5, warmth: 0.45, commitment: 0 },
  'lena>davide': { trust: 0.5, warmth: 0.45, commitment: 0 },
  'marisa>nico': { trust: 0.5, warmth: 0.55, commitment: 0 },
  'nico>marisa': { trust: 0.5, warmth: 0.5, commitment: 0 },
  'marisa>lena': { trust: 0.5, warmth: 0.3, commitment: 0 },
  'davide>nico': { trust: 0.5, warmth: 0.25, commitment: 0 },
  'tonino>lena': { trust: 0.5, warmth: 0.5, commitment: 0 },
  'tonino>nico': { trust: 0.55, warmth: 0.6, commitment: 0 },
  'teresa>lena': { trust: 0.8, warmth: 0.9, commitment: 0 },
  'teresa>nico': { trust: 0.5, warmth: 0.1, commitment: 0 },
  'assunta>nico': { trust: 0.8, warmth: 0.9, commitment: 0 },
  'assunta>lena': { trust: 0.5, warmth: 0.1, commitment: 0 },
  'bebe>nico': { trust: 0.5, warmth: 0.6, commitment: 0 },
  'russo>lena': { trust: 0.5, warmth: 0.3, commitment: 0 },
  'russo>nico': { trust: 0.5, warmth: 0.25, commitment: 0 },
};
export const STEP = { trust: 0.05, warmth: 0.05, commitment: 0.05 };
// warmth read as a bond tier for greetings, distance and touch (docs/story-bible.md, "Address and greetings")
export const TIERS = { stranger: 0, acquaintance: 0.3, friend: 0.5, close: 0.7 };

export const EVIDENCE = {
  float_hollow: { links: ['pay'], from: 'm01', what: "photo of the hollow in the Garden float's base, Tonino's men at it" },
  crate_tag: { links: ['sea'], from: 'm01', what: 'a plastic fish-crate tag, "Cella 3", found in the empty hollow' },
  carry_roster: { links: ['sea'], from: 'm02', what: "the Garden float's carriers, Ciro added the night before on Tonino's word" },
  file_signout: { links: ['sign'], from: 'm02', what: 'the registry: twelve Terra Alta demolition files signed out by A.C. on one day' },
  mussel_photos: { links: ['sea'], from: 'm03', what: 'date mussels in chilled tubs in Cella 3' },
  cold_ledger: { links: ['sea', 'pay'], from: 'm03', what: "the cold store's ledger: kilos, boats, dawn times, and cash lines marked F." },
  feast_recording: { links: ['pay'], from: 'm04', what: 'Tonino, Valli and the skipper at San Michele: the quay to be signed at the Sagra' },
  let_photos: { links: ['lets'], from: 'm05', what: 'four houses under demolition orders let to visitors with no registration code' },
  booking_codes: { links: ['lets', 'pay'], from: 'm05', what: "the guests' booking printouts, agency codes that lead to Ferrante" },
  clerk_photos: { links: ['sign', 'pay'], from: 'm06', what: 'Valli handing the clerk an envelope at the villa dinner' },
  old_letter: { links: ['past'], from: 'm06', what: "Michele Scotto's unopened letter of 1980 to Gennaro Esposito" },
  logbook: { links: ['past'], from: 'm06', what: "the blue boat Meltemi's log, Michele's hand, the night of the seizure" },
  poach_video: { links: ['sea'], from: 'm07', what: "video of divers and the skipper's boat at the Punta Est cave at dawn" },
  seizure_report: { links: ['sea'], from: 'm07', what: "Davide's copy of the coast guard seizure report" },
  van_manifest: { links: ['sea', 'pay'], from: 'm08', what: "photos of the reefer van's manifest and of Valli boarding" },
  van_seized: { links: ['sea', 'pay'], from: 'm08', what: 'the Carabinieri search of the van at the ramp: shellfish and cash on record' },
  cash_box: { links: ['pay'], from: 'm08', what: "the season's cash, taken from the van before the ramp" },
  sale_contract: { links: ['sign', 'pay'], from: 'm09', what: 'photo of the signed sale of the cold stores and the quay concession' },
  spreadsheet: { links: ['sign', 'pay', 'lets'], from: 'm11', what: "Valli's file: every house, every fee, every signature" },
  ledgers_saved: { links: ['sea', 'pay'], from: 'm11', what: 'the cold store ledgers carried out of the fire' },
  russo_statement: { links: ['sea', 'pay'], from: 'm11', what: "the skipper's word, given to Davide" },
};

export const DISCLOSURES = {
  'lena:sea': { who: 'lena', level: 1, what: 'what the hydrofoil work is like; why she likes a timetable' },
  'lena:house': { who: 'lena', level: 2, what: "her mother's house is on the demolition list; why she came home" },
  'lena:father': { who: 'lena', level: 3, what: 'her father went to sea and did not come home; she went to see where he went' },
  'lena:leaving': { who: 'lena', level: 3, what: '"I am good at leaving." She is afraid she will choose the sea again' },
  'lena:grandfather': { who: 'lena', level: 4, what: 'her grandfather ran, and wrote it down' },
  'nico:boats': { who: 'nico', level: 1, what: 'his boats are named after saints so somebody up there owes him' },
  'nico:debt': { who: 'nico', level: 2, what: 'he owes Tonino; how much; why' },
  'nico:counted': { who: 'nico', level: 3, what: '"Everyone likes me. Nobody counts on me."' },
  'nico:grandfather': { who: 'nico', level: 4, what: 'his grandfather did two years for the blue boat; the debt came down to him' },
  'davide:posting': { who: 'davide', level: 1, what: 'six years in the Adriatic; asked to come home' },
  'davide:father': { who: 'davide', level: 3, what: "his father dove for date mussels on 'o Russo's boat and broke his back" },
  'davide:favour': { who: 'davide', level: 4, what: "he once let 'o Russo's boat go, for his father's sake" },
  'marisa:graziella': { who: 'marisa', level: 1, what: 'she ran for Graziella at seventeen and lost' },
  'marisa:bar': { who: 'marisa', level: 2, what: "the bar's building is for sale; the rent will kill it" },
  'marisa:sponsor': { who: 'marisa', level: 3, what: "Tonino's money pays for the Sagra, and she knew what the lets were" },
  'marisa:want': { who: 'marisa', level: 3, what: '"I want someone who comes back on the day he says."' },
  'russo:brother': { who: 'russo', level: 3, what: 'his brother drowned in a blue boat in the winter of 1981' },
  'valli:guarantee': { who: 'valli', level: 3, what: 'he signed personal guarantees; if the project fails, he does' },
  'tonino:hunger': { who: 'tonino', level: 4, what: 'what he did in 1979, nearly said aloud' },
  'teresa:refused': { who: 'teresa', level: 2, what: 'Tonino offered to buy the house; she said no' },
  'assunta:letter': { who: 'assunta', level: 4, what: "she kept Michele's letter unopened for forty-five years" },
};

export const LIES = {
  nico_tag_hidden: { liar: 'nico', to: 'lena', ceiling: 0.8, what: 'm01: "I\'ve got nothing. Trust me." He has the crate tag' },
  lena_mother_robes: { liar: 'lena', to: 'teresa', ceiling: 0.9, what: 'm01: she was only delivering robes' },
  lena_davide_fishing: { liar: 'lena', to: 'davide', ceiling: 0.8, what: 'm03: night fishing, she says, with no rods' },
  lena_davide_nico: { liar: 'lena', to: 'davide', ceiling: 0.7, what: 'm07: "There is nothing with Nico."' },
  nico_marisa_lena: { liar: 'nico', to: 'marisa', ceiling: 0.7, what: 'm05: "Lena? We work together. That\'s all."' },
  nico_hid_offer: { liar: 'nico', to: 'lena', ceiling: 0.6, what: "m10: he hides Tonino's offer" },
  lena_hid_offer: { liar: 'lena', to: 'nico', ceiling: 0.6, what: "m10: she hides Tonino's offer" },
  nico_fake_accept: { liar: 'nico', to: 'tonino', ceiling: 0.3, what: "m10: he pretends to take Tonino's deal" },
  lena_fake_accept: { liar: 'lena', to: 'tonino', ceiling: 0.3, what: "m10: she pretends to take Tonino's deal" },
};

export const FLAGS = {
  // mission progress and outcomes, set by the mission engine
  m01_done: 'engine', m02_done: 'engine', m03_done: 'engine', m04_done: 'engine', m05_done: 'engine', m06_done: 'engine',
  m07_done: 'engine', m08_done: 'engine', m09_done: 'engine', m10_done: 'engine', m11_done: 'engine', m12_done: 'engine',
  m01_chase_caught: 'engine',       // Nico caught Lena in the lanes (else she stopped at the wall herself)
  m03_escaped_boat: 'engine', m03_escaped_scooter: 'engine',
  m04_recorded: 'engine',           // the meeting was recorded in full
  m04_spotted: 'engine',            // Tonino spotted the tail
  m05_fight_won: 'engine', m05_fight_lost: 'engine', m05_arrested: 'engine', m05_escaped: 'engine',
  m07_meltemi_wrecked: 'engine',    // the skipper's boat broke on the rocks
  m08_ferry_missed: 'engine',       // the van sailed before they reached the ramp
  m09_fight_breakwater: 'engine',
  m11_at_coldstore: 'engine', m11_at_cliffs: 'engine',
  // the evidence chain: set by the engine from EVIDENCE links held
  link_sign: 'engine', link_pay: 'engine', link_lets: 'engine', link_sea: 'engine', link_past: 'engine',
  // witness and gossip: set by the social engine when a character saw or heard
  marta_saw_lena: 'engine', nico_saw_lena_davide: 'engine', lena_saw_nico_marisa: 'engine', gossip_offer: 'engine',
  // set by dialogue
  told_mother_archive: 'dialogue', nico_saw_ciro: 'dialogue', tag_shared: 'dialogue', nico_kept_tag: 'dialogue',
  feud_spoken: 'dialogue', took_tonino_deadline: 'dialogue', lena_knows_tell: 'dialogue', aldo_pastries: 'dialogue', aldo_warned: 'dialogue',
  peppino_told: 'dialogue', nico_knows_cella3: 'dialogue', pact: 'dialogue',
  m03_plan_boat: 'dialogue', m03_plan_scooter: 'dialogue', dumped_mussels: 'dialogue', ledger_taken: 'dialogue',
  told_davide_coldstore: 'dialogue', davide_coffee: 'dialogue', lena_laughed: 'dialogue', numbers_swapped: 'dialogue',
  titina_paid: 'dialogue', nico_spared_bebe: 'dialogue', nico_beat_bebe: 'dialogue', told_marshal_lets: 'dialogue',
  teresa_met_nico: 'dialogue', letter_opened: 'dialogue', feud_ended: 'dialogue', delivered_datteri: 'dialogue',
  dumped_delivery: 'dialogue', swapped_delivery: 'dialogue', nico_asked_meltemi: 'dialogue',
  m07_with_davide: 'dialogue', m07_alone: 'dialogue', nico_shared_channel: 'dialogue', saved_russo: 'dialogue',
  lena_davide_dinner: 'dialogue', lena_davide_notyet: 'dialogue',
  m08_plan_police: 'dialogue', m08_plan_take: 'dialogue', m08_plan_watch: 'dialogue', m08_ramp_delayed: 'dialogue',
  valli_doubt: 'dialogue', debt_paid: 'dialogue',
  lena_helped_marisa: 'dialogue', nico_marisa_dance: 'dialogue', bebe_looked_away: 'dialogue',
  lena_nico_kissed: 'dialogue', lena_nico_notyet: 'dialogue', lena_davide_kissed: 'dialogue', nico_marisa_kissed: 'dialogue',
  lena_nico_broke: 'dialogue', chose_davide: 'dialogue', chose_marisa: 'dialogue',
  tempted_nico: 'dialogue', tempted_lena: 'dialogue', offer_told: 'dialogue', offer_accepted: 'dialogue',
  tonino_admitted: 'dialogue', repaired_offer: 'dialogue',
  saved_tonino: 'dialogue', saved_ledgers: 'dialogue', valli_turned: 'dialogue',
  ending_expose: 'dialogue', ending_takeover: 'dialogue',
  lena_nico_together: 'dialogue', lena_nico_friends: 'dialogue', lena_davide_together: 'dialogue', nico_marisa_together: 'dialogue',
  said_it_first: 'dialogue',
};

export const ACTS = [
  'nod', 'wave', 'handshake', 'cheek_kiss', 'hand_on_arm', 'hug', 'hold_hand', 'embrace', 'kiss', 'cutaway',
  'lift', 'cross', 'photo', 'record', 'call', 'give', 'pay', 'sit', 'stand', 'laugh', 'look_away', 'walk_off', 'silence',
];

// a kiss or a fade to black may only happen inside one of these pairs
export const ROMANCE = [['lena', 'nico'], ['lena', 'davide'], ['nico', 'marisa']];

export const DATES = ['good_friday', 'easter_tuesday', 'late_april', 'san_michele_may', 'june', 'july', 'sagra', 'september',
  'storm', 'san_michele_sep', 'christmas'];
