// Mission 8, "Ferry day" (late July, 13:20-14:10). The season's cash leaves in the cold stores' reefer van on the 14:10
// car ferry. A race from Chiaia to the ramp, the port check, and three plans: the police, the box, or the photos.
export const SCENES = {
  m08_call: {
    title: 'Ten past two', where: { zone: 'Chiaia', feature: 'chiaia_beach' }, when: { date: 'july', hours: [13.3, 13.4] },
    cast: ['nico', 'marisa', 'lena'], pov: 'nico', start: 'a',
    note: 'Marisa on the phone. The story timer starts at 13:20: the ramp lifts at 14:10 unless Lena delays it.',
    nodes: {
      a: { who: 'marisa', line: "Nico. Titina saw Bebè loading the reefer van at the cold stores.", act: 'call', next: 'b' },
      b: { who: 'marisa', line: 'The two-ten car ferry. And the Ingegnere has a ticket for the same one.', next: 'c' },
      c: { who: 'marisa', line: "Run, amore. Me dai 'na voce after, eh? Don't make me sweep you up.", next: 'd' },
      d: { branch: [{ if: { warmth: { 'lena>nico': '>=0.5' } }, next: 'd1' }, { next: 'd2' }] },
      d1: { who: 'lena', line: 'Thirteen twenty, Nico. Fifty minutes, Chiaia to the ramp, at lunch.', next: 'e' },
      d2: { who: 'lena', line: 'Thirteen twenty, Esposito. Fifty minutes, Chiaia to the ramp, at lunch.', next: 'e' },
      e: { who: 'lena', line: 'And when we get there? What do we do?', choices: [
        { text: 'Call the Marshal', do: { flag: 'm08_plan_police' }, next: 'f1' },
        { text: 'Take the money ourselves', do: { flag: 'm08_plan_take', trust: { lena: -1 } }, next: 'f2' },
        { text: 'Just photograph it all', do: { flag: 'm08_plan_watch' }, next: 'f3' },
      ] },
      f1: { who: 'nico', line: 'We call Pellegrino. The Carabinieri open the van at the ramp.', next: 'g1' },
      g1: { branch: [{ if: { trust: { lena: '>=0.55' } }, next: 'g1a' }, { next: 'g1b' }] },
      g1a: { who: 'lena', line: 'Yes. Calling her now. She said bring her something for a file.', act: 'call', next: 'h' },
      g1b: { who: 'lena', line: "The police? You? Fine. I'll call. You drive.", act: 'call', next: 'h' },
      f2: { who: 'nico', line: "We take it, before the ramp. It's island money. It stays on the island.", next: 'g2' },
      g2: { who: 'lena', line: "Nico. That's his money. If we take it, we're him.", next: 'g2b' },
      g2b: { who: 'nico', line: "If we take it, he's poorer. Start there. Argue in the car.", next: 'h' },
      f3: { who: 'nico', line: 'Photos. The van, the plates, the Ingegnere boarding. No heroics.', next: 'g3' },
      g3: { who: 'lena', line: 'No heroics. I like this version of you.', next: 'h' },
      h: { who: 'lena', line: "Drive. I navigate. Via Chiaia, Via Roma, and don't stop for anyone.", next: 'z' },
      z: { end: 'race' },
    },
  },

  m08_ramp: {
    title: 'Reefers board last', where: { zone: 'Marina Grande', feature: 'ferry_ramp' }, when: { date: 'july', hours: [14, 14.1] },
    cast: ['lena', 'peppe', 'nico'], pov: 'lena', start: 'a', if: { flag: '!m08_ferry_missed' },
    nodes: {
      a: { who: 'peppe', line: 'Lena! Off duty and running? Who died?', act: 'wave', next: 'b' },
      b: { who: 'lena', line: 'Nobody yet. Peppe, the reefer van in the queue. When does it board?', next: 'c' },
      c: { who: 'peppe', line: 'Last. Reefers go on last, by the stern. Two minutes, then the ramp comes up.', choices: [
        { text: 'Delay the ramp', do: { flag: 'm08_ramp_delayed', trust: { peppe: -1, nico: +1 } }, next: 'd1' },
        { text: 'Ask him to refuse the van', next: 'd2' },
        { text: 'Let it board', next: 'd3' },
      ] },
      d1: { who: 'lena', line: "Your ramp chain's twisted on the port side. Check it before the master does.", next: 'e1' },
      e1: { who: 'peppe', line: 'Twisted? Mannaggia. Give me five minutes.', next: 'f' },
      d2: { who: 'lena', line: "Peppe, don't let that van on. Please. I can't say why.", next: 'e2' },
      e2: { who: 'peppe', line: "Lena, I load what pays. I'm sorry. Two minutes.", next: 'f' },
      d3: { who: 'lena', line: 'Thank you, Peppe. Calm seas.', next: 'f' },
      f: { who: 'nico', line: "Lena. There. Behind the shelter. Choose fast, it's moving.", next: 'z' },
      z: { end: 'ok' },
    },
  },

  m08_search: {
    title: 'Under the ice', where: { zone: 'Marina Grande', feature: 'ferry_ramp' }, when: { date: 'july', hours: [14.1, 14.3] },
    cast: ['lena', 'marshal', 'driver'], pov: 'lena', start: 'a', if: { flag: ['m08_plan_police', '!m08_ferry_missed'] },
    nodes: {
      a: { who: 'marshal', line: "Signorina Scotto. You called, I came. If this is towels, I'll be cross.", next: 'b' },
      b: { who: 'marshal', line: 'Open the back, please. Slowly.', next: 'c' },
      c: { who: 'driver', line: "It's fish! Fish for the mainland! I only drive!", next: 'd' },
      d: { who: 'marshal', line: 'Under the ice, date mussels. Under the date mussels, a cool box.', next: 'e' },
      e: { who: 'marshal', line: 'Cash. A great deal of it. In a fish van. On a Tuesday.', next: 'f' },
      f: { who: 'marshal', line: 'This, Signorina Scotto, I can put in a file.', do: { evidence: 'van_seized', trust: { marshal: +2 } }, next: 'g' },
      g: { who: 'lena', line: 'Whose van is it, Maresciallo?', next: 'h' },
      h: { who: 'marshal', line: 'A cooperative. Cooperatives have no faces. But this is a start.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  m08_take: {
    title: 'A compressor, two minutes', where: { zone: 'Marina Grande', feature: 'ferry_ramp' }, when: { date: 'july', hours: [14.1, 14.2] },
    cast: ['nico', 'driver', 'lena'], pov: 'nico', start: 'a', if: { flag: ['m08_plan_take', '!m08_ferry_missed'] },
    nodes: {
      a: { who: 'nico', line: "Your reefer's alarm is blinking, friend. Compressor. I fix them. Two minutes.", next: 'b' },
      b: { who: 'driver', line: "Two minutes? They'll leave me on the quay!", next: 'c' },
      c: { who: 'nico', line: "Then one. Hold this. And this. Don't look at the back.", act: 'give', next: 'd' },
      d: { who: 'lena', line: "A cool box under the ice. Heavy. It's money, Nico.", next: 'e' },
      e: { who: 'nico', line: "Done, friend! Runs like a dream. Board, board, they're waving at you.", next: 'f' },
      f: { who: 'lena', line: 'Now what do we do with it?', choices: [
        { text: 'Hide it under the hut', do: { evidence: 'cash_box' }, next: 'g1' },
        { text: 'Pay off my debt with it', do: { evidence: 'cash_box', flag: 'debt_paid', trust: { lena: -2 } }, next: 'g2' },
      ] },
      g1: { who: 'nico', line: "Under the floor of the hut. Nobody looks under a fixer's floor.", next: 'h' },
      g2: { who: 'nico', line: "Nine thousand of this is mine. Tonino's money pays Tonino.", next: 'g2b' },
      g2b: { who: 'lena', line: "Then you're paying him with his own rot.", next: 'g2c' },
      g2c: { who: 'nico', line: "Exactly. Isn't it beautiful?", next: 'h' },
      h: { who: 'lena', line: 'He will know. By tonight the whole island will know a box walked.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  m08_watch: {
    title: 'Men in hats', where: { zone: 'Marina Grande', feature: 'ferry_ramp' }, when: { date: 'july', hours: [14.1, 14.2] },
    cast: ['lena', 'nico'], pov: 'lena', start: 'a', if: { flag: ['m08_plan_watch', '!m08_ferry_missed'] },
    nodes: {
      a: { who: 'lena', line: "Plates. Manifest on the dashboard. 'Fresh fish, Cooperativa Vessara.'", act: 'photo', next: 'b' },
      b: { who: 'nico', line: 'And the Ingegnere walking up the ramp with a briefcase and a hat.', next: 'c' },
      c: { who: 'lena', line: 'A hat. Who wears a hat on a ferry?', next: 'd' },
      d: { who: 'nico', line: 'Men who think a hat is a disguise.', act: 'photo', do: { evidence: 'van_manifest' }, next: 'z' },
      z: { end: 'ok' },
    },
  },

  m08_missed: {
    title: 'Fourteen eleven', where: { zone: 'Marina Grande', feature: 'ticket_booths' }, when: { date: 'july', hours: [14.15, 14.3] },
    cast: ['lena', 'nico'], pov: 'lena', start: 'a', if: { flag: 'm08_ferry_missed' },
    note: 'Soft fail: the van sailed. The booking at the ticket booth still gives a lesser item for the chain.',
    nodes: {
      a: { who: 'lena', line: "Gone. The stern ramp's up. Fourteen eleven.", next: 'b' },
      b: { who: 'nico', line: 'One minute. We missed it by one minute.', next: 'c' },
      c: { who: 'lena', line: "Then the booking. Vans book at the booth. Come on.", next: 'd' },
      d: { who: 'nico', line: "You never stop, do you?", next: 'e' },
      e: { who: 'lena', line: 'Not on a timetable. There. Plate, company, signature.', act: 'photo', do: { evidence: 'van_manifest' }, next: 'z' },
      z: { end: 'ok' },
    },
  },

  m08_valli: {
    title: 'A weather forecast', where: { zone: 'Marina Grande', feature: 'ferry_mole' }, when: { date: 'july', hours: [14, 14.1] },
    cast: ['nico', 'valli'], pov: 'nico', start: 'a', if: { flag: '!m08_ferry_missed' },
    nodes: {
      a: { who: 'valli', line: 'The boat man. Let me be transparent: I know who you are now.', next: 'b' },
      b: { who: 'valli', line: 'You and the deck officer. You have been very busy with my project.', next: 'c' },
      c: { who: 'nico', line: 'Your project eats date mussels, Ingegnere. Did they tell you that part?', next: 'd' },
      d: { who: 'valli', line: 'I was told this was a property project. Houses, lets, a marina.', choices: [
        { text: "Ask what's under the van's ice", do: { flag: 'valli_doubt' }, next: 'e1' },
        { text: 'Threaten him', do: { trust: { valli: -1 } }, next: 'e2' },
        { text: 'Wish him a good crossing', next: 'e3' },
      ] },
      e1: { who: 'nico', line: "Ask what's in the reefer you're sailing with. Ask under the ice.", next: 'f1' },
      f1: { act: 'silence', next: 'g1' },
      g1: { who: 'valli', line: "I don't eat shellfish. I never asked. That was the point of not asking.", next: 'z' },
      e2: { who: 'nico', line: 'When it falls, Ingegnere, it falls on the man with the spreadsheet.', next: 'f2' },
      f2: { who: 'valli', line: 'Is that a threat, Signor Esposito?', next: 'g2' },
      g2: { who: 'nico', line: "It's a weather forecast.", next: 'z' },
      e3: { who: 'nico', line: 'Buon viaggio, Ingegnere. Mind the hat in the wind.', next: 'z' },
      z: { end: 'ok' },
    },
  },
};
