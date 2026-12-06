// The HUD, redrawn every sixth frame: the played lead and who Tab switches to, the clock, the road and its limit (the
// ground when off road), speed, gear and revs in a car, km/h on a scooter and knots with the sea's speed limit in a
// boat, the prompt near a car or a ride, the key hints, and the minimap.
// The weather's glyph stands by the clock (sun or moon, cloud, rain, storm, wind). Near one of the story's places the
// street chip leads with its name (in a room, the room's); the current mission's places are marked on the minimap.
// Reads: ctx.lead(), ctx.leads, ctx.active, ctx.carNear, ctx.driverOf (systems/leads.js), ctx.cars, ctx.clock, ctx.hud, ctx.weather,
//   ctx.rideNear, ctx.seaZone (systems/rides.js, optional; lead.ride is the scooter or boat a lead rides), ctx.places
//   (systems/dressing.js), ctx.interior and ctx.interiors (systems/interiors.js), ctx.story.mission() (the pending beats' places);
//   for the key hints: ctx.fight.active(), ctx.cam.look (the mouse is captured), ctx.looks.owned(lead), and the open panels
//   (ctx.phone.isOpen(), ctx.shops.panel(), ctx.property.panel()). All optional.
import * as THREE from 'three';
import { createMinimap } from '../../ui/minimap.js';

const fmtClock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
// the key hints name only what applies now: Tab stands on the lead's chip, E on the prompt it belongs to, and a panel
// (phone, shop counter, home) carries its own line; on foot the fight's keys show while a fight is on
const K = (k, what) => `<b>${k}</b> ${what}`, LINE = (...a) => a.filter(Boolean).join(' &nbsp; ');
const KEYS = {
  scooter: LINE(K('W', 'throttle'), K('S', 'brake'), K('A D', 'lean'), K('E', 'get off')),
  boat: LINE(K('W', 'ahead'), K('S', 'astern'), K('A D', 'helm'), K('E', 'step ashore at a landing')),
  car: LINE(K('W A S D', 'drive'), K('Space', 'handbrake'), K('E', 'get out'), K('R', 'back to the road')),
  fight: LINE(K('J', 'or <b>click</b> punch'), K('K', 'heavy'), K('Q', 'block'), K('Space', 'dodge'), K('F', 'shove')),
  talk: '<b>1</b>-<b>4</b> choose &nbsp; <b>Enter</b> skip the line',
};
const footKeys = (look, worn) => LINE(K('W A S D', 'walk'), K('Shift', 'run'), look ? '' : K('click', 'look around'), K('J', 'punch'), K('T', 'talk'), worn ? K('C', 'hat and glasses') : '', K('P', 'phone'));

const STREET_REACH = 25;   // m from the street's edge: ESTIMATE, the chip's reach (not measured)
const PLACE_REACH = 16;    // m from a story place where the chip names it: ESTIMATE (not measured)
// the weather glyph by the clock (ctx.weather, systems/weather.js): line icons in the HUD's muted ink, as the mockup's labels
const CLOUD = '<path d="M7 17.5h10.2a3.8 3.8 0 0 0 .5-7.6 5.8 5.8 0 0 0-11.1 1.4A3.1 3.1 0 0 0 7 17.5z"/>';
const WX_GLYPH = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/>',
  moon: '<path d="M15.2 4.2a8 8 0 1 0 4.6 11.4 6.4 6.4 0 0 1-4.6-11.4z"/>',
  cloud: CLOUD,
  rain: '<g transform="translate(0 -3)">' + CLOUD + '</g><path d="M9 17.5l-1.3 3M13 17.5l-1.3 3M17 17.5l-1.3 3"/>',
  storm: '<g transform="translate(0 -3.5)">' + CLOUD + '</g><path d="M8.5 16.5l-2.4 4.5M12.5 16.5l-2.4 4.5M16.5 16.5l-2.4 4.5"/>',
  wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h7"/>',
};
const wxKindOf = (w, night) => (w.rain > 0.05 ? (w.wind.speed >= 13.9 ? 'storm' : 'rain') : w.overcast > 0.5 ? 'cloud' : w.wind.speed >= 13.9 ? 'wind' : night > 0.5 ? 'moon' : 'sun');   // 13.9 m/s: force 7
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
  const wxEl = document.createElement('span'); let wxKind = '';
  wxEl.style.cssText = 'display:inline-block;width:17px;height:17px;margin-right:7px;vertical-align:-1px;color:var(--mute)';
  if (hud.clock && hud.clock.parentElement) hud.clock.parentElement.insertBefore(wxEl, hud.clock);
  let hudMode = null, hudHint = 0, wornTick = 0, wornLead = -1, wornHas = false;
  // does the played lead own a hat or glasses (C cycles them)? Asked once in ten HUD draws: the answer is a copied list
  const ownsWorn = () => { if (wornLead !== ctx.active || wornTick++ % 10 === 0) { wornLead = ctx.active; wornHas = !!(ctx.looks && ctx.looks.owned && ctx.looks.owned(ctx.active).length); } return wornHas; };
  // the current mission's places as minimap markers (the beats the played lead can do; the mission waypoint they replace)
  const placeMarks = [], marks = [], LEAD_ID = ['lena', 'nico'];
  function missionMarks() {
    placeMarks.length = 0; const S = ctx.story, M = S && S.mission ? S.mission() : null, P = ctx.places; if (!M || !P) return placeMarks;
    const me = LEAD_ID[ctx.active]; let any = false;
    for (const b of M.beats) if (b.at && (!b.lead || b.lead === me)) any = true;
    for (const b of M.beats) { if (!b.at || (any && b.lead && b.lead !== me)) continue; const p = P.get(b.at); if (p && !placeMarks.some((q) => q.id === p.id)) placeMarks.push({ x: p.x, z: p.z, kind: 'place', id: p.id, mine: !b.lead || b.lead === me }); }
    return placeMarks;
  }
  return {
    hud() {
      const L = ctx.lead(), C = L.car, R = L.ride, panel = (ctx.phone && ctx.phone.isOpen()) || (ctx.shops && ctx.shops.panel && ctx.shops.panel()) || (ctx.property && ctx.property.panel && ctx.property.panel()) || (ctx.settings && ctx.settings.isOpen()),
        mode = panel ? 'phone' : ctx.dialogue && ctx.dialogue.busy() ? 'talk' : C ? 'car' : R ? R.kind : ctx.fight && ctx.fight.active && ctx.fight.active() ? 'fight' : 'foot', other = leads[1 - ctx.active].name,
        look = !!(ctx.cam && ctx.cam.look), worn = mode === 'foot' && ownsWorn(),
        hint = mode === 'foot' ? (look ? 2 : 0) + (worn ? 1 : 0) : 0;
      if (mode !== hudMode || hint !== hudHint) { hudMode = mode; hudHint = hint; hud.keys.hidden = mode === 'phone'; if (mode !== 'phone') hud.keys.innerHTML = mode === 'foot' ? footKeys(look, worn) : KEYS[mode];
        hud.speedBox.hidden = mode === 'foot' || mode === 'fight' || mode === 'talk' || mode === 'phone'; const unit = hud.speed.nextElementSibling; if (unit) unit.textContent = mode === 'boat' ? 'kn' : 'km/h'; if (hud.gear.parentElement) hud.gear.parentElement.hidden = mode === 'scooter'; }
      hud.lead.innerHTML = `<span class="av">${L.name[0]}</span><div><b>${L.name}</b><small>Tab: switch to ${other}</small></div>`;
      hud.clock.textContent = fmtClock(ctx.clock);
      if (ctx.weather) { const k = wxKindOf(ctx.weather, ctx.env ? ctx.env.night : 0); if (k !== wxKind) { wxKind = k; wxEl.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${WX_GLYPH[k]}</svg>`; } }
      const pp = C ? C.cur.p : L.cur, r = isl.road(pp.x, pp.z), on = r && r.excess < STREET_REACH && !(R && R.kind === 'boat');   // the nearest street within reach, also from the promenade or a path along it
      hud.road.textContent = on ? `${r.road.name}${placeAt(pp.x, pp.z) && !r.road.name.includes(placeAt(pp.x, pp.z)) ? ' · ' + placeAt(pp.x, pp.z) : ''}${C ? ` · limit ${r.road.limit}` : ''}` : C ? `Off road · ${isl.groundSurface(pp.x, pp.z)}` : placeAt(pp.x, pp.z);
      if (R && R.kind === 'boat' && ctx.seaZone) { const z = ctx.seaZone(pp.x, pp.z); hud.road.textContent = `${z.zone === 'bathing' ? 'Bathing strip' : z.zone === 'coast' ? 'Within 300 m of the coast' : z.zone === 'park' ? 'Marine park' : 'Shallows'}${z.kn ? ` · limit ${z.kn} kn` : ''}`; }
      // a story place near (or the room the lead is in) leads the chip
      const room = ctx.interior ? ctx.interior() : null, place = !room && !C && !R && ctx.places ? ctx.places.nearest(pp.x, pp.z, PLACE_REACH) : null;
      if (room && ctx.interiors) { const r = ctx.interiors.rooms.find((q) => q.id === room); hud.road.textContent = r ? r.label : room; }
      else if (place) hud.road.textContent = place.label + (hud.road.textContent ? ' · ' + hud.road.textContent.split(' · ')[0] : '');
      hud.road.hidden = !hud.road.textContent;
      if (R) { const boat = R.kind === 'boat', v = boat ? R.sim.knots : R.sim.v * 3.6; hud.speed.textContent = Math.round(Math.abs(v)); if (boat) hud.gear.textContent = R.sim.thr < -0.05 ? 'R' : R.sim.thr > 0.05 ? 'F' : 'N'; hud.rpm.style.width = Math.min(100, Math.abs(boat ? R.sim.thr : R.sim.input.throttle) * 100) + '%'; }
      if (C) { hud.speed.textContent = Math.round(Math.abs(C.sim.kmh())); hud.gear.textContent = C.sim.gear < 0 ? 'R' : C.sim.gear; hud.rpm.style.width = Math.min(100, C.sim.rpm / C.spec.engine.redline * 100) + '%'; }
      const talk = mode === 'talk' || mode === 'phone', near = C || R || talk ? null : ctx.carNear(L), who = near && ctx.driverOf(near), rn = !near && !C && !R && !talk && ctx.rideNear ? ctx.rideNear(L) : null;
      const prompt = near ? (who ? `${who.name} is in the car` : `<span class="key">E</span> Get in the ${near.spec.name === 'small4x4' ? '4x4' : 'car'}`) : rn ? `<span class="key">E</span> ${rn.traffic ? 'Take the scooter' : rn.ride.kind === 'boat' ? `Board the ${rn.ride.name || 'boat'}` : rn.ride.sim.fallen ? 'Pick up the scooter' : 'Ride the scooter'}` : '';
      hud.prompt.innerHTML = prompt; hud.prompt.hidden = !prompt;
      if (minimap) { const d = new THREE.Vector3(); camera.getWorldDirection(d); const pp2 = C ? C.cur.p : L.cur;
        const pm = missionMarks(); marks.length = 0;
        for (const W of leads) if (W !== L && !W.car) marks.push({ x: W.cur.x, z: W.cur.z, kind: 'lead' });
        for (const c of cars) if (c !== C && !c.police) marks.push({ x: c.cur.p.x, z: c.cur.p.z, kind: 'car' });
        if (ctx.ui) for (const m of ctx.ui.mapExtras().markers) if (!(m.waypoint === 'mission' && pm.length)) marks.push(m);
        for (const m of pm) marks.push(m);
        minimap.draw(pp2.x, pp2.z, Math.atan2(d.x, -d.z), marks, ctx.ui ? ctx.ui.mapExtras().search : null); }
    },
  };
}
