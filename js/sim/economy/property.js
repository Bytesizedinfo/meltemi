// Homes, lets and property: what a let costs a week, what a flat or the bar costs to buy, the week's charge and the
// lapse, the bar's day, and the rule for sleeping. Pure module (runs under Node). The places are baked in
// data/property.js by pickPlaces / pickBar; prices are rows of data/prices.js.
//   rentWeek(id) -> euros a week, to the cent: rent_month x (m2 / prop_rent_ref_m2) x prop_loc_<area> over the weeks in
//     a month (the Gregorian year's 365.2425 days / 7 / 12); salePrice(id) -> home_m2 x m2; BAR_ID; barNet() -> the bar's
//     net income on a day it opens: bar_takings x prop_bar_margin, to the cent; place(id) -> the PLACES row
//   dayNum(y, m, d) -> the day's number (days since 1 January of year 1): a let's weeks count in these
//   createEstate() -> E { v, lets: { id: { lead, until (day number the paid weeks run to) } }, own: { id: lead },
//     bar: lead | null, barDay (the day it was bought: it pays from the next), day, ymd [y, m, d] (the last day turned) }; saveEstate(E) -> JSON-able; loadEstate(o) -> E
//   holder(E, id) -> { lead, how: 'let' | 'own' } | null
//   rent(E, lead, id, date, w) / buy(E, lead, id | BAR_ID, w) -> { ok, total, line }  w { money(), pay(eur, what) }:
//     a week paid in advance from the wallet; a flat or the bar bought outright (an owned flat has no rent and cannot
//     lapse); refused when short or when the other lead holds it
//   dayTurn(E, date, w(lead) -> { pay, earn, note }, barOpen(y, m, d)) -> [events]: from the last day turned to date, day
//     by day: the bar's owner earns barNet() for each whole day owned that ended, on which it opened; each let whose paid weeks have
//     run out pays the next week, or lapses (a note on its holder's ledger, no debt). events [{ what: 'rent' | 'lapse' |
//     'bar', id, lead, eur }]. A calendar set back only moves the day on.
//   opensOn(shop, y, m, d) -> the shop keeps hours that day (js/sim/world/lighting.js dayWindows with its offset)
//   wakeMinute() -> "morning": the first five minutes after 03:00 when fewer than half the people are asleep
//     (js/sim/daily.js, Italy's time-use survey); eveningMinute() -> prop_evening; restOffered(clock) -> bool
//   sleepPlan(clock, until) -> { minutes, days, end }: to the next time the clock reads `until` (days: midnights crossed)
//   sleepRefusal({ piece, quiet, talk, known, clock, minutes, windows: [[from, to] minutes of a pending scene] })
//     -> null or { why: 'piece' | 'quiet' | 'talk' | 'police' | 'scene', at (the scene's minute) }: a set piece runs, a
//     procession window is on, a conversation, the police know where the lead is, or a pending scene's window would
//     close while the lead sleeps (its end, today's or tomorrow's, falls inside the sleep)
//   pickPlaces(buildings, isl, shops, storyPoints, anchors) / pickBar(shops, storyPoints): the rules that baked
//     data/property.js (below)
import { register, C, P, pv } from '../params.js';
import { price } from './prices.js';
import { frontDoors } from './jobs.js';
import { addDays, dayOfYear } from '../calendar.js';
import { asleepShare } from '../daily.js';   // also registers eurostat_tus
import { dayCode, dayWindows } from '../world/lighting.js';
import { AREAS, PLACES, BAR } from '../../../data/property.js';

register({}, {
  prop_net_share: C(0.8, '', 'quifinanza_islands', 'ESTIMATE: the usable floor of a storey as a share of its footprint (outer walls and the stair): not measured', [0.7, 0.9]),
  prop_rent_ref_m2: C(82.5, 'm2', 'quifinanza_islands', 'ESTIMATE: the floor area the research\'s monthly rents are for: the raw notes\' listings were flats of 70-95 m2 (aggregators the report does not cite); the middle', [70, 95]),
  prop_bar_margin: C(0.15, '', 'businessonline_bar', 'ESTIMATE: the share of a day\'s takings the owner keeps as net income: the guides give turnover and running costs, no margin', [0.05, 0.25]),
  prop_evening: C(18, 'h', 'eurostat_tus', 'ESTIMATE (design): resting "until evening" ends at this hour', [17, 20]),
  prop_rest_from: C(60, 'min', 'eurostat_tus', 'ESTIMATE (design): a rest until evening is offered from this long before the morning hour (an early riser lies down again)', [0, 120]),
  prop_rest_min: C(30, 'min', 'eurostat_tus', 'ESTIMATE (design): a rest until evening is offered while at least this much of it is left', [10, 60]),
  prop_story_gap: C(30, 'm', 'realadvisor_procida', 'ESTIMATE (design): a let\'s door is at least this far from every story place and the story\'s own lets', [20, 60]),
  prop_door_road: C(2, 'm', 'realadvisor_procida', "ESTIMATE (design): a let's street door is at most this far outside a street's or lane's edge (a country house stands back from its road; its door a metre out is 1.5 m from the edge)", [1, 3]),
  prop_shop_gap: C(8, 'm', 'realadvisor_procida', 'ESTIMATE (design): no shopfront within this of a let\'s door, so E there is the door\'s', [5, 15]),
  ...Object.fromEntries(AREAS.map((a) => ['prop_loc_' + a.id, C(a.loc[0], '', 'realadvisor_procida', a.loc[3], [a.loc[1], a.loc[2]])])),
});
// each flat's floor: its footprint (over all floors for a whole house) times the net share; the range is the net share's
const NS = P.prop_net_share.range;
register({}, Object.fromEntries(PLACES.map((p) => ['prop_area_' + p.id, C(p.m2, 'm2', 'quifinanza_islands', `ESTIMATE: the floor of building ${p.b} (${p.label}): ${p.gross} m2 of footprint${AREAS.find((a) => a.id === p.area).whole ? ' over all its floors' : ''} times prop_net_share`, [Math.floor(p.gross * NS[0]), Math.ceil(p.gross * NS[1])])])));

const WEEKS_MONTH = 365.2425 / 7 / 12;
const cent = (v) => Math.round(v * 100) / 100;
export const BAR_ID = 'bar';
export const PLACE_IDS = PLACES.map((p) => p.id);
export const place = (id) => PLACES.find((p) => p.id === id) || null;
export function rentWeek(id) {
  const p = place(id); if (!p) return 0;
  return cent(price('rent_month') * (pv('prop_area_' + id) / pv('prop_rent_ref_m2')) * pv('prop_loc_' + p.area) / WEEKS_MONTH);
}
export const salePrice = (id) => (id === BAR_ID ? price('bar_buy') : place(id) ? Math.round(price('home_m2') * pv('prop_area_' + id)) : 0);
export const barNet = () => cent(price('bar_takings') * pv('prop_bar_margin'));

export function dayNum(y, m, d) { const p = y - 1; return p * 365 + Math.floor(p / 4) - Math.floor(p / 100) + Math.floor(p / 400) + dayOfYear(y, m, d); }

// ---- the estate ----
export const createEstate = () => ({ v: 1, lets: {}, own: {}, bar: null, barDay: 0, day: 0, ymd: null });
export function holder(E, id) {
  if (id === BAR_ID) return E.bar ? { lead: E.bar, how: 'own' } : null;
  if (E.own[id]) return { lead: E.own[id], how: 'own' };
  if (E.lets[id]) return { lead: E.lets[id].lead, how: 'let' };
  return null;
}
const eur = (v) => 'EUR ' + v.toFixed(2);
export function rent(E, lead, id, date, w) {
  const p = place(id), h = holder(E, id); if (!p) return { ok: false, total: 0, line: 'No such flat.' };
  const total = rentWeek(id);
  if (h && h.lead === lead) return { ok: false, total, line: h.how === 'own' ? 'It is yours already.' : 'You rent it already: the week is paid as it comes.' };
  if (h) return { ok: false, total, line: 'Taken: someone else has it.' };
  if (w.money() < total - 1e-9) return { ok: false, total, line: `Not enough money: a week is ${eur(total)} in advance, you have ${eur(w.money())}.` };
  w.pay(total, `Rent: ${p.label}, a week`);
  E.lets[id] = { lead, until: dayNum(date.y, date.m, date.d) + 7 };
  return { ok: true, total, line: `${p.label}: ${eur(total)} paid for the week. The key is yours.` };
}
export function buy(E, lead, id, w) {
  const bar = id === BAR_ID, p = bar ? null : place(id); if (!bar && !p) return { ok: false, total: 0, line: 'No such place.' };
  const h = holder(E, id), total = salePrice(id), name = bar ? 'The bar' : p.label;
  if (h && h.how === 'own') return { ok: false, total, line: h.lead === lead ? 'It is yours already.' : 'Sold.' };
  if (h && h.lead !== lead) return { ok: false, total, line: 'Let to someone else: not for sale now.' };
  if (w.money() < total - 1e-9) return { ok: false, total, line: `Not enough money: ${eur(total)}, you have ${eur(w.money())}.` };
  w.pay(total, bar ? 'Bought the bar' : `Bought: ${p.label}`);
  if (bar) { E.bar = lead; E.barDay = E.day; } else { E.own[id] = lead; delete E.lets[id]; }
  return { ok: true, total, line: `${name} is yours.` };
}

const YMD = [0, 0, 0];
export function dayTurn(E, date, w, barOpen) {
  const target = dayNum(date.y, date.m, date.d), ev = [];
  if (!E.ymd || target <= E.day || target - E.day > 400) { E.day = target; E.ymd = [date.y, date.m, date.d]; return ev; }   // first turn, a calendar set back, or a jump of more than a year
  while (E.day < target) {
    const [y, m, d] = E.ymd;
    if (E.bar && E.day > E.barDay && barOpen(y, m, d)) { const v = barNet(); w(E.bar).earn(v, "The bar: yesterday's takings, net"); ev.push({ what: 'bar', id: BAR_ID, lead: E.bar, eur: v }); }
    addDays(y, m, d, 1, YMD); E.ymd = [YMD[0], YMD[1], YMD[2]]; E.day++;
    for (const id of Object.keys(E.lets)) {
      const L = E.lets[id]; if (E.day < L.until) continue;
      const v = rentWeek(id), p = place(id), W = w(L.lead);
      if (W.pay(v, `Rent: ${p ? p.label : id}, a week`)) { L.until += 7; ev.push({ what: 'rent', id, lead: L.lead, eur: v }); }
      else { W.note(`Let ended: ${p ? p.label : id} (the week's ${eur(v)} not paid)`); delete E.lets[id]; ev.push({ what: 'lapse', id, lead: L.lead, eur: 0 }); }
    }
  }
  return ev;
}
export const saveEstate = (E) => JSON.parse(JSON.stringify(E));
export function loadEstate(o) {
  const E = createEstate(); if (!o || o.v !== 1) return E;
  for (const [id, L] of Object.entries(o.lets || {})) if (place(id) && L && (L.lead === 'lena' || L.lead === 'nico')) E.lets[id] = { lead: L.lead, until: L.until | 0 };
  for (const [id, l] of Object.entries(o.own || {})) if (place(id) && (l === 'lena' || l === 'nico')) E.own[id] = l;
  E.bar = o.bar === 'lena' || o.bar === 'nico' ? o.bar : null; E.barDay = o.barDay | 0;
  E.day = o.day | 0; E.ymd = Array.isArray(o.ymd) && o.ymd.length === 3 ? o.ymd.map((v) => v | 0) : null;
  return E;
}

// ---- the bar's days ----
const SW = new Float64Array(8);
export function opensOn(s, y, m, d) {
  const n = dayWindows(s.kind, s.cls, dayCode(y, m, d), SW);
  for (let k = 0; k < n; k++) if (SW[2 * k + 1] * 60 - s.off > SW[2 * k] * 60 + s.off) return true;
  return false;
}

// ---- sleep ----
let WAKE = -1;
export function wakeMinute() {
  if (WAKE < 0) { let t = 180; while (t < 720 && asleepShare(t) >= 0.5) t += 5; WAKE = t; }
  return WAKE;
}
export const eveningMinute = () => Math.round(pv('prop_evening') * 60);
// a rest until evening is offered from prop_rest_from before morning until prop_rest_min before evening
export const restOffered = (clock) => clock >= wakeMinute() - pv('prop_rest_from') && clock < eveningMinute() - pv('prop_rest_min');
export function sleepPlan(clock, until) {
  const c = ((clock % 1440) + 1440) % 1440, minutes = (((until - c) % 1440) + 1440) % 1440;
  return { minutes, days: Math.floor((c + minutes) / 1440), end: (c + minutes) % 1440 };
}
export function sleepRefusal(o) {
  if (o.piece) return { why: 'piece' };
  if (o.quiet) return { why: 'quiet' };
  if (o.talk) return { why: 'talk' };
  if (o.known) return { why: 'police' };
  const a = o.clock, b = o.clock + o.minutes;
  for (const wdw of o.windows || []) for (let k = -1; k <= 1; k++) { const end = wdw[1] + k * 1440; if (end >= a && end < b) return { why: 'scene', at: wdw[0] }; }
  return null;
}

// ---- the rules that baked data/property.js ----
// The four flats: each area's street door from frontDoors (one a metre out from every front door) that is on a street
// or lane (isl.road excess under prop_door_road), in a building of the area's kinds with at least its floors and no shopfront, with no
// shop opening within prop_shop_gap and no story point (a place, a story let) within prop_story_gap, not taken by an
// area before it; the one nearest the area's anchor, or the highest above the sea. anchors(area) -> { x, z } | null.
// doorOf(b) -> [x, z] | null is the door the facade really draws on the front wall (js/render/facades.js streetDoor):
// with it a building whose front has no door is passed over and the point stands a metre out from that door, so the
// prompt appears at a door and not at a plain wall.
export function pickPlaces(buildings, isl, shops, story, anchors, doorOf = null) {
  const fb = buildings.filter((b) => b.open === undefined || (b.open & 1)), D = frontDoors(buildings), out = [], used = new Set();
  const sg = pv('prop_story_gap'), hg = pv('prop_shop_gap'), rg = pv('prop_door_road'), share = pv('prop_net_share');
  for (const A of AREAS) {
    const at = A.highest ? null : anchors(A); let best = null, bv = Infinity;
    for (let i = 0; i < fb.length; i++) {
      const b = fb[i]; let x = D[2 * i], z = D[2 * i + 1];
      if (used.has(b.id) || b.shops || !A.kinds.includes(b.kind) || b.floors < A.minFloors) continue;
      if (doorOf) { const d = doorOf(b); if (!d) continue; x = d[0] + Math.sin(b.yaw); z = d[1] + Math.cos(b.yaw); }
      const r = isl.road(x, z); if (!r || !(r.excess < rg)) continue;
      if (shops.some((s) => Math.hypot(s.x - x, s.z - z) < hg) || story.some((p) => Math.hypot(p[0] - x, p[1] - z) < sg)) continue;
      const v = A.highest ? -isl.height(x, z) : Math.hypot(x - at.x, z - at.z);
      if (v < bv) { bv = v; best = { b, x, z }; }
    }
    if (!best) continue;
    const { b, x, z } = best, gross = Math.round(b.w * b.d * (A.whole ? b.floors : 1) * 10) / 10;
    used.add(b.id);
    out.push({ id: A.id, area: A.id, label: A.label, b: b.id, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, nx: Math.round(Math.sin(b.yaw) * 1e4) / 1e4, nz: Math.round(Math.cos(b.yaw) * 1e4) / 1e4, y: Math.round(isl.height(x, z) * 100) / 100, gross, m2: Math.round(gross * share) });
  }
  return out;
}
// the bar for sale: the town's bar (kind 4) nearest the harbour zone's centre with no story point within prop_story_gap
export function pickBar(shops, story, centre) {
  let best = null, bd = Infinity; const sg = pv('prop_story_gap');
  for (const s of shops) {
    if (s.kind !== 4 || story.some((p) => Math.hypot(p[0] - s.x, p[1] - s.z) < sg)) continue;
    const d = Math.hypot(s.x - centre.x, s.z - centre.z); if (d < bd) { bd = d; best = s; }
  }
  return best ? best.id : null;
}
export { BAR as BAR_SHOP };
