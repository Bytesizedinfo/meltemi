// The twelve missions (docs/story-bible.md section 4) as ordered beats, with stub objectives: what the mission engine
// (engine.js) runs and what the mission packages will fill with set pieces. Pure data and small rules; no content.
//   MISSIONS[i] = { id: 'm01', n, title, date (a DATES name), beats: [beat] }
//   a beat is one of
//     { scene: id, at?: feature, quiet? }               play a scene (skipped silently when its `if` fails); the pov
//                                                       lead plays it; at: where its cast waits (default: the scene's)
//     { go: feature, lead, obj }                        reach a place
//     { stub: name, kind, lead, at?, obj, out: { outcome: effects | 'retry' }, note }
//                                                       a set piece not built yet: chase, fight, tail, timed, stealth,
//                                                       race, boat, police, set. The bot picks an outcome; the game
//                                                       skips it with a subtitle note and takes the first outcome.
//                                                       'retry' restarts the beat from its checkpoint (no hard fails)
//     { do: effects }                                   engine flags and costs, applied as the beat is reached
//     { tracks: { lena: [beats], nico: [beats] } }      two halves the player switches between (Tab), in any order
//   any beat may carry when: (S, out) => bool (out: the outcomes of the mission so far, by scene id or stub name) and
//   quiet: true (a procession window: no pursuit, arrests, fights or sprinting while it is current, ctx.story.quiet()).
//   Effects may be a function of the story state, for engine flags that depend on it.
// STORY_DATES gives each mission's day on the 2026 calendar (the days between missions let the gossip travel, R7).
export const STORY_DATES = {
  good_friday: [2026, 4, 3], easter_tuesday: [2026, 4, 7], late_april: [2026, 4, 30], san_michele_may: [2026, 5, 8], june: [2026, 6, 13],
  july: [2026, 7, 15], sagra: [2026, 8, 1], september: [2026, 9, 5], storm: [2026, 9, 24], san_michele_sep: [2026, 9, 29], christmas: [2026, 12, 24],
};
// the 'july' missions are on three days of that month (early, mid and late July; m08 is "on a Tuesday")
export const MISSION_DAYS = { m06: [2026, 7, 3], m07: [2026, 7, 15], m08: [2026, 7, 28] };

// scenes that are leisure time together (R3: coffees, meals, the evening stroll, romance); every other mission scene
// counts as work at its lower weight
export const LEISURE = new Set(['m01_marisa_bar', 'm04_steps', 'm04_davide_coffee', 'm06_assunta', 'm06_beach', 'm07_dinner', 'm09_jetty', 'm09_mole',
  'm09_marisa_kiss', 'm10_marisa', 'm12_jetty', 'm12_davide', 'm12_marisa', 'm12_epilogue']);

const ok = { ok: {} };
const went = (scene, outcome) => (S, out) => out[scene] === outcome;

export const MISSIONS = [
  { id: 'm01', n: 1, title: 'The Misteri', date: 'good_friday', beats: [
    { scene: 'm01_teresa' },
    { go: 'workshop', lead: 'lena', obj: 'Carry the pressed robes up to the workshop' },
    { stub: 'archive_unseen', kind: 'stealth', lead: 'lena', at: 'workshop', obj: 'Stay unseen behind the archive shelves', out: { ok: {}, seen: 'retry' }, note: 'seen by Bebè: back to the archive door' },
    { scene: 'm01_archive' },
    { scene: 'm01_marta' },
    { do: { flag: 'marta_saw_lena' } },
    { scene: 'm01_marisa_bar' },
    { go: 'abbey', lead: 'nico', obj: 'Be at the abbey square by 07:25' },
    { scene: 'm01_carriers', quiet: true },
    { scene: 'm01_procession', quiet: true },
    { stub: 'carry', kind: 'set', lead: 'nico', at: 'piazza_marina', obj: 'Carry the Garden down to the harbour', quiet: true, out: ok, note: 'a locked walk at procession pace down the Salita, a rest at its foot (546, -312)' },
    { scene: 'm01_dismantle' },
    { scene: 'm01_chase' },
    { stub: 'lane_chase', kind: 'chase', lead: 'nico', at: 'corricella_wall', obj: 'Catch Lena in the stepped lanes', out: { caught: { flag: 'm01_chase_caught' }, stopped: {} }, note: 'caught within 90 s; out of sight for 20 s restarts' },
    { scene: 'm01_wall' },
    { scene: 'm01_coffee' },
    { scene: 'm01_after', at: 'tano_bar' },
  ] },
  { id: 'm02', n: 2, title: 'Two halves', date: 'easter_tuesday', beats: [
    { tracks: {
      lena: [
        { scene: 'm02_lena_marisa' },
        { scene: 'm02_townhall' },
        { stub: 'lunch_break', kind: 'stealth', lead: 'lena', at: 'town_hall', obj: 'The back room, while the office is at lunch', out: { ok: {}, caught: 'retry' }, note: 'caught: escorted out with a fine; again next lunch' },
        { scene: 'm02_registry' },
      ],
      nico: [
        { scene: 'm02_workshop' },
        { scene: 'm02_ciro' },
        { stub: 'tail_ciro', kind: 'tail', lead: 'nico', at: 'aldo_house', obj: "Follow Ciro's scooter up Via Roma", out: { ok: {}, lost: {} }, note: 'losing him is soft: Nico guesses the clerk\'s house' },
      ],
    } },
    { scene: 'm02_collide' },
  ] },
  { id: 'm03', n: 3, title: 'Cold store', date: 'late_april', beats: [
    { scene: 'm03_quay' },
    { stub: 'cold_store', kind: 'timed', lead: 'lena', at: 'cold_stores', obj: 'Inside Cella 3 before the crew comes back', out: { ok: {}, caught: 'retry' }, note: 'a 10-12 minute clock; caught: a fist fight at the hatch; checkpoint at the cold-store door' },
    // played inside the cold-store piece at the ledger (its choices cost the clock minutes): not again after it
    { scene: 'm03_inside', when: (S) => !S.log.some((e) => e.scene === 'm03_inside' && e.kind === 'end') },
    { scene: 'm03_caught' },
    { stub: 'escape', kind: 'boat', lead: 'nico', at: 'breakwater', obj: 'Get away', out: { ok: (S) => ({ flag: S.flags.m03_plan_boat ? 'm03_escaped_boat' : 'm03_escaped_scooter' }), crashed: 'retry' }, note: "by boat across the basin chased by 'o Russo's boat, or by scooter chased by the van" },
    { scene: 'm03_patrol' },
    { scene: 'm03_after' },
  ] },
  { id: 'm04', n: 4, title: 'San Michele', date: 'san_michele_may', beats: [
    { scene: 'm04_feast', quiet: true },
    { scene: 'm04_tail', quiet: true },
    { stub: 'tail_tonino', kind: 'tail', lead: 'nico', at: 'corricella_wall', obj: 'Follow Tonino through the feast, 15-40 m behind', quiet: true, out: { ok: {}, spotted: { flag: 'm04_spotted' }, lost: 'retry' }, note: 'never in his eyeline at a corner; over 60 m for 15 s: back to the last corner' },
    { stub: 'record', kind: 'photo', lead: 'lena', at: 'corricella_wall', obj: 'Record the meeting behind the abbey', when: (S) => !S.flags.m04_spotted, out: { full: { flag: 'm04_recorded' }, half: {} } },
    { scene: 'm04_meeting' },
    { scene: 'm04_spotted' },
    { scene: 'm04_steps' },
    { scene: 'm04_davide_coffee' },
  ] },
  { id: 'm05', n: 5, title: 'Short lets', date: 'june', beats: [
    { scene: 'm05_titina' },
    { scene: 'm05_lets' },
    { scene: 'm05_guests' },
    { scene: 'm05_bebe' },
    { stub: 'lane_fight', kind: 'fight', lead: 'nico', at: 'lets', obj: 'Fight Bebè in the lane', when: went('m05_bebe', 'fight'), out: { won: { flag: 'm05_fight_won' }, lost: { flag: 'm05_fight_lost' } } },
    { scene: 'm05_after_fight' },
    { scene: 'm05_lost' },
    { stub: 'search', kind: 'police', lead: 'lena', at: 'teresa_house', obj: 'Lose the search: drop the aprons, lie low', when: (S, out) => out.m05_bebe !== 'talked', out: { escaped: { flag: 'm05_escaped' }, arrested: { flag: 'm05_arrested' } }, note: 'a witness calls; a patrol from Centro; disguise lowers the description match' },
    { scene: 'm05_marshal' },
    { scene: 'm05_hideout' },
  ] },
  { id: 'm06', n: 6, title: 'The old debt', date: 'july', beats: [
    { scene: 'm06_assunta' },
    { scene: 'm06_letter' },
    { scene: 'm06_logbook' },
    { scene: 'm06_job' },
    { stub: 'delivery_drive', kind: 'race', lead: 'nico', at: 'valli_villa', obj: "The cool box to the villa on Poggio Chiaia by 21:00", out: { ok: {}, late: {} }, note: 'a story deadline; late after 21:30: the dinner is served without him' },
    { scene: 'm06_delivery' },
    { stub: 'grove', kind: 'stealth', lead: 'lena', at: 'valli_villa', obj: 'Watch the terrace from the lemon grove', out: { ok: {}, seen: 'retry' }, note: 'seen: back to the top of the grove' },
    { scene: 'm06_stakeout' },
    { scene: 'm06_beach' },
  ] },
  { id: 'm07', n: 7, title: 'Cliff run', date: 'july', beats: [
    { scene: 'm07_brief' },
    { scene: 'm07_rhib' },
    { stub: 'to_cave', kind: 'boat', lead: 'lena', at: 'punta_est_cave', obj: 'Round the north-east coast to the Punta Est cave', out: { ok: {}, capsized: 'retry' } },
    { scene: 'm07_cave' },
    { stub: 'boat_chase', kind: 'boat', lead: 'lena', at: 'corricella_landing', obj: 'Chase the Meltemi round Punta Est', out: { caught: {}, lost: {}, crashed: 'retry' }, note: 'over 300 m for 30 s: she escapes (soft, no seizure); own boat capsized or aground: back to the chase start' },
    { scene: 'm07_rocks', when: (S, out) => out.boat_chase !== 'lost' },
    { do: { flag: 'm07_meltemi_wrecked' }, when: (S, out) => !!out.m07_rocks && !S.flags.saved_russo && !S.flags.m07_with_davide },
    { scene: 'm07_after' },
    { scene: 'm07_dinner' },
  ] },
  { id: 'm08', n: 8, title: 'Ferry day', date: 'july', beats: [
    { scene: 'm08_call' },
    { stub: 'ferry_race', kind: 'race', lead: 'nico', at: 'ferry_ramp', obj: 'Chiaia to the ferry ramp before 14:10', out: { made: {}, missed: { flag: 'm08_ferry_missed' } }, note: 'lunch traffic; the ramp lifts at 14:10' },
    { scene: 'm08_ramp' },
    { scene: 'm08_valli' },
    { stub: 'port_check', kind: 'police', lead: 'lena', at: 'ferry_ramp', obj: 'Through the port check', when: (S) => !S.flags.m08_ferry_missed, out: ok },
    { scene: 'm08_search' }, { scene: 'm08_take' }, { scene: 'm08_watch' }, { scene: 'm08_missed' },
  ] },
  { id: 'm09', n: 9, title: 'Sagra del Mare', date: 'sagra', beats: [
    { scene: 'm09_marisa' },
    { scene: 'm09_parade' },
    { scene: 'm09_guard' },
    { stub: 'breakwater_fight', kind: 'fight', lead: 'nico', at: 'breakwater', obj: 'Get past Bebè on the breakwater', when: went('m09_guard', 'fight'), out: { won: { flag: 'm09_fight_breakwater' }, lost: { flag: 'm09_fight_breakwater' } }, note: 'lost: thrown in the harbour, the contract photo with him' },
    { scene: 'm09_launch' },
    { do: { loseEvidence: 'sale_contract' }, when: (S, out) => out.breakwater_fight === 'lost' },
    { scene: 'm09_marisa_kiss' },
    { scene: 'm09_midnight' },
    { scene: 'm09_jetty', when: went('m09_midnight', 'jetty') },
    { scene: 'm09_mole', when: went('m09_midnight', 'mole') },
  ] },
  { id: 'm10', n: 10, title: 'Turned', date: 'september', beats: [
    { scene: 'm10_open' }, { scene: 'm10_offer_nico' }, { scene: 'm10_offer_lena' }, { scene: 'm10_tell_nico' }, { scene: 'm10_tell_lena' },
    { scene: 'm10_davide' }, { scene: 'm10_marisa' },
  ] },
  { id: 'm11', n: 11, title: 'Storm', date: 'storm', beats: [
    { scene: 'm11_port' },
    { scene: 'm11_gossip_lena' }, { scene: 'm11_gossip_nico' },
    { scene: 'm11_quarrel_lena' }, { scene: 'm11_quarrel_nico' },
    { scene: 'm11_russo' },
    { do: (S) => ({ flag: S.flags.saved_russo ? 'm11_at_coldstore' : 'm11_at_cliffs' }) },
    { stub: 'storm_roads', kind: 'set', lead: 'lena', at: 'cold_stores', obj: 'Across the harbour in the gale', out: ok, note: 'needs the weather package: wet setts, force 7 gusting 8' },
    { scene: 'm11_coldstore' },
    { stub: 'fire', kind: 'set', lead: 'lena', at: 'cold_stores', obj: 'Out of the burning cold store', when: (S) => !!S.flags.m11_at_coldstore, out: { ok: {}, slow: 'retry' }, note: 'a leaking can by the heater; too slow: back to the door inside' },
    { stub: 'gale', kind: 'boat', lead: 'nico', at: 'punta_est_cave', obj: 'Off the point in the gale', when: (S) => !!S.flags.m11_at_cliffs, out: { ok: {}, capsized: 'retry' }, note: 'needs boats in a gale; capsize: back to the harbour mouth' },
    { scene: 'm11_cliffs' },
    { scene: 'm11_valli' },
    { scene: 'm11_decide' },
  ] },
  { id: 'm12', n: 12, title: 'San Michele', date: 'san_michele_sep', beats: [
    { scene: 'm12_procession', quiet: true, at: 'abbey' },
    { stub: 'procession', kind: 'set', lead: 'lena', at: 'piazza_marina', obj: 'Walk with the saint down to the harbour', quiet: true, out: ok, note: 'no arrests, no deals, no running while the statue is in the street' },
    { scene: 'm12_expose' }, { scene: 'm12_takeover' },
    { scene: 'm12_jetty' }, { scene: 'm12_davide' }, { scene: 'm12_marisa' },
    { scene: 'm12_epilogue', date: 'christmas', at: 'cold_stores' },
  ] },
];
// where the named cast spend the day when no scene needs them (the story clock: game hours; places from FEATURES).
// after: a flag before which they are not on the island's streets yet (their first scene comes later). [I]
export const SCHEDULE = {
  davide: [{ h: [6, 14], at: 'lee_mole' }, { h: [14, 16], at: 'tano_bar', pose: 'sit' }, { h: [16, 23], at: 'lee_mole' }], 
  marisa: [{ h: [5.5, 20.5], at: 'marisa_bar' }, { h: [20.5, 23], at: 'piazza_marina' }],
  tonino: [{ h: [8, 12.5], at: 'tano_bar', pose: 'sit' }, { h: [16.5, 21], at: 'tano_bar', pose: 'sit' }],
  valli: [{ h: [9, 23], at: 'valli_villa' }],
  russo: [{ h: [14, 22], at: 'cold_stores' }],
  bebe: [{ h: [9, 12.5], at: 'tano_bar' }, { h: [15, 19], at: 'cold_stores' }],
  aldo: [{ h: [8, 13], at: 'town_hall' }, { h: [15, 21], at: 'aldo_house' }],
  ciro: [{ h: [9, 14], at: 'cold_stores' }],
  teresa: [{ h: [6, 23], at: 'teresa_house' }],
  assunta: [{ h: [7, 21], at: 'assunta_house', pose: 'sit' }],
  tano: [{ h: [6, 23], at: 'tano_bar' }],
  priest: [{ h: [7, 12], at: 'abbey' }, { h: [17, 20], at: 'abbey' }],
  marshal: [{ h: [8, 20], at: 'station' }],
  marta: [{ h: [7, 21], at: 'marta_balcony' }],
  titina: [{ h: [9, 14], at: 'lets' }, { h: [15, 18], at: 'marisa_bar' }],
  giulia: [{ h: [17, 21], at: 'piazza_marina' }],
  peppino: [{ h: [8, 13], at: 'workshop' }, { h: [16, 19], at: 'workshop' }],
  comandante: [{ h: [6.5, 8], at: 'ticket_booths' }, { h: [18, 19.5], at: 'ticket_booths' }],
  peppe: [{ h: [7, 20], at: 'ferry_ramp' }],
};
export const SCHEDULE_AFTER = { davide: 'm02_done', valli: 'm03_done', russo: 'm01_done', giulia: 'm04_done' };

// the cast's Rocketbox avatars (js/render/characters.js AVATARS; drawn by js/game/systems/cast.js): cast id -> [avatar
// (face and hair), avatar whose clothes they wear (or null), scale], picked for age, sex and role. Named characters use
// faces the crowd does not (js/game/systems/crowd.js CAST), except the one older woman's (f14), who wears other clothes
// here; a face is shared only between characters who never meet in a scene (tested). The chorus are islanders, drawn
// only while their mission scene needs them.
export const CAST_AV = {
  davide: ['pm04'], marisa: ['chf01'], tonino: ['m14'], valli: ['m16', 'm07'], russo: ['m05'], bebe: ['m04', null, 1.12], aldo: ['bm06'],
  ciro: ['m16'], teresa: ['f09'], assunta: ['f14', 'f13'], tano: ['m05', 'bm06'], priest: ['m14', 'bm06'], marshal: ['f15'], marta: ['f14', 'f15'],
  titina: ['f03'], giulia: ['f03'], peppino: ['m05', 'm13'], comandante: ['sm01'], peppe: ['m16', 'm05'],
  carrier: ['m13'], oldwoman: ['f14'], oldman: ['m03'], boy: ['mc02'], girl: ['fc01'], visitor: ['f17'], guest: ['f11'], waiter: ['bm06'], vendor: ['m11'],
  neighbour: ['f05'], crew: ['m09'], driver: ['m20'], officer: ['pm01'], fisher: ['m07'],
};

export const missionById = (id) => MISSIONS.find((m) => m.id === id) || null;
export const missionDay = (m) => MISSION_DAYS[m.id] || STORY_DATES[m.date];
