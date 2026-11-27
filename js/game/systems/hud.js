// The HUD, redrawn every sixth frame: the played lead and who Tab switches to, the clock, the road and its limit (the
// ground when off road), speed, gear and revs in a car, the prompt near a car, the key hints, and the minimap.
// Reads: ctx.lead(), ctx.leads, ctx.active, ctx.carNear, ctx.driverOf (systems/leads.js), ctx.cars, ctx.clock, ctx.hud.
import * as THREE from 'three';
import { createMinimap } from '../../ui/minimap.js';

const fmtClock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const KEYS = { car: '<b>W A S D</b> drive &nbsp; <b>Space</b> handbrake &nbsp; <b>E</b> get out &nbsp; <b>Tab</b> switch &nbsp; <b>R</b> back to the road', foot: '<b>W A S D</b> walk &nbsp; <b>Shift</b> run &nbsp; <b>E</b> get in &nbsp; <b>Tab</b> switch &nbsp; <b>click</b> look around' };

export function create(ctx) {
  const { hud, isl, buildings, camera, cars, leads } = ctx;
  const minimap = hud.map ? createMinimap(hud.map, isl, buildings) : null;
  let hudMode = null;
  return {
    hud() {
      const L = ctx.lead(), C = L.car, mode = C ? 'car' : 'foot', other = leads[1 - ctx.active].name;
      if (mode !== hudMode) { hudMode = mode; hud.keys.innerHTML = KEYS[mode]; hud.speedBox.hidden = mode !== 'car'; }
      hud.lead.innerHTML = `<span class="av">${L.name[0]}</span><div><b>${L.name}</b><small>Tab: switch to ${other}</small></div>`;
      hud.clock.textContent = fmtClock(ctx.clock);
      const pp = C ? C.cur.p : L.cur, r = isl.road(pp.x, pp.z), on = r && r.excess < 0.5;
      hud.road.textContent = on ? `${r.road.name}${C ? ` · limit ${r.road.limit}` : ''}` : C ? `Off road · ${isl.groundSurface(pp.x, pp.z)}` : '';
      hud.road.hidden = !hud.road.textContent;
      if (C) { hud.speed.textContent = Math.round(Math.abs(C.sim.kmh())); hud.gear.textContent = C.sim.gear < 0 ? 'R' : C.sim.gear; hud.rpm.style.width = Math.min(100, C.sim.rpm / C.spec.engine.redline * 100) + '%'; }
      const near = C ? null : ctx.carNear(L), who = near && ctx.driverOf(near);
      const prompt = near ? (who ? `${who.name} is in the car` : `<span class="key">E</span> Get in the ${near.spec.name === 'small4x4' ? '4x4' : 'car'}`) : '';
      hud.prompt.innerHTML = prompt; hud.prompt.hidden = !prompt;
      if (minimap) { const d = new THREE.Vector3(); camera.getWorldDirection(d); const pp2 = C ? C.cur.p : L.cur;
        minimap.draw(pp2.x, pp2.z, Math.atan2(d.x, -d.z), [...leads.filter((W) => W !== L && !W.car).map((W) => ({ x: W.cur.x, z: W.cur.z, kind: 'lead' })), ...cars.filter((c) => c !== C).map((c) => ({ x: c.cur.p.x, z: c.cur.p.z, kind: 'car' }))]); }
    },
  };
}
