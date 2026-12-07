// Property tests (js/sim/economy/property.js, data/property.js): the rent a week from the research's monthly rent, the
// prices from its price per square metre and the bar's purchase price, a let's week paid and a let lapsed without debt,
// the bar's net income inside its registered range and only on days it opens, sleep moving the calendar by the right
// days with the story told once per day, every refusal of sleep, a save and load half-way through a let's week, the
// baked places and the agency against their rules, and every registry id covered.
import { P, pv } from '../sim/params.js';
import { price } from '../sim/economy/prices.js';
import { PLACE_IDS, BAR_ID, place, rentWeek, salePrice, barNet, dayNum, createEstate, holder, rent, buy, dayTurn, saveEstate, loadEstate,
  opensOn, wakeMinute, eveningMinute, restOffered, sleepPlan, sleepRefusal, pickPlaces, pickBar } from '../sim/economy/property.js';
import { asleepShare } from '../sim/daily.js';
import { createWallet, money, owed, pay, earn, ledger } from '../sim/economy/wallet.js';
import { createCalendar } from '../sim/calendar.js';
import { dayCode, dayWindows } from '../sim/world/lighting.js';
import { createState } from '../sim/social/state.js';
import { passDays } from '../sim/social/relations.js';
import { buildShops } from '../sim/economy/shops.js';
import { SCENES } from '../../data/dialogue/index.js';
import { FEATURES } from '../../data/dialogue/state.js';
import { AREAS, PLACES, BAR, HOMES } from '../../data/property.js';
import { AGENCY } from '../../data/shops.js';
import { DRESSING } from '../../data/dressing.js';
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { shopLights, streetDoor } from '../render/facades.js';

let WORLD = null;
const world = () => WORLD || (WORLD = (() => { const buildings = unpackTown(TOWN); return { isl: buildIsland(ISLAND), buildings, shops: buildShops(shopLights(buildings)) }; })());
const AREA_IDS = PLACE_IDS.map((id) => 'prop_area_' + id), LOC_IDS = AREAS.map((a) => 'prop_loc_' + a.id);
const WEEKS_MONTH = 365.2425 / 7 / 12;
const purse = (W, k) => ({ money: () => money(W, k), pay: (v, what) => pay(W, k, v, what) });
const books = (W) => (k) => ({ pay: (v, what) => pay(W, k, v, what), earn: (v, what) => { earn(W, k, v, what); }, note: (what) => { ledger(W, k).push({ what, c: 0, day: W.day }); } });
const D = (y, m, d) => ({ y, m, d });
const next = (c) => { const cal = createCalendar(c.y, c.m, c.d); cal.next(); return D(cal.y, cal.m, cal.d); };
const after = (c, n) => { let x = c; for (let i = 0; i < n; i++) x = next(x); return x; };
const open = () => true;

export const TESTS_PROPERTY = [
  {
    name: 'property_rent_week', tag: 'S', covers: ['eur_rent_month', 'prop_rent_ref_m2', ...LOC_IDS, ...AREA_IDS],
    run() {
      // a week's rent: the research's 800-950 a month (middle 875) for a flat of the reference area, scaled by the
      // flat's area and its location factor, over the 4.348 weeks of a month
      const bad = [], rows = {};
      for (const id of PLACE_IDS) {
        const p = place(id), want = Math.round(price('rent_month') * (pv('prop_area_' + id) / pv('prop_rent_ref_m2')) * pv('prop_loc_' + p.area) / WEEKS_MONTH * 100) / 100;
        const lo = 800 * (p.m2 / 95) * P['prop_loc_' + p.area].range[0] / WEEKS_MONTH, hi = 950 * (p.m2 / 70) * P['prop_loc_' + p.area].range[1] / WEEKS_MONTH;
        rows[id] = rentWeek(id);
        if (Math.abs(rentWeek(id) - want) > 0.005 || !(rentWeek(id) > lo && rentWeek(id) < hi)) bad.push(id);
      }
      const ref = Math.round(price('rent_month') / WEEKS_MONTH * 100) / 100;   // a reference flat at factor 1: 875 / 4.348 = 201.24
      const ok = price('rent_month') >= 800 && price('rent_month') <= 950 && Math.abs(ref - 201.24) < 0.01 && P.eur_rent_month.range[0] === 800 && P.eur_rent_month.range[1] === 950;
      return { pass: !bad.length && ok, info: { weekly: rows, reference: ref, bad } };
    },
  },
  {
    name: 'property_sale_prices', tag: 'S', covers: ['eur_home_m2', 'eur_bar_buy', 'prop_net_share', ...AREA_IDS],
    run() {
      // a flat: the research's EUR 3,524 per m2 times its floor; the floor: the footprint times the net share, inside its
      // registered range; the bar: the guide's EUR 100,000
      const bad = [], rows = {};
      for (const p of PLACES) {
        const a = P['prop_area_' + p.id];
        rows[p.id] = { m2: p.m2, price: salePrice(p.id) };
        if (salePrice(p.id) !== Math.round(3524 * p.m2) || price('home_m2') !== 3524) bad.push(p.id + ' price');
        if (p.m2 !== Math.round(p.gross * pv('prop_net_share')) || a.v !== p.m2 || !(p.m2 >= a.range[0] && p.m2 <= a.range[1])) bad.push(p.id + ' area');
      }
      if (salePrice(BAR_ID) !== 100000) bad.push('bar');
      return { pass: !bad.length && PLACES.length === 4, info: { rows, bar: salePrice(BAR_ID), bad } };
    },
  },
  {
    name: 'property_week_paid_and_lapsed', tag: 'F', covers: ['eur_rent_month'],
    run() {
      // a week in advance; at the end of the week the next is paid; when it cannot be, the let lapses with a ledger line
      // and no debt; an owned flat is never charged
      // (Lena starts with two weeks' rent and EUR 50 over, whatever the baked flat costs)
      const wk = rentWeek('harbour'), start = Math.round((2 * wk + 50) * 100) / 100, E = createEstate(), W = createWallet({ lena: start, nico: 400000 }), d0 = D(2026, 4, 6);
      dayTurn(E, d0, books(W), open);
      const r1 = rent(E, 'lena', 'harbour', d0, purse(W, 'lena')), m1 = money(W, 'lena');
      const taken = rent(E, 'nico', 'harbour', d0, purse(W, 'nico'));
      let charges = 0;
      for (let i = 1; i <= 6; i++) charges += dayTurn(E, after(d0, i), books(W), open).filter((e) => e.what === 'rent').length;
      const ev7 = dayTurn(E, after(d0, 7), books(W), open), m7 = money(W, 'lena');
      pay(W, 'lena', money(W, 'lena') - 10, 'Spent elsewhere');
      const ev14 = dayTurn(E, after(d0, 14), books(W), open), L = ledger(W, 'lena'), last = L[L.length - 1];
      // nico buys the hill house: no rent ever
      const b = buy(E, 'nico', 'hill', purse(W, 'nico')), mn = money(W, 'nico');
      for (let i = 15; i <= 40; i++) dayTurn(E, after(d0, i), books(W), open);
      const pass = r1.ok && Math.abs(start - m1 - wk) < 0.005 && !taken.ok && charges === 0 && ev7.length === 1 && ev7[0].what === 'rent' && Math.abs(m1 - m7 - wk) < 0.005
        && ev14.length === 1 && ev14[0].what === 'lapse' && !E.lets.harbour && owed(W, 'lena') === 0 && money(W, 'lena') === 10 && last.c === 0 && /Let ended/.test(last.what)
        && b.ok && holder(E, 'hill').how === 'own' && money(W, 'nico') === mn && Math.abs(400000 - mn - salePrice('hill')) < 0.005;
      return { pass, info: { week: wk, first: r1.line, taken: taken.line, day7: ev7, day14: ev14, last, owed: owed(W, 'lena'), nicoAfterHill: mn } };
    },
  },
  {
    name: 'property_bar_income', tag: 'S', covers: ['eur_bar_takings', 'prop_bar_margin'],
    run() {
      // the net a day: the takings estimate times the margin, inside both registered ranges; paid for each whole day owned
      // that the bar opened, and not on a day it keeps no hours (a small shop's Sunday stands in for a closed day)
      const tk = P.eur_bar_takings, mg = P.prop_bar_margin, net = barNet();
      const inRange = net >= tk.range[0] * mg.range[0] && net <= tk.range[1] * mg.range[1] && Math.abs(net - Math.round(price('bar_takings') * pv('prop_bar_margin') * 100) / 100) < 0.005;
      const { shops } = world(), bar = shops.find((s) => s.id === BAR);
      const SW = new Float64Array(8), closedSunday = { kind: 2, cls: 1, off: 0 }, sunday = D(2026, 7, 19);
      const shut = dayWindows(2, 1, dayCode(2026, 7, 19), SW) === 0 && !opensOn(closedSunday, 2026, 7, 19) && opensOn(closedSunday, 2026, 7, 20);
      const run = (shop, from, days) => {
        const E = createEstate(), W = createWallet({ lena: 100000 }); dayTurn(E, from, books(W), (y, m, d) => opensOn(shop, y, m, d));
        buy(E, 'lena', BAR_ID, purse(W, 'lena')); const m0 = money(W, 'lena'), paid = [];
        for (let i = 1; i <= days; i++) paid.push(dayTurn(E, after(from, i), books(W), (y, m, d) => opensOn(shop, y, m, d)).filter((e) => e.what === 'bar').length);
        return { paid, earned: Math.round((money(W, 'lena') - m0) * 100) / 100 };
      };
      const real = bar ? run(bar, D(2026, 7, 13), 8) : null;          // bought on a Monday: Tuesday to the next Monday paid
      const fake = run(closedSunday, D(2026, 7, 16), 4);              // bought on a Thursday: Friday, Saturday, (Sunday shut), Monday
      const pass = inRange && shut && !!bar && real.paid.join('') === '01111111' && Math.abs(real.earned - 7 * net) < 0.005 && fake.paid.join('') === '0110' && Math.abs(fake.earned - 2 * net) < 0.005;
      return { pass, info: { net, range: [tk.range[0] * mg.range[0], tk.range[1] * mg.range[1]], bar: bar && bar.name, real, closedShop: fake, sundayShut: shut } };
    },
  },
  {
    name: 'property_sleep_calendar', tag: 'F', covers: ['prop_evening'],
    run() {
      // morning: the first five minutes after 03:00 when fewer than half the people are asleep (Italy's time-use survey);
      // sleeping from 21:00 crosses one midnight: the calendar moves one day, and the story's rule (systems/story.js:
      // the calendar's day changed -> passDays(S, 1)) tells the story once; from 03:00 it moves no day; resting until
      // evening from noon ends at prop_evening
      const wake = wakeMinute(), wakeOk = asleepShare(wake) < 0.5 && asleepShare(wake - 5) >= 0.5 && wake > 360 && wake < 480;
      const cal = createCalendar(2026, 4, 30), S = createState(), key = () => cal.y * 512 + cal.m * 32 + cal.d;
      let lastDay = key(); const story = () => { const k = key(); if (k !== lastDay) passDays(S, 1); lastDay = k; };
      const apply = (clock, until) => { const p = sleepPlan(clock, until); for (let i = 0; i < p.days; i++) cal.next(); story(); story(); return p; };
      const d0 = S.day, a = apply(21 * 60, wake), d1 = S.day, date1 = cal.key;
      const b = apply(3 * 60, wake), d2 = S.day, date2 = cal.key;
      const c = sleepPlan(12 * 60, eveningMinute());
      const pass = wakeOk && a.days === 1 && a.end === wake && a.minutes === 1440 - 21 * 60 + wake && date1 === '2026-05-01' && d1 === d0 + 1
        && b.days === 0 && b.minutes === wake - 180 && date2 === '2026-05-01' && d2 === d1 && c.days === 0 && c.end === 18 * 60;
      return { pass, info: { wake, plan21: a, date1, storyDays: [d0, d1, d2], plan03: b, rest: c } };
    },
  },
  {
    name: 'property_sleep_refused', tag: 'F', covers: [],
    run() {
      // each refusal on its own, then a pending scene: m01_teresa (05:30-06:00) is missed by sleeping from 23:00 to the
      // morning, not by sleeping from 06:10 (it is over) nor by resting from noon to the evening
      const wake = wakeMinute(), base = { piece: false, quiet: false, talk: false, known: false, clock: 23 * 60, minutes: sleepPlan(23 * 60, wake).minutes, windows: [] };
      const why = (o) => { const r = sleepRefusal({ ...base, ...o }); return r ? r.why : null; };
      const h = SCENES.m01_teresa.when.hours, win = [[h[0] * 60, h[1] * 60]];
      const cases = { none: why({}), piece: why({ piece: true }), quiet: why({ quiet: true }), talk: why({ talk: true }), police: why({ known: true }), scene: why({ windows: win }),
        over: why({ windows: win, clock: 6 * 60 + 10, minutes: sleepPlan(6 * 60 + 10, 18 * 60).minutes }), rest: why({ windows: win, clock: 12 * 60, minutes: sleepPlan(12 * 60, eveningMinute()).minutes }) };
      const at = sleepRefusal({ ...base, windows: win });
      const pass = cases.none === null && cases.piece === 'piece' && cases.quiet === 'quiet' && cases.talk === 'talk' && cases.police === 'police' && cases.scene === 'scene' && at.at === 330 && cases.over === null && cases.rest === null;
      return { pass, info: cases };
    },
  },
  {
    name: 'property_save_load', tag: 'F', covers: [],
    run() {
      // a let rented on day 0, saved on day 3 (a JSON round trip), loaded: day 7 charges the next week once, not before
      const E = createEstate(), W = createWallet({ lena: 1000 }), d0 = D(2026, 6, 1);
      dayTurn(E, d0, books(W), open); rent(E, 'lena', 'oldtown', d0, purse(W, 'lena')); buy(E, 'lena', BAR_ID, { money: () => 1e9, pay: () => true });
      for (let i = 1; i <= 3; i++) dayTurn(E, after(d0, i), books(W), open);
      const saved = JSON.parse(JSON.stringify(saveEstate(E))), F = loadEstate(saved), m3 = money(W, 'lena');
      const evs = []; for (let i = 4; i <= 7; i++) evs.push(dayTurn(F, after(d0, i), books(W), open).filter((e) => e.what === 'rent').length);
      const pass = F.lets.oldtown && F.lets.oldtown.lead === 'lena' && F.lets.oldtown.until === dayNum(2026, 6, 15) && evs.join('') === '0001' && F.bar === 'lena' && F.barDay === E.barDay
        && Math.abs(m3 - money(W, 'lena') - rentWeek('oldtown') + 4 * barNet()) < 0.005 && loadEstate(null).bar === null && !loadEstate({ v: 1, lets: { nowhere: { lead: 'lena', until: 3 } } }).lets.nowhere;
      return { pass, info: { saved, charges: evs, until: F.lets.oldtown && F.lets.oldtown.until } };
    },
  },
  {
    name: 'property_bake_current', tag: 'F', covers: ['prop_story_gap', 'prop_shop_gap', 'prop_door_road', 'prop_net_share'],
    run() {
      // data/property.js is what the rules give on today's town (re-bake: node tools/bake_property.mjs --write); one shop is the
      // estate agent: the untyped shop nearest the harbour zone's centre other than a hairdresser or pharmacy; the homes
      // are story places
      const { isl, buildings, shops } = world();
      const story = []; for (const p of Object.values(DRESSING.places)) { story.push([p.x, p.z]); for (const l of p.lets || []) story.push([l.x, l.z]); }
      const anchors = (A) => (A.zone ? ISLAND.zones.find((z) => z.name === A.zone) : A.feature ? FEATURES[A.feature] : null);
      const now = pickPlaces(buildings, isl, shops, story, anchors, streetDoor), centre = ISLAND.zones.find((z) => z.name === AGENCY.near), bar = pickBar(shops, story, centre);
      const same = JSON.stringify(now) === JSON.stringify(PLACES) && bar === BAR;
      const ag = shops.filter((s) => s.trade === 'agency'), d = (s) => Math.hypot(s.x - centre.x, s.z - centre.z);
      const nearer = ag.length === 1 ? shops.filter((s) => s.type === 'other' && s.trade !== 'hairdresser' && s.trade !== 'pharmacy' && s !== ag[0] && d(s) < d(ag[0])) : [1];
      const homes = Object.values(HOMES).every((id) => DRESSING.places[id]);
      const apart = PLACES.every((p, i) => PLACES.every((q, j) => i === j || Math.hypot(p.x - q.x, p.z - q.z) > 100));
      // each flat stands a metre out from a door its building's facade really draws (the far box draws the same one)
      const doorErr = PLACES.map((p) => { const b = buildings.find((q) => q.id === p.b), d = b && streetDoor(b); return d ? Math.round(Math.hypot(d[0] + p.nx - p.x, d[1] + p.nz - p.z) * 1000) / 1000 : 99; });
      const doors = doorErr.every((e) => e < 0.02);
      const pass = doors && same && ag.length === 1 && ag[0].type === 'other' && /^(Immobiliare|Agenzia Immobiliare) /.test(ag[0].name) && !nearer.length && homes && apart;
      return { pass, info: { same, places: now.map((p) => `${p.id} b${p.b} ${p.m2} m2`), doorErr, bar, agency: ag.map((s) => `${s.id} ${s.name} ${Math.round(d(s))} m`), homes, apart, fix: same ? undefined : 'node tools/bake_property.mjs --write' } };
    },
  },
  {
    name: 'property_rest_offered', tag: 'F', covers: ['prop_rest_from', 'prop_rest_min'],
    run() {
      // a rest until evening: offered from prop_rest_from before the morning hour until prop_rest_min before evening, not at night
      const w = wakeMinute(), e = eveningMinute(), a = pv('prop_rest_from'), b = pv('prop_rest_min');
      const pass = restOffered(w - a) && !restOffered(w - a - 1) && restOffered(12 * 60) && restOffered(e - b - 1) && !restOffered(e - b) && !restOffered(23 * 60) && !restOffered(60);
      return { pass, info: { from: w - a, until: e - b } };
    },
  },
];
