# Meltemi: story bible

The canonical story for Isola di Vessara: the island and its season, the cast, the scheme and its evidence chain, the twelve missions, the relationships, the endings, the dialogue data format and a phrasebook. It deepens `docs/story-premise.md` (the brief) and says where it departs from it (section 11). The dialogue lives in `data/dialogue/` (one module per mission, plus `ambient.js` and `phone.js`); every name the data uses is defined once in `data/dialogue/state.js`, and `js/test/tests_dialogue.js` checks the data against this document.

**Source marks.** [S] sourced in `docs/research-report-2.md` or `docs/research-report.md` (or the notes behind them); [U] general knowledge the research notes flagged as unverified; [I] invented for the fiction. Everything about people, companies, offices and cases is invented: no real person, company, official, clan or brand appears.

**Size.** 134 scenes, 1,222 subtitle lines, 232 player choices (about 12,000 words): 12 mission modules (88 scenes), 32 ambient scenes (47 lines) and 14 phone threads (99 messages).

---

## 1. The island and its season

### 1.1 Isola di Vessara

A low tuff table in the Gulf of Naples, about 3 by 1.9 km, cliffs except where old craters open into bays (`data/island.js`). Places the story uses, with world coordinates in metres (+x east, -z north); "proposed" places are not yet in the world and are asked of the dressing or mission packages (section 10).

| Zone (island.js) | Character in the story | Story places (`FEATURES` in state.js) |
|---|---|---|
| **Marina Grande** (harbour, north bay, centre 160, -800) | The stage: ferries, bars, boats, gossip | ferry mole (root 87, -892; head 157, -979); ferry ramp area (129, -937), where the port checkpoint stands; ticket booths and passenger shelter (92, -915); outer breakwater (143, -981 to 299, -934); old jetty, Molo Vecchio (238, -782); lee mole and coast guard berth (351, -847); piazza where Via Roma meets the quay (112, -852); cold stores on the quay (proposed 290, -800); Tano's harbour bar (proposed 98, -866); Marisa's pastry bar on the promenade (proposed 178, -806); Nico's hire hut (proposed 232, -772) |
| **Terra Alta** (old town on the eastern mesa, 700, -500) | Faith, families, houses on the demolition list, the lets | abbey church of San Michele and its square at the top of the Salita (762, -560); the float workshop palazzo with the amnesty archive upstairs (proposed 722, -522); Signora Marta's balcony opposite (proposed 728, -512); Teresa's house above Corricella (proposed 812, -470); the four lets west of the abbey (proposed 690, -470); the parapet over the Corricella amphitheatre (proposed 905, -500) |
| **Centro** (-10, -80) | The state | town hall with the technical office (proposed -22, -62); Carabinieri station (placed by the police package, about 30, -100) |
| **Via Roma** (30, -470) | Middle-class houses with walled gardens | Aldo the clerk's house and lemon garden (proposed -14, -418) |
| **Chiaia** (90, 560) | Beach village; where the blue boats hauled out | Nonna Assunta's house (proposed 70, 600); the beach (70, 690); Valli's rented villa on Poggio Chiaia (proposed 130, 700) |
| Rural / Sea | Cliffs and coves | the stone landing at the foot of the Corricella cliff stair (989, -465), where the quay restaurants are; the sea cave under the Punta Est cliffs (proposed 1500, 170); the lighthouse cape, Capo Faro (-1500, -45) |

Roads named in the missions: **Via Marina** (the harbour front and cliff road), **Via Roma** (harbour to Centro), **Via Chiaia** (Centro to the beach), **Salita Terra Alta** (the cobbled climb to the old town, round the east flank), **Via Marina Est** (quay to the foot of the Salita), **Via del Faro** and **Via Ovest** (the west loop).

### 1.2 The season (the clock of the story)

| Story date | Missions | What the island is doing |
|---|---|---|
| **Good Friday**, from 05:30 | 1 | The Misteri leave the old town at first light (a heritage record gives 07:30) and wind down to the harbour, 40-60 hand-built floats of wood, fabric and papier-mâché carried by young men in turquoise robes over white; the edible parts (bread, fruit, eggs) are shared afterwards; the workshops stay open to visitors until Good Friday [S] |
| Easter Tuesday | 2 | Workshops dismantling; offices reopen; lunch closes everything 13:00-15:00 (research street clock: lunch at 13:20 or 14:20) [S] |
| End of April, a Thursday night | 3 | Boats out at two; one Carabinieri car on nights, nobody at the night desk [S, as a range] |
| **8 May**, San Michele (spring) | 4 | The patron's feast [S for the date]; statue procession, band, lanterns, the abbey bells [I for the programme: not sourced] |
| June, a Saturday | 5 | Changeover day in the lets: guests out at ten, in at three [I] |
| Early July | 6 | Summer: every room let, ferries full [S: the culture year filled about 2,000 beds spring to autumn] |
| Mid-July, dawn | 7 | Calm summer sea (wave height a few tens of cm) [S] |
| Late July, 13:20-14:10 | 8 | The car ferry; reefer vans board last [I] |
| **Sagra del Mare**, early August | 9 | Late July to early August (2026: 27 July-6 August), climax in the harbour square, ten finalists aged 15-25 in hand-embroidered silk in an old oriental cut, the election of the Graziella, extra night crossings [S] |
| Early September | 10 | The season thins |
| Late September, storm | 11 | An early libeccio, force 7 gusting 8, about 4 m at the harbour mouth: hydrofoils stop at sea state 6-7 and the ferries with them [S for the thresholds; autumn storms are usually from mid-October, so this one is early] |
| **29 September**, San Michele (autumn) | 12 | The patron's second feast [S for the date]; the finale |
| Christmas Eve | 12, epilogue | The Christmas market, where the date mussels were always headed [S: seizures timed for the Christmas market] |

The calendar runs six months. The research says two-thirds of romances start as friendships and the median friendship lasts 12 months before it turns, with an "I love you" some three to five months into a romance [S]. The story honours that by making the Sagra a first kiss (about four months after the rivals meet, quick but inside the observed range of 1-180 months) and holding the "ti amo" for the Christmas epilogue, four months after the kiss.

### 1.3 Respect rules for the procession and feasts

- The Misteri, San Michele and the Graziella are shown straight. The camera does not cut for comedy while a float or the statue is in the street; nobody runs, fights or is arrested during a procession (the mission engine suppresses police and fights there). Jokes stop when the priest speaks.
- The crime is woven around the ritual and the characters name it as a desecration: Teresa ("we don't steal, we don't lie, we don't run"), Peppino ("Nobody ever put money in a Mistero. Nobody ever needed to."), Bebè's unease, Don Salvatore's insistence that the arrests wait until the saint is home.
- Only men carry in this story (Nico, Ciro, the carriers); no line states a rule about who may carry, because that rule rests on a single source [S, flagged].
- No real confraternity, sculptor, statue attribution or float title is used; the float is "the Garden" [I].

---

## 2. Cast

Surnames come from the island's sourced pool (Scotto, Esposito, Lubrano, Schiano, Ambrosino, Costagliola, and Mazzella from a weaker source) [S]. With so few surnames, people are told apart by family nicknames ("Scotto 'Mezzanotte'", "'o Russo") [I: the nickname custom is unsourced]. No main character carries the full name of a real public figure; the villain is not given a pool surname that a real Campanian crime family also bears.

### 2.1 The leads

**Lena: Maddalena Scotto, 28.** Deck officer on the hydrofoils, trained at the island's nautical institute (the island's institute is real-world-inspired; its name is never used) [S for the institute's existence]. Home since spring because her mother's house in Terra Alta is on the demolition list; works the island run so she can sleep at home.
- Voice: precise, dry, funny under pressure. Short sentences. Gives times to the minute ("Twenty-three forty"). Logs things: "Noted." "Logged." Nautical words used correctly and sparingly. Laughs late and hard.
- Wants: her mother to keep the house; the truth on paper.
- Hides: that she is "good at leaving" (disclosure `lena:leaving`); her father went to sea on tankers and stopped coming home, and she went to sea to see where he went (`lena:father`).
- Arc: from a woman who logs the island to one who stays in it. Her test is mission 10 if Tonino picks her: the stamped file and a post on the Capri run.
- Family nickname: the Scottos "Mezzanotte" (her grandfather ran his boat at midnight) [I].

**Nico: Nicola Esposito, 32.** Boat hire and "fix anything" from a hut at the root of the old jetty: three gozzi named after saints (the *San Gennaro* is the one that floats best) and a rack of scooters. Owes Tonino for three engines and a bad winter, and for a debt his family has paid since 1979.
- Voice: fast, warm, jokes as armour, flatters everyone over seventy, Neapolitan touches more than Lena. His tell: he says "Trust me" when he lies. Lena can learn it (flag `lena_knows_tell`) and use it in mission 10.
- Wants: to be counted on (`nico:counted`: "Everybody likes me. Nobody counts on me.").
- Hides: the size and age of the debt (`nico:debt`); his grandfather's two years in prison (`nico:grandfather`).
- Arc: from a man who means things for an hour to one who comes back on the day he says (the words Marisa gives him, and the test Lena sets).

### 2.2 The other love interests

**Davide Schiano, 31.** Coast guard petty officer, back after six years in the Adriatic; patrols the cliffs and has watched the Punta Est cave for six weeks. Sat next to Lena in navigation (she was first, he was second, he remembers it the other way).
- Voice: complete sentences, calm, a waterproof notebook; "For the record." Lei in uniform, tu out of it. Seasick every day for eleven years and still goes out.
- Wants: the law to protect the coast once; his father's back to have meant something.
- Hides: his father dove for date mussels on 'o Russo's boat and broke his back (`davide:father`); four years ago he let 'o Russo's boat go at his father's request (`davide:favour`). A defence lawyer would use it; he tells Lena first so Tonino can't.
- Arc: friends-first route (warmth starts at 0.45: old classmates). Coffee (m04), dinner (m07), the harbour mouth at the Sagra (m09), the confession of the favour (m10), staying on the island (m12).

**Marisa Costagliola, 30.** Runs her late father's pastry bar on the promenade, where the island eats lemon lingue standing up at breakfast [S for the lingua]; chairs the Sagra committee. Came fourth for Graziella at seventeen (`marisa:graziella`).
- Voice: brisk, ironic, calls everyone "amore" (it means nothing, until it does), "Uè" to get attention, knows everyone's order and debts.
- Wants: someone who comes back on the day he says (`marisa:want`); to keep the bar (the building is sold to Ferrante as part of the quay deal, `marisa:bar`).
- Hides: Tonino's money pays for the Sagra stage, and she knew what her cousin's cleaning houses were (`marisa:sponsor`).
- Arc: friends-first route for Nico (warmth starts at 0.55: she has known him all her life). Her rivalry with Lena turns backstage at the Sagra when Lena mends Giulia's seam: "You're not what they say about you." "Neither is he."

### 2.3 The scheme's people

**Zi' Tonino: Antonio Mazzella, 71.** The fixer. Owns nothing in his own name. Pays every coffee ("Lascia stare, I'm paying. I always pay."), buys balloons for children and candles for widows, is godfather to half the island, never raises a hand. Speaks in weather and proverbs; calls the young "figlio mio" and "bella mia" and uses their dead relatives' names.
- Wants: to stay necessary. The Sagra deal makes him the man who sold the quay and kept a cold room for the boats.
- Hides: in December 1979, at 24, he told the finance police the hour and the beach where the blue boat *Meltemi* would land, then bought her at auction with the reward and lent Gennaro Esposito's family the lawyer's fee; each family has blamed the other since (`tonino:hunger`, nearly said aloud in m10: "Hunger isn't a crime. It's a season.").
- Why he keeps blaming the leads after he has his envelope back: "Talk is free, and it works nights." A thief can't be heard about files, and a thief owes more.

**Ing. Edoardo Valli, 39.** Ferrante Sviluppi's project manager (the company is fictional), from the mainland, the island as a spreadsheet of "units" and "yield". Lei to everyone; "Let me be transparent," which he never is. Doesn't eat shellfish and never asked what was in the van, "That was the point of not asking."
- Hides: he signed personal guarantees for the project (`valli:guarantee`). Can be turned in the storm if Nico planted the doubt in m8 (`valli_doubt`): he hands over the file with every house, fee and signature (`spreadsheet`).

**'O Russo: Raffaele Scotto, 58.** The poachers' skipper, a Scotto of another boat ("Same name, different boat"). Weather-worn, few words: "The sea owes me." His brother drowned in a blue boat in the winter of 1981 (`russo:brother`), the harsh register of the smuggling years [S: crews drowned in winter storms]. Took Tonino's envelope off the float to force a better price for the cold stores. Runs the poaching from the old *Meltemi*, re-engined and repainted, two waves still on the bow. If Lena throws him a line on the shoal (m07), he repays it in the storm.

**Bebè: Pasquale Esposito, 35.** Tonino's heavy, Nico's cousin ("third cousin, fourth, we're all cousins"), enormous, gentle, says sorry before he hits and cries at weddings ("guappo 'e cartone"). If Nico helps him up in m05, he looks at the sea on the breakwater in m09 and carries Tonino out of the fire in m11.

**Geom. Aldo Costagliola, 54.** The friendly signature in the town technical office. Sweats in January; has a mother; signed twelve files out on one day and buried a complete 1986 amnesty application for Teresa's house. Walks into the station with a list in the Expose ending.

**Ciro Scotto, 19.** 'O Russo's nephew, a late substitute carrier on the Garden float, lifted the envelope at the rest. Wants to go home.

### 2.4 The chorus

| Id | Name, age | Voice and role |
|---|---|---|
| teresa | Teresa Scotto, 57 | Lena's mother, widow, seamstress for carriers' robes and Graziella costumes; irons at night since the demolition letter; refused Tonino in January (`teresa:refused`). "Two out of three, Mamma." |
| assunta | Nonna Assunta Esposito, 86 | Nico's grandmother; remembers the blue boats as waiting up, not adventure; kept Michele's letter unopened 45 years (`assunta:letter`). |
| tano | Gaetano "Tano" Schiano, 63 | Harbour bar by the ferry mole; Davide's uncle; repeats everything. |
| priest | Don Salvatore Ambrosino, 68 | Parish priest of San Michele; kind, firm, unmoved by Tonino's candles. |
| marshal | Maresciallo Rita Pellegrino, 46 | Commander of the island Carabinieri station, from Bari; Lei always; dry; "Bring me something I can put in a file." The outsider against the island's silence. |
| marta | Signora Marta Lubrano, 74 | Teresa's neighbour; the balcony; every rumour starts here. |
| titina | Concetta "Titina" Costagliola, 26 | Marisa's cousin; cleans six lets on Saturdays. |
| giulia | Giulia Esposito, 17 | Nico's niece; Graziella finalist; comes second [I]. |
| peppino | Giuseppe "Peppino" Schiano, 69 | Secretary of the float association; carried 43 years. |
| comandante | Comandante Enzo Ambrosino, 61 | Master of Lena's hydrofoil. |
| peppe | Peppe, about 40 | Ramp hand on the car ferry; Lena's friend. |
| chorus roles | Fisherman, Old man, Old woman, Boy, Girl, Visitor, Guest, Waiter, Fruit seller, Neighbour, Carrier, Carabiniere, Radio, Announcer, Van driver, Crewman | Ambient and incidental lines; shown with the role as the subtitle name. |

### 2.5 Address and greetings by bond

The research gives the rules [S]: Italians shake hands with eye contact on meeting, give two cheek kisses to people they know well, and keep the formal Lei with titles until invited to first names; a greeting runs from a distant nod or wave to a close salutation; conversation distance is about 0.94 m for a stranger, 0.68 m for an acquaintance and 0.42 m for a close person; the body area others may touch grows with the bond (hands for strangers, arm and shoulder for acquaintances, embrace for close, kissing and stroking for partners), with Italian pairs touching more often within the same map. Loud overlapping talk means engagement; going quiet is the serious sign.

The relationship engine reads the bond tier from warmth (`TIERS` in state.js): stranger below 0.3, acquaintance from 0.3, friend from 0.5, close from 0.7, partner by flag. Greeting, distance, touch and address follow the tier; the dialogue's `act` and branches carry the authored cases.

| Speaker → addressee | Stranger / cold | Acquaintance / friend | Close | Partner |
|---|---|---|---|---|
| Lena → Nico | "Esposito"; no touch | "Nico"; nod, hand on arm | "Nicò" (vocative); hold hand | embrace, kiss |
| Nico → Lena | "Scotto"; jokes at distance | "Lena" | "Capità" (teasing promotion) | as close |
| Davide → Lena | "Signorina Scotto", Lei (in uniform) | "Lena", tu (asks permission in m04) | "For the record..." | embrace |
| Lena → Davide | "Davide" (old classmates) | "Capo" (teasing) | | |
| Marisa → Nico | "amore" (to everyone) | "Nico" | "Nico", no "amore": she means it | kiss |
| Tonino → leads | "bella mia", "figlio mio", tu (elder to young); hand on arm uninvited | same | same | |
| Leads → Tonino | "Zi' Tonino", "Zi'" | same | | |
| Valli → anyone | "Signor Esposito", "Signorina Scotto", Lei, handshake | first name once, frightened, in the storm | | |
| Pellegrino → anyone | "Signorina Scotto", "Signor Mazzella", Lei always | | | |
| Teresa → Nico | "An Esposito" | "Esposito", then Sunday lunch | "Nicola" (epilogue register) | |
| Assunta → Lena | "Mezzanotte's granddaughter" | "child" | | |
| Russo → Lena | "cugina" (mocking) | "cugina" (meant) | | |
| Bebè ↔ Nico | "cugino" always | | | |

---

## 3. The scheme and the evidence chain

### 3.1 Three trades, one harbour

1. **The houses.** Ferrante Sviluppi buys old houses in Terra Alta that carry unexecuted demolition orders from the building amnesties [S: three national amnesties; about 27,000 applications on a neighbouring island; demolitions rare]. Owners sell cheap because they fear the bulldozer. The clerk signs the files out and "reviews" them: orders on Ferrante's houses sleep; the order on the one owner who said no (Teresa) wakes up. The houses become unregistered holiday lets, paid in cash at the key handover [S: unregistered lets reported to police on the islands; cash handover I].
2. **The rock.** Date mussels are protected because taking one means breaking the rock it bored into; a 12-13 cm shell is nearly 15 years old [S]. Vessara's tuff is too soft for them [general knowledge, not in the notes: date mussels bore carbonate rock], so 'o Russo's divers hammer the limestone coasts across the water at night, stash the bags in the sea cave under Punta Est, collect at dawn, hold them in Cella 3 of the harbour cold stores and send them to restaurants, with the big money at Christmas [S: seizures timed for the Christmas market].
3. **The quay.** The cold stores and the quay concession are to be sold to Ferrante for a waterfront hotel, signed at the Sagra while the island watches the crown. Whoever controls the cold stores controls who on the quay can talk. Marisa's building next door goes in the same deal.

Tonino joins them: he brokers the house sales, carries Ferrante's cash to the clerk, leases Cella 3 to the boats, takes a cut of the mussel money and arranged a cold room for the boats at the new marina. The season's cash (let takings and mussel money) leaves on the car ferry in the cold stores' reefer van, under the ice.

### 3.2 The envelope (the inciting MacGuffin)

Thirty thousand euros, the clerk's fee for twelve signatures, hidden by Tonino and Bebè under the bread in the hollow base of the Garden float so it could cross the island under everyone's eyes and be collected at the harbour when the floats are taken apart. Ciro lifted it at the rest at the foot of the Salita on his uncle's orders: 'o Russo wanted his price for the cold-store sale. A crate tag from Cella 3 fell into the hollow. Lena was seen leaving the workshop at dawn (she was in the archive upstairs); Nico was carrying the float for €200 off his debt. The island blames both.

At San Michele 'o Russo hands the envelope back for his terms (a cold room at the new marina, his nephew's job). Tonino has his money and keeps blaming the leads, because it is useful. The money is found in mission 4; their names are cleared only by an ending.

### 3.3 The chain: four links and a past

Every evidence item (`EVIDENCE` in state.js) serves one or more links:
- **sign**: who signed (the clerk, the files);
- **pay**: whose money (Ferrante's cash through Tonino);
- **lets**: what the signatures bought (the illegal lets);
- **sea**: the poaching and the cold stores;
- **past**: 1979 (personal; it moves people, not judges).

The mission engine sets `link_<name>` flags from the items held. **The Expose case is complete when sign and pay hold, plus lets or sea**; then Tonino is taken from Tano's bar. Otherwise the Expose is partial: the clerk and the boats fall, Tonino is summoned "tomorrow at nine, with a lawyer" and walks for now.

| Mission | Item | Links | Alternates if missed |
|---|---|---|---|
| 1 | `float_hollow` photo | pay | weak; others cover pay |
| 1 | `crate_tag` | sea | Nico remembers "Cella 3" (`nico_knows_cella3`) |
| 2 | `carry_roster` | sea | always given |
| 2 | `file_signout` (registry: twelve files, one pen) | sign | `clerk_photos`, `sale_contract`, `spreadsheet` |
| 3 | `mussel_photos`, `cold_ledger` | sea, pay | `ledgers_saved` (m11) |
| 4 | `feast_recording` | pay | lost if spotted; `cold_ledger`, `booking_codes`, m8 items |
| 5 | `let_photos`, `booking_codes` | lets, pay | `spreadsheet` |
| 6 | `clerk_photos`, `old_letter`, `logbook` | sign, pay, past | |
| 7 | `poach_video` (if filmed) or `seizure_report` (Davide, if he trusts Lena 0.6+) | sea | `ledgers_saved`, `russo_statement` |
| 8 | `van_seized` (police plan), `cash_box` (take plan), `van_manifest` (watch plan or missed ferry) | sea, pay | always one of the three |
| 9 | `sale_contract` | sign, pay | lost if the breakwater fight is lost |
| 11 | `spreadsheet` (if Valli is turned), `ledgers_saved` (if saved), `russo_statement` (if 'o Russo owes them or is talked in) | all | |

Normal play gathers about 18 of the 21 items; the simulated play styles in section 5.6 all completed the chain.

---

## 4. The twelve missions

Format for each: date and time; point of view (the lead whose choices the player makes); scenes in order (ids in `data/dialogue/mNN.js`); objectives and places; systems; fail states and checkpoints; the choices that change hidden state. "Soft fail" means the mission continues with a cost (an item lost, a fine, a custody time skip); a "checkpoint" restarts the beat. There are no hard fails in the story; the research advises planning for the player breaking the mission.

### Mission 1: The Misteri (Good Friday, 05:30-09:30)

Scenes: `m01_teresa` (Lena) → `m01_archive` (Lena) → `m01_marta` (Lena) → `m01_marisa_bar` (Nico) → `m01_carriers` (Nico) → `m01_procession` (Nico, walk) → `m01_dismantle` (Nico) → `m01_chase` (Nico, barks) → `m01_wall` (Nico) → `m01_coffee` (Lena) → `m01_after` (Nico).

1. Lena takes the pressed robes from Teresa's house up the lane to the workshop palazzo (Terra Alta, on foot); climbs to the archive; Teresa's file is gone, signed out "A.C., 2 April".
2. Below, Tonino and Bebè hide something under the Garden float's bread. Lena must stay unseen (hide behind the shelves; seen by Bebè = checkpoint at the archive door) and may photograph the hollow. Marta sees her leave (the gossip starts; flag `marta_saw_lena` by the social engine).
3. Nico: lingua and coffee at Marisa's (Marina, €5); up the Salita to the abbey square by 07:25 (walk, scooter or 4x4); the lift.
4. The carry: a locked walk at procession pace down the Salita Terra Alta and Via Marina Est to the quay, with a rest at the foot of the Salita (546, -312), where Nico may notice Ciro under the base; the crowd system's festival route; no running, no police.
5. The dismantling at the harbour piazza: bread to the children; the hollow is empty; a Cella 3 crate tag; "Marta says the Scotto girl came out of the workshop at six."
6. Foot chase: Lena runs from the quay into the stepped passages and up to the parapet over Corricella. Catching her within 90 s sets `m01_chase_caught`; losing sight for 20 s restarts the chase.
7. The wall (rivals, the feud in both versions), Bebè fetches them, Tonino buys the coffee at Tano's and sets the deadline: find the envelope by San Michele.

Systems: walking, crowd (festival), foot chase, phone camera, shop and money. Choices: tell Teresa about the archive (`told_mother_archive`, Teresa trust +1) or lie (`lena_mother_robes`, found in m05); photograph the hollow (`float_hollow`); ask Ciro (`nico_saw_ciro`); pocket the tag (`crate_tag`, `nico_kept_tag`) or give it to Bebè (Bebè trust +1); at the wall ask instead of accuse (Lena's trust +1) or name Ciro (trust +2, warmth +1); at the coffee accept, press about the file, or tell him to go to the Marshal (Tonino trust ±1); after, show Lena the tag (`tag_shared`, trust +2, warmth +1) or lie "Trust me" (`nico_tag_hidden`, found in m02).

### Mission 2: Two halves (Easter Tuesday, 09:00-20:00)

Scenes: Lena's half `m02_lena_marisa` → `m02_townhall` → `m02_registry`; Nico's half `m02_workshop` → `m02_ciro`; both `m02_collide`. The player switches leads freely (Tab); the halves can be played in either order and the collision fires at 19:30 in the clerk's garden when both are done.

- Lena: gossip and a box of six lingue at Marisa's (€12, `aldo_pastries`); the counter at the town hall (Centro) at 11:30: pastries, pressure (`aldo_warned`: the registry moves to his locked drawer) or a daughter's plea (he mentions the sticking back door); the lunch break 13:00-15:00 in the back room (stealth on the office clock; caught = escorted out and a fine, retry next lunch).
- Nico: Peppino's roster at the workshop (Ciro added late "on Zi' Tonino's word"; telling Peppino the truth sets `peppino_told`); Ciro hosing crates at Cella 3 and 'o Russo's first appearance ("The sea owes me"); at dusk tail Ciro's scooter from the quay up Via Roma (losing him is soft: Nico guesses the clerk's house).
- The collision in Aldo's lemon garden (Via Roma zone): overheard, "The Russo has my money?" and "no money until the cold stores are settled". If Nico lied in m01, Lena sees the tag in his hand (`nico_tag_hidden` found, `lena_knows_tell`). Sharing the registry first (`pact`, Nico trust +1, warmth +1) or making him go first.

Systems: walking, driving, shops and money, office hours, tail, phone camera.

### Mission 3: Cold store (a Thursday night, end of April, 23:40-01:30)

Scenes: `m03_quay` (Nico) → `m03_inside` (Lena) → `m03_caught` (Nico) → `m03_patrol` (Lena, boat escape only) → `m03_after` (Lena).

- Meet at Nico's hut on the old jetty; choose the escape: by sea in the *San Gennaro* (`m03_plan_boat`) or by road on two scooters (`m03_plan_scooter`).
- Nico starts the compressor so the alarm "naps"; inside Cella 3 on a 10-12 minute clock: the date mussels in chilled tubs (`mussel_photos`), the ledger ("Punta Est, 05:10, 40 kg"; "F., 30") (`cold_ledger`), a paper band off a stack of notes. Taking the ledger (`ledger_taken`) or tipping the tubs into the harbour (`dumped_mussels`, 'o Russo's trust -2 when he hears) costs time and brings the crew sooner.
- 'O Russo's boat at the slip and Bebè's van: out through the ice hatch. Boat: across the basin, past the breakwater head, round to the Corricella landing, chased by 'o Russo's boat; the coast guard RHIB stops them at the breakwater (Davide's first scene). Scooters: Via Marina east, Via Marina Est and up the Salita, chased by the van.
- Fail: caught inside when the clock runs out = a fist fight with a crewman at the hatch; losing it costs the phone unless the photos have synced; checkpoint at the cold-store door. Capsize or crash: checkpoint at the escape start. Police: one night car; a noise complaint may give a low search.
- Davide: lie about squid (`lena_davide_fishing`), ask for daylight (`davide_coffee`), or tell him about Cella 3 (`told_davide_coldstore`, trust +2).
- Aftermath: danger amplifies what is already there and never creates it [S: the bridge study failed to replicate]: if both warmths are 0.35+ they laugh, otherwise they quarrel. Nico's jacket (accepting a bid raises both warmths) or the first trade of disclosures (`nico:debt` for `lena:house`, trust +1 both ways).

### Mission 4: San Michele (8 May)

Scenes: `m04_feast` (Lena) → `m04_tail` (Nico, walk) → `m04_meeting` (Lena) or `m04_spotted` (Nico) → `m04_steps` (Nico) → `m04_davide_coffee` (Lena, next morning, if `davide_coffee`).

- The statue leaves the abbey (Terra Alta); Davide in dress uniform ("In uniform it's Lei"); coffee accepted, refused, or the cold store told.
- Tail Tonino through the feast crowd, 11:00-12:00, through the lanes and the Salita: keep 15-40 m, never in his eyeline when he turns at a corner. Lost (over 60 m for 15 s) = checkpoint at the last corner. Seen = `m04_spotted` (soft fail: he buys them lingue, "Zitto zitto, 'nmiezo 'o mercato", no recording).
- Behind the abbey at the Corricella parapet: Valli's first appearance, 'o Russo returns the envelope, the quay to be signed at the Sagra, "Let the island say it." `m04_recorded` (engine) means the whole of it; either way `feast_recording`.
- The abbey steps at dusk: the first real conversation. Two lingue; the disclosure ladder (Nico's saints at level 1 is safe; his "nobody counts on me" at level 3 lands badly if Lena's warmth is under 0.4; asking about her father gets the story only at warmth 0.45+, otherwise "Another time" with no penalty). Phone numbers (`numbers_swapped`) "for evidence purposes only".
- Coffee with Davide at Tano's: tu out of uniform; Punta Est; "the sea forgives everything but the hammer".

Systems: crowd (festival), tail, phone recording, shop.

### Mission 5: Short lets (a Saturday in June, 08:30-13:30)

Scenes: `m05_titina` (Nico) → `m05_lets` (Lena, walk) → `m05_guests` (Lena) → `m05_bebe` (Nico) → `m05_after_fight` or `m05_lost` (Nico) → `m05_marshal` (Lena, if arrested) or `m05_hideout` (Lena).

- Titina's aprons, headscarves and key-safe codes in Marisa's back room; pay her €60 (`titina_paid`) or promise; Marisa's stake (the building is for sale); "you and the Scotto girl?" (the lie `nico_marisa_lena` if Nico's warmth for Lena is already 0.5+, found at the Sagra).
- Four lets in the lanes west of the abbey, each a photo objective: no registration code on the door, a new key safe, the agency card ("Casa Vessara Holidays" [I]), the demolition order still taped inside the meter box (`let_photos`); the guests' printout and the cash at handover (`booking_codes`).
- Bebè in a lane under laundry lines (the dressing system's lines): talk him down (works at Bebè's warmth 0.65+), fight, or run; a timed choice (10 s, falls back to running). Fist fight with stylised hits; bystanders gather and some step in to separate (the fight package's measured rates [S]); a witness calls at the assault reporting rate; a patrol car from the Centro station. Winning lets Nico help Bebè up (`nico_spared_bebe`, which pays off in m09 and m11) or take his phone (`nico_beat_bebe`).
- Escape the search: drop the aprons and headscarves (disguise lowers the description match [S]) and lie low at Teresa's house among the Graziella silks (`m05_hideout`: Teresa meets "an Esposito", finds Lena's m01 lie if told, and sends them to ask about the night of the *Meltemi*). Arrest: custody time skip and a fine (police package); Pellegrino's interview (`told_marshal_lets` if Lena tells her).

Systems: walking, shops and money, phone camera, fist fights, police knowledge and search, disguise.

### Mission 6: The old debt (early July)

Scenes: `m06_assunta` (Nico) → `m06_letter` (Lena) → `m06_logbook` (Lena, night) → `m06_job` (Nico, noon of the following day) → `m06_delivery` (Nico, 21:00) → `m06_stakeout` (Lena) → `m06_beach` (Lena).

- Chiaia: Nonna Assunta tells the blue-boat years in both registers (camaraderie remembered; boys drowned in the winter of '81) and the night of 14 December 1979: a libeccio, the finance police waiting on the beach, Gennaro taken, Michele gone by sea, the *Meltemi* sold at auction to "Antonio Mazzella, twenty-four". Michele's letter is opened at last (`old_letter`, `letter_opened`): "Ask who bought our boat." Teresa opens her father's logbook the same night (`logbook`) and asks the Esposito boy to Sunday lunch (`feud_ended`).
- Tonino's job at Tano's: a cool box of date mussels to Valli's villa on Poggio Chiaia at nine. Asking him about the *Meltemi* (`nico_asked_meltemi`, his trust -2) makes him tempt Lena in m10 instead.
- The delivery: drive from the cold stores via Via Roma, Centro and Via Chiaia to the villa by 21:00. At the door: hand it over (`delivered_datteri`), drop it on the steps (`dumped_delivery`), or swap in ordinary mussels bought at the quay fishmonger before 13:00 (€35, `swapped_delivery`). Late (after 21:30) = the dinner is served without him; soft.
- The stake-out: Lena in the lemon grove above the terrace, Nico on the phone by the car; Valli hands Aldo an envelope "for the next twelve files" (`clerk_photos`). Seen in the grove = retreat to the checkpoint at the top of the grove.
- Midnight on Chiaia beach under Assunta's window: "Our grandfathers were friends." If Nico's warmth is 0.5+, his "I'm glad it's you" bid.

Systems: driving with a story deadline, shop, phone call, camera, walking.

### Mission 7: Cliff run (mid-July, 04:20-08:00, and a Saturday dinner)

Scenes: `m07_brief` (Lena) → `m07_rhib` (Nico, walk, with Davide only) → `m07_cave` (Lena) → `m07_rocks` (Lena) → `m07_after` (Lena) → `m07_dinner` (Lena, if `lena_davide_dinner`).

- The lee mole at 04:20. Lena can confess the squid lie (`confess`). With Davide (`m07_with_davide`) in his RHIB, or ahead of him in Nico's boat to film first (`m07_alone`, Davide's trust -2).
- With Davide, Nico can take the helm through the cave's back channel (`nico_shared_channel`, Davide's trust +2): the moment the Nico-Davide rivalry turns.
- The cave under Punta Est at dawn: divers, bags, and the skipper's fast blue boat, number painted over, two waves on the bow: the *Meltemi*. Film it (`poach_video`) or call Davide in.
- Boat chase round Punta Est and south-west under the cliffs to the Corricella shoal. Lose her (over 300 m for 30 s) = she escapes (soft; no seizure); checkpoint at the cave mouth. Own boat capsized or grounded = checkpoint at the chase start.
- The *Meltemi*'s engine dies on the shoal and the swell pushes her at the rocks: throw a line (`saved_russo`, 'o Russo's trust +3, his brother's story), let Davide take them, or leave them to climb (Nico's warmth -1; the engine wrecks the boat, `m07_meltemi_wrecked`).
- Back at the mole: with Davide, the seizure (60 kg, two divers, the boat under tow) and a copy of the report if he trusts Lena 0.6+ (`seizure_report`); alone, his anger and the repair (giving him the video is a costly apology [S: costly apologies are judged more sincere]). Davide's bid, "Dinner. Not coffee." (if his warmth is 0.5+): yes, not yet (`lena_davide_notyet`, no penalty), yes with "there's nothing with Nico" (the lie `lena_davide_nico` if Lena's own warmth for Nico is 0.5+), or no. Accepting lowers Lena's commitment to Nico by a step (alternatives lower commitment in the investment model [S]).
- The dinner at the Corricella quay restaurants [S: restaurants line that quay]: seasickness, fathers, the two hundred steps home.

Systems: boats (RHIB, gozzo, the fast boat), boat chase, phone video and call.

### Mission 8: Ferry day (late July, 13:20-14:30)

Scenes: `m08_call` (Nico) → `m08_ramp` (Lena) and `m08_valli` (Nico) → `m08_search` (Lena) or `m08_take` (Nico) or `m08_watch` (Lena), or `m08_missed` (Lena).

- At Chiaia beach at 13:20, Marisa phones: Bebè loaded the reefer van; the 14:10 car ferry; Valli has a ticket. Choose the plan: call the Marshal (`m08_plan_police`), take the money (`m08_plan_take`, Lena's trust -1), or photograph everything (`m08_plan_watch`).
- The race: Via Chiaia, Centro, Via Roma, the harbour front, the ferry mole. A story timer: the ramp lifts at 14:10, or about five minutes later if Lena tells Peppe his ramp chain is twisted (`m08_ramp_delayed`). Lunch traffic follows the research street clock.
- The port check: Carabinieri at the ramp (the research's island pattern: the port does the containing [S]); if a lead is wanted, the check screens them too.
- Police plan: Pellegrino opens the van: date mussels under the ice, cash under the mussels (`van_seized`). Take plan: Nico "fixes" the reefer's compressor while Lena lifts the cool box (`cash_box`); paying his debt with it (`debt_paid`) costs Lena's trust 2 steps. Watch plan: the manifest ("Cooperativa Vessara") and Valli in a hat (`van_manifest`). Missed ferry: the booking at the ticket booth (`van_manifest`).
- Valli at the ramp: plant the doubt (`valli_doubt`, needed to turn him in m11), threaten, or wish him a good crossing.

Systems: driving under a deadline, police (port check), phone, camera, items.

### Mission 9: Sagra del Mare (the Graziella night, early August, 20:00-01:00)

Scenes: `m09_marisa` (Lena) → `m09_parade` (Nico) → `m09_guard` (Nico) → `m09_launch` (Lena) → `m09_marisa_kiss` (Nico, if `nico_marisa_dance`) → `m09_midnight` (Lena) → `m09_jetty` or `m09_mole` (Lena).

- Backstage behind the stage in the harbour piazza: Giulia's silk split at the shoulder; Lena mends it with gold thread or runs for her mother (`lena_helped_marisa`); Marisa admits Tonino's money pays for the stage (`marisa:sponsor`) and tells her where the signing is. The Lena-Marisa rivalry turns here.
- The parade of the ten finalists in silk and gold thread, in the old cut [S]; Nico cheers Giulia ("Jamme bell', ja!"); Marisa came fourth at seventeen. If Nico lied in m05 and the feud is over, Marta has seen them on Chiaia beach (`nico_marisa_lena` found). Marisa's bid, "Dance with me later. Only if you mean it."
- The breakwater: Bebè looks at the sea if Nico spared him (`bebe_looked_away`), otherwise a fist fight on the breakwater cap. Lost = thrown in the harbour (swim to the steps; the contract photo is lost; soft).
- On Valli's launch inside the breakwater during the crowning: Aldo signs the change of use, Tonino "only a witness", "the cooperative is everybody" (`sale_contract`).
- After the crown: Nico and Marisa on the bar's back step (her line "someone who comes back on the day he says"; kiss if her warmth is 0.65+ and trust 0.55+, otherwise "Ask me again when I believe you").
- Lena at midnight: the old jetty (unless Nico kissed Marisa), the lee mole (if Davide asked her to dinner), or home. The jetty: if both warmths are 0.6+ and both trusts 0.55+, "I don't hate you... It's become a problem", then kiss (`lena_nico_kissed`), not yet (`lena_nico_notyet`, no penalty), or "stay partners"; if Nico's m01 lie was found and her trust in him is under 0.5, the jar breaks (`lena_nico_broke`); otherwise "the best partner I've ever had". The mole: Davide's father, and the kiss if his warmth is 0.65+ and trust 0.6+.

Systems: crowd (festival), fist fight, walking, camera, romance beats. Fades: a kiss, then a cut-away (section 5.4).

### Mission 10: Turned (early September)

Scenes: `m10_open` (Nico) → `m10_offer_nico` or `m10_offer_lena` → `m10_tell_nico` or `m10_tell_lena` → `m10_davide` (Lena) → `m10_marisa` (Nico).

- Who is tempted: Nico if Tonino's trust in him is 0.6+ and he never raised the *Meltemi*; otherwise Lena. The rule runs in `m10_open` and sets `tempted_nico` or `tempted_lena`.
- Nico's offer on Tano's terrace: his debt, his grandmother's 45 years of it, ten berths at the new marina, for the phone and Michele's logbook. Refuse, pretend (`nico_fake_accept`, a lie to Tonino found in m11), accept (`offer_accepted`), or ask "Was it you, in '79?" (`tonino_admitted`).
- Lena's offer in Teresa's kitchen: the file returned stamped, a post on the Capri run, "You're good at leaving." Refuse, pretend (`lena_fake_accept`), or accept for the house.
- Telling: tell everything (`offer_told`, the other's trust +2, commitment +1), hide it (`nico_hid_offer` / `lena_hid_offer`, the biggest lies in the game, ceiling 0.6), or, after pretending, propose the double game. Nico's "Trust me" is caught on the spot if Lena knows his tell.
- Davide at the lee mole: if Lena lied that there was nothing with Nico and then kissed Nico, he knows. If his warmth is 0.55+, he confesses letting 'o Russo go (`davide:favour`) before a lawyer can; otherwise the coast guard is moving him to Naples in October.
- Marisa at six in the morning: the building is sold; she has until Christmas.

Systems: phone, walking; a social mission with no fail state.

### Mission 11: Storm (late September)

Scenes: `m11_port` (Lena) → `m11_gossip_lena` / `m11_gossip_nico` (if a hidden offer is still hidden) → `m11_quarrel_lena` / `m11_quarrel_nico` (if found) → `m11_russo` (Nico, if `saved_russo`) → `m11_coldstore` (Lena) or `m11_cliffs` (Nico) → `m11_valli` (Nico) → `m11_decide` (Lena, the next dawn).

- At the ticket booths at 07:00: everything cancelled, libeccio force 7 gusting 8, 4 m at the harbour mouth; Pellegrino has three officers, one car and no reinforcements (they come by sea, 30-60 min, and the sea is shut [S, estimate range]). Bebè was seen carrying fuel cans into the cold stores.
- The gossip finds hidden offers: Tano saw Nico on his terrace with Tonino; Marta tells Nico about Capri. The quarrel is a demand-withdraw loop [S: r = .36 with poor outcomes]: the deceived lead presses; going quiet or joking away makes it worse (warmth -1, then -2 if walked away); a costly apology repairs (trust +2 within the lie's cap, `repaired_offer`). Time does nothing [S: forgiveness follows apology, empathy and cooling anger, not time].
- Where the end comes: if 'o Russo owes them (saved in m07), he phones Nico (`russo_statement`) and the engine sets `m11_at_coldstore`; otherwise `m11_at_cliffs`.
- Cold stores: Tonino on a crate, "In '79 this island ate bread and wind... Hating is cheaper than starving"; a leaking can by the heater catches (the threat is fire; Tonino never lifts a hand). Timed choice (8 s, falls back to getting Tonino out): get Tonino out (`saved_tonino`), save the ledgers (`ledgers_saved`), or, if Bebè was spared, both. A found double-game lie gets Tonino's approval: "You lied to me, figlio mio. Good."
- Cliffs: 'o Russo takes the *Meltemi* out in the gale with Ciro aboard; Lena talks him in with his brother's story (`saved_russo`, `russo_statement`) or Nico shoulders his bow off the point; the ledgers are in the cave (`ledgers_saved`). Capsize = checkpoint at the harbour mouth.
- Valli, stranded in the passenger shelter since six, frightened (`valli:guarantee`); with `valli_doubt` he gives up the file (`spreadsheet`, `valli_turned`).
- Dawn on the old jetty, "You can see Naples again": the evidence is complete or partial, and the ending is chosen (section 6).

Systems: weather (P6), driving on wet setts, boats in a gale, fire, fist fight, phone.

### Mission 12: San Michele (29 September) and the epilogue

Scenes: `m12_procession` (Lena, walk) → `m12_expose` or `m12_takeover` (Nico) → `m12_jetty` (Lena) → `m12_davide` (Lena, if `chose_davide`) → `m12_marisa` (Nico, if `chose_marisa`; at six the next morning) → `m12_epilogue` (Lena, Christmas Eve, if `lena_nico_together`).

- The autumn procession down from Terra Alta: Assunta carried in a chair by her grandsons, Teresa inviting her to Sunday lunch. No arrests, no deals, no running while the statue is in the street.
- After the saint is home: Expose at Tano's or Take over on Tano's terrace (section 6). Then the romance overlays at the old jetty, the lee mole and the bar.

---

## 5. Relationships

### 5.1 Hidden state

All values are hidden; no meter is ever shown [S: shipped games favour authored beats; "love is not a matter of filling someone's approval meter"]. They show through greeting, distance, form of address, touch, who starts the conversation, and which authored variant of a beat plays.

| Variable | Range | Start | Notes |
|---|---|---|---|
| trust (holder → target) | 0-1 | 0.5 for everyone [S: the trust game's 0.509], except family 0.8 (Teresa → Lena, Assunta → Nico) and Tonino → Nico 0.55 (Nico works for him) | Raised by keeping word, sharing, honest apology; capped for good by a found lie |
| warmth (holder → target) | 0-1 | 0.3 default; Lena ↔ Nico 0.2 (the feud); Davide ↔ Lena 0.45 (classmates); Marisa → Nico 0.55, Nico → Marisa 0.5 (lifelong); Teresa → Nico and Assunta → Lena 0.1; Tonino 0.5-0.6 (genial to all) | Raised by accepted bids, shared goals, leisure time, matched disclosure; read as the bond tier |
| commitment (holder → target) | 0-1 | 0 | Lead ↔ lead and lead ↔ love interest only; raised by investment, lowered by taking up an alternative [S: investment model] |
| flags | set | none | `FLAGS` in state.js: 69 set by dialogue, plus engine flags |
| disclosures made | set of `who:topic` (+ listener) | none | `DISCLOSURES`: 21 rungs on four levels |
| lies told / found | sets | none | `LIES`: 9, each with a trust ceiling |
| money | euros, per lead | the economy package's | Effects change the scene's lead's purse |
| evidence | set | none | `EVIDENCE`: 21 items, each serving links |

Starting values are `START` in state.js; one effect step (`STEP`) is 0.05 of trust, warmth or commitment [I: the step size is a design choice; register it as an estimate].

### 5.2 Engine rules the data assumes

The dialogue carries the authored steps; the relationship engine adds these (all values labelled estimates in the registry, except where marked):

- **R1 Shared goal.** When a mission from 2 to 8 ends, warmth +1 step each way between the leads: rivals become friends through tasks where each holds something the other needs [S: shared goals; the classic demonstrations are weaker than textbooks say, so the size is an estimate]. Limited to the rivals phase so it cannot carry a cold pair into romance.
- **R2 Investment.** When a mission from 6 to 12 ends, commitment +1 step each way between the leads, except for a lead who has chosen another (`chose_davide`, `chose_marisa`) [S: commitment rises with investment].
- **R3 Leisure hours.** Free-roam time together (coffee, meals, boat trips, the evening stroll) counts toward warmth on Hall's thresholds (40-60 h casual friend, 80-100 friend, 200+ close; leisure counts far more than work) [S], scaled to game time by a registered factor, at most one step per game day per pair. The m07 dinner and the coffees are leisure.
- **R4 Lies.** A found lie drops the holder's trust in the liar by 3 steps and caps it at the lie's ceiling for the rest of the game; a confessed lie (`confess`) drops 2 steps and caps at the ceiling + 0.1. Apologies raise trust only up to the cap [S: trust damaged by lies "never fully recovers"].
- **R5 No healing by time.** Nothing decays back toward forgiveness on a clock; only authored apology, empathy and cooling-anger beats repair [S: time since the offence correlates about .02 with forgiveness].
- **R6 Disclosure ladder.** Each pair has a ladder level L (0 at start). A disclosure of level d: if d ≤ L + 1 the listener's warmth +1 step, and when the listener answers with a disclosure of level d or more in the same or next shared scene, L becomes d; if d ≥ L + 2 it is over-intimate and the listener's warmth -1 step [S: intimate disclosure by a near-stranger lowers liking; emotional disclosure matters more than factual].
- **R7 Witness rule.** An effect on a holder who is not in the scene (written `holder>target`, e.g. `tonino>nico` at Valli's door, `russo>lena` when the tubs are tipped) is queued and applies when the holder hears it through the gossip engine, which keeps who and good/bad and loses detail after about five retellings [S]. Lies are found only in a scene: by a witness or a gossip chain (the m11 gossip scenes).
- **R8 Bond tier.** Warmth selects stranger, acquaintance, friend, close (section 2.5), which sets conversation distance (0.94, 0.68, 0.42 m [S]), the greeting stage and touch.

### 5.3 Lena and Nico

| Beat | Mission, scene | What happens |
|---|---|---|
| Rivals | m01 wall | The feud in both versions: "My grandfather did two years because of yours." "Yours talked, so mine ran." |
| First bid | m01 after | The tag shared (+trust) or "Trust me" (a lie with a lasting cost) |
| First reciprocity | m02 collide | Who shows their evidence first |
| Danger amplifies | m03 after | Laughter or a quarrel, by existing warmth; the jacket; the first trade of disclosures |
| First real conversation | m04 steps | Two lingue, the ladder; Lena's first laugh (`lena_laughed`) |
| Lena's turn | m05 hideout | She defends "an Esposito" to her mother: "He's on our side." |
| The feud's truth | m06 letter, logbook, beach | Both families' halves (letter and log) prove Tonino; holding hands if Nico's warmth is 0.5+; "We're forty-five years late." |
| Nico's turn | m06 assunta | He lets Lena read her grandfather's letter in his grandmother's kitchen |
| Alternatives | m07, m09 | Davide's dinner and Marisa's dance each lower commitment to the other lead |
| Peak or break | m09 jetty | Kiss, not yet, partners, or the broken jar |
| Test | m10 | Tell, hide or play the double game |
| Conflict and repair | m11 quarrel | Demand-withdraw; costly apology |
| Commitment | m12 jetty | "I'm good at leaving. I wanted to find out if I'm good at staying." |
| Confession | Christmas epilogue | "Ti amo", four months after the kiss; the player chooses who says it first [S: men think of it at about 97 days and are recalled saying it first 61.5% of the time; the game leaves it to the player] |

The partner can initiate, decline or slow down, and "not yet" never starts a penalty spiral [S: the Baldur's Gate approval patch; Firewatch's choice to say nothing]. Romance choices are never timed.

### 5.4 Fade to black

The content envelope is ESRB Teen and PEGI 12 [S]: kisses, embraces and a cut-away before anything begins. In the data a kiss or embrace node is followed by a node whose `act` is `cutaway`, which must end the scene (tested). Kisses happen only inside the three romance pairs (tested): Lena-Nico (m09 jetty, m12 jetty), Lena-Davide (m09 mole), Nico-Marisa (m09 back step, m12 bar). The cut-aways: m09 (three), m12 (four: jetty twice, mole, bar) and the Christmas epilogue.

### 5.5 Davide's arc and Marisa's arc

**Davide (friends first).** m03 patrol (if by boat): "For the record, I didn't see Esposito." m04 feast: Lei in uniform. m04 coffee: tu; Punta Est; his father's saying. m07: the operation, the channel Nico gives him (his rivalry with Nico turns), the seizure, "Dinner. Not coffee." m07 dinner: seasickness, fathers. m09 mole: his father's back; the kiss (`chose_davide`). m10: the favour he did 'o Russo, told before a lawyer can; or reassignment. m12 mole: he asks Naples to cancel, "this island needs me"; together if trust 0.6+ and warmth 0.7+, otherwise "ask me again in the spring". Christmas: a phone message from the mole.

**Marisa (friends first).** m01: "carry only the float". m02: Lena and Marisa, rivals over the gossip. m05: the bar is for sale; the cousin's aprons; Nico's answer about Lena (honest, or the lie). m08: the warning call. m09: Lena mends the seam (the rivalry turns), the sponsor admitted, the dance, the back step and the kiss (`chose_marisa`). m10: the building sold, until Christmas. m12: six o'clock every day; the sale frozen by the judge (Expose) or "Somebody arranged it. Don't tell me who." (Take over); together if trust 0.6+ and warmth 0.7+. Christmas: "First lingua of Christmas."

### 5.6 Calibration

A scripted playthrough (five choice policies through all twelve missions with rules R1, R2 and R4) gave: warm and honest play → together, Expose, "ti amo" at Christmas; pursuing the other love interests → Lena with Davide, Nico with Marisa, the leads friends, Take over; cold play with lies → the jar breaks at the Sagra, estranged, Take over; a play that crosses Tonino in m06 → Lena tempted, she pretends to accept and tells Nico at once, together, Expose. All five completed the evidence chain (18-19 items). Before the Sagra, warm play had Lena → Nico at warmth 0.75 and trust 0.65, Nico → Lena at 0.95 and 0.65 (kiss thresholds 0.6 and 0.55). The P5-1 Node bot should reproduce these four outcomes.

---

## 6. Endings

The ending is chosen at dawn after the storm (`m11_decide`), by Lena (the scene's point of view); Nico's reaction depends on his trust in her.

**Expose** (`ending_expose`). The evidence goes to Davide and Pellegrino. They wait until San Michele is back in the abbey ("Not during the procession, I hope." "After the saint is home, Don Salvatore."). At Tano's, Tonino pays for everyone's coffee one last time ("it's the last time I pay"). Aldo has walked into the station with a lawyer and a list; Teresa's 1986 application was complete all along, buried, not refused: the house is legal. With the spreadsheet, Valli's file names every fee. With 'o Russo's statement, he loses the boat and keeps Ciro out of it. If the chain is complete, Pellegrino takes Tonino from the table; if partial, he is summoned for tomorrow and walks for now ("I'll bring pastries. For the lawyers."). Tano: "Somebody pay for these coffees. He didn't. Not once in forty years." The island gossips about the leads forever: "Heroes now. Same faces as at Easter." At Christmas there are no date mussels on the whole quay.

**Take over** (`ending_takeover`). On Tano's terrace Tonino gives up his chair: the clerk, the cooperative and Bebè ("Please don't make me hit people") now answer to them. His rules: be generous at funerals, pay every coffee, never shout, count your friends. The leads choose to stop the poaching ("the boats go hungry and they will hate you") or keep everything running quietly. Teresa's file comes back stamped, by the same man who buried it. Tonino takes the 07:30 hydrofoil to his sister's spare room ("Statte buono"). The money stays on the island and so does the rot: "New name. Same coffee." At Christmas, datteri under the counter "for friends of Nico".

**Romance overlays** (chosen by state at `m12_jetty`, `m12_davide`, `m12_marisa`, never by a meter):

| Overlay | Condition | Scene |
|---|---|---|
| Lena and Nico together | neither chose another, not broken, kissed or "not yet" at the Sagra, warmth 0.7+ and trust 0.6+ both ways, commitment 0.3+ both ways | The jetty: Lena turned down Capri; embrace or the second-chance kiss; cut-away. Christmas epilogue: "ti amo" |
| Lena and Nico friends | the default; also when either chose another | "We were good at this." Coffee tomorrow; Tonino is not buying |
| Cracked | the jar broke at the Sagra | Nico apologises without a speech; accepted (friends) or "Ask me in the spring" (estranged) |
| Lena and Davide | `chose_davide`; trust 0.6+, warmth 0.7+ | The mole: "For the record, then. I stay too." Christmas message |
| Nico and Marisa | `chose_marisa`; trust 0.6+, warmth 0.7+ | The bar at six: "First lingua is mine." Christmas message |

Lena's and Nico's overlays are independent: each can end with the other, with their other love interest, or alone.

---

## 7. Dialogue format

### 7.1 Files

`data/dialogue/` holds one ES module per mission (`m01.js` ... `m12.js`), `ambient.js` (street chatter) and `phone.js` (phone threads), each exporting `SCENES`; `state.js` (the names); `index.js` (`MODULES` by name and `SCENES` merged). Scene ids are unique and start with their module name (`m03_inside`, `ambient_shoes`, `phone_davide`).

### 7.2 A scene

```js
m01_workshop: {
  title: 'The float workshop',                  // short name for logs and the scene list
  where: { zone: 'Terra Alta', road: 'salita_terra', feature: 'workshop' },   // zone required (ZONES); road id and feature optional
  when: { date: 'good_friday', hours: [6, 6.5] },  // DATES name; hours may wrap midnight ([22, 2]); required for ambient
  cast: ['lena', 'tonino'],                     // CAST ids; every cast member speaks
  pov: 'lena',                                  // the lead whose choices the player makes (required except ambient)
  start: 'a',
  if: { flag: 'm01_done' },                     // optional: the scene plays only when this holds
  walk: true,                                   // optional: walk-and-talk; lines may be interrupted
  ambient: true,                                // optional: overheard chatter (no pov, no choices, no effects)
  phone: true,                                  // optional: a phone thread (no where; who = sender)
  note: 'for the mission and camera builders',  // optional
  nodes: { ... },
}
```

### 7.3 Nodes

Every node has exactly one of `next`, `choices`, `branch` or `end`.

| Kind | Shape | Meaning |
|---|---|---|
| line | `{ who, line, next, do?, act? }` | A subtitle from `who` (in cast). `do` applies when shown |
| choice | `{ who?, line?, choices: [{ text, if?, do?, next }], timeout?, do?, act? }` | 1-4 options; options whose `if` fails are hidden. The chosen option's full line follows as the next node |
| timed choice | `timeout: { s, fallback }` | After `s` seconds the option at index `fallback` is taken; the fallback must be unconditional. Used twice (the lane, the fire); never on romance |
| branch | `{ branch: [{ if, next }, ..., { next }] }` | The first arm whose `if` holds; the last arm is the default |
| beat | `{ act, next }` or `{ do, next }` | A stage direction or a silent effect |
| end | `{ end: 'outcome', do?, act? }` | Ends the scene; the outcome string is for the mission engine (`'chase'`, `'fight'`, `'jetty'`...) |

`act` (stage directions, `ACTS`): `nod`, `wave`, `handshake`, `cheek_kiss`, `hand_on_arm`, `hug`, `hold_hand`, `embrace`, `kiss`, `cutaway`, `lift` (the float), `cross` (the sign of the cross), `photo`, `record`, `call`, `give`, `pay`, `sit`, `stand`, `laugh`, `look_away`, `walk_off`, `silence`. A `cutaway` must end its scene; `kiss` and `cutaway` only inside a romance pair.

### 7.4 Conditions (`if`)

An object whose keys must all hold (AND):

| Key | Value | True when |
|---|---|---|
| `flag` | `'name'`, `'!name'` or an array | each flag is set (or not) |
| `evidence` | `'id'`, `'!id'` or array | each item is held (or not) |
| `disclosed` | `'who:topic'` or `'who:topic>listener'`, `!` allowed | the disclosure was made (to anyone, or to that listener) |
| `lie`, `lieFound` | `'id'`, `'!id'` or array | the lie was told / found |
| `trust`, `warmth`, `commitment` | `{ pair: 'cmp' }`, e.g. `{ nico: '>=0.6', 'lena>nico': '<0.5' }` | each comparison holds; `cmp` is `<`, `<=`, `>`, `>=` and a number 0-1 |
| `money` | `'>=35'` | the pov lead's purse |
| `or` | `[cond, cond, ...]` | any arm holds |

### 7.5 Effects (`do`)

| Key | Value | Effect |
|---|---|---|
| `trust`, `warmth`, `commitment` | `{ pair: steps }`, steps an integer from -3 to +3 | one step = `STEP` (0.05); trust respects lie caps |
| `flag`, `unflag` | name or array | set or clear |
| `evidence`, `loseEvidence` | id or array | gain or lose an item |
| `disclose` | `'who:topic'` or array | the discloser (in cast) tells everyone present (R6) |
| `lie` | id | the pov lead tells this lie to someone present |
| `lieFound` | id | the lie's target finds out (R4) |
| `confess` | id | the liar owns up before it is found (R4) |
| `money` | integer euros | the pov lead's purse |

**Pair keys.** A bare character id means that character's view of the scene's pov lead: in a Lena scene `trust: { nico: +1 }` raises Nico's trust in Lena. `'holder>target'` names both, for the lead's own feelings (`'lena>nico'`) or an absent holder (`'tonino>nico'`, queued by R7).

### 7.6 Subtitles

Each `line` is one subtitle event: at most 84 characters and exactly one page of the HUD's own `wrapText` (two lines of 42) [S: Netflix English: 42 characters a line, 2 lines, 0.83-7 s at 20 characters a second]; longer speech is split into consecutive nodes. Each choice `text` is one line of at most 42 characters. The longest line is 83 characters; the longest choice 33.

### 7.7 Ambient and phone

Ambient scenes are short overheard exchanges by `when.hours` and `where`; walkers of the right chorus role speak them as the player passes. Story-gated ones (`if` on mission flags) make the gossip follow the plot: thieves at Easter, "in a lemon tree" after mission 2, the fight "over towels", the blue boat towed in, money under the ice, Giulia second, the fire, heroes or "new name, same coffee". The omertà line [S: a code of silence toward the authorities while gossip runs freely]: "I saw nothing. My eyes are very old."

Phone threads arrive on the pov lead's phone when their `if` holds and their date has come; voice notes (Assunta) and dictated messages (Tonino) show as text; "Leave it on read" is a reply that the sender can see.

### 7.8 What the tests check (`js/test/tests_dialogue.js`)

Scene shape (keys, cast, pov, zone, road, feature, dates, every cast member speaks, timeouts); every graph reaches an end from its start with no dead ends and no unreachable nodes; every condition and effect names a defined variable, character, flag, item, disclosure or lie; every dialogue flag is both set and declared, every item granted, every disclosure made, every lie told by its liar to someone present, and every found lie told somewhere; subtitles fit; no banned word (weapons, drugs and, because PEGI's drugs descriptor covers them, alcohol and tobacco; strong profanity; slurs, stored base64-encoded; real brands and ferry operators; the real island and place names the fiction stands in for); kisses only inside the romance pairs and every cut-away ends its scene; all twelve missions, 30-80 ambient lines, a phone thread for every main character, and both endings reachable by a flag.

---

## 8. Flags

Set by the mission or social engine (`'engine'` in state.js):

| Flag | Meaning |
|---|---|
| `m01_done` ... `m12_done` | mission complete |
| `m01_chase_caught` | Nico caught Lena within 90 s |
| `m03_escaped_boat`, `m03_escaped_scooter` | the escape actually taken |
| `m04_recorded`, `m04_spotted` | the meeting recorded in full; the tail spotted |
| `m05_fight_won`, `m05_fight_lost`, `m05_arrested`, `m05_escaped` | the lane fight and the search |
| `m07_meltemi_wrecked` | the skipper's boat broke on the rocks |
| `m08_ferry_missed` | the van sailed before they reached the ramp |
| `m09_fight_breakwater` | the breakwater fight happened |
| `m11_at_coldstore`, `m11_at_cliffs` | where the last confrontation is (cold stores if `saved_russo`, else cliffs) |
| `link_sign`, `link_pay`, `link_lets`, `link_sea`, `link_past` | evidence links held |
| `marta_saw_lena`, `nico_saw_lena_davide`, `lena_saw_nico_marisa`, `gossip_offer` | witness and gossip facts for the social engine |

Set by dialogue: the 69 in `FLAGS` (each documented in the mission where it is set, section 4). The romance outcome flags are `lena_nico_kissed`, `lena_nico_notyet`, `lena_nico_broke`, `lena_davide_kissed`, `nico_marisa_kissed`, `chose_davide`, `chose_marisa`, `lena_nico_together`, `lena_nico_friends`, `lena_davide_together`, `nico_marisa_together`, `said_it_first`; the endings `ending_expose`, `ending_takeover`.

---

## 9. Phrasebook

Every Italian and Neapolitan touch in the dialogue: meaning, register, who may use it. Neapolitan items are generic Neapolitan: no source describes the island's own variant [S].

**Greetings, titles, family**

| Term | Meaning | Register; where | Status |
|---|---|---|---|
| Buongiorno / Buonasera | good morning / good evening | formal-neutral; strangers, offices | standard Italian |
| Buona Pasqua; Buona festa; Buon appetito; Buon viaggio; Buon Natale | happy Easter; happy feast day; enjoy your meal; safe journey; happy Christmas | season greetings, anyone | standard |
| Signora / Signorina / Signor(e) | Mrs / Miss / Mr | formal (Lei); strangers, officials, the old; Signorina for a young unmarried woman, which Lena tolerates from officials | standard |
| Lei / tu | formal / familiar "you" | shown through titles and first names; Davide asks to switch in m04 | standard [S: Lei until invited] |
| Maresciallo | Carabinieri marshal | rank as address; Pellegrino | standard |
| Ingegnere (Ingegner) | engineer, title of a graduate engineer | Valli, by everyone | standard |
| Geometra | surveyor, a professional title | Aldo | standard |
| Capo | chief; how a petty officer is addressed | Davide; Nico and Lena tease | standard |
| Comandante | master of a ship | display name of Lena's captain | standard |
| Don | title of a priest | Don Salvatore | standard |
| Zi' (from Zio) | "uncle": respectful address for an older man, kin or not | the young to Tonino; Giulia's "Zio Nico" is a real uncle | [U], premise |
| Nonna, Mamma, Zio | grandmother, mum, uncle | family | standard |
| figlio mio / bella mia | my son / my beauty | an elder to the young; Tonino's genial menace | standard |
| amore | love | Marisa to everyone; means nothing until it means something | standard |
| cara | dear | older women to younger (Marta, Marisa) | standard |
| cugino / cugina | cousin | Bebè and Nico (kin); 'o Russo to Lena (distant, mocking, later meant) | standard |
| ragazzi | lads, young people | the priest to the carriers | standard |
| maestro | master | to an older carrier | standard |
| Brava / Bravo | well done | Tonino | standard |
| Nicolino | little Nico | his grandmother only | diminutive, standard |
| Raffaè, Gennà, Nicò, Capità | vocative truncations of Raffaele, Gennaro, Nico, Capitana/o | close or familiar address only; Nicò and Capità mark the close tier between the leads | [U: Neapolitan pattern inferred from the sourced vocative guagliò] |

**Neapolitan sayings and words**

| Term | Meaning | Register; where | Status |
|---|---|---|---|
| Uè | hey! (to get attention) | familiar; Marisa | [S, weak source] |
| Guagliò | boy! (vocative of guaglione) | familiar, older to younger; a carrier to Nico | [S] |
| Mannaggia | blast it (a mild curse, now harmless) | mild; Peppe at the ramp | [S] |
| Madonna | Good heavens | mild exclamation; Marisa | [U] |
| Jamme bell', ja! | come on, beautiful! (encouragement) | warm; Nico to Giulia at the parade | [S] |
| Me dai 'na voce | let me know, give me a shout | familiar; Marisa on the phone | [S] |
| Che scuorno | what a (public) shame | grave; Peppino on the money in the Mistero | [S] scuorno |
| 'O guappo 'e cartone | a cardboard tough guy, all bark | teasing; Nico to Bebè | [S] |
| Zitto zitto, 'nmiezo 'o mercato | quiet as you like, in the middle of the market: thinks he is unseen, seen by all | ironic; Tonino to the leads who tailed him (glossed in the same line) | [S] |
| Ha da passa' 'a nuttata | the night has to pass: hard times end | consoling; Assunta (Gennaro's saying), Nico in the storm | [S] |
| Se so' rotte 'e giarretelle | the little jars have broken: a bond between two people has cracked | sad; Nico at the broken jetty (glossed in the same line); Lena echoes "the jar" in m12 | [S] |
| Statte buono | take care (farewell) | Tonino's last word | [S] |
| 'O munaciello | the little monk: the house sprite blamed for anything | children; ambient | [S] |
| Lascia stare | leave it (I'll pay) | Tonino's signature | standard |
| Forza; Uno, due, tre | heave; one, two, three | the lift of the float | standard |
| Ti amo | I love you (romantic) | the Christmas epilogue only | standard |

**Island things**

| Term | Meaning | Status |
|---|---|---|
| Mistero, Misteri | the Good Friday floats | [S] |
| lingua, lingue | the island's lemon-cream puff pastry, eaten at breakfast with coffee | [S] |
| bread lemon | the island lemon with thick sweet pith | [S] |
| sfogliatella | the Naples shell pastry ("ours are better") | [U] general knowledge |
| datteri (di mare) | date mussels | [S] |
| le bionde | the contraband cigarettes of the smuggling years; said once, as history, in cartons, never smoked | [S] |
| scafi blu, the blue boats | the smugglers' fast boats | [S] |
| libeccio | the south-west wind that stops the ferries | [S] |
| Sagra del Mare; Graziella | the summer sea festival; the girl elected at it | [S] |
| Salita; Vico | "climb" (a steep street); lane | standard |
| Cella 3 | cold room number three | standard |
| Mezzanotte | "Midnight": the Scotto family nickname | [I] |
| 'O Russo | "the red one": Raffaele Scotto's nickname | [I] |
| Bebè | "baby": nickname of a huge man | [I] |
| Titina; Peppino, Peppe; Tonino; Tano | diminutives of Concetta; Giuseppe; Antonio; Gaetano | [U] |
| *Meltemi* | the blue boat; named for a wind of Greek seas because she was built in a Greek yard | [I] |
| Casa Vessara Holidays; Cooperativa Vessara; Ferrante Sviluppi | the agency, the cold-store cooperative, the developer | [I] |

**Kept out on purpose.** *Cazzimma* and *stann' cazz' e cucchiar* (vulgar roots: PEGI 12 allows only mild language); *vrenzola*, *zeza*, *janara* (insults to women; on the banned list); real place names the fiction replaces.

---

## 10. What the engines must support (beyond the P5-1 notes)

1. **Directed relationship pairs and pov semantics**: `holder>target` values; bare ids resolve against the scene's `pov`; effects on absent holders queued until they hear (R7).
2. **Node kinds and scene fields** of section 7: `branch` nodes, scene-level `if`, `when` with dates and wrapping hours, `ambient` and `phone` scenes, silent `do` beats, outcome strings on `end` for the mission engine, timed choices with an unconditional fallback.
3. **Lies with ceilings and confession** (R4), **the disclosure ladder** (R6), **no time-based repair** (R5).
4. **Engine rules R1-R3** with registered estimates (step size, shared-goal and investment steps, leisure-hour factor) and **bond tiers** from `TIERS` driving distance, greeting stage, touch and address.
5. **Engine flags** of section 8: mission outcomes, the `link_*` flags computed from `EVIDENCE[id].links`, and the witness and gossip flags.
6. **Stage directions** (`ACTS`) mapped to animations and camera; `cutaway` is a fade to black that ends the scene.
7. **Procession safety**: during the m01 carry, the m04 statue and the m12 procession, no police pursuit, no arrests, no fights, no sprinting in the procession route.
8. **Places**: the proposed features in `FEATURES` need placing (cold stores with a slip, Tano's and Marisa's bars, Nico's hut, the workshop palazzo, Marta's balcony, Teresa's house, the lets, the Corricella parapet, the town hall, Aldo's walled garden, Assunta's house, Valli's villa and lemon grove, the Punta Est sea cave) and a launch moored inside the breakwater for m09.
9. **Set pieces** the scenes assume: a locked procession walk under a float; a foot chase in the stepped passages; an office-hours stealth beat; a tail with a distance band and corner turns; a cold-store interior on a timer with an ice hatch; a lemon-grove stake-out with a phone call; a fishmonger who sells ordinary mussels before 13:00; a ferry ramp that lifts on a timetable and a port check; a breakwater fight that can end in the harbour; a cold-store fire from a leaking can; a gale at the Punta Est cave.
10. **Phone**: threads gated by `if` and date, voice notes as text, a visible "seen".
11. **Logging** of skips, fast-forwards, choice position and timeouts from the first playable build [S: the research found no data on reading or option bias and recommends logging]. The writing tends to put the warmer option first; shuffle display order or log position.
12. **Mission scene order** as listed per mission in section 4, with skipped scenes (failed `if`) passing silently.

---

## 11. Departures from the premise, and why

1. **Where the date mussels come from.** Vessara is volcanic tuff, and date mussels bore into carbonate rock (general knowledge, not in the research notes). The poachers break the limestone coasts across the water and use Vessara's sea cave and cold stores to stash and hold the catch; the cliff run is at the cave. The rock is still destroyed for a plate of shellfish; it is just not Vessara's rock.
2. **Who took the envelope, and why the names stay dirty.** The skipper took it for leverage over the cold-store sale and handed it back at San Michele. Tonino keeps blaming the leads because gossip is useful to him, so finding the money (m04) does not clear them; only an ending does. This turns the premise's need into the arc's question.
3. **The feud's truth.** Tonino at 24 informed on the blue boat and bought her at auction; each family has blamed the other for 45 years. It ties the old debt (premise) to the fixer and gives the leads a reason to stop being rivals that is not just proximity.
4. **No alcohol or tobacco on screen.** PEGI's drugs descriptor covers "the use of illegal drugs, alcohol or tobacco" and always means PEGI 16 or 18 (checked on pegi.info, 30 November 2026). Nobody drinks or smokes; bars serve coffee and pastry; *le bionde* stay as history.
5. **The confession moves to Christmas.** The Sagra is a first kiss; the finale is a commitment ("good at staying"); "ti amo" comes four months after the kiss, matching the three-to-five-month finding.
6. **Concrete rules for "who is tempted" (m10) and "where it ends" (m11)**: Tonino's trust in Nico (0.6+ and the *Meltemi* never raised) picks Nico, else Lena; saving 'o Russo in m07 sends the finale to the cold stores (his tip-off), else to the cave.
7. **Mission 8's cash** is the season's let and mussel money in the cold stores' reefer van, with three plans (police, take, watch), so the ferry race feeds either ending.
8. **More for the other love interests.** Davide gets a secret that could cost him the case (the favour) and a dinner scene; Marisa's bar is in the same sale, so both have stakes beyond romance.
9. **The partial Expose**: with an incomplete chain the clerk and the boats fall and Tonino walks for now; the premise's Expose is the complete case.
10. **The marshal** is a woman from Bari, the station's outsider [I; that marshals are posted from elsewhere is general knowledge, unverified], so the omertà theme has a face on the other side.

---

## 12. Content checklist

- No guns or knives anywhere; threats are fists, boats, cars, fire and the sea. No blood, no gore.
- No drugs, no alcohol, no tobacco use. The contraband is date mussels and money.
- Language mild; no slurs.
- Romance: kisses, embraces, a cut-away; the partner can always say "not yet".
- No real people, companies, officials, clans, brands or ferry operators; the real island's name and its old town's name never appear.
- The procession and the feasts are shown with respect; the crime is named as a desecration by the people who love them.
