// Property: homes, lets and places to buy (js/sim/economy/property.js, data/property.js). Each lead has a home (a story
// place: Lena's mother's house, Nico's hire hut); four flats in different parts of the island are let by the week and
// for sale, and one of the town's bars is for sale. On foot at a door a chip says what it is ("Home", "Your flat",
// "to let, EUR ... a week"); E at a door that is the played lead's home (their own, a flat they rent or own) shows the
// shop's panel (js/ui/shop.js): sleep until morning, rest until evening, change into an outfit they own (ctx.clothes)
// or their own clothes; W S choose, E do, A or Esc leave. Sleeping moves the clock and the calendar behind a fade (the
// story sees the new day from the calendar, as it does at midnight); it is refused while a set piece runs, in a
// procession window, in a conversation, while the police know where the lead is, or when a pending scene's hours would
// end while the lead sleeps (sleepRefusal). The estate agent (the shop with trade 'agency', js/sim/economy/shops.js)
// lists the lets, the flats and the bar at its counter through ctx.shops.sell: the rent a week, the price, "yours".
// A let's week is paid in advance from the wallet; at the day's turn the next week is paid or the let lapses (a line on
// the phone's ledger, no debt); an owned bar pays its owner the day's net income for each day it opened. The home, the
// lead's flats and an owned bar are marked on the minimap (ctx.ui.waypoint, kind 'home'). ?noproperty leaves it out;
// ?propdemo=home|let|agency|sleep sets a scene up for review (with &foot): Lena at her door with the panel open; a
// flat rented and Lena at its door; the agency's counter; Lena renting, owning the bar and sleeping two nights (past the
// story's pending scenes, for review only), then the phone's Wallet.
// Publishes: ctx.property { homes(lead) -> [door], at(x, z) -> door | null, rent(lead, id), buy(lead, id) -> { ok, total,
//   line }, sleep(lead, untilMinute) -> bool, list() -> [{ id, label, m2, week, price, holder }], panel() -> door | null,
//   last (the last event, for tools), wake, evening (minutes) }; door { id, kind: 'home' | 'flat', lead, label, x, z }
// Reads: ctx.places (the homes), ctx.shops (list, sell, near, panel), ctx.economy (money, pay, earn, ledger, note?),
//   ctx.clothes (owned, wearing, wear), ctx.story (pending, quiet), ctx.setpieces (running), ctx.dialogue (active),
//   ctx.police (status), ctx.phone (open, isOpen), ctx.ui (say, waypoint), ctx.calendar, ctx.clock, ctx.leads, ctx.active.
// Saves: property (the estate: lets with their paid weeks, owned flats, the bar's owner, the last day turned).
import { createShopUI } from '../../ui/shop.js';
import { BAR_ID, BAR_SHOP, rentWeek, salePrice, createEstate, holder, rent, buy, dayTurn, saveEstate, loadEstate,
  opensOn, wakeMinute, eveningMinute, restOffered, sleepPlan, sleepRefusal, dayNum } from '../../sim/economy/property.js';
import { outfit } from '../../sim/economy/outfits.js';
import { PLACES, HOMES } from '../../../data/property.js';
import { PLACE_LABELS } from '../../sim/world/places.js';
import { pv } from '../../sim/params.js';
import { SCENES } from '../../../data/dialogue/index.js';

const LEADS = ['lena', 'nico'];
const eur = (v) => 'EUR ' + v.toFixed(2);
const eurK = (v) => 'EUR ' + Math.round(v).toLocaleString('en-GB');
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WHY = { piece: 'Not now: something is under way.', quiet: 'Not now: the procession is in the streets.', talk: 'Not in the middle of a conversation.', police: 'Not with the police on your trail.' };

export function create(ctx) {
  const { q } = ctx;
  if (q.has('noproperty') || !ctx.leads) return {};
  const cal = ctx.calendar, key = (l) => (typeof l === 'number' ? LEADS[l] : typeof l === 'string' ? l.toLowerCase() : l && l.name ? l.name.toLowerCase() : LEADS[ctx.active]);
  const hudEl = typeof document !== 'undefined' ? document.getElementById('hud') : null, ui = hudEl ? createShopUI(hudEl) : null;
  let E = createEstate();
  // the doors: the two homes (story places) and the four flats
  const doors = [];
  for (const [lead, pid] of Object.entries(HOMES)) {
    const p = ctx.places && ctx.places.get ? ctx.places.get(pid) : null; if (!p) continue;
    doors.push({ id: 'home_' + lead, kind: 'home', lead, label: PLACE_LABELS[pid] || pid, x: p.x, y: p.y, z: p.z, nx: Math.sin(p.yaw), nz: Math.cos(p.yaw), m2: 0 });
  }
  for (const p of PLACES) doors.push({ id: p.id, kind: 'flat', lead: null, label: p.label, x: p.x, y: p.y, z: p.z, nx: p.nx, nz: p.nz, m2: p.m2 });
  const shopList = ctx.shops ? ctx.shops.list() : [];
  const barShop = shopList.find((s) => s.id === BAR_SHOP) || null, agency = shopList.find((s) => s.trade === 'agency') || null;
  const mine = (d, lead) => { if (d.kind === 'home') return d.lead === lead; const h = holder(E, d.id); return !!(h && h.lead === lead); };
  const reach = pv('shop_reach');
  function at(x, z) {
    let best = null, bd = reach * reach;
    for (let i = 0; i < doors.length; i++) { const d = doors[i], dx = x - d.x, dz = z - d.z, d2 = dx * dx + dz * dz; if (d2 < bd && dx * d.nx + dz * d.nz > -0.6) { bd = d2; best = d; } }
    return best;
  }

  // ---- the wallet (the economy's), with a plain ledger line for a let that lapses ----
  const E$ = () => ctx.economy;
  function note(lead, what) {
    const ec = E$(); if (!ec) return;
    if (ec.note) { ec.note(lead, what); return; }
    const log = ec.ledger && ec.ledger(lead); if (log) log.push({ what, c: 0, day: cal ? cal.doy : 0 });   // no amount, no debt
  }
  const wallet = (lead) => ({ money: () => (E$() ? E$().money(lead) : 0), pay: (v, what) => !!(E$() && E$().pay(lead, v, what)), earn: (v, what) => { if (E$()) E$().earn(lead, v, what); }, note: (what) => note(lead, what) });
  const say = (who, text) => { if (ctx.ui && ctx.ui.say) ctx.ui.say(who, text); };
  let version = 0;
  const changed = () => { version++; };

  // ---- the day's turn: the lets' weeks, the bar's day ----
  const dayKey = () => (cal ? cal.y * 512 + cal.m * 32 + cal.d : 0);
  let lastDay = -1;
  function turn() {
    if (!cal) return;
    const ev = dayTurn(E, cal, wallet, (y, m, d) => !!barShop && opensOn(barShop, y, m, d));
    for (const e of ev) if (e.what === 'lapse') { const p = PLACES.find((r) => r.id === e.id); if (key(ctx.active) === e.lead) say('Agency', `The let on the ${p ? p.label.toLowerCase() : e.id} has ended: the week's rent was not paid.`); }
    if (ev.length) { changed(); api.last = { what: 'turn', events: ev, day: dayNum(cal.y, cal.m, cal.d) }; }
  }

  // ---- the agency's counter (systems/shops.js item shape: stocked, label, buy) ----
  const atAgency = (shop) => shop.trade === 'agency';
  const result = (r) => { if (r.ok) changed(); api.last = { what: r.ok ? 'agency' : 'refused', line: r.line, total: r.total }; return { ok: r.ok, total: r.total, minutes: 0, line: r.line }; };
  const rentRow = (p) => ({ id: 'pr_let_' + p.id, name: `${p.label}, ${p.m2} m2`, price: null, two: false, stocked: atAgency,
    label: (lead) => { const h = holder(E, p.id); return h ? (h.lead === key(lead) ? 'yours' : 'taken') : eur(rentWeek(p.id)) + ' a week'; },
    buy: (lead) => result(rent(E, key(lead), p.id, cal, wallet(key(lead)))) });
  const buyRow = (id, name) => ({ id: 'pr_buy_' + id, name, price: null, two: false, stocked: atAgency,
    label: (lead) => { const h = holder(E, id); return h && h.how === 'own' ? (h.lead === key(lead) ? 'yours' : 'sold') : eurK(salePrice(id)); },
    buy: (lead) => result(buy(E, key(lead), id, wallet(key(lead)))) });
  if (ctx.shops && ctx.shops.sell) ctx.shops.sell('other', [...PLACES.map(rentRow), ...PLACES.map((p) => buyRow(p.id, `${p.label} to buy`)), ...(barShop ? [buyRow(BAR_ID, `${barShop.name}, a bar, to buy`)] : [])]);

  // ---- the home's panel ----
  let near = null, panel = null, sel = 0, line = '', bad = false, hold = null, dirty = true, chipKey = 0, markKey = -1, tick = 0;
  let fadeT = -1, fadeLen = 1.2, apply = null;
  const busy = () => !!((ctx.dialogue && ctx.dialogue.busy && ctx.dialogue.busy()) || (ctx.phone && ctx.phone.isOpen && ctx.phone.isOpen())
    || (ctx.interiors && ctx.interiors.busy && ctx.interiors.busy()) || (ctx.interior && ctx.interior()) || (ctx.setpieces && ctx.setpieces.running && ctx.setpieces.running())
    || (ctx.shops && ctx.shops.panel && ctx.shops.panel()));
  const stand = ctx.places && ctx.places.get ? ctx.places.get('ferry_mole') : null;
  const free = (L) => !(ctx.carNear && ctx.carNear(L)) && !(ctx.rideNear && ctx.rideNear(L)) && !(stand && Math.hypot(L.cur.x - stand.x, L.cur.z - stand.z) < 6.5)
    && !(ctx.shops && ctx.shops.near && ctx.shops.near(L.cur.x, L.cur.z));   // a shopfront's E is the shop's
  function rows() {
    const lead = key(ctx.active), C = ctx.clothes, out = [];
    const ev = eveningMinute(), restOk = restOffered(ctx.clock);
    out.push({ act: 'sleep', name: 'Sleep until morning', price: hhmm(wakeMinute()) });
    out.push({ act: 'rest', name: 'Rest until evening', price: restOk ? hhmm(ev) : 'not now' });
    if (C) {
      const w = C.wearing(lead);
      for (const id of C.owned(lead)) { const o = outfit(id); if (o) out.push({ act: 'wear', id, name: o.name, price: w === id ? 'wearing' : 'change' }); }
      out.push({ act: 'wear', id: null, name: 'Your own clothes', price: w ? 'change' : 'wearing' });
    }
    return out;
  }
  function status(d) {
    if (d.kind === 'home') return 'home';
    const h = holder(E, d.id); if (!h) return 'to let';
    if (h.how === 'own') return 'yours, owned';
    const n = E.lets[d.id].until - dayNum(cal.y, cal.m, cal.d);
    return `rented, paid ${n === 1 ? 'until tomorrow' : 'for ' + n + ' days'}`;
  }
  function openPanel(d) {
    const L = ctx.lead(); panel = d; sel = 0; line = ''; bad = false; dirty = true;
    hold = { x: L.cur.x, y: L.cur.y, z: L.cur.z, yaw: L.walker.state.yaw, L };
    if (ui) ui.show(true); api.last = { what: 'panel', id: d.id };
  }
  function closePanel() { panel = null; hold = null; if (ui) ui.show(false); }
  function fadeTo(len, fn) { fadeT = 0; fadeLen = len; apply = fn; if (ui) ui.fade(true); }
  function advance(min) { let c = ctx.clock + min; while (c >= 1440) { c -= 1440; if (cal) cal.next(); } ctx.clock = c; }

  // pending scenes of the current mission with hours: [from, to] in minutes (allocated only when asked)
  function windows() {
    const S = ctx.story; if (!S || !S.pending) return [];
    const out = [];
    for (const p of S.pending()) { const sc = p.beat && p.beat.scene && SCENES[p.beat.scene], h = sc && sc.when && sc.when.hours; if (h) out.push([h[0] * 60, h[1] * 60]); }
    return out;
  }
  function refusal(L, minutes) {
    const st = ctx.police && ctx.police.status ? ctx.police.status() : null;
    return sleepRefusal({ piece: !!(ctx.setpieces && ctx.setpieces.running && ctx.setpieces.running()), quiet: !!(ctx.story && ctx.story.quiet && ctx.story.quiet()),
      talk: !!(ctx.dialogue && ctx.dialogue.active && ctx.dialogue.active()), known: !!(st && st.known > 0), clock: ctx.clock, minutes, windows: demoSleep ? [] : windows() });
  }
  function sleep(l, until) {
    const lead = key(l), k = LEADS.indexOf(lead), L = ctx.leads[k];
    if (!L || L.car || L.ride || fadeT >= 0 || k !== ctx.active) return false;
    const d = at(L.cur.x, L.cur.z); if (!d || !mine(d, lead)) { api.last = { what: 'refused', why: 'away' }; return false; }
    const plan = sleepPlan(ctx.clock, until); if (plan.minutes < 1) return false;
    const r = refusal(L, plan.minutes);
    if (r) { line = r.why === 'scene' ? `Not now: you are expected at ${hhmm(r.at)}.` : WHY[r.why]; bad = true; dirty = true; api.last = { what: 'refused', why: r.why, at: r.at }; if (!panel) say('Home', line); return false; }
    if (!panel) openPanel(d);
    fadeTo(2.4, () => {
      for (let i = 0; i < plan.days; i++) if (cal) cal.next();
      ctx.clock = plan.end;
      line = `${WD[cal ? cal.dow : 0]} ${cal ? cal.d : ''}, ${hhmm(plan.end)}.`; bad = false; dirty = true;
      api.last = { what: 'slept', minutes: plan.minutes, days: plan.days, clock: plan.end, date: cal ? cal.key : '' };
    });
    return true;
  }
  function act() {
    const list = rows(), r = list[sel]; if (!r || fadeT >= 0) return;
    const lead = key(ctx.active); dirty = true;
    if (r.act === 'sleep') { sleep(lead, wakeMinute()); return; }
    if (r.act === 'rest') { if (r.price === 'not now') { line = 'It is not the afternoon.'; bad = true; return; } sleep(lead, eveningMinute()); return; }
    if (r.act === 'wear' && ctx.clothes) {
      if (ctx.clothes.wearing(lead) === r.id) { line = 'You have it on.'; bad = false; return; }
      const min = pv('clothes_min_change');
      fadeTo(1.2, () => { ctx.clothes.wear(lead, r.id); advance(min); line = r.id ? `Changed: ${r.name.toLowerCase()}.` : 'Back in your own clothes.'; bad = false; dirty = true; api.last = { what: 'wear', id: r.id }; });
    }
  }

  const api = {
    homes: (l) => { const lead = key(l); return doors.filter((d) => mine(d, lead)); },
    at, panel: () => panel, last: null, wake: wakeMinute(), evening: eveningMinute(),
    rent: (l, id) => result(rent(E, key(l), id, cal, wallet(key(l)))),
    buy: (l, id) => result(buy(E, key(l), id, wallet(key(l)))),
    sleep,
    list: () => [...PLACES.map((p) => ({ id: p.id, label: p.label, m2: p.m2, week: rentWeek(p.id), price: salePrice(p.id), holder: holder(E, p.id), x: p.x, z: p.z })),
      ...(barShop ? [{ id: BAR_ID, label: barShop.name, m2: 0, week: 0, price: salePrice(BAR_ID), holder: holder(E, BAR_ID), x: barShop.x, z: barShop.z }] : [])],
    estate: () => E, agency: () => agency,
    owns: (shopId) => !!(barShop && shopId === barShop.id && E.bar === key(ctx.active)),   // the played lead's own bar (the shop's chip says so)
  };
  ctx.property = api;
  if (ctx.expose) ctx.expose({ property: api, get propClock() { return ctx.clock; }, set propClock(v) { ctx.clock = v; } });

  ctx.onKey('KeyE', () => {
    if (fadeT >= 0) return;
    if (panel) { act(); return; }
    const L = ctx.lead(); if (near && L && !L.car && !L.ride && !busy() && free(L) && mine(near, key(ctx.active))) openPanel(near);
  });
  const pick = (dd) => () => { if (!panel || fadeT >= 0) return; sel = Math.max(0, Math.min(rows().length - 1, sel + dd)); line = ''; dirty = true; };
  for (const k of ['KeyW', 'ArrowUp']) ctx.onKey(k, pick(-1));
  for (const k of ['KeyS', 'ArrowDown']) ctx.onKey(k, pick(1));
  for (const k of ['KeyA', 'ArrowLeft', 'Escape']) ctx.onKey(k, () => { if (panel && fadeT < 0) closePanel(); });

  // ---- the minimap: the played lead's home, flats and bar (waypoint keys home, prop_<id>) ----
  const MARK_IDS = ['home', ...PLACES.map((p) => 'prop_' + p.id), 'prop_bar'];
  function marks() {
    if (!ctx.ui || !ctx.ui.waypoint) return;
    const k = version * 2 + ctx.active; if (k === markKey) return; markKey = k; const lead = key(ctx.active);
    for (const id of MARK_IDS) {
      let p = null;
      if (id === 'home') p = doors.find((d) => d.kind === 'home' && d.lead === lead) || null;
      else if (id === 'prop_bar') p = E.bar === lead && barShop ? barShop : null;
      else { const d = doors.find((o) => o.id === id.slice(5)); p = d && mine(d, lead) ? d : null; }
      ctx.ui.waypoint(id, p, 'home');
    }
  }

  // ---- ?propdemo: review scenes ----
  const demo = q.get('propdemo'); let demoT = demo ? 0 : -1, demoStage = 0;
  const demoSleep = demo === 'sleep';   // the review scene sleeps past the story's pending scenes (the phone needs the story on)
  function put(L, d, out, side = 0) {   // out from the door, side along the facade, facing the door
    const x = d.x + d.nx * out + d.nz * side, z = d.z + d.nz * out - d.nx * side, yaw = Math.atan2(d.x - x, d.z - z), y = ctx.isl ? Math.max(ctx.isl.height(x, z), (d.y || 0) - 1.3) : d.y || 0;
    L.walker.place(x, y + 0.15, z, yaw); L.prev = L.walker.feet(); L.cur = { ...L.prev };
    if (ctx.streamAt) ctx.streamAt(x, z);
    if (ctx.cam) { ctx.cam.yaw = yaw; ctx.cam.init = false; }
  }
  const press = (code) => { dispatchEvent(new KeyboardEvent('keydown', { code })); dispatchEvent(new KeyboardEvent('keyup', { code })); };
  function runDemo() {
    const L = ctx.lead(); if (!L || L.car || L.ride) return true;
    const lead = key(ctx.active), home = doors.find((d) => d.kind === 'home' && d.lead === lead), flat = doors.find((d) => d.id === 'harbour'), ec = E$();
    if (demo === 'home' && home) { if (demoStage === 0) { ctx.clock = 21 * 60 + 30; put(L, home, 0.4); demoStage = 1; return false; } openPanel(home); return true; }
    if (demo === 'let' && flat) { if (ec && ec.money(lead) < rentWeek('harbour')) ec.earn(lead, 200, 'Demo: savings'); api.rent(lead, 'harbour'); put(L, flat, 1.3, 1.0); return true; }
    if (demo === 'agency' && agency) {
      if (demoStage === 0) { ctx.clock = 10 * 60 + 30; put(L, { x: agency.x, y: agency.y, z: agency.z, nx: agency.nx, nz: agency.nz }, 1.6); demoStage = 1; return false; }
      if (demoStage === 1) { if (ec && !holder(E, 'harbour')) { ec.earn(lead, 100000 + 200, 'Demo: savings'); api.rent(lead, 'harbour'); api.buy(lead, BAR_ID); } demoStage = 2; return false; }   // a let and the bar: "yours" twice, two marks on the minimap
      press('KeyE'); return true;
    }
    if (demo === 'sleep' && home) {
      if (demoStage === 0) {
        if (ec) { ec.earn(lead, 100000 + 200, 'Demo: savings'); api.rent(lead, 'harbour'); api.buy(lead, BAR_ID); }
        ctx.clock = 23 * 60; put(L, home, 0.4); demoStage = 1; return false;
      }
      if (demoStage === 1 || demoStage === 2) { if (fadeT >= 0) return false; sleep(lead, demoStage === 1 ? wakeMinute() : wakeMinute() - 30); demoStage++; return false; }   // the bar pays from its first whole day
      if (demoStage === 3) { if (fadeT >= 0) return false; closePanel(); demoStage = 4; return false; }
      if (ctx.phone && ctx.phone.open) ctx.phone.open('wallet'); return true;
    }
    return true;
  }

  return {
    step(dt) {
      if (fadeT >= 0) {   // to black, the time passes, back
        fadeT += dt;
        if (apply && fadeT >= fadeLen / 2) { const f = apply; apply = null; f(); if (ui) ui.fade(false); }
        if (fadeT >= fadeLen) fadeT = -1;
      }
      if (panel && hold) { const L = hold.L; if (L !== ctx.lead() || L.car || L.ride || (busy() && fadeT < 0)) closePanel(); else L.walker.place(hold.x, hold.y, hold.z, hold.yaw); }
      if (demoT >= 0 && ctx.frames > 40 && (demoT -= dt) <= 0) { demoT = 1.2; if (runDemo()) demoT = -1; }
      tick -= dt; if (tick > 0) return; tick = 0.2;   // the door at the lead's feet and the day, five times a second
      const k = dayKey(); if (k !== lastDay) { lastDay = k; turn(); }
      const L = ctx.lead();
      near = !L || L.car || L.ride || busy() || !free(L) ? null : at(L.cur.x, L.cur.z);
    },
    hud() {
      marks();
      if (!ui) return;
      if (panel) {
        ui.chip(''); chipKey = 0;
        if (dirty || ctx.frames % 60 === 0) {
          const r = rows(); if (sel >= r.length) sel = r.length - 1;
          ui.render({ name: panel.label, label: status(panel), status: hhmm(ctx.clock), money: E$() ? eur(E$().money(ctx.active)) : '-', line, bad,
            rows: r.map((o, i) => ({ name: o.name, price: o.price, sel: i === sel })), hint: '<b>W S</b> choose · <b>E</b> do · <b>A</b> leave' });
          dirty = false;
        }
        return;
      }
      const ck = near ? ((doors.indexOf(near) + 1) * 1e6 + version) * 2 + ctx.active : 0, lead = key(ctx.active);
      if (ck === chipKey) return; chipKey = ck;
      if (!near) { ui.chip(''); return; }
      const own = mine(near, lead), h = near.kind === 'flat' ? holder(E, near.id) : null;
      const what = near.kind === 'home' ? (own ? 'Home' : 'a home') : own ? 'Your flat' : h ? 'let' : `to let, ${eur(rentWeek(near.id))} a week${agency ? ' at ' + agency.name : ''}`;
      ui.chip(own ? `<span class="key">E</span>${what} · ${near.label} · <em>${status(near)}</em>` : `${near.label} · <em>${what}</em>`);
    },
    stats: () => ({ propLets: Object.keys(E.lets).length, propOwned: Object.keys(E.own).length + (E.bar ? 1 : 0) }),
    save: () => ({ property: saveEstate(E) }),
    load(data) { if (!data.property) return; E = loadEstate(data.property); changed(); lastDay = -1; },
  };
}
