// Phone threads: messages arrive on the lead's phone (pov) from the sender (who); replies are choices, then the lead's
// sent message. A thread is offered when its `if` holds and its date has come. Voice notes are shown as text.
export const SCENES = {
  phone_nico_first: {
    title: 'For evidence purposes', phone: true, when: { date: 'san_michele_may', hours: [22, 24] },
    cast: ['nico', 'lena'], pov: 'lena', start: 'a', if: { flag: 'numbers_swapped' },
    nodes: {
      a: { who: 'nico', line: 'Esposito here. For evidence purposes only.', next: 'b' },
      b: { branch: [{ if: { flag: 'lena_laughed' }, next: 'b1' }, { next: 'b2' }] },
      b1: { who: 'nico', line: 'Also for the evidence: you laughed. On the steps. I have witnesses.', next: 'c' },
      b2: { who: 'nico', line: 'Also: the nun says hello. She wants her lingue back.', next: 'c' },
      c: { who: 'nico', line: 'Goodnight, Scotto.', choices: [
        { text: 'I did not laugh', next: 'd1' },
        { text: 'Noted.', do: { warmth: { nico: +1 } }, next: 'd2' },
        { text: 'Go to sleep, Esposito', next: 'd3' },
      ] },
      d1: { who: 'lena', line: 'I did not laugh. I coughed. Lemon cream.', next: 'e' },
      d2: { who: 'lena', line: 'Noted. Goodnight, Esposito.', next: 'e' },
      d3: { who: 'lena', line: 'Go to sleep, Esposito. Thursday is early.', next: 'e' },
      e: { who: 'nico', line: 'Noted.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_lena_sunday: {
    title: 'Not 13:00-ish', phone: true, when: { date: 'july', hours: [9, 21] },
    cast: ['lena', 'nico'], pov: 'nico', start: 'a', if: { flag: 'feud_ended' },
    nodes: {
      a: { who: 'lena', line: 'Mamma says Sunday lunch. 13:00. Not 13:00-ish.', next: 'b' },
      b: { who: 'lena', line: 'Bring nothing. She means bring something.', choices: [
        { text: "I'll bring Marisa's lingue", do: { warmth: { lena: +1 } }, next: 'c1' },
        { text: 'Is she going to shout?', next: 'c2' },
        { text: '13:00-ish it is', next: 'c3' },
      ] },
      c1: { who: 'nico', line: "Six lingue from Marisa's. And a clean shirt. Two clean shirts.", next: 'd' },
      c2: { who: 'nico', line: 'Is she going to shout at me?', next: 'd2' },
      d2: { who: 'lena', line: "She's going to feed you. It's worse.", next: 'z' },
      c3: { who: 'nico', line: '13:00-ish. See you at a quarter past.', next: 'd3' },
      d3: { who: 'lena', line: "Nico. She'll lock the door at 13:01.", next: 'z' },
      d: { who: 'lena', line: 'Good. One shirt is enough. Two looks nervous.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_davide: {
    title: 'For the record', phone: true, when: { date: 'san_michele_may', hours: [12, 20] },
    cast: ['davide', 'lena'], pov: 'lena', start: 'a', if: { flag: 'davide_coffee' },
    nodes: {
      a: { who: 'davide', line: 'For the record: the coffee was good.', next: 'b' },
      b: { who: 'davide', line: "Uncle Tano asked if we're engaged. I said we had coffee.", choices: [
        { text: "Tell him we've booked the church", do: { warmth: { davide: +1 } }, next: 'c1' },
        { text: 'Tell him it was police business', next: 'c2' },
        { text: 'Same time next week?', do: { warmth: { davide: +1 } }, next: 'c3' },
      ] },
      c1: { who: 'lena', line: "Tell him we've booked the church. Watch his face. Report back.", next: 'd1' },
      d1: { who: 'davide', line: 'He dropped a saucer. Reporting: one saucer down. You are dangerous.', next: 'z' },
      c2: { who: 'lena', line: 'Tell him it was coast guard business. He loves a secret.', next: 'd2' },
      d2: { who: 'davide', line: 'He loves telling secrets. Different thing. Understood.', next: 'z' },
      c3: { who: 'lena', line: 'Same time next week? I will be early. You will be on time.', next: 'd3' },
      d3: { who: 'davide', line: 'Noted. Seven. Same table.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_marisa: {
    title: 'On the counter', phone: true, when: { date: 'june', hours: [7, 20] },
    cast: ['marisa', 'nico'], pov: 'nico', start: 'a', if: { flag: 'm05_done' },
    nodes: {
      a: { who: 'marisa', line: "Box of six for your nonna, on the counter. Paid. Don't argue.", next: 'b' },
      b: { branch: [{ if: { flag: 'titina_paid' }, next: 'b1' }, { next: 'b2' }] },
      b1: { who: 'marisa', line: 'Titina says you paid her and lit a candle. Who are you?', next: 'c' },
      b2: { who: 'marisa', line: 'And Titina says you still owe her sixty euros and a candle.', next: 'c' },
      c: { who: 'marisa', line: 'Come by. Or not. I am very busy.', choices: [
        { text: "I'll come at six", do: { warmth: { marisa: +1 } }, next: 'd1' },
        { text: "You're an angel, Marisa", next: 'd2' },
        { text: 'Put it on my tab', do: { warmth: { marisa: -1 } }, next: 'd3' },
      ] },
      d1: { who: 'nico', line: "I'll come at six. Tomorrow. Before the boats.", next: 'e1' },
      e1: { who: 'marisa', line: 'Six. I will believe it at five past.', next: 'z' },
      d2: { who: 'nico', line: "You're an angel, Marisa. Flour on the nose and all.", next: 'e2' },
      e2: { who: 'marisa', line: 'Flatterer. Still paid. Still busy.', next: 'z' },
      d3: { who: 'nico', line: 'Put it on my tab, amore.', next: 'e3' },
      e3: { who: 'marisa', line: 'Your tab could pave the quay, Nico.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_marisa_christmas: {
    title: 'First lingua of Christmas', phone: true, when: { date: 'christmas', hours: [5, 6] },
    cast: ['marisa', 'nico'], pov: 'nico', start: 'a', if: { flag: 'nico_marisa_together' },
    nodes: {
      a: { who: 'marisa', line: "First lingua of Christmas. Six o'clock. You know the rules.", choices: [
        { text: 'Already outside', do: { commitment: { marisa: +1 } }, next: 'b1' },
        { text: 'Five more minutes', next: 'b2' },
      ] },
      b1: { who: 'nico', line: "I'm already outside. Open up, it's cold and I'm devoted.", next: 'z' },
      b2: { who: 'nico', line: 'Five more minutes. The alarm and I are negotiating.', next: 'c2' },
      c2: { who: 'marisa', line: 'Negotiate faster. The lingua is negotiating with a seagull.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_tonino_lena: {
    title: 'Especially Thursdays', phone: true, when: { date: 'easter_tuesday', hours: [8, 20] },
    cast: ['tonino', 'lena'], pov: 'lena', start: 'a', if: { flag: ['m01_done', '!m04_done'] },
    note: 'Tonino does not type; his nephew sends what he dictates. Genial on the surface, a countdown underneath.',
    nodes: {
      a: { who: 'tonino', line: "Lena, bella mia. Your mother's lingue are waiting at Marisa's. Paid.", next: 'b' },
      b: { who: 'tonino', line: "Tell her Zi' Tonino thinks of her. Every day until San Michele.", choices: [
        { text: "Thank you, Zi' Tonino", next: 'c1' },
        { text: "We don't need your pastries", do: { trust: { tonino: -1 } }, next: 'c2' },
        { text: 'Leave it on read', next: 'c3' },
      ] },
      c1: { who: 'lena', line: "Thank you, Zi' Tonino. She'll be touched.", next: 'z' },
      c2: { who: 'lena', line: 'We buy our own pastries, thank you.', next: 'd2' },
      d2: { who: 'tonino', line: 'Of course. Everybody buys their own. Until they cannot.', next: 'z' },
      c3: { who: 'lena', line: 'Seen.', next: 'd3' },
      d3: { who: 'tonino', line: 'I see you saw. Good. Seeing is the start of everything.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_tonino_nico: {
    title: 'A good man', phone: true, when: { date: 'june', hours: [8, 20] },
    cast: ['tonino', 'nico'], pov: 'nico', start: 'a', if: { flag: 'm05_done' },
    nodes: {
      a: { branch: [{ if: { flag: 'nico_beat_bebe' }, next: 'a1' }, { next: 'a2' }] },
      a1: { who: 'tonino', line: 'Nico, figlio mio. Bebè has no phone and your aunt is upset. Come for coffee.', next: 'b' },
      a2: { who: 'tonino', line: 'Nico, figlio mio. Bebè has a bruise and your aunt is upset. Come for coffee.', next: 'b' },
      b: { who: 'tonino', line: "Not today. Tomorrow. Today I'm at a funeral. A good man.", choices: [
        { text: "I'll come, Zi'", do: { trust: { tonino: +1 } }, next: 'c1' },
        { text: "I'm busy, Zi'", next: 'c2' },
        { text: 'Whose funeral?', next: 'c3' },
      ] },
      c1: { who: 'nico', line: "Tomorrow, Zi'. I'll come.", next: 'd1' },
      d1: { who: 'tonino', line: 'Bravo. Bring your appetite. Leave the cleaning things at home.', next: 'z' },
      c2: { who: 'nico', line: "Busy all week, Zi'. Boats.", next: 'd2' },
      d2: { who: 'tonino', line: 'Boats. Of course. The island is small, Nico. We will meet.', next: 'z' },
      c3: { who: 'nico', line: "Whose funeral, Zi'?", next: 'd3' },
      d3: { who: 'tonino', line: "Peppino's brother. Eighty-nine. I paid for the flowers. Somebody has to.", next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_valli: {
    title: 'Regarding the delivery', phone: true, when: { date: 'july', hours: [9, 12] },
    cast: ['valli', 'nico'], pov: 'nico', start: 'a', if: { flag: 'm06_done' },
    nodes: {
      a: { who: 'valli', line: 'Signor Esposito. Valli here. Regarding the delivery.', next: 'b' },
      b: { branch: [
        { if: { flag: 'swapped_delivery' }, next: 'b1' },
        { if: { flag: 'dumped_delivery' }, next: 'b2' },
        { next: 'b3' },
      ] },
      b1: { who: 'valli', line: 'The guests found the shellfish ordinary. To be transparent: I laughed.', next: 'c' },
      b2: { who: 'valli', line: 'I have sent Signor Mazzella the cleaning bill for my steps.', next: 'c' },
      b3: { who: 'valli', line: 'The guests were delighted. One of them asked for your number.', next: 'c' },
      c: { who: 'valli', line: 'I may need a boat in August. Discreet. Do you do discreet?', choices: [
        { text: 'I do everything, Ingegnere', next: 'd1' },
        { text: 'Ask him about the geometra', do: { trust: { valli: -1 } }, next: 'd2' },
      ] },
      d1: { who: 'nico', line: 'I do everything, Ingegnere. Discreet costs double.', next: 'e1' },
      e1: { who: 'valli', line: 'Of course it does. Everything here costs double.', next: 'z' },
      d2: { who: 'nico', line: "Is the geometra coming on the boat too? He looked hungry at dinner.", next: 'e2' },
      e2: { who: 'valli', line: 'I see. I will find another boat.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_teresa: {
    title: 'Your mother is old', phone: true, when: { hours: [20, 23] },
    cast: ['teresa', 'lena'], pov: 'lena', start: 'a', if: { flag: 'm03_done' },
    nodes: {
      a: { who: 'teresa', line: 'Where are you. Your dinner is cold. Your mother is old.', next: 'b' },
      b: { branch: [{ if: { flag: 'feud_ended' }, next: 'b1' }, { next: 'c' }] },
      b1: { who: 'teresa', line: 'Assunta Esposito telephoned. After forty-five years. She wants my sauce.', next: 'c' },
      c: { who: 'teresa', line: 'Are you eating? Answer your mother.', choices: [
        { text: 'Home in ten minutes', do: { warmth: { teresa: +1 } }, next: 'd1' },
        { text: 'Working late, Mamma', next: 'd2' },
      ] },
      d1: { who: 'lena', line: 'Ten minutes, Mamma. Keep it warm. Not too warm.', next: 'e1' },
      e1: { who: 'teresa', line: 'It is already too warm. Hurry.', next: 'z' },
      d2: { who: 'lena', line: 'Working late. Eat without me. I love you.', next: 'e2' },
      e2: { who: 'teresa', line: 'Working. With the Esposito boy. Marta told me. Wear a coat.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_assunta: {
    title: 'Is this thing on?', phone: true, when: { date: 'july', hours: [8, 19] },
    cast: ['assunta', 'nico'], pov: 'nico', start: 'a', if: { flag: 'feud_ended' },
    note: 'A voice note, shown as text.',
    nodes: {
      a: { who: 'assunta', line: "Nicolino. It's Nonna. Is this thing on? The girl showed me the button.", next: 'b' },
      b: { who: 'assunta', line: 'Bring bread. And bring the Scotto girl. Teresa is coming Sunday.', choices: [
        { text: 'Yes, Nonna', do: { warmth: { assunta: +1 } }, next: 'c1' },
        { text: 'Which bread?', next: 'c2' },
      ] },
      c1: { who: 'nico', line: 'Yes, Nonna. Bread and Lena. In that order?', next: 'd1' },
      d1: { who: 'assunta', line: 'Lena first. Bread you can buy.', next: 'z' },
      c2: { who: 'nico', line: 'Which bread, Nonna?', next: 'd2' },
      d2: { who: 'assunta', line: "The good bread. Don't be clever. Cleverness is for the Mazzellas.", next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_marshal: {
    title: 'A file now', phone: true, when: { date: 'july', hours: [16, 20] },
    cast: ['marshal', 'lena'], pov: 'lena', start: 'a', if: { or: [{ flag: 'told_marshal_lets' }, { evidence: 'van_seized' }] },
    nodes: {
      a: { who: 'marshal', line: 'Maresciallo Pellegrino. I have a file now, Signorina Scotto. Thank you.', next: 'b' },
      b: { who: 'marshal', line: 'Please do not make it thicker on purpose. I have one shelf.', choices: [
        { text: "It'll get thicker anyway", next: 'c1' },
        { text: 'Thank you, Maresciallo', do: { trust: { marshal: +1 } }, next: 'c2' },
      ] },
      c1: { who: 'lena', line: "It'll get thicker anyway, Maresciallo. Buy a second shelf.", next: 'd1' },
      d1: { who: 'marshal', line: "On a Carabinieri budget? I'll stack them on the floor.", next: 'z' },
      c2: { who: 'lena', line: 'Thank you for listening, Maresciallo. Most people here do not.', next: 'd2' },
      d2: { who: 'marshal', line: 'I am from Bari. Listening is all I can do here. For now.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_russo: {
    title: 'This is a message', phone: true, when: { date: 'july', hours: [10, 20] },
    cast: ['russo', 'lena'], pov: 'lena', start: 'a', if: { flag: ['saved_russo', 'm07_done'] },
    nodes: {
      a: { who: 'russo', line: "Cugina. Raffaele. I don't write messages. This is a message.", next: 'b' },
      b: { who: 'russo', line: 'Thank you for the line.', choices: [
        { text: "You're welcome, Raffaele", do: { warmth: { russo: +1 } }, next: 'c1' },
        { text: 'Stop breaking the rock', next: 'c2' },
      ] },
      c1: { who: 'lena', line: "You're welcome. Ciro owes you nothing. Remember that.", next: 'z' },
      c2: { who: 'lena', line: 'Thank me by leaving the rock alone.', next: 'd2' },
      d2: { who: 'russo', line: 'Ask the sea what it wants. Then ask me.', next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_nico_storm: {
    title: 'If you are awake', phone: true, when: { date: 'storm', hours: [0, 3] },
    cast: ['nico', 'lena'], pov: 'lena', start: 'a',
    nodes: {
      a: { who: 'nico', line: "Power's out at the hut. The San Gennaro is pulling at her lines.", next: 'b' },
      b: { who: 'nico', line: "If you're awake: I'm awake.", choices: [
        { text: "I'm awake", do: { warmth: { nico: +1 } }, next: 'c1' },
        { text: 'Double her lines, Nicò', if: { warmth: { 'lena>nico': '>=0.6' } }, do: { warmth: { nico: +1 } }, next: 'c2' },
        { text: 'Sleep, Esposito', next: 'c3' },
      ] },
      c1: { who: 'lena', line: "I'm awake. The whole house is rattling. Mamma's praying to the shutters.", next: 'd1' },
      d1: { who: 'nico', line: 'Then we wait it out. Ha da passa\' \'a nuttata, Nonna says.', next: 'z' },
      c2: { who: 'lena', line: 'Double her lines, Nicò. Bow and stern. Then go inside.', next: 'd2' },
      d2: { who: 'nico', line: 'Yes, Capità. Doubled. Going inside. Thinking of you, a bit.', next: 'z' },
      c3: { who: 'lena', line: 'Sleep, Esposito. The boat will be there in the morning.', next: 'd3' },
      d3: { who: 'nico', line: "Sleep. Right. In a hut. In a gale. You're very wise.", next: 'z' },
      z: { end: 'ok' },
    },
  },

  phone_davide_christmas: {
    title: 'Bring a coat', phone: true, when: { date: 'christmas', hours: [17, 21] },
    cast: ['davide', 'lena'], pov: 'lena', start: 'a', if: { flag: 'lena_davide_together' },
    nodes: {
      a: { who: 'davide', line: 'For the record: Buon Natale. I am on the mole until eight. Bring a coat.', choices: [
        { text: 'Coming. With two coffees.', do: { commitment: { davide: +1 } }, next: 'b1' },
        { text: 'Come up for dinner after', do: { warmth: { davide: +1 } }, next: 'b2' },
      ] },
      b1: { who: 'lena', line: 'Coming. Two coffees, one coat. Yours is too thin, Capo.', next: 'z' },
      b2: { who: 'lena', line: 'Come up after your watch. Mamma has made enough food for the coast guard.', next: 'c2' },
      c2: { who: 'davide', line: 'The whole coast guard? I will bring the whole coast guard. Joking. Just me.', next: 'z' },
      z: { end: 'ok' },
    },
  },
};
