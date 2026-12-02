// The HUD, redrawn every sixth frame: the played lead and who Tab switches to, the clock, the road and its limit (the
// ground when off road), speed, gear and revs in a car, km/h on a scooter and knots with the sea's speed limit in a
// boat, the prompt near a car or a ride, the key hints, and the minimap.
// Reads: ctx.lead(), ctx.leads, ctx.active, ctx.carNear, ctx.driverOf (systems/leads.js), ctx.cars, ctx.clock, ctx.hud,
//   ctx.rideNear, ctx.seaZone (systems/rides.js, optional; lead.ride is the scooter or boat a lead rides).
import * as THREE from 'three';
import { createMinimap } from '../../ui/minimap.js';

const fmtClock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const KEYS = { scooter: '<b>W</b> throttle &nbsp; <b>S</b> brake &nbsp; <b>A D</b> lean &nbsp; <b>E</b> get off &nbsp; <b>Tab</b> switch', boat: '<b>W</b> ahead &nbsp; <b>S</b> astern &nbsp; <b>A D</b> helm &nbsp; <b>E</b> step ashore at a landing &nbsp; <b>Tab</b> switch', car: '<b>W A S D</b> drive &nbsp; <b>Space</b> handbrake &nbsp; <b>E</b> get out &nbsp; <b>Tab</b> switch &nbsp; <b>R</b> back to the road', foot: '<b>W A S D</b> walk &nbsp; <b>Shift</b> run &nbsp; <b>E</b> get in &nbsp; <b>Tab</b> switch &nbsp; <b>click</b> look around, then punch &nbsp; <b>J</b> punch &nbsp; <b>K</b> heavy &nbsp; <b>Q</b> block &nbsp; <b>Space</b> dodge &nbsp; <b>F</b> shove' };

const STREET_REACH = 25;   // m from the street's edge: ESTIMATE, the chip's reach (not measured)
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function create(ctx) {
  const { hud, isl, buildings, camera, cars, leads } = ctx;
  // the town zone the point is in (the most central one), else the nearest bay by bearing from the island's centre
  const placeAt = (x, z) => {
    let best = null, bd = 1; for (const Z of isl.spec.zones || []) { const d = Math.hypot(x - Z.x, z - Z.z) / Z.r; if (d < bd) { bd = d; best = Z.name; } }
    if (best) return best.replace(/ \(.*\)$/, '');
    const th = Math.atan2(z, x); let bn = '', ba = 9; for (const b of isl.spec.coast.bays) { const d = Math.abs(wrapA(th - b.theta)); if (d < ba) { ba = d; bn = b.name; } }
    return bn;
  };
  const minimap = hud.map ? createMinimap(hud.map, isl, buildings) : null;
  let hudMode = null;
  return {
    hud() {
      const L = ctx.lead(), C = L.car, R = L.ride, mode = C ? 'car' : R ? R.kind : 'foot', other = leads[1 - ctx.active].name;
      if (mode !== hudMode) { hudMode = mode; hud.keys.innerHTML = KEYS[mode]; hud.speedBox.hidden = mode === 'foot'; const unit = hud.speed.nextElementSibling; if (unit) unit.textContent = mode === 'boat' ? 'kn' : 'km/h'; if (hud.gear.parentElement) hud.gear.parentElement.hidden = mode === 'scooter'; }
      hud.lead.innerHTML = `<span class="av">${L.name[0]}</span><div><b>${L.name}</b><small>Tab: switch to ${other}</small></div>`;
      hud.clock.textContent = fmtClock(ctx.clock);
      const pp = C ? C.cur.p : L.cur, r = isl.road(pp.x, pp.z), on = r && r.excess < STREET_REACH && !(R && R.kind === 'boat');   // the nearest street within reach, also from the promenade or a path along it
      hud.road.textContent = on ? `${r.road.name}${placeAt(pp.x, pp.z) && !r.road.name.includes(placeAt(pp.x, pp.z)) ? ' · ' + placeAt(pp.x, pp.z) : ''}${C ? ` · limit ${r.road.limit}` : ''}` : C ? `Off road · ${isl.groundSurface(pp.x, pp.z)}` : placeAt(pp.x, pp.z);
      if (R && R.kind === 'boat' && ctx.seaZone) { const z = ctx.seaZone(pp.x, pp.z); hud.road.textContent = `${z.zone === 'bathing' ? 'Bathing strip' : z.zone === 'coast' ? 'Within 300 m of the coast' : z.zone === 'park' ? 'Marine park' : 'Shallows'}${z.kn ? ` · limit ${z.kn} kn` : ''}`; }
      hud.road.hidden = !hud.road.textContent;
      if (R) { const boat = R.kind === 'boat', v = boat ? R.sim.knots : R.sim.v * 3.6; hud.speed.textContent = Math.round(Math.abs(v)); if (boat) hud.gear.textContent = R.sim.thr < -0.05 ? 'R' : R.sim.thr > 0.05 ? 'F' : 'N'; hud.rpm.style.width = Math.min(100, Math.abs(boat ? R.sim.thr : R.sim.input.throttle) * 100) + '%'; }
      if (C) { hud.speed.textContent = Math.round(Math.abs(C.sim.kmh())); hud.gear.textContent = C.sim.gear < 0 ? 'R' : C.sim.gear; hud.rpm.style.width = Math.min(100, C.sim.rpm / C.spec.engine.redline * 100) + '%'; }
      const near = C || R ? null : ctx.carNear(L), who = near && ctx.driverOf(near), rn = !near && !C && !R && ctx.rideNear ? ctx.rideNear(L) : null;
      const prompt = near ? (who ? `${who.name} is in the car` : `<span class="key">E</span> Get in the ${near.spec.name === 'small4x4' ? '4x4' : 'car'}`) : rn ? `<span class="key">E</span> ${rn.traffic ? 'Take the scooter' : rn.ride.kind === 'boat' ? `Board the ${rn.ride.name || 'boat'}` : rn.ride.sim.fallen ? 'Pick up the scooter' : 'Ride the scooter'}` : '';
      hud.prompt.innerHTML = prompt; hud.prompt.hidden = !prompt;
      if (minimap) { const d = new THREE.Vector3(); camera.getWorldDirection(d); const pp2 = C ? C.cur.p : L.cur;
        minimap.draw(pp2.x, pp2.z, Math.atan2(d.x, -d.z), [...leads.filter((W) => W !== L && !W.car).map((W) => ({ x: W.cur.x, z: W.cur.z, kind: 'lead' })), ...cars.filter((c) => c !== C && !c.police).map((c) => ({ x: c.cur.p.x, z: c.cur.p.z, kind: 'car' })), ...(ctx.ui ? ctx.ui.mapExtras().markers : [])], ctx.ui ? ctx.ui.mapExtras().search : null); }
    },
  };
}
