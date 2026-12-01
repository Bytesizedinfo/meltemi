// Mission 11, "Storm" (late September). An early libeccio stops every crossing: no reinforcements, nobody leaves.
// Hidden offers come out through gossip; the quarrel and its repair; the last confrontation at the cold stores (if
// 'o Russo owes them and tips them off) or at the Punta Est cave; Valli, stranded, can be turned; then the decision.
export const SCENES = {
  m11_port: {
    title: 'Nothing sails', where: { zone: 'Marina Grande', feature: 'ticket_booths' }, when: { date: 'storm', hours: [7, 7.5] },
    cast: ['lena', 'comandante', 'marshal'], pov: 'lena', start: 'a',
    note: 'Hydrofoils stop at sea state 6-7 with SW gales (research report 2); ferries are suspended until the wind drops.',
    nodes: {
      a: { who: 'comandante', line: 'Everything is cancelled, Scotto. Libeccio, force seven, gusting eight.', next: 'b' },
      b: { who: 'comandante', line: 'Four metres at the harbour mouth. Nothing sails until Thursday.', next: 'c' },
      c: { who: 'lena', line: 'Nothing in, nothing out. The island is an island again.', next: 'd' },
      d: { who: 'marshal', line: 'Which means no reinforcements, Signorina. Three officers, one car. And you.', next: 'e' },
      e: { who: 'marshal', line: "Mazzella's man was seen carrying fuel cans into the cold stores at dawn.", next: 'f' },
      f: { who: 'marshal', line: 'I cannot search on a sighting. Bring me something. Quickly.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_gossip_lena: {
    title: 'Tonino only smiles at a price', where: { zone: 'Marina Grande', feature: 'tano_bar' }, when: { date: 'storm', hours: [8, 8.5] },
    cast: ['lena', 'tano'], pov: 'lena', start: 'a', if: { lie: 'nico_hid_offer', lieFound: '!nico_hid_offer' },
    nodes: {
      a: { who: 'tano', line: 'Lena. Your Esposito sat with Tonino on my terrace a whole morning last week.', next: 'b' },
      b: { who: 'tano', line: 'Tonino left smiling. Tonino only smiles at a good price.', next: 'c' },
      c: { who: 'lena', line: 'He told me it was engines.', act: 'silence', do: { lieFound: 'nico_hid_offer' }, next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_gossip_nico: {
    title: 'Capri!', where: { zone: 'Marina Grande', road: 'via_marina' }, when: { date: 'storm', hours: [8, 8.5] },
    cast: ['nico', 'marta'], pov: 'nico', start: 'a', if: { lie: 'lena_hid_offer', lieFound: '!lena_hid_offer' },
    nodes: {
      a: { who: 'marta', line: "Nico Esposito. Teresa's file came back stamped. Tonino carried it himself.", next: 'b' },
      b: { who: 'marta', line: "And a post for the girl, on Capri. Capri! Everybody knows. Didn't she say?", next: 'c' },
      c: { who: 'nico', line: 'She said her mother was happy.', act: 'silence', do: { lieFound: 'lena_hid_offer' }, next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_quarrel_lena: {
    title: 'From the deck, waving', where: { zone: 'Marina Grande', feature: 'nico_hut' }, when: { date: 'storm', hours: [9, 9.5] },
    cast: ['lena', 'nico'], pov: 'lena', start: 'a', if: { lieFound: 'lena_hid_offer' },
    note: 'Demand and withdraw: Nico presses, Lena may go quiet; a costly apology breaks the loop. The trust cap stays.',
    nodes: {
      a: { who: 'nico', line: "Capri. A stamped file. And you looked at me and said 'Mamma's happy'.", next: 'b' },
      b: { who: 'nico', line: 'Were you going to tell me from the hydrofoil? From the deck? Waving?', choices: [
        { text: 'Apologise, and mean it', do: { trust: { nico: +2 }, warmth: { nico: +1 }, flag: 'repaired_offer' }, next: 'c1' },
        { text: 'Go quiet', do: { warmth: { nico: -1 } }, next: 'c2' },
        { text: 'You hid things too', do: { warmth: { nico: -1 } }, next: 'c3' },
      ] },
      c1: { who: 'lena', line: "I'm sorry. I lied because I wanted it. For one night I wanted the house more.", next: 'd1' },
      d1: { who: 'nico', line: 'That is a real sorry. That one cost you something.', next: 'e' },
      c2: { act: 'silence', next: 'd2' },
      d2: { who: 'nico', line: "Don't do that. Don't go quiet on me, Lena. Say something.", choices: [
        { text: "I'm sorry", do: { trust: { nico: +1 }, flag: 'repaired_offer' }, next: 'd2a' },
        { text: 'Not now', do: { warmth: { nico: -2 } }, next: 'd2b' },
      ] },
      d2a: { who: 'lena', line: "I'm sorry. I didn't know how to say it, so I said nothing.", next: 'e' },
      d2b: { who: 'lena', line: 'Not now. Not in this wind.', act: 'walk_off', next: 'e' },
      c3: { who: 'lena', line: 'You hid a crate tag from me on the first day. Spare me the lecture.', next: 'd3' },
      d3: { who: 'nico', line: 'A tag! This was your whole house against my phone!', choices: [
        { text: 'You are right. I am sorry.', do: { trust: { nico: +1 }, flag: 'repaired_offer' }, next: 'd2a' },
        { text: 'Walk away', do: { warmth: { nico: -2 } }, next: 'd2b' },
      ] },
      e: { who: 'nico', line: "The storm isn't waiting for us to be fine. Cold stores. Come on.", next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_quarrel_nico: {
    title: 'Engines', where: { zone: 'Marina Grande', feature: 'nico_hut' }, when: { date: 'storm', hours: [9, 9.5] },
    cast: ['nico', 'lena'], pov: 'nico', start: 'a', if: { lieFound: 'nico_hid_offer' },
    note: 'Lena presses, Nico may joke his way out (his withdraw); the repair is an apology without a joke in it.',
    nodes: {
      a: { who: 'lena', line: "Engines. A whole morning with Tonino on Tano's terrace, and you said engines.", next: 'b' },
      b: { who: 'lena', line: 'What else is "engines", Nico? What else have you fixed for him?', choices: [
        { text: 'Apologise, no jokes', do: { trust: { lena: +2 }, warmth: { lena: +1 }, flag: 'repaired_offer' }, next: 'c1' },
        { text: 'Make a joke of it', do: { warmth: { lena: -1 } }, next: 'c2' },
        { text: 'I never said yes', do: { trust: { lena: +1 } }, next: 'c3' },
      ] },
      c1: { who: 'nico', line: "I'm sorry. I was ashamed he thought I could be bought. So I hid it.", next: 'd1' },
      d1: { who: 'lena', line: 'No joke. No "trust me". All right. All right, Nico.', next: 'e' },
      c2: { who: 'nico', line: "Engines are very important. Ask any boat. Ask Davide's grey one.", next: 'd2' },
      d2: { who: 'lena', line: "Don't. Not now. Not a joke, not today.", choices: [
        { text: "I'm sorry. No jokes.", do: { trust: { lena: +1 }, flag: 'repaired_offer' }, next: 'd2a' },
        { text: 'Walk away', do: { warmth: { lena: -2 } }, next: 'd2b' },
      ] },
      d2a: { who: 'nico', line: "I'm sorry. I hid it because I was ashamed. That's the truth.", next: 'e' },
      d2b: { who: 'nico', line: 'Fine. Fine. Shout at the storm instead.', act: 'walk_off', next: 'e' },
      c3: { who: 'nico', line: 'I never said yes. I want that counted. I just never said anything.', next: 'd3' },
      d3: { who: 'lena', line: "It's counted. So is the hiding.", next: 'e' },
      e: { who: 'lena', line: 'The wind is still rising. Whatever we are, later. Move.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_russo: {
    title: 'A Scotto remembers a line', where: { zone: 'Marina Grande', feature: 'nico_hut' }, when: { date: 'storm', hours: [10, 10.3] },
    cast: ['nico', 'russo'], pov: 'nico', start: 'a', if: { flag: 'saved_russo' },
    note: "A phone call from a number nobody has. Sends the last confrontation to the cold stores (m11_at_coldstore).",
    nodes: {
      a: { who: 'russo', line: "Esposito. It's Raffaele. Don't hang up. I hate telephones.", act: 'call', next: 'b' },
      b: { who: 'russo', line: "Tonino's at the cold stores with Bebè and two cans. He means to burn the books.", next: 'c' },
      c: { who: 'russo', line: "The books have my name in them. Better in a judge's hands than in a fire.", next: 'd' },
      d: { who: 'russo', line: "I'll say it all to Schiano's boy. The sea owes me. The island doesn't.", do: { evidence: 'russo_statement' }, next: 'e' },
      e: { who: 'nico', line: 'Why now, Raffaè?', next: 'f' },
      f: { who: 'russo', line: 'Your girl threw me a line. A Scotto does not forget a line.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_coldstore: {
    title: 'The only dry place', where: { zone: 'Marina Grande', feature: 'cold_stores' }, when: { date: 'storm', hours: [11, 12] },
    cast: ['lena', 'tonino', 'bebe', 'nico'], pov: 'lena', start: 'a', if: { flag: 'm11_at_coldstore' },
    note: 'Tonino never lifts a hand. The fire starts by accident from a leaking can by the heater; the threat is fire.',
    nodes: {
      a: { who: 'tonino', line: "Lena. Nico. Come in out of the rain. It's the only dry place on the island.", next: 'b' },
      b: { who: 'tonino', line: 'Bebè, put the can down. We have guests.', next: 'b2' },
      b2: { branch: [
        { if: { lie: 'nico_fake_accept' }, next: 'l1' },
        { if: { lie: 'lena_fake_accept' }, next: 'l2' },
        { next: 'c' },
      ] },
      l1: { who: 'tonino', line: 'A week, you said, Nico. You lied to me, figlio mio. Good. I raised you well.', do: { lieFound: 'nico_fake_accept' }, next: 'c' },
      l2: { who: 'tonino', line: 'One week, you said, Lena. You lied to me. Michele would be proud.', do: { lieFound: 'lena_fake_accept' }, next: 'c' },
      c: { who: 'bebe', line: "Zi'...", next: 'd' },
      d: { who: 'tonino', line: "Sit. I'll tell you about hunger. In '79 this island ate bread and wind.", next: 'e' },
      e: { who: 'tonino', line: 'I arranged things. Since then nobody starved. Not one family. Ask the priest.', next: 'f' },
      f: { who: 'lena', line: 'You arranged two families into hating each other for forty-five years.', next: 'g' },
      g: { who: 'tonino', line: 'And they ate. Hating is cheaper than starving, bella mia.', next: 'h' },
      h: { who: 'nico', line: 'And the rock under Punta Est? Does the rock eat?', next: 'i' },
      i: { who: 'tonino', line: 'A rock is a rock. You are young. You think everything is a person.', next: 'j' },
      j: { who: 'bebe', line: "Zi', the can. It's leaking. The heater, Zi'!", next: 'k' },
      k: { who: 'tonino', line: 'Bebè! The books! Not like this! Not like this!', timeout: { s: 8, fallback: 0 }, choices: [
        { text: 'Get Tonino out', do: { flag: 'saved_tonino', trust: { tonino: +2 } }, next: 'l1a' },
        { text: 'Save the ledgers', do: { flag: 'saved_ledgers', evidence: 'ledgers_saved', trust: { nico: +1 } }, next: 'l2a' },
        { text: 'Bebè, take him! We take the books', if: { flag: 'nico_spared_bebe' }, do: { flag: ['saved_tonino', 'saved_ledgers'], evidence: 'ledgers_saved' }, next: 'l3a' },
      ] },
      l1a: { who: 'lena', line: "Nico, his arm! Out, Zi' Tonino. Out, now!", next: 'm1' },
      m1: { who: 'tonino', line: "You pulled me out. Michele's girl. God has a sense of humour.", next: 'n' },
      l2a: { who: 'lena', line: 'The ledgers! Nico, the shelf! Grab them all!', next: 'm2' },
      m2: { who: 'nico', line: "Got them! Bebè's got Tonino! Out, out!", next: 'n' },
      l3a: { who: 'lena', line: "Bebè! Take Zi' Tonino out! We have the books!", next: 'm3' },
      m3: { who: 'bebe', line: 'Going! Going! Zi\', lean on me!', next: 'n' },
      n: { who: 'tonino', line: 'Well. Now the island will really talk.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_cliffs: {
    title: 'One more night', where: { zone: 'Sea', feature: 'punta_est_cave' }, when: { date: 'storm', hours: [11, 12] },
    cast: ['nico', 'lena', 'russo', 'ciro'], pov: 'nico', start: 'a', if: { flag: 'm11_at_cliffs' },
    note: "Without the skipper's debt to them, the last run is at the cave: he tries to take the stock out in the gale.",
    nodes: {
      a: { who: 'lena', line: "He's taking the boat out in this. Force eight. With Ciro aboard.", next: 'b' },
      b: { who: 'nico', line: "He's mad. He'll put her on the rocks off the point.", next: 'c' },
      c: { who: 'russo', line: 'Stay back, cugina! The sea owes me one more night!', next: 'd' },
      d: { who: 'ciro', line: 'Zio, please! I want to go home!', choices: [
        { text: 'Let Lena talk him in', do: { flag: 'saved_russo', trust: { russo: +2 } }, next: 'e1' },
        { text: 'Put your bow on his', do: { trust: { russo: -1 } }, next: 'e2' },
      ] },
      e1: { who: 'lena', line: "Raffaele! Your brother went down on a night like this. Don't give it Ciro!", next: 'f1' },
      f1: { who: 'russo', line: "Ciro. Take the line. Take her line.", do: { evidence: 'russo_statement' }, next: 'g' },
      e2: { who: 'nico', line: "Hold on! I'm putting our bow on his and shoving him off the point!", next: 'f2' },
      f2: { who: 'russo', line: "Esposito! You'll sink us both! ...Fine! Fine, I'm turning!", next: 'g' },
      g: { who: 'russo', line: "The books are in the cave. Under the shelf. Take them. I'm tired.", do: { evidence: 'ledgers_saved', flag: 'saved_ledgers' }, next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_valli: {
    title: 'The machine ate my coins', where: { zone: 'Marina Grande', feature: 'ticket_booths' }, when: { date: 'storm', hours: [14, 14.5] },
    cast: ['nico', 'valli'], pov: 'nico', start: 'a',
    nodes: {
      a: { who: 'valli', line: "Every crossing cancelled. In this shelter since six. The machine ate my coins.", next: 'b' },
      b: { who: 'valli', line: "Let me be transparent, Signor Esposito. I'm frightened.", next: 'c' },
      c: { who: 'valli', line: "I signed personal guarantees. If this project fails, it's me who fails.", do: { disclose: 'valli:guarantee' }, next: 'd' },
      d: { branch: [{ if: { flag: 'valli_doubt' }, next: 'e' }, { next: 'f' }] },
      e: { who: 'valli', line: 'I asked about the van. Under the ice. You were right. They lied to me too.', choices: [
        { text: 'Give me your file', do: { evidence: 'spreadsheet', flag: 'valli_turned' }, next: 'e1' },
        { text: 'Take it to Pellegrino yourself', do: { evidence: 'spreadsheet', flag: 'valli_turned', trust: { valli: +1 } }, next: 'e2' },
      ] },
      e1: { who: 'nico', line: 'Then give me your file. Every house, every fee. Be the one who told.', next: 'e1b' },
      e1b: { who: 'valli', line: 'Here. A memory stick. Everything. For once, transparent.', act: 'give', next: 'g' },
      e2: { who: 'nico', line: 'Walk it across the square to Pellegrino yourself, Edoardo. It counts more.', next: 'e2b' },
      e2b: { who: 'valli', line: 'In this rain? ...Yes. Yes, all right. Will you walk with me?', next: 'g' },
      f: { who: 'valli', line: 'Whatever you want, I cannot give it. I have a board and a mortgage.', next: 'f2' },
      f2: { who: 'nico', line: 'When the ferries run again, Ingegnere, they run both ways.', next: 'g' },
      g: { who: 'valli', line: 'Is there anywhere on this island to get a decent coffee?', next: 'h' },
      h: { who: 'nico', line: "Tano's. Tell him Nico sent you. Pay double.", next: 'z' },
      z: { end: 'ok' },
    },
  },

  m11_decide: {
    title: 'You can see Naples again', where: { zone: 'Marina Grande', feature: 'old_jetty' }, when: { date: 'storm', hours: [6.5, 7] },
    cast: ['lena', 'nico'], pov: 'lena', start: 'a',
    note: 'Dawn after the storm. The ending is chosen here. The chain is complete when sign and pay hold, plus lets or sea.',
    nodes: {
      a: { who: 'nico', line: "The wind's dropped. Look. You can see Naples again.", next: 'b' },
      b: { who: 'lena', line: 'Everything we have. The photos, the books, the file, the van, the letter.', next: 'c' },
      c: { who: 'nico', line: 'Two ways. We give it to Davide and Pellegrino, and it all comes down.', next: 'd' },
      d: { who: 'nico', line: 'Or we take it to Tonino and say: get up. Your chair is ours now.', next: 'e' },
      e: { who: 'lena', line: "If it comes down, Mamma's house goes into a review. Maybe for years.", next: 'f' },
      f: { who: 'nico', line: 'If we take the chair, the house is safe tomorrow. And we keep everything else.', next: 'g' },
      g: { branch: [
        { if: { flag: ['link_sign', 'link_pay'], or: [{ flag: 'link_lets' }, { flag: 'link_sea' }] }, next: 'h1' },
        { next: 'h2' },
      ] },
      h1: { who: 'lena', line: "It's enough. All of it holds. Every link, from the pen to the rock.", next: 'i' },
      h2: { who: 'lena', line: "It isn't all of it. The clerk falls, the boats fall. Tonino might walk.", next: 'i' },
      i: { who: 'nico', line: 'Your call, Capità. You always choose anyway.', choices: [
        { text: 'Give it to Davide and Pellegrino', do: { flag: 'ending_expose' }, next: 'j1' },
        { text: "Take Tonino's chair", do: { flag: 'ending_takeover' }, next: 'j3' },
      ] },
      j1: { who: 'lena', line: 'We give it away. All of it. And we let the island talk.', next: 'j1b' },
      j1b: { branch: [{ if: { trust: { nico: '>=0.55' } }, next: 'k1' }, { next: 'k2' }] },
      k1: { who: 'nico', line: "Then we're the ones they'll talk about. Forever. Good.", next: 'z' },
      k2: { who: 'nico', line: 'You decide for both of us now? ...Fine. Fine. Give it away.', next: 'z' },
      j3: { who: 'lena', line: "We take his chair. And we do it better than he did.", next: 'k3' },
      k3: { who: 'nico', line: "Better. That's what he told himself in '79, I bet.", next: 'z' },
      z: { end: 'ok' },
    },
  },
};
