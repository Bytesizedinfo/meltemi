// The game's systems, in order. Each is created, stepped and drawn in this order (README.md here has the contract).
// Add a system with one line: [name, () => import('./<name>.js')]. Keep saves last: it loads the saved game into
// the systems above it.
export const SYSTEMS = [
  ['vehicles', () => import('./vehicles.js')],   // the cars: handling on the fixed step, views, R reset, ?auto driver
  ['traffic', () => import('./traffic.js')],     // moving and parked traffic around the player, batched fleet, colliders; ?notraffic
  ['leads', () => import('./leads.js')],         // Lena and Nico: walking, E in and out of cars, Tab to switch
  ['dressing', () => import('./dressing.js')],   // harbour works, boats, steps, laundry, pots, plants, cafe furniture; ?nodress
  ['crowd', () => import('./crowd.js')],        // the islanders in the streets: schedules, walking, crossing, reactions; ?nocrowd
  ['camera', () => import('./camera.js')],       // chase and on-foot views, mouse look
  ['views', () => import('./views.js')],         // ?view=harbour|coast|lane|night: the mockup's four framings (look parity)
  ['audio', () => import('./audio.js')],         // engine, tyres and wind; M mutes
  ['world', () => import('./world.js')],         // colliders streamed around the player, scenery around the camera
  ['light', () => import('./light.js')],         // lamp map (street lamps, quay lanterns, open shopfronts light everything), sea glints; ?nolampmap
  ['hud', () => import('./hud.js')],             // HUD and minimap
  ['saves', () => import('./saves.js')],         // load at start, save every 20 s and on hide (keep last)
];
