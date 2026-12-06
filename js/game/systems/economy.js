// Money: each lead's wallet (js/sim/economy/wallet.js), the price table (data/prices.js), the police's fines charged at
// release (what the lead cannot pay is owed and paid off from the next earnings), and two jobs (js/sim/economy/jobs.js):
// a taxi shift in the lead's own car (P -> Jobs, or E on foot at the taxi stand by the ferry mole: an islander waiting
// at the kerb is marked; stop beside them, they get in, the meter runs to the marked door and the fare is paid there; a
// crash, a red heat diamond or leaving the car ends the fare unpaid) and deliveries on a scooter or on foot (from
// Marisa's bar or the cold stores, a box to a marked door in a time that follows from the distance). One marker (a
// light column) and the minimap's 'job' waypoint show where to go, a chip under the objective the meter or the clock,
// a toast every payment. No job starts while a set piece runs or a procession window is on, and a running one ends
// unpaid. ?noeconomy leaves it out (the story falls back to its own purse). ?econdemo=wait|ride|paid|jobs|wallet|deliver
// sets a state up for review shots; ?fare makes the first fare come at once with a short ride (tools/play.py).
// Publishes: ctx.economy { money(lead), owed(lead), pay(lead, eur, what) -> bool, earn(lead, eur, what), owe(lead, eur,
//   what) -> { paid, owed }, price(id), job() -> the running job (jobs.js createJob) | null, start('taxi' | 'deliver')
//   -> bool, end(), menu() -> the phone's Jobs rows [{ name, sub, run }], ledger(lead) } (lead: 'lena' | 'nico' or an
//   index of ctx.leads)
// Reads: ctx.story (state: the purse to carry over and bind; quiet), ctx.setpieces (running), ctx.police (lastRelease,
//   status, brain.record), ctx.crowd (near, person, hold, release), ctx.traffic (graph, laneAt), ctx.places, ctx.lead(),
//   ctx.leads, ctx.active, ctx.player(), ctx.cars, ctx.ui (say, waypoint, money), ctx.calendar, ctx.clock, ctx.DATE.
// Saves: economy { wallet, job }.
import * as THREE from 'three';
import { createWallet, restoreWallet, carryOver, bindWallet, money, owed, pay, earn, owe, ledger, note as noteLine, LEADS } from '../../sim/economy/wallet.js';
import { price } from '../../sim/economy/prices.js';
import { createJob, restoreJob, stepJob, nextFare, frontDoors, pickDoor, isCrash, jobRand } from '../../sim/economy/jobs.js';
import { routeLanes, routeAnyWay, makePath, laneNear } from '../../sim/police/pursuit.js';
import { buildLanes } from '../../sim/traffic/lanes.js';
import { pv } from '../../sim/params.js';
import '../../sim/social/state.js';   // the leads' starting money (purse_lena, purse_nico)

const eur = (v) => 'EUR ' + v.toFixed(2);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function create(ctx) {
  const { q } = ctx;
  if (q.has('noeconomy')) return {};
  const leadId = (l) => (typeof l === 'number' ? LEADS[l] : l) || LEADS[ctx.active] || 'lena';
  const storyPurse = () => (ctx.story && ctx.story.state ? ctx.story.state.purse : { lena: pv('purse_lena'), nico: pv('purse_nico') });
  let W = createWallet(storyPurse()), boundS = null, J = null, seenRel = ctx.police ? ctx.police.lastRelease : null, seed = 1;
  const bind = () => { boundS = ctx.story ? ctx.story.state : null; if (boundS) bindWallet(boundS, W); };
  bind();
  const own = new Set(ctx.cars.filter((c) => !c.police));   // the leads' own cars (vehicles made them before the police's)
  const record = () => (ctx.police && ctx.police.brain && ctx.police.brain.record) || null;
  const toast = (who, line) => { if (ctx.ui && ctx.ui.say) ctx.ui.say(who, line); else if (ctx.say) ctx.say(line); };
  function credit(lead, v, what) { const back = earn(W, lead, v, what); if (back > 0) { const r = record(); if (r) r.pay(back); toast('Wallet', `${eur(back)} of what was owed paid off.`); } }

  // ---- where jobs happen: the taxi stand, the depots, street doors ----
  const place = (id) => (ctx.places && ctx.places.get ? ctx.places.get(id) : null);
  const stand = place('ferry_mole'), depots = ['marisa_bar', 'cold_stores'].map(place).filter(Boolean);
  let G = (ctx.traffic && ctx.traffic.graph) || null;
  if (!G && (q.has('fare') || q.has('econdemo'))) G = buildLanes(ctx.isl, { buildings: ctx.buildings });   // review and play checks without traffic
  const doors = frontDoors(ctx.buildings || [], G ? (x, z) => G.laneAt(x, z) : null, 6);   // a car stopped in the lane is at the door
  const near = [], LN = { seg: null, s: 0, d: 0 }, P = ctx.player, path = makePath(), quick = q.has('fare');
  const demo = q.get('econdemo');
  const blocked = () => !!((ctx.setpieces && ctx.setpieces.running && ctx.setpieces.running()) || (ctx.story && ctx.story.quiet && ctx.story.quiet()));
  const V = new THREE.Vector3(), VP = new THREE.Vector3(), AH = { x: 0, z: 0 };
  const ahead = (m = 60) => { ctx.camera.getWorldDirection(V); ctx.camera.getWorldPosition(VP); const l = Math.hypot(V.x, V.z) || 1; AH.x = VP.x + V.x / l * m; AH.z = VP.z + V.z / l * m; return AH; };   // in view (demos, ?fare)

  const HAIL_HOLD = 2;   // s a waiting fare stands on after the last step of the pick-up (the wait itself lasts as long as the pick-up)
  const hooks = {
    fare(J) {   // someone standing near the kerb within reach of the taxi (the demo and ?fare: the nearest to a point ahead)
      if (!ctx.crowd) return false;
      const p = P(), n = ctx.crowd.near(p.x, p.z, pv('taxi_pick_r'), near), want = demo ? ahead() : quick && ctx.alongRoad ? ctx.alongRoad(80, 0) : null;
      let best = -1, score = 1e18;
      for (let i = 0; i < n; i++) {
        const o = near[i], d = Math.hypot(o.x - p.x, o.z - p.z); if (o.inRoad || d < 12) continue;
        if (G && !demo && !laneNear(G, o.x, o.z, 6, LN)) continue;
        if (quick && !(LN.seg && LN.seg.main)) continue;   // ?fare: on a main road   // at the kerb: a car stopped in the lane is beside them (the review shot: anyone in view)
        const sc = (demo || quick ? 0 : Math.hypot(o.vx, o.vz) * 50) + (want ? Math.hypot(o.x - want.x, o.z - want.z) : ((o.uid * 2654435761) >>> 0) % 997 + J.k * 13 % 991);   // standing still first
        if (sc < score) { score = sc; best = i; }
      }
      if (best < 0) return false;
      J.who = near[best].uid; J.ax = near[best].x; J.az = near[best].z; return true;
    },
    where(J) {   // the fare who hailed the taxi waits where they stand, looking for it (asked again every step of the pick-up: they walk on a moment after it ends)
      const o = ctx.crowd && ctx.crowd.person(J.who); if (!o) return false; J.ax = o.x; J.az = o.z;
      if (ctx.crowd.pause) { const p = P(); ctx.crowd.pause(J.who, HAIL_HOLD, p.x - o.x, p.z - o.z); }
      return true;
    },
    dest(J) {
      if (quick && ctx.alongRoad) {   // ?fare: a short ride on along the start's road; where that way starts behind the stopped taxi (the fare was
        // found up a side street), the door nearest 120 m the other way instead: the play check's keys need no turning round in a narrow street
        const r = ctx.alongRoad(420, 0), c = ctx.lead().car, p = P(); J.bx = r.x; J.bz = r.z;
        if (c && G && routeAnyWay(G, p.x, p.z, r.x, r.z, path) && path.pts.length > 2) {
          const qq = c.cur.q, fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y), a0 = path.pts[0], b0 = path.pts[Math.min(path.pts.length - 1, 6)], l0 = Math.hypot(b0.x - a0.x, b0.z - a0.z) || 1;
          let hx = (b0.x - a0.x) / l0, hz = (b0.z - a0.z) / l0;   // the street's direction at the car, by that way's first metres
          if (hx * fx + hz * fz < 0) {
            hx = -hx; hz = -hz; let bi = -1, bs = 1e9, tries = 0;
            for (let i = 0; 2 * i < doors.length && tries < 40; i++) {
              const dx = doors[2 * i] - p.x, dz = doors[2 * i + 1] - p.z, d = Math.hypot(dx, dz), sc = Math.abs(d - 120);
              if (d < 80 || d > 200 || (dx * hx + dz * hz) / d < 0.7 || sc >= bs) continue;
              tries++; if (!routeAnyWay(G, p.x, p.z, doors[2 * i], doors[2 * i + 1], path) || path.pts.length < 3) continue;
              const a = path.pts[0], b = path.pts[Math.min(path.pts.length - 1, 6)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
              if (((b.x - a.x) * hx + (b.z - a.z) * hz) / l < 0.5 || path.length > 1.15 * d) continue;   // straight on up the same street: no side lanes
              bs = sc; bi = i;
            }
            if (bi >= 0) { J.bx = doors[2 * bi]; J.bz = doors[2 * bi + 1]; }
          }
        }
        return true;
      }
      const r0 = pv('taxi_trip_min'), r1 = pv('taxi_trip_max');
      const i = pickDoor(doors, J.ax, J.az, r0, r1, jobRand(J)); if (i < 0) return false;
      J.bx = doors[2 * i]; J.bz = doors[2 * i + 1]; return true;
    },
    board(J) { if (ctx.crowd && J.who >= 0) ctx.crowd.hold(J.who); },
    alight(J, paid) { if (ctx.crowd && J.who >= 0) { const p = P(); ctx.crowd.release(J.who, paid ? J.bx : p.x + 2, paid ? J.bz : p.z + 2, 0); } J.who = -1; },
    door(J) { if (demo) return centredDoor(J);
      const i = pickDoor(doors, J.ax, J.az, pv('deliv_r_min'), pv('deliv_r_max'), jobRand(J)); if (i < 0) return false; J.bx = doors[2 * i]; J.bz = doors[2 * i + 1]; return true; },
    depot(J) { const p = P(); let b = 1e18; for (const d of depots) { const r = Math.hypot(d.x - p.x, d.z - p.z); if (r < b) { b = r; J.ax = d.x; J.az = d.z; } } },
  };

  // ---- the marker: one light column, made at start (its material compiles with the rest) and kept out of sight ----
  const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 60, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
  marker.position.set(0, -5000, 0); marker.renderOrder = 2; marker.name = 'job-marker'; ctx.scene.add(marker);
  let mx = NaN, mz = NaN; const WP = { x: 0, z: 0 };
  function mark(x, z) {
    if (Number.isNaN(x) && Number.isNaN(mx)) return;
    if (Number.isNaN(x)) { marker.position.y = -5000; if (ctx.ui && ctx.ui.waypoint) ctx.ui.waypoint('job', null); mx = mz = NaN; return; }
    if (Math.abs(x - mx) + Math.abs(z - mz) < 1 && !Number.isNaN(mx)) return;
    mx = x; mz = z; marker.position.set(x, (ctx.isl ? ctx.isl.height(x, z) : 0) + 29, z);
    WP.x = x; WP.z = z; if (ctx.ui && ctx.ui.waypoint) ctx.ui.waypoint('job', WP);
  }

  // ---- the chip under the objective ----
  const tl = typeof document !== 'undefined' && document.querySelector('#hud .ui-tl');
  const chip = tl ? document.createElement('div') : null;
  if (chip) { chip.className = 'ui-obj chip'; chip.hidden = true; tl.append(chip); }
  let chipText = '';
  const setChip = (t) => { if (!chip || t === chipText) return; chipText = t; chip.hidden = !t; chip.innerHTML = t; };

  // ---- starting and ending ----
  function start(kind) {
    if (J || blocked()) { if (blocked()) toast('Jobs', 'Not now.'); return false; }
    J = createJob(kind, leadId(), (seed++ * 7919 + Math.floor(ctx.simTime * 1000)) | 0);
    if (kind === 'taxi') { if (quick) J.next = 0.05; else nextFare(J, ctx.DATE, ctx.clock); toast('Taxi', 'Shift started: fares come to the meter. End it from the phone.'); }
    else { hooks.depot(J); toast('Delivery', 'Deliveries: collect a box at the marked bar or store.'); }
    return true;
  }
  function end(why) {
    if (!J) return;
    if (J.kind === 'taxi' && J.phase === 'ride') hooks.alight(J, false);
    const total = J.earned, n = J.n, kind = J.kind; J = null; mark(NaN, NaN); setChip('');
    toast(kind === 'taxi' ? 'Taxi' : 'Delivery', `${why || 'Shift over'}: ${n} ${kind === 'taxi' ? (n === 1 ? 'fare' : 'fares') : (n === 1 ? 'drop' : 'drops')}, ${eur(total)}.`);
  }
  const atStand = () => { if (!stand) return false; const p = P(); return Math.hypot(p.x - stand.x, p.z - stand.z) < 6; };
  let inCarLast = true;
  ctx.onKey('KeyE', () => { const L = ctx.lead(); if (!J && L && !inCarLast && !L.car && !L.ride && atStand()) start('taxi'); });

  ctx.economy = {
    money: (l) => money(W, leadId(l)), owed: (l) => owed(W, leadId(l)), ledger: (l) => ledger(W, leadId(l)), note: (l, what) => noteLine(W, leadId(l), what),
    pay: (l, v, what) => pay(W, leadId(l), v, what), earn: (l, v, what) => credit(leadId(l), v, what),
    owe: (l, v, what) => owe(W, leadId(l), v, what), price, job: () => J, start, end: () => end(),
    get wallet() { return W; },
    menu() {
      const busy = blocked();
      if (J) return [{ name: J.kind === 'taxi' ? 'End the taxi shift' : 'End the deliveries', sub: `${J.n} so far · ${eur(J.earned)}`, run: () => end() }];
      return [
        { name: 'Taxi shift', sub: busy ? 'Not now' : 'Your own car · fares on the tariff from ' + eur(price('taxi_min')), run: () => start('taxi') },
        { name: 'Deliveries', sub: busy ? 'Not now' : `Scooter or on foot · ${eur(price('delivery'))} a drop, tips when early`, run: () => start('deliver') },
      ];
    },
  };
  ctx.expose({ economy: ctx.economy, econ: { job: () => J, wallet: () => W, marker, way } });

  // the drive to the job's target over the lanes (tools/play.py drives it with keys): [[x, z], ...]
  function way() {
    if (!J) return [];
    const p = P(), toA = J.kind === 'taxi' ? J.phase === 'pickup' : J.phase === 'depot', tx = toA ? J.ax : J.bx, tz = toA ? J.az : J.bz;
    if (!G || !(routeAnyWay(G, p.x, p.z, tx, tz, path) || routeLanes(G, p.x, p.z, tx, tz, path, true))) return [[p.x, p.z], [tx, tz]];   // the shortest, one-way streets either way (the checks run without traffic)
    return path.pts.map((o) => [o.x, o.z]);
  }

  // ---- the demos (review shots) ----
  let demoT = demo ? 6 : 0;
  function runDemo() {
    const L = ctx.lead(), lid = leadId();
    earn(W, lid, 18.4, 'Taxi fare'); pay(W, lid, price('espresso') + price('pastry'), 'Coffee and a pastry');
    if (demo === 'wallet') { owe(W, lid, 420, 'Fine: dangerous driving'); credit(lid, 4, 'Delivery and a tip'); }
    if (demo === 'jobs' || demo === 'wallet') { if (ctx.phone && ctx.phone.open) ctx.phone.open(demo); return; }
    if (demo === 'deliver') {
      const d = depots[0]; if (d && L && !L.car) { const x = d.x + Math.sin(d.yaw || 0) * 3, z = d.z + Math.cos(d.yaw || 0) * 3; L.walker.place(x, d.y, z, d.yaw || 0); L.prev = L.walker.feet(); L.cur = { ...L.prev }; hooks.depot(J || {}); }
      start('deliver'); return;
    }
    start('taxi'); J.next = 0; if (demo === 'paid' && ctx.ui && ctx.ui.skip) ctx.ui.skip();
    if (demo === 'ride' || demo === 'paid') {
      J.phase = 'ride'; J.who = -1; J.km = 1.24; J.wait = 0.8; J.t = 95;
      const p = P(); J.ax = p.x; J.az = p.z;
      if (demo === 'paid') { J.bx = p.x; J.bz = p.z; } else nearestDoor(J, ahead(260));
    }
  }

  function centredDoor(J) {   // the review shot: the door most nearly straight ahead of the view, 60-250 m off
    ctx.camera.getWorldDirection(V); ctx.camera.getWorldPosition(VP); let b = -2;
    for (let i = 0; i < doors.length; i += 2) { const dx = doors[i] - VP.x, dz = doors[i + 1] - VP.z, d = Math.hypot(dx, dz); if (d < 60 || d > 250) continue; const c = (dx * V.x + dz * V.z) / (d * (Math.hypot(V.x, V.z) || 1)); if (c > b) { b = c; J.bx = doors[i]; J.bz = doors[i + 1]; } }
    return b > -2;
  }
  function nearestDoor(J, w) {   // the review shots: the door nearest a point in view
    let b = 1e18; for (let i = 0; i < doors.length; i += 2) { const d = Math.hypot(doors[i] - w.x, doors[i + 1] - w.z); if (d < b) { b = d; J.bx = doors[i]; J.bz = doors[i + 1]; } }
    return b < 1e18;
  }
  // ---- the step ----
  const S = { x: 0, z: 0, v: 0, ok: false, stop: false, crash: false, gmin: 0, date: null, minute: 0, holiday: false };
  let px = NaN, pz = NaN, vPrev = 0, heatT = 0, heat = false;
  return {
    step(dt) {
      if (ctx.story && ctx.story.state !== boundS) bind();   // the story state is replaced on load
      if (ctx.calendar && ctx.calendar.doy !== W.day) W.day = ctx.calendar.doy;
      const rel = ctx.police ? ctx.police.lastRelease : null;
      if (rel && rel !== seenRel) {   // a fine at release: charged, the rest owed
        seenRel = rel; const fine = rel.res && rel.res.fine;
        if (fine > 0) {
          const laws = rel.charges ? rel.charges.map((c) => c.label || c.law).filter((v, i, a) => a.indexOf(v) === i).join(', ') : '';
          const r = owe(W, leadId(), fine, 'Fine' + (laws ? ': ' + laws : '')), rec = record(); if (rec && r.paid > 0) rec.pay(r.paid);
          toast('Wallet', r.owed > 0 ? `Fine: ${eur(r.paid)} paid, ${eur(r.owed)} owed.` : `Fine paid: ${eur(r.paid)}.`);
        }
        if (J) end('Arrested');
      }
      if (demoT > 0 && (demoT -= dt) <= 0) runDemo();
      const L = ctx.lead();
      if (!J) { inCarLast = !!(L && (L.car || L.ride)); return; }
      if (blocked() || leadId() !== J.lead) { end(blocked() ? 'Called away' : 'Shift over'); return; }
      const p = P(), car = L.car;
      let v = car ? Math.abs(car.sim.vf) : Number.isNaN(px) ? 0 : Math.hypot(p.x - px, p.z - pz) / Math.max(dt, 1e-3);
      px = p.x; pz = p.z;
      S.x = p.x; S.z = p.z; S.v = v; S.gmin = dt * ctx.timeScale / 60; S.date = ctx.DATE; S.minute = ctx.clock; S.holiday = !!(ctx.calendar && ctx.calendar.dow === 0);
      S.ok = J.kind === 'taxi' ? !!(car && own.has(car)) : !car;
      S.crash = !!car && isCrash(vPrev, v, dt); vPrev = car ? v : 0;
      if (J.kind === 'taxi' && J.phase === 'ride' && (heatT -= dt) <= 0) { heatT = 0.5; const st = ctx.police && ctx.police.status ? ctx.police.status() : null; heat = !!(st && st.known > 0); }
      S.stop = J.kind === 'taxi' && J.phase === 'ride' && heat;
      if (J.kind === 'taxi' && J.phase !== 'ride') heat = false;
      inCarLast = !!(car || L.ride);
      const e = stepJob(J, dt, S, hooks);
      if (e === 'fare') toast('Taxi', 'A fare is waiting: marked on the map.');
      else if (e === 'board') toast('Taxi', 'The fare gets in: the meter is running to the marked door.');
      else if (e === 'paid') { credit(J.lead, J.last, 'Taxi fare'); toast('Taxi', `Fare paid: ${eur(J.last)}.`); }
      else if (e === 'lost') toast('Taxi', J.why === 'crash' ? 'The fare gets out after the crash: unpaid.' : J.why === 'police' ? 'The fare will not ride with the police about: unpaid.' : 'The fare gets out: unpaid.');
      else if (e === 'gone') toast('Taxi', 'The fare has gone. Another will call.');
      else if (e === 'box') { toast('Delivery', `A box for the marked door: ${mmss(J.tAll)} to get it there.`); }
      else if (e === 'drop') { credit(J.lead, J.last, J.tip > 0 ? 'Delivery and a tip' : 'Delivery'); toast('Delivery', J.tip > 0 ? `Delivered early: ${eur(J.last)} with the tip.` : `Delivered: ${eur(J.last)}.`); }
      else if (e === 'late') toast('Delivery', 'Too late: the order was cancelled. Collect another box.');
      if (!J) return;
      const toA = J.kind === 'taxi' ? J.phase === 'pickup' : J.phase === 'depot', toB = J.kind === 'taxi' ? J.phase === 'ride' : J.phase === 'carry';
      if (toA) mark(J.ax, J.az); else if (toB) mark(J.bx, J.bz); else mark(NaN, NaN);
    },
    hud() {
      if (!ctx.story && ctx.ui && ctx.ui.money && ctx.frames % 15 === 0) ctx.ui.money(money(W, leadId()));
      if (ctx.frames % 8) return;
      if (!J) { setChip(atStand() && !ctx.lead().car ? '<span class="key">E</span>Start a taxi shift' : ''); return; }
      const p = P(), d = (x, z) => Math.round(Math.hypot(x - p.x, z - p.z) / 10) * 10;
      if (J.kind === 'taxi') {
        if (J.phase === 'wait') setChip('Taxi · waiting for a fare');
        else if (J.phase === 'pickup') setChip(`Taxi · fare waiting <em>${d(J.ax, J.az)} m</em>`);
        else setChip(`Taxi · <em>${eur(price('taxi_first') + J.km * price('taxi_km') + J.wait * price('taxi_wait'))}</em> · ${J.km.toFixed(2)} km · ${mmss(J.wait * 60)} waiting · <em>${d(J.bx, J.bz)} m</em>`);
      } else if (J.phase === 'depot') setChip(`Delivery · collect a box <em>${d(J.ax, J.az)} m</em>`);
      else setChip(`Delivery · <em>${mmss(Math.max(0, J.t))}</em> left · <em>${d(J.bx, J.bz)} m</em>`);
    },
    save: () => ({ economy: { wallet: W, job: J } }),
    load(data) {
      const e = data.economy;
      W = e && e.wallet ? restoreWallet(e.wallet, storyPurse()) : carryOver(storyPurse());   // an old save: its purse carried over
      J = e ? restoreJob(e.job) : null;
      if (J) { J.who = -1; if (J.kind === 'taxi' && J.phase === 'pickup') { J.phase = 'wait'; J.next = 1; } }   // the crowd is regenerated, not saved
      bind();
    },
    stats: () => ({ job: J ? J.kind + ':' + J.phase : null }),
  };
}
