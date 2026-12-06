// The police as one deterministic model: crimes, witnesses and reports (knowledge.js), the units on duty and their
// moves (force.js), chase, call-off and search (pursuit.js), arrest and custody (justice.js). Pure module: the world
// comes in through an adapter, so the same code runs in the game (js/game/systems/police.js, which also drives the
// units near the player as real cars and walkers) and in the Node scenarios (js/test/tests_police.js).
//   const P = createPolice({ seed, adapter, station: [x, z], anchors: [[x, z], ...], ferry: { x, z, w, l } | null,
//                            timeScale (game seconds per real second), footRoute: [[x, z], ...] (the foot patrol's beat) })
//   adapter: player(out) -> out { x, z, who, sex, outfit, vkind, vcolour, plate, inCar, speed, hidden }
//            los(ax, az, bx, bz) -> bool       lux(x, z) -> lux at the ground
//            observers(x, z, r, cb)            cb(key, ox, oz, fx, fz) for each person or driver who might have seen
//            personAt(key, out) -> bool        where a person is now (gossip); peopleNear(x, z, r) -> count
//            roadAt(x, z) -> { limit (km/h), width } | null      zoneName(x, z) -> 'the harbour' (banners)
//            grapple(unit, done)               an officer has the suspect: done(outcome 'cuffed' | 'escaped', resisted)
//            custody(result, charges)          the arrest's time skip and release (the game moves the clock and the lead)
//   P.crime({ kind, x, z, severity, injury, vehicle, victim, owner, report })   kind: 'assault' | 'theft_vehicle' | 'theft_police_car' |
//            'hit_person' | 'dangerous_driving' | 'bag_snatch' | 'resisting'; vehicle: { kind, colour, plate } taken
//   P.step(dt, clockMin)     sim seconds since the last step, the game clock (minutes since midnight)
//   P.status()               { known 0..5, searching, area: { x, z, r } | null, banner, port, pursuit, units: [{ x, z,
//                            kind: 'car' | 'foot' }] } (the units the player could know about: near, or lights on)
//   P.units                  [{ name, corps, kind, label, onDuty, mode, x, z, hx, hz, carX, carZ, mounted, goalX,
//                            goalZ, lights, phys (the game moves it), speed, ... }]
//   P.knowledge, P.record, P.events (for tests), P.save(), P.load(d), P.grappleResult(outcome, resisted)
//   P.setOutfit(who, colour)  clothes (P6): the next look the police compare
import { makeRng } from '../rng.js';
import { pv } from '../params.js';
import { createKnowledge, describe, matchScore, reportRate, NOISY, idQuality } from './knowledge.js';
import { roster, onRoster, UNIT_DEFS, speeds } from './force.js';
import { pursuitRisk, searchRadius, pickPursuers } from './pursuit.js';
import { chargesFor, custody, createRecord } from './justice.js';

const MAX_CRIMES = 24, MAX_CARRIERS = 48;
const lognormal = (rng, median, sigma) => median * Math.exp(sigma * rng.normal());

export function createPolice({ seed = 1, adapter, station = null, anchors = [], ferry = null, timeScale = 30, footRoute = null }) {
  const A = adapter, rng = makeRng(seed), record = createRecord();
  // what they know, one record per lead (a crime is put on the record of the lead who did it); K is the played lead's
  const KS = {}, kOf = (who) => KS[who || '?'] || (KS[who || '?'] = createKnowledge());
  let K = kOf('Lena'), played = null;
  const ST = station || pv('station_xz');
  const anch = anchors.length ? anchors : [ST];
  let now = 0, clock = 0, lastClock = null, day = 0, idSeq = 1;
  const crimes = [], carriers = [], events = [];
  const abs = () => clock + day * 1440;   // game minutes since the first midnight
  const log = (type, data) => { events.push({ t: +now.toFixed(2), clock: Math.round(clock), type, ...data }); if (events.length > 200) events.shift(); };

  // ---- units ----
  const units = UNIT_DEFS.map((d, i) => ({ i, def: d, name: d.name, corps: d.corps, kind: d.kind, label: d.label, onDuty: false, mode: 'off', x: ST[0] + i * 3, z: ST[1], hx: 1, hz: 0, carX: ST[0] + i * 3, carZ: ST[1], mounted: d.kind === 'car' || d.kind === 'air', goalX: ST[0], goalZ: ST[1], lights: false, phys: false, speed: 0, t: 0, sightT: i * 0.07, sawT: -1e9, eyes: false, crime: -1, anchor: i % anch.length, due: -1, until: -1, busyT: 0, arrived: false }));
  const U = (n) => units.find((u) => u.name === n);
  const available = (u) => u.onDuty && (u.mode === 'patrol' || u.mode === 'station' || u.mode === 'search' || u.mode === 'return') && u.kind !== 'air';
  for (const u of units) u.available = false;

  // ---- the suspect, the chase, the search, the port, the arrest ----
  const look = { x: 0, z: 0, who: null, sex: null, outfit: null, vkind: null, vcolour: null, plate: null, inCar: false, speed: 0, hidden: false };
  const last = { x: 0, z: 0, t: -1e9, onFoot: true, set: false };
  const chase = { on: false, fled: false, fleeT: 0, bestD: Infinity, units: [], riskT: 0, callOffUntil: -1e9, inCar: false, lights: false, startT: 0, riskNow: 0 };
  const search = { on: false, x: 0, z: 0, t0: 0, onFoot: true, fromSight: false };
  const port = { on: false, until: 0, unit: null, checked: -1e9 };
  const arrest = { phase: 'none', unit: null, t: 0, resisted: false };
  const heli = { due: -1, until: -1 };
  const outfits = { Lena: 'brown', Nico: 'blue' };   // what they wear now: Lena's leather jacket, Nico's shirt (P6 changes them)
  let eyesOn = false, lastSeenAny = -1e9, mention = '', calledOff = -1e9, lastArrest = null;
  const tmpPos = { x: 0, z: 0 }, pick = [];

  function readLook() { A.player(look); if (look.who && !look.outfit) look.outfit = outfits[look.who] || null; if (look.who !== played) switchTo(look.who); return look; }
  // the player now plays another lead (the game allows it only while blocksSwitch() is false): each keeps their own record;
  // a chase or search of the one left behind is dropped (the model follows the played lead only)
  function switchTo(who) {
    if (played !== null && (chase.on || search.on || eyesOn) && arrest.phase !== 'grapple') {
      chase.on = false; chase.units.length = 0; chase.lights = false; eyesOn = false; search.on = false;
      for (const u of units) if (u.mode === 'pursue' || u.mode === 'arrest' || u.mode === 'search') { remount(u); setMode(u, 'patrol', u.x, u.z); u.lights = false; }
      log('switch_dropped', { from: played, to: who });
    }
    played = who; K = kOf(who); seenOutfit = null;
  }

  // ---- crimes and witnesses ----
  function crime(c) {
    const p = readLook(), x = c.x ?? p.x, z = c.z ?? p.z, sev = Math.max(0, Math.min(1, c.severity ?? 0.5)), kind = c.kind;
    const truth = { who: p.who, sex: p.sex, outfit: p.outfit, cover: p.cover || 0, vkind: c.vehicle ? c.vehicle.kind : p.vkind, vcolour: c.vehicle ? c.vehicle.colour : p.vcolour, plate: c.vehicle ? c.vehicle.plate : p.plate };
    const injury = c.injury !== undefined ? !!c.injury : sev >= 0.5, victimKey = c.victim && typeof c.victim === 'object' ? (c.victim.uid ?? c.victim.crowd ?? null) : c.victim ?? null;
    const cr = { who: p.who, id: idSeq++, kind, x, z, t: now, clock, sev, injury, vehicle: c.vehicle ? c.vehicle.plate || c.vehicle.kind : null, reported: false, received: false, reportAt: -1, done: false, descs: [], seen: false, known: false, witnesses: 0 };
    const lux = A.lux(x, z);
    // the police see it themselves?
    for (const u of units) {
      if (!u.onDuty || u.mode === 'off' || u.kind === 'air') continue;
      const d = Math.hypot(u.x - x, u.z - z); if (d > pv('sight_range') || !A.los(u.x, u.z, x, z)) continue;
      cr.seen = true; cr.known = true; K.merge(describe(rng, truth, { d, lux, role: 'officer' }), 1); sawNow(u, p);
    }
    // seen in the act: they know whom they are after and keep them in sight
    if (cr.seen) { chase.bestD = Infinity; startChase(p); }
    // witnesses: people and drivers with a line of sight (a quiet crime only by those facing it)
    const cosHalf = Math.cos((pv('witness_fov') / 2) * Math.PI / 180), noisy = !!NOISY[kind];
    A.observers(x, z, pv('witness_r'), (key, ox, oz, fx, fz) => {
      if ((victimKey !== null && key === victimKey) || cr.witnesses >= 24) return;
      const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz);
      if (!noisy && (fx || fz) && d > 2 && (dx * fx + dz * fz) / d < cosHalf) return;
      if (!A.los(ox, oz, x, z)) return;
      cr.witnesses++;
      const desc = describe(rng, truth, { d, lux, role: 'witness' });
      if (rng.next() < pv('witness_talks')) { desc.w = 0.8; cr.descs.push(desc); }
      else if (rng.next() < pv('gossip_share')) carry(key, desc, 0, cr.id);
    });
    // the victim and the owner: close, or the owner knows the car
    if (kind === 'assault' || kind === 'hit_person' || kind === 'bag_snatch') { const v = describe(rng, truth, { d: kind === 'hit_person' ? 6 : 1.5, lux, role: 'victim' }); v.w = 1; cr.descs.unshift(v); }
    if (kind === 'theft_vehicle' || kind === 'theft_police_car') { const o = describe(rng, truth, { d: 0, lux, role: 'owner' }); o.w = 1; cr.descs.unshift(o); if (c.owner) { const v = describe(rng, truth, { d: 3, lux, role: 'victim' }); v.w = 1; cr.descs.push(v); } }
    // do the police hear of it at all (ISTAT), and when
    const police = kind === 'resisting' || kind === 'theft_police_car' || cr.seen;
    if (police) cr.known = true;
    cr.reported = police || c.report === true || rng.next() < reportRate(kind, injury ? 1 : 0);   // report: true (missions, review shots) makes sure someone calls
    if (cr.reported) {
      let delay;
      if (police) delay = 0;
      else if (kind === 'theft_vehicle' && !c.owner) delay = lognormal(rng, pv('discover_min'), 0.9) * 60 / timeScale + pv('call_answer') + pv('call_process') + pv('call_relay');
      else delay = lognormal(rng, pv('call_delay'), pv('call_spread')) + pv('call_answer') + pv('call_process') + pv('call_relay');
      cr.reportAt = now + delay;
    } else for (const d of cr.descs) if (rng.next() < pv('gossip_share')) carry(-1, d, 0, cr.id);   // nobody calls: the talk stays in the street
    crimes.push(cr); if (crimes.length > MAX_CRIMES) crimes.shift();
    log('crime', { kind, id: cr.id, reported: cr.reported, seen: cr.seen, witnesses: cr.witnesses, reportIn: cr.reported ? +(cr.reportAt - now).toFixed(1) : null });
    if (cr.reported && cr.reportAt <= now) receive(cr);   // the police saw it, or were its victims: known at once
    return cr;
  }
  function carry(key, desc, hops, crimeId) {
    if (key === -1) return;   // a victim's or witness's account with no carrier to follow (the street forgets it)
    let slot = carriers.find((g) => !g.on); if (!slot) { if (carriers.length < MAX_CARRIERS) { slot = { on: false }; carriers.push(slot); } else return; }
    slot.on = true; slot.key = key; slot.desc = desc; slot.hops = hops; slot.crime = crimeId; slot.t = now; slot.told = false;
  }

  // a report reaches the control room: what it says goes into the profile, a unit is sent, the port may be closed
  function receive(cr) {
    cr.known = true; cr.received = true;
    const Kc = kOf(cr.who);
    for (const d of cr.descs) Kc.merge(d, d.w ?? 0.8);
    if (!cr.descs.length) Kc.merge({ who: null, sex: null, outfit: null, vkind: null, vcolour: null, plate: null, q: 0 }, 0.5);
    Kc.refresh(1);
    if (cr.who !== played) { log('report', { id: cr.id, kind: cr.kind, descs: cr.descs.length, who: cr.who }); return; }   // about the lead not in play: on their record only
    if (!eyesOn) startSearch(cr.x, cr.z, !cr.vehicle);
    dispatch(cr.x, cr.z, cr.id);
    if (cr.sev >= pv('port_sev') || cr.kind === 'theft_vehicle' || cr.kind === 'theft_police_car') orderPort();
    if (cr.sev >= 0.9 && heli.due < 0 && rng.next() < pv('heli_launch')) { heli.due = abs() + pv('heli_eta'); log('heli', { eta: pv('heli_eta') }); }
    log('report', { id: cr.id, kind: cr.kind, descs: cr.descs.length });
  }
  function dispatch(x, z, crimeId) {
    let best = null, bd = Infinity;
    for (const u of units) { if (!available(u) || u === port.unit) continue; const d = Math.hypot(u.x - x, u.z - z) * (u.kind === 'foot' ? 4 : 1); if (d < bd) { bd = d; best = u; } }
    if (!best) { log('nobody', { crimeId }); return null; }
    setMode(best, 'respond', x, z); best.crime = crimeId; best.lights = true;
    log('dispatch', { unit: best.name, d: Math.round(bd) });
    return best;
  }
  function orderPort() {
    if (!ferry) return;
    port.until = abs() + pv('port_hours') * 60;
    if (port.on && port.unit) return;
    port.on = true;
    // a free unit, else mainland Carabinieri by sea
    let best = null; for (const u of units) if (available(u) && u.mode !== 'respond' && (!best || u.kind === 'foot')) best = u;
    if (best) { port.unit = best; setMode(best, 'checkpoint', ferry.x, ferry.z); best.lights = false; }
    else { const rf = U('rf1'); if (rf.mode === 'off') { rf.due = abs() + pv('reinforce_sea'); log('reinforcement', { eta: pv('reinforce_sea') }); } }
    log('port', { unit: best ? best.name : 'by sea' });
  }
  function startSearch(x, z, onFoot, fromSight = false) { search.on = true; search.x = x; search.z = z; search.t0 = now; search.onFoot = onFoot; search.fromSight = fromSight; for (const u of units) if (u.onDuty && (u.mode === 'patrol' || u.mode === 'station') && u !== port.unit && u.kind === 'car' && Math.hypot(u.x - x, u.z - z) < 900) setMode(u, 'search', x, z); }

  function setMode(u, mode, gx = u.goalX, gz = u.goalZ) { u.mode = mode; u.goalX = gx; u.goalZ = gz; u.t = 0; u.arrived = false; if (mode === 'patrol' || mode === 'return' || mode === 'station' || mode === 'off') u.lights = false; }

  // ---- seeing the suspect ----
  let seenOutfit = null;
  function sawNow(u, p) {
    u.sawT = now; lastSeenAny = now; last.x = p.x; last.z = p.z; last.t = now; last.onFoot = !p.inCar; last.set = true; u.eyes = true;
    // a change of clothes in sight of the police is noticed only rarely (the old clothes stay in the description)
    if (p.outfit !== seenOutfit) { if (seenOutfit !== null && eyesOn && rng.next() < pv('disguise_noticed')) { K.merge({ who: null, sex: null, outfit: p.outfit, vkind: null, vcolour: null, plate: null, q: 1 }, 1); log('noticed_change', {}); } seenOutfit = p.outfit; }
  }
  function sight(u, p) {
    const ox = u.x, oz = u.z, d = Math.hypot(p.x - ox, p.z - oz);
    u.eyes = false;
    if (p.hidden) return false;
    const air = u.kind === 'air', range = air ? 220 : p.inCar ? pv('car_seen_r') : pv('sight_range');
    if (d > range) return false;
    if (!air && u.speed > 1 && d > 3) { const c = ((p.x - ox) * u.hx + (p.z - oz) * u.hz) / d; if (c < Math.cos((pv('sight_fov') / 2) * Math.PI / 180)) return false; }
    if (!air && !A.los(ox, oz, p.x, p.z)) return false;
    const lux = A.lux(p.x, p.z);
    // already tracking: keep the suspect in sight while they can be told apart at all
    if (eyesOn && now - lastSeenAny < pv('lose_t') && Math.hypot(p.x - last.x, p.z - last.z) < 60 + 40 * (now - last.t)) {
      if (idQuality(d, lux) <= 0 && !p.inCar) return false;
      sawNow(u, p);
      if (d < chase.bestD * 0.7) { chase.bestD = d; K.merge(describe(rng, p, { d, lux, role: 'officer' }), 1); }   // a closer look: a better description
      return true;
    }
    if (!K.has()) return false;
    const s = matchScore(K.profile, p, d, lux, record.identified);
    if (s >= pv('match_threshold')) { sawNow(u, p); log('spotted', { unit: u.name, d: Math.round(d), score: +s.toFixed(2) }); return true; }
    return false;
  }
  function startChase(p) {
    eyesOn = true; search.on = false;
    if (now < chase.callOffUntil) return;   // called off a moment ago: they watch and search, no chase
    if (!chase.on) { chase.on = true; chase.bestD = Infinity; chase.startT = now; chase.riskT = 0; chase.inCar = p.inCar; log('chase', { inCar: p.inCar }); }
    if (p.inCar) chase.lights = true;
    // the units that see the suspect first, then the nearest free ones, up to pursuit_units
    pick.length = 0;
    for (const u of chase.units) if (u.mode === 'pursue' || u.mode === 'arrest') pick.push(u);
    const n = Math.round(pv('pursuit_units'));
    for (const u of units) if (pick.length < n && u.eyes && available(u) && u !== port.unit && !pick.includes(u)) pick.push(u);
    while (pick.length < n) {
      let best = null, bd = Infinity; for (const u of units) { if (!available(u) || pick.includes(u) || u === port.unit) continue; const d = Math.hypot(u.x - p.x, u.z - p.z); if (d < bd && d < 1500) { bd = d; best = u; } }
      if (!best) break; pick.push(best);
    }
    chase.units.length = 0;
    for (const u of pick) { chase.units.push(u); if (u.mode !== 'pursue' && u.mode !== 'arrest') { setMode(u, 'pursue', p.x, p.z); u.lights = true; } }
  }
  function endChase(why) {
    if (!chase.on) return;
    chase.on = false; eyesOn = false; log('chase_end', { why });
    for (const u of chase.units) if (u.mode === 'pursue' || (u.mode === 'arrest' && arrest.phase !== 'grapple')) { remount(u); setMode(u, 'search', last.x, last.z); u.lights = false; }
    chase.units.length = 0;
    if (arrest.phase === 'closing') arrest.phase = 'none';
    startSearch(last.x, last.z, last.onFoot, true);
  }
  const remount = (u) => { if (u.kind === 'car' && !u.mounted) u.mounted = true; };   // abstract: the crew walks back (the game walks them)

  // ---- arrest ----
  function tryArrest(u, p) {
    if (arrest.phase === 'grapple' || p.inCar) return;
    const d = Math.hypot(p.x - u.x, p.z - u.z);
    if (d <= pv('arrest_reach') && p.speed < pv('officer_run') + 0.2) {
      arrest.phase = 'grapple'; arrest.unit = u; arrest.t = now; arrest.resisted = false;
      log('tackle', { unit: u.name });
      A.grapple(u, (outcome, resisted) => grappleResult(outcome, resisted));
    }
  }
  function grappleResult(outcome, resisted) {
    if (arrest.phase !== 'grapple') return;
    const u = arrest.unit; arrest.phase = 'none'; arrest.unit = null;
    if (resisted) crime({ kind: 'resisting', severity: 0.6 });
    if (outcome !== 'cuffed') { log('escaped_grapple', { unit: u && u.name }); if (u) u.busyT = 2.5; return; }
    // charges: what the police know of (reported, seen, or the resisting just now), plus fleeing a stop with lights on
    const ev = []; for (const c of crimes) if (c.known && !c.done) { ev.push({ kind: c.kind, severity: c.kind === 'assault' ? (c.injury ? Math.max(0.5, c.sev) : Math.min(0.49, c.sev)) : c.sev, vehicle: c.vehicle }); c.done = true; }
    if (chase.fled) ev.push({ kind: 'ignored_stop', severity: 0.5 });
    const ch = chargesFor(ev), res = custody(ch, abs());
    const who = readLook().who;
    record.add(res, ch, who);
    lastArrest = { res, charges: ch, who, clock, day };
    log('cuffed', { route: res.route, hours: +res.hours.toFixed(2), fine: res.fine, charges: ch.map((c) => c.law) });
    // released: the case is with the court, the hunt is over
    K.clear(); chase.on = false; chase.units.length = 0; chase.lights = false; chase.fled = false; chase.fleeT = 0; eyesOn = false; search.on = false; port.on = false; port.unit = null;
    for (const c of carriers) c.on = false;
    for (const x of units) x.eyes = false; lastSeenAny = -1e9; last.set = false;
    for (const x of units) if (x.onDuty) { remount(x); setMode(x, 'return', ST[0], ST[1]); }
    const rf = U('rf1'); rf.due = -1; if (rf.onDuty) { rf.onDuty = false; setMode(rf, 'off'); }
    A.custody(res, ch);
    // the clock has moved on by the custody hours (the adapter set it): count the midnights crossed
    day = Math.floor(res.releaseClock / 1440); clock = lastClock = res.releaseClock - day * 1440; rosterMin = -1;
  }

  // ---- the step ----
  let rosterMin = -1, riskT = 0, gossipT = 0;
  function step(dt, clockMin) {
    now += dt;
    if (lastClock === null) lastClock = clockMin;
    let dc = clockMin - lastClock; if (dc < -720) { dc += 1440; day++; } else if (dc < 0 || dc > 240) dc = 0;
    lastClock = clockMin; clock = clockMin;
    const p = readLook();
    // the roster, once a game minute
    if (Math.floor(clockMin) !== rosterMin) {
      rosterMin = Math.floor(clockMin); const R = roster(clockMin);
      for (const u of units) {
        if (u.name === 'rf1' || u.name === 'heli') continue;
        const want = onRoster(u.def, R);
        if (want && !u.onDuty) { u.onDuty = true; const a = u.kind === 'foot' ? anch[anch.length > 1 ? 1 : 0] : ST; u.x = u.carX = a[0] + u.i * 2; u.z = u.carZ = a[1]; u.mounted = u.kind === 'car'; setMode(u, 'patrol', u.x, u.z); u.arrived = true; }
        else if (!want && u.onDuty && (u.mode === 'patrol' || u.mode === 'station')) setMode(u, 'return', ST[0], ST[1]);
        else if (!want && u.onDuty && u.mode === 'return' && Math.hypot(u.x - ST[0], u.z - ST[1]) < 15) { u.onDuty = false; setMode(u, 'off'); }
      }
      // reinforcement lands, the helicopter arrives, the port operation ends
      const rf = U('rf1');
      if (rf.due >= 0 && abs() >= rf.due && ferry) { rf.due = -1; rf.onDuty = true; rf.x = rf.carX = ferry.x; rf.z = rf.carZ = ferry.z; rf.mounted = true; if (port.on && !port.unit) { port.unit = rf; setMode(rf, 'checkpoint', ferry.x, ferry.z); } else if (search.on) setMode(rf, 'search', search.x, search.z); else { rf.onDuty = false; setMode(rf, 'off'); } log('landed', { unit: 'rf1' }); }
      if (port.on && abs() > port.until) { port.on = false; if (port.unit) { const u = port.unit; port.unit = null; remount(u); setMode(u, u.name === 'rf1' ? 'return' : 'patrol', u.x, u.z); if (u.name === 'rf1') { u.onDuty = false; u.mode = 'off'; } } log('port_end', {}); }
      const H = U('heli');
      if (heli.due >= 0 && abs() >= heli.due) { heli.due = -1; heli.until = abs() + pv('heli_stay'); H.onDuty = true; H.x = search.x; H.z = search.z; setMode(H, 'search', search.x, search.z); }
      if (heli.until >= 0 && abs() > heli.until) { heli.until = -1; H.onDuty = false; setMode(H, 'off'); }
    }
    // reports reaching the control room
    for (const c of crimes) if (c.reported && !c.received && now >= c.reportAt) receive(c);
    // sight checks, staggered at sight_hz
    const period = 1 / pv('sight_hz');
    let seen = false;
    for (const u of units) {
      u.available = available(u);
      if (!u.onDuty || u.mode === 'off') { u.eyes = false; continue; }
      u.sightT -= dt; if (u.sightT > 0) { if (u.eyes) seen = true; continue; }
      u.sightT += period;
      if ((K.has() || eyesOn) && sight(u, p)) seen = true;
    }
    if (seen) startChase(p);
    else if (eyesOn && now - lastSeenAny > pv('lose_t')) endChase('lost');
    // driving off from a patrol with its lights on is ignoring a stop order (art. 192), not resisting
    if (chase.on && eyesOn && p.inCar && p.speed > 5 && chase.lights) { chase.fleeT += dt; if (chase.fleeT > 3) chase.fled = true; }
    // the chase's risk, twice a second: the control room calls it off above the threshold
    if (chase.on && (riskT -= dt) <= 0) {
      riskT = 0.5;
      if (p.inCar) {
        const r = A.roadAt(p.x, p.z), risk = pursuitRisk({ speedKmh: p.speed * 3.6, limitKmh: r ? r.limit : 50, people: A.peopleNear(p.x, p.z, 30), laneWidth: r ? r.width : 6 });
        chase.riskNow = risk; chase.riskT = risk > pv('risk_threshold') ? chase.riskT + 0.5 : 0;
        if (chase.riskT >= pv('risk_hold')) { chase.callOffUntil = now + pv('callout_cool'); calledOff = now; log('call_off', { risk: +risk.toFixed(2) }); endChase('called off'); }
      } else { chase.riskNow = 0; chase.riskT = 0; }
    }
    // the search: it grows from the last known position and is given up after a while
    if (search.on && now - Math.max(search.t0, lastSeenAny) > pv('search_time')) { search.on = false; log('search_end', {}); for (const u of units) if (u.mode === 'search' && u.kind !== 'air') { remount(u); setMode(u, 'patrol', u.x, u.z); } }
    // the port checkpoint checks whoever boards
    if (port.on && port.unit && port.unit.arrived && ferry && arrest.phase === 'none' && now - port.checked > 2) {
      const dF = Math.hypot(p.x - ferry.x, p.z - ferry.z);
      if (dF < Math.max(ferry.w, ferry.l) / 2 + 6) {
        port.checked = now;
        const s = K.has() ? matchScore(K.profile, p, 3, A.lux(p.x, p.z), record.identified) : 0;
        if (s >= pv('match_threshold')) { log('checkpoint_hit', { score: +s.toFixed(2) }); sawNow(port.unit, p); eyesOn = true; chase.on = true; chase.startT = now; if (!chase.units.includes(port.unit)) chase.units.push(port.unit); setMode(port.unit, 'arrest', p.x, p.z); port.unit.mounted = false; }
      }
    }
    // gossip: once a second, carriers pass it on; officers on foot (or stopped) who pass a carrier may be told
    if ((gossipT -= dt) <= 0) { gossipT = 1; gossip(); }
    // the units move
    for (const u of units) if (u.onDuty && u.mode !== 'off') unitStep(u, dt, p);
    // attention fades with game time while nothing new happens
    if (dc > 0) for (const w in KS) if (KS[w] !== K || (!eyesOn && !search.on)) KS[w].decay(dc / 60);
  }

  function gossip() {
    for (const g of carriers) {
      if (!g.on) continue;
      if (!A.personAt(g.key, tmpPos)) { g.on = false; continue; }   // gone indoors: the street loses this one
      g.x = tmpPos.x; g.z = tmpPos.z;
      if (now - g.t > 600) { g.on = false; continue; }
      // an officer on foot nearby asks
      for (const u of units) {
        if (!u.onDuty || g.told || (u.mounted && u.speed > 2) || u.kind === 'air' || u.mode === 'pursue' || u.mode === 'arrest') continue;
        if (Math.hypot(u.x - g.x, u.z - g.z) < 5 && rng.next() < pv('gossip_tell')) {
          g.told = true; const keep = Math.pow(pv('rumour_keep'), g.hops / pv('rumour_hops')), d = g.desc;
          const c = crimes.find((q) => q.id === g.crime);
          kOf(c ? c.who : played).merge({ who: d.who, sex: d.sex, outfit: d.outfit, vkind: d.vkind, vcolour: d.vcolour, plate: d.plate, q: d.q * keep }, 0.6 * keep);
          if (c && !c.known) { c.known = true; if (c.who === played) dispatch(c.x, c.z, c.id); }
          log('told', { unit: u.name, hops: g.hops, keep: +keep.toFixed(2) });
        }
      }
    }
    // passing it on (to someone within 3 m: the adapter's observers, nearest few)
    for (let k = 0, n = carriers.length; k < n; k++) {
      const g = carriers[k]; if (!g.on || g.hops >= 8 || rng.next() > pv('gossip_rate')) continue;
      let to = null; A.observers(g.x, g.z, 3, (key) => { if (to === null && key !== g.key && !carriers.some((h) => h.on && h.key === key)) to = key; });
      if (to !== null) { const keep = Math.pow(pv('rumour_keep'), 1 / pv('rumour_hops')), d = g.desc; carry(to, { who: rng.next() < keep ? d.who : null, sex: d.sex, outfit: rng.next() < keep ? d.outfit : null, vkind: d.vkind, vcolour: rng.next() < keep ? d.vcolour : null, plate: rng.next() < keep * keep ? d.plate : null, q: d.q * keep }, g.hops + 1, g.crime); }
    }
  }

  // ---- one unit: goals by mode; abstract units move here, the game moves the physical ones ----
  function unitStep(u, dt, p) {
    u.t += dt; if (u.busyT > 0) { u.busyT -= dt; return; }
    switch (u.mode) {
      case 'patrol':
        // a foot patrol walks its beat (the promenade), there and back, point by point
        if (u.kind === 'foot' && footRoute && footRoute.length > 1) {
          if (u.beat === undefined) { let b = 0, bd = Infinity; footRoute.forEach((q, k) => { const d = Math.hypot(q[0] - u.x, q[1] - u.z); if (d < bd) { bd = d; b = k; } }); u.beat = b; u.beatDir = 1; setMode(u, 'patrol', footRoute[b][0], footRoute[b][1]); }
          else if (u.arrived || u.t > 120) { if (u.beat + u.beatDir < 0 || u.beat + u.beatDir >= footRoute.length) u.beatDir = -u.beatDir; u.beat += u.beatDir; setMode(u, 'patrol', footRoute[u.beat][0], footRoute[u.beat][1]); }
          break;
        }
        if (u.arrived || u.t > 400) { u.anchor = (u.anchor + 1 + Math.floor(rng.next() * Math.max(1, anch.length - 1))) % anch.length; const a = anch[u.anchor]; setMode(u, 'patrol', a[0] + (rng.next() - 0.5) * 40, a[1] + (rng.next() - 0.5) * 40); }
        break;
      case 'respond': if (u.arrived) setMode(u, search.on ? 'search' : 'patrol', u.x, u.z); break;
      case 'search': {
        if (!search.on && u.kind !== 'air') { setMode(u, 'patrol', u.x, u.z); break; }
        if (u.arrived || u.t > 60) { const r = searchRadius(now - search.t0, search.onFoot), a = rng.next() * Math.PI * 2, rr = r * Math.sqrt(rng.next()); setMode(u, 'search', search.x + Math.cos(a) * rr, search.z + Math.sin(a) * rr); }
        break;
      }
      case 'pursue': {
        if (eyesOn) { u.goalX = last.x; u.goalZ = last.z; }
        const d = Math.hypot(p.x - u.x, p.z - u.z);
        // the suspect on foot near the car, or stopped in a car: out and after them
        if (u.kind !== 'air' && eyesOn && ((!p.inCar && d < 30) || (p.inCar && p.speed < 0.6 && d < 15))) { u.mounted = false; setMode(u, 'arrest', p.x, p.z); }
        break;
      }
      case 'arrest':
        if (eyesOn) { u.goalX = p.x; u.goalZ = p.z; }
        if (!p.inCar && eyesOn) tryArrest(u, p);
        // a suspect sitting in a stopped car is taken out of it at the door
        else if (p.inCar && p.speed < 0.6 && Math.hypot(p.x - u.x, p.z - u.z) < 2.8 && A.pullOut) A.pullOut(u);
        else if (p.inCar && p.speed > 3 && u.kind === 'car') { remount(u); setMode(u, 'pursue', p.x, p.z); }
        break;
      case 'checkpoint': if (u.arrived && u.kind === 'car') u.mounted = false; break;
      case 'return': if (u.arrived) { if (!u.mounted) { u.mounted = true; } setMode(u, 'station', ST[0], ST[1]); } break;
      default: break;
    }
    // abstract movement toward the goal (the game writes x, z for the units it drives)
    if (!u.phys) {
      const v = speeds(u, u.mode), dx = u.goalX - u.x, dz = u.goalZ - u.z, d = Math.hypot(dx, dz);
      const stop = u.mode === 'pursue' && p.inCar && u.mounted ? pv('follow_gap') : u.mode === 'arrest' ? 0.6 : 2;
      if (d > stop) { const s = Math.min(v * dt, d - stop); u.x += dx / d * s; u.z += dz / d * s; u.hx = dx / d; u.hz = dz / d; u.speed = s / dt; } else u.speed = 0;
      if (u.mounted) { u.carX = u.x; u.carZ = u.z; }
    }
    if (Math.hypot(u.goalX - u.x, u.goalZ - u.z) < (u.mounted ? 12 : 3)) u.arrived = true;
  }

  // ---- status for the HUD ----
  const status = { known: 0, searching: false, area: null, banner: '', port: false, pursuit: false, units: [] };
  const areaObj = { x: 0, z: 0, r: 0 }, unitRecs = units.map(() => ({ x: 0, z: 0, kind: 'car' }));
  let bannerKey = '';
  function level() {
    if (arrest.phase === 'grapple' || (chase.on && eyesOn)) return 5;
    if (eyesOn || (search.on && search.fromSight)) return 4;   // they have seen the suspect themselves and lost them
    if (!K.has()) return 0;
    const P = K.profile; let l = 1;
    if ((P.outfit && P.outfitC > 0.3) || (P.vcolour && P.vcolourC > 0.3) || (P.sex && P.sexC > 0.4)) l = 2;
    if ((P.who && P.whoC > 0.45) || (P.plate && P.plateC > 0.5)) l = 3;
    if (K.strength < 0.25) l = Math.min(l, 1);
    return l;
  }
  function describeProfile() {
    const P = K.profile, parts = [];
    if (P.who && P.whoC > 0.45) parts.push(P.who); else if (P.sex && P.sexC > 0.4) parts.push(P.sex === 'f' ? 'a woman' : 'a man');
    if (P.outfit && P.outfitC > 0.3) parts.push('in ' + P.outfit);
    if (P.vcolour && P.vcolourC > 0.3) parts.push((parts.length ? 'and ' : '') + 'a ' + P.vcolour + (P.vkind && P.vkindC > 0.3 ? ' ' + (P.vkind === 'hatch' ? 'hatchback' : P.vkind === 'suv' ? '4x4' : P.vkind) : ' car'));
    if (P.plate && P.plateC > 0.5) parts.push(P.plate);
    return parts.join(' ');
  }
  function getStatus() {
    const p = look, L = level();
    status.known = L; status.searching = search.on; status.port = port.on; status.pursuit = chase.on;
    if (search.on) { areaObj.x = search.x; areaObj.z = search.z; areaObj.r = searchRadius(now - search.t0, search.onFoot); status.area = areaObj; } else status.area = null;
    const key = L + '|' + (chase.on ? (p.inCar ? 'c' : 'f') : '') + (arrest.phase === 'grapple' ? 'g' : '') + (port.on ? 'p' : '') + (now - calledOff < 6 ? 'x' : '') + (search.on ? A.zoneName(search.x, search.z) : '') + '|' + (L >= 2 && L <= 3 ? describeProfile() : '');
    if (key !== bannerKey) {
      bannerKey = key;
      let b = '';
      if (arrest.phase === 'grapple') b = 'An officer has hold of you';
      else if (now - calledOff < 6) b = 'The control room called off the chase';
      else if (L === 5) b = p.inCar ? 'A patrol car is following you' : 'Officers are after you on foot';
      else if (search.on) b = 'Police are searching ' + A.zoneName(search.x, search.z);
      else if (L >= 2) b = 'Police are looking for ' + (describeProfile() || 'someone');
      else if (L === 1) b = 'A crime has been reported';
      if (port.on) b = b ? b + ' · port checks at the ferry' : 'Police are checking the ferry';
      status.banner = b;
    }
    // the units the player could know about: near (within 120 m), or with their lights on within 400 m
    let n = 0;
    for (const u of units) {
      if (!u.onDuty || u.mode === 'off' || u.kind === 'air') continue;
      const d = Math.hypot(u.x - p.x, u.z - p.z);
      if (d < 120 || (u.lights && d < 400)) { const r = unitRecs[n++]; r.x = u.mounted ? u.carX : u.x; r.z = u.mounted ? u.carZ : u.z; r.kind = u.mounted ? 'car' : 'foot'; }
    }
    status.units.length = 0; for (let i = 0; i < n; i++) status.units.push(unitRecs[i]);
    return status;
  }

  return {
    crime, step, status: getStatus, units, record, events, crimes, carriers, grappleResult,
    get knowledge() { return K; }, knowledgeOf: (who) => kOf(who), get played() { return played; },
    // the played lead is being chased, searched for or held: the game does not let the player switch lead
    blocksSwitch: () => chase.on || search.on || eyesOn || arrest.phase === 'grapple',
    get chase() { return chase; }, get search() { return search; }, get port() { return port; }, get arrest() { return arrest; }, get last() { return last; }, get eyesOn() { return eyesOn; }, get lastArrest() { return lastArrest; }, get now() { return now; }, get day() { return day; },
    setOutfit(who, colour) { outfits[who] = colour; },
    // the ferry checkpoint, once the set dressing that places it exists (it is created after the police)
    setFerry(f) { ferry = f; if (f && anch.length > 1) anch[1] = [f.x, f.z]; },
    setFootRoute(r) { footRoute = r && r.length > 1 ? r : null; for (const u of units) u.beat = undefined; },
    level,
    // force a port operation (missions, review shots)
    orderPort,
    save: () => ({ k: Object.fromEntries(Object.entries(KS).filter(([w]) => w !== '?').map(([w, k]) => [w, k.save()])), record: record.save(), port: port.on ? { until: port.until - day * 1440 } : null, day, outfits: { ...outfits } }),
    load(d) {
      if (!d) return;
      if (d.k && d.k.ev) kOf('Lena').load(d.k);   // a save from before the records were per lead
      else if (d.k) for (const w in d.k) kOf(w).load(d.k[w]);
      record.load(d.record); day = d.day | 0; if (d.outfits) Object.assign(outfits, d.outfits);
      if (d.port && ferry) { orderPort(); port.until = d.port.until + day * 1440; }
    },
  };
}
