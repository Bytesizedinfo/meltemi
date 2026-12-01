// Street chatter: short overheard exchanges by hour and place, for walkers the player passes. No choices, no effects.
// when.hours may wrap midnight ([22, 2]). Scenes with an `if` follow the story, so the chorus's gossip about Lena and
// Nico changes as the island hears more (thieves at Easter, heroes or new bosses in September).
export const SCENES = {
  ambient_forecast: {
    title: 'Forecast', where: { zone: 'Marina Grande', feature: 'ferry_mole' }, when: { hours: [5, 8] }, ambient: true,
    cast: ['fisher', 'oldman'], start: 'a',
    nodes: {
      a: { who: 'fisher', line: 'Libeccio by Thursday.', next: 'b' },
      b: { who: 'oldman', line: 'You said that last Thursday.', next: 'c' },
      c: { who: 'fisher', line: 'And was I wrong? Only about the Thursday.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_hydrofoil: {
    title: 'Full again', where: { zone: 'Marina Grande', feature: 'ticket_booths' }, when: { hours: [6.5, 8.5] }, ambient: true,
    cast: ['fisher'], start: 'a',
    nodes: { a: { who: 'fisher', line: 'The seven-twenty hydrofoil, full again. Suitcases the size of fridges.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_standing: {
    title: 'Standing up', where: { zone: 'Marina Grande', feature: 'marisa_bar' }, when: { hours: [6, 10] }, ambient: true,
    cast: ['waiter'], start: 'a',
    nodes: { a: { who: 'waiter', line: 'A lingua and a coffee, standing. Sitting down is for visitors.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_paid: {
    title: 'Already paid', where: { zone: 'Marina Grande', feature: 'tano_bar' }, when: { hours: [7, 11] }, ambient: true,
    cast: ['waiter'], start: 'a', if: { flag: '!m12_done' },
    nodes: { a: { who: 'waiter', line: "Your coffee's paid, Signora. Zi' Tonino. Like always.", next: 'z' }, z: { end: 'ok' } },
  },
  ambient_tano: {
    title: 'Same thing', where: { zone: 'Marina Grande', feature: 'tano_bar' }, when: { hours: [7, 12] }, ambient: true,
    cast: ['tano'], start: 'a',
    nodes: { a: { who: 'tano', line: 'My nephew counts kilos of shellfish for a living. I count coffees. Same job.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_suitcases: {
    title: 'Twelve suitcases', where: { zone: 'Terra Alta', feature: 'lets' }, when: { hours: [8, 12] }, ambient: true,
    cast: ['neighbour'], start: 'a',
    nodes: { a: { who: 'neighbour', line: 'Twelve suitcases up our lane last night. For a house with a demolition order!', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_fisherman_house: {
    title: 'Authentic', where: { zone: 'Terra Alta', feature: 'lets' }, when: { hours: [10, 18] }, ambient: true,
    cast: ['visitor'], start: 'a',
    nodes: { a: { who: 'visitor', line: "'Authentic fisherman's house,' the agency said. There is a fisherman. Furious.", next: 'z' }, z: { end: 'ok' } },
  },
  ambient_rent: {
    title: 'Not one bed', where: { zone: 'Via Roma' }, when: { hours: [9, 13] }, ambient: true,
    cast: ['neighbour', 'oldwoman'], start: 'a',
    nodes: {
      a: { who: 'neighbour', line: "My grandson moved to Pozzuoli. Rent. His own island, and he can't afford a room.", next: 'b' },
      b: { who: 'oldwoman', line: 'Six hundred thousand visitors last year, and not one bed for that boy.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_lemons: {
    title: 'Bread lemons', where: { zone: 'Centro' }, when: { hours: [8, 13] }, ambient: true,
    cast: ['vendor'], start: 'a',
    nodes: { a: { who: 'vendor', line: 'Lemons! Bread lemons! All pith and sweetness, like my mother-in-law!', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_lunch: {
    title: 'At one', where: { zone: 'Via Roma', road: 'via_roma' }, when: { hours: [12.5, 14] }, ambient: true,
    cast: ['neighbour'], start: 'a',
    nodes: { a: { who: 'neighbour', line: 'Lunch at one. If my son is late again, his plate goes to the cat.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_marshal: {
    title: 'Strange woman', where: { zone: 'Centro', feature: 'station' }, when: { hours: [9, 12] }, ambient: true,
    cast: ['oldman'], start: 'a',
    nodes: { a: { who: 'oldman', line: 'The Maresciallo says good morning to everybody. Everybody! Strange woman.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_pink_houses: {
    title: 'Many steps', where: { zone: 'Marina Grande', road: 'via_marina' }, when: { hours: [15, 19] }, ambient: true,
    cast: ['visitor', 'boy'], start: 'a',
    nodes: {
      a: { who: 'visitor', line: 'Excuse me. The pink houses? The famous view?', next: 'b' },
      b: { who: 'boy', line: 'Corricella. Up the Salita, then down the steps. Many, many steps.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_ball: {
    title: 'The ball', where: { zone: 'Terra Alta' }, when: { hours: [16, 19.5] }, ambient: true,
    cast: ['boy'], start: 'a',
    nodes: { a: { who: 'boy', line: "Signora! The ball! It's on your balcony again! Sorry, Signora!", next: 'z' }, z: { end: 'ok' } },
  },
  ambient_munaciello: {
    title: 'The house elf', where: { zone: 'Terra Alta' }, when: { hours: [13, 18] }, ambient: true,
    cast: ['boy', 'oldwoman'], start: 'a',
    nodes: {
      a: { who: 'boy', line: "It wasn't me, Nonna! It was 'o munaciello!", next: 'b' },
      b: { who: 'oldwoman', line: "The munaciello doesn't eat lemon cream, Ciruzzo. Wipe your mouth.", next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_shoes: {
    title: 'One shoe', where: { zone: 'Marina Grande', road: 'via_marina' }, when: { hours: [19, 22] }, ambient: true,
    cast: ['oldwoman', 'oldman'], start: 'a',
    nodes: {
      a: { who: 'oldwoman', line: 'Look at her shoes. In my day we walked in the shoes we had.', next: 'b' },
      b: { who: 'oldman', line: 'In your day you had one shoe.', next: 'c' },
      c: { who: 'oldwoman', line: 'And it was beautiful.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_who_graziella: {
    title: 'Obviously', where: { zone: 'Marina Grande', feature: 'piazza_marina' }, when: { hours: [18, 22] }, ambient: true,
    cast: ['girl', 'boy'], start: 'a', if: { flag: ['m05_done', '!m09_done'] },
    nodes: {
      a: { who: 'girl', line: 'Who will be Graziella this year?', next: 'b' },
      b: { who: 'boy', line: 'Giulia Esposito. Obviously.', next: 'c' },
      c: { who: 'girl', line: 'Obviously.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_no_lights: {
    title: 'Very old eyes', where: { zone: 'Marina Grande', feature: 'breakwater' }, when: { hours: [22, 2] }, ambient: true,
    cast: ['fisher', 'oldman'], start: 'a',
    nodes: {
      a: { who: 'fisher', line: 'Boats with no lights past the breakwater again.', next: 'b' },
      b: { who: 'oldman', line: 'I saw nothing. My eyes are very old.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_garden_bread: {
    title: 'Bread from the Garden', where: { zone: 'Marina Grande', feature: 'piazza_marina' }, when: { date: 'good_friday', hours: [8.5, 10] }, ambient: true,
    cast: ['oldwoman'], start: 'a',
    nodes: { a: { who: 'oldwoman', line: 'Bread from the Garden. Bless it. The first pieces to the children.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_procession_quiet: {
    title: 'Quiet now', where: { zone: 'Terra Alta', road: 'salita_terra' }, when: { date: 'good_friday', hours: [7.5, 9] }, ambient: true,
    cast: ['carrier'], start: 'a',
    nodes: { a: { who: 'carrier', line: 'Quiet now. Hats off. The Garden is going by.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_thieves: {
    title: 'On Good Friday!', where: { zone: 'Marina Grande' }, when: { hours: [8, 20] }, ambient: true,
    cast: ['oldwoman', 'neighbour'], start: 'a', if: { flag: ['m01_done', '!m04_done'] },
    nodes: {
      a: { who: 'oldwoman', line: 'The Scotto girl and the Esposito boy. On Good Friday! From a Mistero!', next: 'b' },
      b: { who: 'neighbour', line: 'Marta saw her. Marta sees everything, God help us.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_gossip_lemon_tree: {
    title: 'Spinning', where: { zone: 'Via Roma' }, when: { hours: [8, 20] }, ambient: true,
    cast: ['neighbour'], start: 'a', if: { flag: ['m02_done', '!m05_done'] },
    nodes: { a: { who: 'neighbour', line: 'Scotto and Esposito, together, in a lemon tree. Their grandfathers are spinning.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_envelope: {
    title: 'So why?', where: { zone: 'Centro' }, when: { hours: [8, 20] }, ambient: true,
    cast: ['oldman'], start: 'a', if: { flag: ['m04_done', '!m08_done'] },
    nodes: { a: { who: 'oldman', line: 'Tonino got his envelope back, they say. So why does he still say they took it?', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_towels: {
    title: 'Over towels', where: { zone: 'Terra Alta' }, when: { hours: [8, 21] }, ambient: true,
    cast: ['neighbour'], start: 'a', if: { flag: ['m05_done', '!m09_done'] },
    nodes: { a: { who: 'neighbour', line: 'A fight in the lanes on Saturday. Bebè and his cousin. Over towels, they say.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_blue_boat: {
    title: 'Sixty kilos', where: { zone: 'Marina Grande', feature: 'lee_mole' }, when: { hours: [6, 20] }, ambient: true,
    cast: ['fisher'], start: 'a', if: { flag: ['m07_done', 'm07_with_davide', '!m10_done'] },
    nodes: { a: { who: 'fisher', line: 'The coast guard towed a blue boat in at dawn. Sixty kilos aboard. Sixty!', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_ice: {
    title: 'Under the ice', where: { zone: 'Marina Grande', feature: 'ferry_ramp' }, when: { hours: [8, 20] }, ambient: true,
    cast: ['oldman'], start: 'a', if: { flag: ['m08_done', 'm08_plan_police', '!m08_ferry_missed', '!m11_done'] },
    nodes: { a: { who: 'oldman', line: 'They opened a fish van at the ramp. Money under the ice. Under the ice!', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_box: {
    title: 'A box walked', where: { zone: 'Marina Grande', feature: 'ferry_ramp' }, when: { hours: [8, 20] }, ambient: true,
    cast: ['neighbour'], start: 'a', if: { flag: ['m08_done', 'm08_plan_take', '!m08_ferry_missed', '!m11_done'] },
    nodes: { a: { who: 'neighbour', line: 'A box walked off a fish van on Tuesday. Nobody saw. Everybody knows.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_second: {
    title: 'Second is good', where: { zone: 'Marina Grande', feature: 'piazza_marina' }, when: { hours: [8, 22] }, ambient: true,
    cast: ['girl', 'oldwoman'], start: 'a', if: { flag: ['m09_done', '!m11_done'] },
    nodes: {
      a: { who: 'girl', line: "Giulia Esposito came second! In her great-grandmother's silk!", next: 'b' },
      b: { who: 'oldwoman', line: 'Second is a good place. Nobody hates you for it.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_storm_cupboard: {
    title: 'Like the old days', where: { zone: 'Centro' }, when: { date: 'storm', hours: [7, 21] }, ambient: true,
    cast: ['oldman'], start: 'a',
    nodes: { a: { who: 'oldman', line: "Nothing in, nothing out. Like the old days. We eat what's in the cupboard.", next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_fire: {
    title: 'Like a cat', where: { zone: 'Marina Grande', feature: 'cold_stores' }, when: { hours: [7, 21] }, ambient: true,
    cast: ['oldwoman'], start: 'a', if: { flag: ['m11_done', 'm11_at_coldstore', '!m12_done'] },
    nodes: { a: { who: 'oldwoman', line: 'Fire at the cold stores in the storm. Tonino came out soaked, like a cat.', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_sagra_ferry: {
    title: 'Extra crossing', where: { zone: 'Marina Grande', feature: 'piazza_marina' }, when: { date: 'sagra', hours: [23, 24] }, ambient: true,
    cast: ['announcer'], start: 'a',
    nodes: { a: { who: 'announcer', line: 'An extra night crossing at one-fifteen for our visitors. Thank you, goodnight!', next: 'z' }, z: { end: 'ok' } },
  },
  ambient_gossip_heroes: {
    title: 'Same faces', where: { zone: 'Marina Grande', road: 'via_marina' }, when: { hours: [8, 22] }, ambient: true,
    cast: ['oldman', 'oldwoman'], start: 'a', if: { flag: ['m12_done', 'ending_expose'] },
    nodes: {
      a: { who: 'oldman', line: 'The Scotto girl and the Esposito boy. Heroes now. Same faces as at Easter.', next: 'b' },
      b: { who: 'oldwoman', line: 'I always said they were good children.', next: 'c' },
      c: { who: 'oldman', line: 'At Easter you said they were thieves.', next: 'z' },
      z: { end: 'ok' },
    },
  },
  ambient_gossip_new_name: {
    title: 'New name', where: { zone: 'Marina Grande', feature: 'tano_bar' }, when: { hours: [7, 12] }, ambient: true,
    cast: ['fisher', 'oldman'], start: 'a', if: { flag: ['m12_done', 'ending_takeover'] },
    nodes: {
      a: { who: 'fisher', line: "Coffee's paid at Tano's again. Paid by Nico Esposito, every morning now.", next: 'b' },
      b: { who: 'oldman', line: 'New name. Same coffee.', next: 'z' },
      z: { end: 'ok' },
    },
  },
};
