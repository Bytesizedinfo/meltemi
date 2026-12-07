# Game systems

`js/game/shell.js` builds the stage (island, physics world, ground and building colliders, renderer, sky and sea, town, plants, lamps, clock, input) into a shared context `ctx`, then creates the systems listed in `index.js` and runs them. Each system is `js/game/systems/<name>.js`:

```js
// What it does (one or two lines). Publishes: ctx.<fields>. Reads: ctx.<fields> (and which system provides them).
export function create(ctx) {            // may be async (leads awaits its characters)
  // build things, publish what others need on ctx, register keys with ctx.onKey, debug handles with ctx.expose
  return { step(dt) {}, physics(dt) {}, post(dt) {}, frame(dt, alpha) {}, hud() {}, stats() {}, save() {}, load(data) {} };   // any of these, or nothing
}
```

To add one: write the module and add one line to `SYSTEMS` in `index.js`. Systems never import each other; they talk through `ctx`.

## Order

Every hook runs in list order.

- **Start:** `create(ctx)` for each system, awaited if it returns a promise. At create a system may use what the systems above it published; everything published is there from the first step on. Then the shell adds its key listener, sets `window.__game` and `window.__perf`, compiles the shaders and starts the loop.
- **Each fixed step** (1/60 s, at most 4 per frame): every `step(dt)` (decide and move: inputs, AI, walkers, collider streaming), then every `physics(dt)` (forces, once everybody has decided: the cars' handling model), then the Rapier step, then every `post(dt)` (read bodies back for interpolation, respawn what fell).
- **Each frame:** the fixed steps; the shell advances `ctx.clock` and, every tenth frame, sets the sky and the town's lit windows from it; every `frame(dt, alpha)` (alpha 0..1: how far to interpolate between the last two steps); the render; every sixth frame, every `hud()`.
- `stats()` results are merged into `window.__perf.summary()` in list order.

| System | step | physics | post | frame | other |
|---|---|---|---|---|---|
| vehicles | inputs: player, `?auto` driver, parked | handling model; a car where no ground is loaded (far from the played lead) hangs where it stands | read back, fall reset | interpolate, views, lamps every 10th frame | R; stats `laps`, `kmh`; saves `cars` |
| rides | inputs, pilots (route, chase, flee), the scooter and boat models | scooter bodies driven | read back, collisions, crashes | interpolated rides, riders, helmets, wakes, lamps | E via leads; `?norides`, `?ridegrip=`; stats `rides`, `ridesActive`, `ridesStepP95`, `rideInstances`; saves `rides` |
| traffic | lanes, IDM agents, junctions, parking (kerb and the dressing's bays), kinematic colliders round the player, IDM limit on the `?auto` car | | | interpolated fleet, lamps | stats `trafficBuildMs`, `trafficMoving`, `trafficParked`, `trafficInstances`, `trafficColliders`, `trafficStepP95`, `trafficRingKm`; no save key |
| police | the model (witnesses, reports, units on shift, chase, search, port checks, arrests), crime detection, real patrol cars and officers near the player | | officers read back, a held lead | light bars, blue wash, officers | `?nopolice`, `?policedemo=night\|show\|port\|arrest\|search\|chase`, `?policelight=0`; stats `policeStepP95`, `policeKnown`, `policeCars`, `policeOfficers`, `policeUnits`, `policeP95Parts`; saves `police` |
| leads | walkers (the lead not being played stands where they are while no ground is loaded under them) | | read back; a lead far below the ground is stood back on it | animation | E, Tab; saves `active`, `leads` |
| dressing | colliders round the player | | | dressing chunks, plants, night glows | publishes the story places (`ctx.places`); `?nodress`; stats `dressChunks`, `dressPlants`, `dressVerts`, `dressColliders` |
| crowd | the islanders: who is out, routes, social force, crossing, reactions, seats; capsules near the player on foot | | | two-tier crowd drawing | stats `crowd`, `crowdDraws`, `crowdNear`, `crowdMid`, `crowdStepMs`; not saved (regenerated) |
| fight | the player's fight keys, the fight model, bystanders who step in, the police grapple, falls; moves its own characters | | read back its characters | clip layers and procedural poses after each character's owner | J, K, Q, Space, F, click; `?nofight`, `?fight`, `?fightdemo`, `?blackprobe`; stats `fightActive`, `fightPuppets`, `fightOwn`, `fightStepMs`, `fightSimMs`, `fightStats`; not saved |
| story | the hidden story state (relationships, flags, evidence), the mission engine, days passing (gossip, time together) | | | | objective and purse in `hud()`; `?nostory`, `?mission=m05`, `?storybot=`; saves `story` |
| setpieces | the running set piece of a mission (stealth in a room, the procession carry, foot and scooter tails, the foot chase, the cold store on a clock, the boat or scooter escape, the recording, a fight with a cast member, losing a police search, a drive against a deadline, a boat run and a boat chase, the port check), its fade and checkpoint; the car ferry at the ramp on mission 8's day; the Sagra's stage, crowd and parade on mission 9's night; the storm crossing, the fire in Cella 3, the boat in the gale and the autumn procession of missions 11 and 12; the cast stood where a pending scene needs them; the end of the story; nothing when none runs | the wind's push on Lena in mission 11's gale | | the carried float, the ferry, the parade's finalists, the storm's spray, the fire in Cella 3 | objective and timer in `hud()`; Z waits for an hour the story needs; `?piecedemo=<stub>`; saves `setpieces` |
| cast | which named characters stand where by the story clock (at most 4 drawn, the rest out of the scene) | | | their characters, culled off camera | `?castdemo` |
| dialogue | scenes from `data/dialogue/`: lines, choices, timed choices, acts, ambient lines from passers-by | | | conversation camera, poses, the cut-away | T talks, 1-4 choose, Enter skips; `?scene=` |
| camera | | | | chase or on-foot view, `ctx.focus` | mouse look |
| views | places the view on the first step; coast: scripted driver | | | holds the framing; `viewReady` | `?view`, `?cam` |
| interiors | door triggers, the fade, the room's colliders in place of the building's while a lead is inside | | | the room's mesh (in the scene only while used), the camera kept inside | rooms behind story places' doors (archive, town hall back room, Cella 3); `?nointeriors`; stats `interior`, `roomsShown`; saves `interiors` |
| audio | | | | listener; the six loudest vehicles, sirens on beacon cars, the driven car, footsteps; ambience ten times a second; bells on the hour; the ferry's horn | M; ?nosound, ?sounddemo=siren\|bell\|cicadas\|storm\|harbour; stats soundMs, soundMsMed, soundVoices, soundState |
| world | colliders around the player | | | sky, sea, ground, town, plants, lamps around the camera | stats |
| weather | the day's weather and sea state, wetness and drying, ferries running or not (every sixth step) | | | sky, fog, sun, sea, wet surfaces, rain streaks | `?weather=clear\|cloudy\|rain\|storm`, `?date=2026-04-03`, `?norain`; saves `weather` (with the date) |
| light | | | | lamp map window and uploads, lamp level, shop hours by the calendar's day, sea glints | `?nolampmap`; stats `lampTiles`, `lampBuilt`, `lampBuildMs` |
| hud | | | | | `hud()`: HUD and minimap |
| ui | | | | subtitles and choice timing | HUD panels (objective, money, heat, subtitles, choices); keys 1-4 for choices; `?uidemo` |
| phone | threads arriving by flag and date | | | | P opens it; replies, contacts, waypoints, and with the economy the Jobs and Wallet tabs; `?phone=`; saves `phone` |
| economy | the running job (taxi fares, deliveries), fines charged at a release | | | | the job chip (meter or clock), the light column and the `job` waypoint, payment toasts; `?noeconomy`, `?econdemo=`, `?fare`; saves `economy` |
| shops | the nearest opening five times a second (a 4 m grid built once), the lead held at the counter, the fade and the minutes a purchase moves the clock on | | | | E, W S, A or Esc at the counter; the chip and the counter panel in `hud()`; `?noshops`, `?shopdemo=bar\|closed\|panel\|short\|street`; stats `shops`; no save key |
| shopfronts | | | | the shops within 60 m: fades (chunk dither, distance, frustum), shutters rolling to shopOpen, the night glow | ?noshopfronts; built a building at a time in slices under 1.5 ms; stats shopfronts, shopfrontsListed, shopfrontsShown, shopfrontTris, shopfrontBuildMs, shopfrontTexBytes, shopfrontText, shopfrontAtlasMs; no save key |
| clothes | | | | (the walk demo only) | the counter's outfit rows through `ctx.shops.sell`; `?noclothes`, `?wear=lena:f02,nico:m03`, `?clothesdemo=walk`; stats `clothesWorn`, `clothesMs`; saves `clothes` |
| looks | | | | the meshes' first show (frame 3); a put-on or take-off once its moment (`looks_wear_s`) has passed | C on foot cycles what is worn on the head and face among owned items and nothing; the counters' colour and accessory rows through `ctx.shops.sell`; `?nolooks`, `?look=lena:blonde+cap+shades,nico:grey+hat`; stats `looksWorn`, `looksDyed`; saves `looks` |
| property | the door at the lead's feet and the day's turn, five times a second (rent due or a let lapsed, the bar's net income); a sleep's fade | | | | E at a home's or held flat's door: the panel (sleep until morning, rest until evening, change outfit); the door's chip; house marks on the minimap; the estate agent's counter through `ctx.shops.sell`; `?noproperty`, `?propdemo=home|let|agency|sleep`; stats `propLets`, `propOwned`; saves `property` |
| settings | | | | | Esc (or the browser letting the mouse go) pauses: `ctx.paused`, no fixed step, the clock stands, frame hooks get dt 0; the panel in `hud()` (W S, A D, E, Esc); applies shadows, reflection, facade radius, plants, scale bounds, volume, mute, range; `localStorage` key `meltemi.settings`; `?preset=`, `?set=`, `?nosettings` |
| saves | | | | | loads at create; keep it last; `ctx.saves.fresh()` starts a new game |

Where a new system goes: one that drives cars (traffic, police) after `vehicles` (its step overrides the parked input vehicles gives every car nobody drives; the handling model then runs for all cars); people after `leads`; anything that follows the view after `camera`; always before `saves`.

## ctx

From the shell:

| Field | |
|---|---|
| `RAPIER`, `world`, `DT` | Rapier, the physics world, the fixed step |
| `q`, `auto`, `say`, `hud`, `canvas` | URL switches, `?auto`, the status panel, the HUD's DOM elements, the canvas |
| `isl`, `buildings`, `testLoop` | the island model, the town's buildings, the `?auto` loop |
| `start`, `alongRoad(ahead, off)` | the start `{ x, z, yaw, fwd, right }`; a point further along the road there |
| `terrain`, `walls` | ground and building colliders (streamed by world) |
| `renderer`, `scene`, `camera`, `env`, `land`, `town`, `flora`, `lamps` | rendering and scenery (`flora` is null under `?noflora`) |
| `clock`, `timeScale`, `DATE`, `calendar` | game minutes since midnight, game seconds per real second, the date; `calendar` `{ y, m, d, dow, doy, set(y, m, d) }` turns at midnight |
| `frames`, `simTime` | frames rendered (during `frame`: before this one), simulated seconds |
| `keys`, `down(...codes)`, `onKey(code, fn)` | keys held; any of them held; call `fn` on a press (not on repeats) |
| `expose(props)` | add properties (getters too) to `window.__game` |
| `systems` | the created systems, each with its `name` |

Published by systems: `cars`, `addCar`, `resetCar`, `snapCar`, `focusCar` (vehicles); `rides`, `rideOf`, `mountOf`, `addRide`, `pilot`, `focusRide`, `seaZone`, `rideNear`, `mount`, `dismount`, `placeRide`, `unpilot` (rides); `leads`, `active`, `lead()`, `player()`, `driverOf`, `carNear`, `toggleCar` (leads); `cam`, `focus` (camera); `streamAt(x, z)` (world); `traffic` (traffic: `near`, `laneAt`, `connectors`, `stats`, `take`, `restore`); `dressing` (dressing: `seats`, `paths`, `obstacles`, `bays`, `stops`, `lights`, `harbourLights`, `ferry`, `surfaceAt`, `event(name, on)` for dressing shown on one mission's day, `events`); `places` (dressing, from `js/sim/world/places.js`: `get`, `room`, `floorAt`, `roomAt`, `nearest`, `toLocal`, `toWorld`); `interior(lead?)` (the room id or null) and `interiors` (interiors: `enter`, `leave`, `put`, `roomOf`, `busy`, `rooms`, `lampColour`); `police` (police: `crime`, `status`, `setOutfit`, `setHidden`, `brain`, `cars`); `crowd` (crowd: `near`, `alarm`, `count`, `stats`, `person`, `hits`, `nHits`, `hold`, `release`, `festival(k)`); `fight` (fight: `active`, `grapple`, `fall`, `carSeverity`, `release`, `stats`, `spawn(avatar, x, z, yaw, { still })`, `start(opponent, { bystanders, fighter })`); `weather` (weather: `rain`, `wet`, `wind`, `cloud`, `sea`, `ferries`, `gripFactor(surface)`, `force(preset, hours)`, `release()`); `lampMap` (light); `story` (story: `flag`, `setFlag`, `has`, `give`, `rel`, `tier`, `money`, `apply`, `test`, `mission`, `quiet`, `log`); `dialogue` (dialogue: `play(sceneId)`, `active()`, `skip()`); `setpieces` (setpieces: `has`, `offer`, `began`, `holds`, `running`); `cast` (cast: `get`, `place`, `hide`); `phone` (phone: `open(tab?)`, `close`, `notify`); `economy` (economy: `money`, `owed`, `pay`, `earn`, `owe`, `price`, `job`, `start`, `end`, `menu`, `ledger`); `shops` (shops: `near(x, z)`, `open(shop)`, `list()`, `sell(type, items)` to add goods to a type, `panel()`, `last`); `clothes` (clothes: `wearing`, `owned`, `wear`, `stock`, `colour`, `price`, `lastMs`); `looks` (looks: `hair`, `worn`, `owned`, `dye`, `wear`, `cover`, `cycle`); `ui` (ui: `objective`, `money`, `heat`, `say`, `choices`, `clear`, `mapExtras`). Each module's top comment says what it publishes and reads.

## Saves

The save stays version 1 of `js/game/save.js`: one flat object. The saves system writes `{ clock }` and merges in what every `save()` returns, in list order. At start (unless `?auto`, `?at`, `?foot`, `?time` or `?fresh`) it restores the clock, calls every `load(data)` in list order with the whole object, and builds the world around the restored player with `ctx.streamAt`.

- `save()` returns the top-level keys its system owns. The first systems own `clock` (saves), `cars` (vehicles), `active` and `leads` (leads). **A new system uses one key, its own name**: `save: () => ({ police: { wanted } })`. A key written twice logs a warning.
- `load(data)` must cope with a save that lacks its key (saved before the system existed): keep the new-game state.
- Changing the shape of an existing key means a new `SAVE_VERSION` and a step in `migrate()` in `js/game/save.js`.

## Debug hooks the tools read

- `window.__game`: `isl`, `buildings`, `town`, `env`, `camera`, `renderer`, `scene`, `land`, `walls`, `terrain` (shell); `cars`, `driver`, `car`, `body`, `reset` (vehicles); `leads`, `active`, `toggleCar` (leads); `dressing`, `dressingView` (dressing); `view`, `viewReady` (views). `tools/play.py` and the `.dev` probes use these.
- `window.__perf.summary()`: `view`, `frames`, `draws`, `tris`, `buffer`, `scale`, `gpuTimer`, every system's `stats()`, `programs`, then `interval`, `cpu`, `sim`, `gpu` percentiles, `worstFrame`, `cpuOver50` (`tools/soak.py`). The `RENDER ok` status line the tools wait for shows `kmh` and `laps`.

## Rules

As in `docs/conventions.md`: numbers in the registry, no allocation in `step`, `physics`, `post` or `frame` (keep scratch vectors in the closure), no lights added or removed at run time, and materials that appear later need a stand-in at start.
