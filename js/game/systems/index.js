// The game's systems, in order. Each is created, stepped and drawn in this order (README.md here has the contract).
// Add a system with one line: [name, () => import('./<name>.js')]. Keep saves last: it loads the saved game into
// the systems above it.
export const SYSTEMS = [
  ['vehicles', () => import('./vehicles.js')],   // the cars: handling on the fixed step, views, R reset, ?auto driver
  ['rides', () => import('./rides.js')],         // scooters and boats the leads ride; AI riders and helmsmen (ctx.pilot); ?norides
  ['traffic', () => import('./traffic.js')],     // moving and parked traffic around the player, batched fleet, colliders; ?notraffic
  ['police', () => import('./police.js')],       // what the police know, witnesses, patrols, chases, the port, arrests, custody; ?nopolice
  ['leads', () => import('./leads.js')],         // Lena and Nico: walking, E in and out of cars, Tab to switch
  ['dressing', () => import('./dressing.js')],   // harbour works, boats, steps, laundry, pots, plants, cafe furniture; ?nodress
  ['crowd', () => import('./crowd.js')],        // the islanders in the streets: schedules, walking, crossing, reactions; ?nocrowd
  ['fight', () => import('./fight.js')],         // fist fights, the police grapple, falls (ctx.fight); ?nofight, ?fight, ?fightdemo
  ['story', () => import('./story.js')],         // the story state, missions, objectives and the purse (ctx.story); ?nostory, ?mission=mNN
  ['setpieces', () => import('./setpieces.js')], // the missions' set pieces in place of their stubs: stealth, the carry, the chase, the tail (ctx.setpieces); Z waits
  ['cast', () => import('./cast.js')],           // the named characters standing where the story clock puts them (ctx.cast)
  ['dialogue', () => import('./dialogue.js')],   // scenes in the world: subtitles, choices, the conversation camera, acts; T talks (ctx.dialogue)
  ['camera', () => import('./camera.js')],       // chase and on-foot views, mouse look
  ['views', () => import('./views.js')],         // ?view=harbour|coast|lane|night: the mockup's four framings (look parity)
  ['interiors', () => import('./interiors.js')], // rooms behind story places' doors (archive, town hall back room, Cella 3): fades, colliders, the camera inside (ctx.interior)
  ['audio', () => import('./audio.js')],         // the island's sound: vehicles, sirens, sea, wind, rain, cicadas, bells, the crowd, footsteps, the ferry's horn; M mutes; ?nosound, ?sounddemo=
  ['world', () => import('./world.js')],         // colliders streamed around the player, scenery around the camera
  ['weather', () => import('./weather.js')],     // calendar days, rain, wind, sea state, wet surfaces and grip (ctx.weather); ?weather=clear|cloudy|rain|storm, ?norain
  ['light', () => import('./light.js')],         // lamp map (street lamps, quay lanterns, open shopfronts light everything), sea glints; ?nolampmap
  ['hud', () => import('./hud.js')],             // HUD and minimap
  ['ui', () => import('./ui.js')],               // HUD panels: objective, money, heat, subtitles, choices (ctx.ui); ?uidemo
  ['phone', () => import('./phone.js')],         // the phone: threads, replies, contacts and waypoints; P opens it (ctx.phone)
  ['economy', () => import('./economy.js')],     // wallets, prices, fines charged, the taxi and delivery jobs (ctx.economy); ?noeconomy
  ['shops', () => import('./shops.js')],         // every shopfront a shop: types, names, hours, the counter (ctx.shops); ?noshops
  ['shopfronts', () => import('./shopfronts.js')], // name boards, goods in the windows, shutters down while shut, near the camera; ?noshopfronts
  ['clothes', () => import('./clothes.js')],     // outfits the leads buy and wear (every one clip-checked), what witnesses see (ctx.clothes); ?noclothes
  ['looks', () => import('./looks.js')],         // hair dye and accessories the leads buy and wear (C on foot), a covered face harder to recognise (ctx.looks); ?nolooks
  ['property', () => import('./property.js')],   // homes (sleep, rest, change), four flats to let or buy, a bar to buy, the agency's counter (ctx.property); ?noproperty
  ['settings', () => import('./settings.js')],   // Esc pauses: graphics presets and switches, sound, the keys, a new game (ctx.paused, ctx.settings); ?nosettings, ?preset=
  ['saves', () => import('./saves.js')],         // load at start, save every 20 s and on hide (keep last)
];
