// Economy tests (js/sim/economy): the wallet in cents, the story's purse through it, the price table and the taxi
// tariff against the research's own arithmetic, fines charged and owed, the two jobs' state machines, the bots' shifts
// on the real street graph against the hourly wage, and a save in the middle of a fare.
import { P, SRC, pv } from '../sim/params.js';
import { createWallet, carryOver, restoreWallet, money, owed, pay, earn, owe, ledger, bindWallet, LEDGER_MAX } from '../sim/economy/wallet.js';
import { price, PRICE_IDS, taxiFare, taxiCrossover } from '../sim/economy/prices.js';
import { createJob, restoreJob, stepJob, workShift, frontDoors, deliveryTime, isCrash } from '../sim/economy/jobs.js';
import { createState, restore, snapshot } from '../sim/social/state.js';
import { apply, test } from '../sim/social/relations.js';
import { SCENES } from '../../data/dialogue/index.js';
import { FEATURES } from '../../data/dialogue/state.js';
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { buildLanes } from '../sim/traffic/lanes.js';

let WORLD = null;
const world = () => WORLD || (WORLD = (() => { const isl = buildIsland(ISLAND), buildings = unpackTown(TOWN), G = buildLanes(isl, { buildings }); return { G, doors: frontDoors(buildings, (x, z) => G.laneAt(x, z), 6) }; })());
const DEPOTS = [[FEATURES.marisa_bar.x, FEATURES.marisa_bar.z], [FEATURES.cold_stores.x, FEATURES.cold_stores.z]];
const EUR_IDS = PRICE_IDS.map((id) => 'eur_' + id);
const JOB_IDS = ['job_near', 'job_stopped', 'taxi_fares_peak', 'taxi_pick_r', 'taxi_trip_min', 'taxi_trip_max', 'deliv_r_min', 'deliv_r_max', 'deliv_speed', 'deliv_detour', 'deliv_handle', 'deliv_tip', 'deliv_early', 'job_hour_ratio', 'bot_speed_share'];
// every money effect (`do`) and money test (`if`) in a scene's nodes and choices
function moneyIn(o, out = { effects: [], tests: [] }) {
  if (!o || typeof o !== 'object') return out;
  if (o.do && typeof o.do === 'object' && o.do.money !== undefined) out.effects.push(o.do.money);
  if (o.if && typeof o.if === 'object' && o.if.money !== undefined) out.tests.push(o.if.money);
  for (const k of Object.keys(o)) if (k !== 'do' && k !== 'if') moneyIn(o[k], out);
  return out;
}
const still = { x: 0, z: 0, v: 0, ok: true, stop: false, crash: false, gmin: 0.25, date: [2026, 4, 15], minute: 600, holiday: false };

export const TESTS_ECONOMY = [
  {
    name: 'economy_wallet_cents', tag: 'V', covers: [],
    run() {
      const W = createWallet({ lena: 10, nico: 0 }), bad = [];
      for (let i = 0; i < 10; i++) earn(W, 'lena', 0.1, 'dime');   // 0.1 ten times is 1.00 exactly in cents
      if (W.leads.lena.c !== 1100 || money(W, 'lena') !== 11) bad.push('sum ' + W.leads.lena.c);
      if (!pay(W, 'lena', 10.99, 'almost all') || W.leads.lena.c !== 1) bad.push('pay');
      if (pay(W, 'lena', 0.02, 'short') || W.leads.lena.c !== 1) bad.push('refusal');   // short: refused, nothing changes
      if (pay(W, 'nico', 0.01, 'nothing') || money(W, 'nico') !== 0) bad.push('empty');
      for (let i = 0; i < 80; i++) earn(W, 'nico', 1, 'x' + i);
      if (ledger(W, 'nico').length !== LEDGER_MAX || ledger(W, 'nico')[0].what !== 'x30') bad.push('ledger');
      const R = restoreWallet(JSON.parse(JSON.stringify(W)));
      if (money(R, 'lena') !== 0.01 || money(R, 'nico') !== 80 || ledger(R, 'nico').length !== LEDGER_MAX) bad.push('roundtrip');
      return { pass: bad.length === 0, info: { bad, lena: money(W, 'lena'), nico: money(W, 'nico') } };
    },
  },
  {
    name: 'economy_old_save_purse_carried', tag: 'F', covers: ['purse_lena', 'purse_nico'],
    run() {
      // a save from before the economy: the story's purse in euros and no economy key
      const old = snapshot(createState()); old.purse = { lena: 237.5, nico: 12.05 };
      const S = restore(JSON.parse(JSON.stringify(old))), W = restoreWallet(undefined, S.purse); bindWallet(S, W);
      const bad = [];
      if (money(W, 'lena') !== 237.5 || money(W, 'nico') !== 12.05) bad.push('carried');
      if (ledger(W, 'lena')[0].what !== 'Carried over') bad.push('ledger');
      const fresh = carryOver(createState().purse);
      if (money(fresh, 'lena') !== pv('purse_lena') || money(fresh, 'nico') !== pv('purse_nico')) bad.push('new game');
      return { pass: bad.length === 0, info: { bad, lena: money(W, 'lena'), nico: money(W, 'nico') } };
    },
  },
  {
    name: 'economy_scene_money_through_wallet', tag: 'F', covers: [],
    run() {
      const bad = []; let effects = 0, tests = 0;
      for (const [id, sc] of Object.entries(SCENES)) {
        const m = moneyIn(sc), scene = { ...sc, id };
        for (const v of m.effects) {
          effects++;
          for (const start of [0, Math.abs(v) - 0.01, Math.abs(v), 500]) {
            const S = createState(), W = createWallet({ lena: start, nico: start }); bindWallet(S, W);
            const lead = sc.pov || 'lena', before = money(W, lead), n0 = ledger(W, lead).length;
            apply(S, { money: v }, scene);
            const after = money(W, lead), paid = v >= 0 || before >= -v;
            if (after < 0) bad.push(`${id}: negative`);
            if (paid && Math.round((after - before) * 100) !== Math.round(v * 100)) bad.push(`${id}: ${before} + ${v} = ${after}`);
            if (!paid && after !== before) bad.push(`${id}: short but charged`);
            if (paid && v !== 0 && (ledger(W, lead).length !== n0 + 1 || ledger(W, lead)[n0].what !== (sc.title || id))) bad.push(`${id}: ledger`);
            if (S.purse[lead] !== after) bad.push(`${id}: purse mirror`);
          }
        }
        for (const c of m.tests) {
          tests++; const need = parseFloat(String(c).replace(/[^0-9.]/g, ''));
          const S = createState(), W = createWallet({ lena: need, nico: need }); bindWallet(S, W); S.purse.lena = S.purse.nico = 0;   // the wallet decides, not the purse
          if (!test(S, { money: c }, scene)) bad.push(`${id}: test ${c} with ${need}`);
          pay(W, sc.pov || 'lena', 0.01, 'x'); if (test(S, { money: c }, scene)) bad.push(`${id}: test ${c} short`);
        }
      }
      return { pass: bad.length === 0 && effects >= 5 && tests >= 2, info: { effects, tests, bad: bad.slice(0, 6) } };
    },
  },
  {
    name: 'economy_price_table', tag: 'F', covers: EUR_IDS,
    run() {
      const bad = [];
      for (const id of EUR_IDS) {
        const p = P[id]; if (!p) { bad.push(id + ' missing'); continue; }
        if (!SRC[p.src] || !/^https?:\/\//.test(SRC[p.src].u)) bad.push(id + ' source');
        if (p.kind === 'calibrated' && !(/^ESTIMATE/.test(p.note) && p.range && p.v >= p.range[0] && p.v <= p.range[1])) bad.push(id + ' estimate');
      }
      // the rows the research gives directly (research report 2, numbers table)
      const want = { cappuccino: 2.07, meal_cheap: 15, ferry_naples: 21.9, petrol: 1.669, diesel: 1.632, scooter_day: 30, boat_day: 300, wage_hour: 9.25, wage_month: 1590.27 };
      for (const [k, v] of Object.entries(want)) if (price(k) !== v) bad.push(k);
      if (price('boat_hour') !== price('boat_day') / 8) bad.push('boat_hour');
      if (P.eur_delivery.range[0] !== 2 || P.eur_delivery.range[1] !== 4) bad.push('rider range');
      return { pass: bad.length === 0, info: { rows: EUR_IDS.length, bad } };
    },
  },
  {
    name: 'economy_taxi_fare_research', tag: 'V', covers: ['eur_taxi_first', 'eur_taxi_km', 'eur_taxi_wait', 'eur_taxi_min', 'eur_taxi_holiday', 'eur_taxi_first_old', 'eur_taxi_km_old', 'eur_taxi_wait_old', 'eur_taxi_min_old'],
    run() {
      // the notes' own arithmetic: 5 km and 5 minutes' waiting cost 20.00 on the proposed tariff and 13.55 on the old one
      const neu = taxiFare(5, 5), old = taxiFare(5, 5, { old: true }), sun = taxiFare(5, 5, { holiday: true });
      const minN = taxiFare(0.4, 0.5), minO = taxiFare(0.4, 0.5, { old: true }), x = taxiCrossover() * 3.6;
      const pass = neu === 20 && old === 13.55 && sun === 20.8 && minN === 9 && minO === 7 && Math.abs(x - 12) < 1e-9 && taxiFare(1.6, 0) === 9 && taxiFare(1.7, 0) === 9.25;
      return { pass, info: { proposed: neu, old, holiday: sun, minimum: minN, minimumOld: minO, crossoverKmh: x } };
    },
  },
  {
    name: 'economy_fine_charged_and_owed', tag: 'F', covers: [],
    run() {
      const W = createWallet({ lena: 500, nico: 100 }), bad = [];
      const a = owe(W, 'lena', 420, 'Fine: red light');
      if (a.paid !== 420 || a.owed !== 0 || money(W, 'lena') !== 80 || owed(W, 'lena') !== 0) bad.push('charged');
      const b = owe(W, 'nico', 420, 'Fine: theft of a vehicle');
      if (b.paid !== 100 || b.owed !== 320 || money(W, 'nico') !== 0 || owed(W, 'nico') !== 320) bad.push('owed');
      const e = ledger(W, 'nico').slice(-1)[0]; if (e.c !== -10000 || e.owed !== 32000) bad.push('ledger');
      const back = earn(W, 'nico', 50, 'Taxi fare');   // the next earnings pay off what is owed; no interest
      if (back !== 50 || owed(W, 'nico') !== 270 || money(W, 'nico') !== 0) bad.push('pay off');
      earn(W, 'nico', 300, 'Taxi fares'); if (owed(W, 'nico') !== 0 || money(W, 'nico') !== 30) bad.push('cleared');
      return { pass: bad.length === 0, info: { bad, nico: money(W, 'nico'), owed: owed(W, 'nico') } };
    },
  },
  {
    name: 'economy_jobs_rules', tag: 'F', covers: ['job_near', 'job_stopped', 'taxi_hail_r', 'taxi_crash', 'taxi_crash_dv', 'deliv_speed', 'deliv_detour', 'deliv_handle', 'deliv_tip', 'deliv_early', 'eur_delivery'],
    run() {
      const bad = [], s = { ...still };
      const H = { fare(J) { J.ax = 100; J.az = 0; J.who = 7; return true; }, dest(J) { J.bx = 100; J.bz = 1000; return true; }, door(J) { J.bx = 0; J.bz = 400; return true; }, depot(J) { J.ax = 0; J.az = 0; } };
      // a taxi: the fare comes, the lead drives past (no stop), stops beside them, a crash ends the ride unpaid
      const T = createJob('taxi', 'lena', 3); T.next = 0;
      if (stepJob(T, 0.5, s, H) !== 'fare') bad.push('fare');
      s.x = 100 - pv('taxi_hail_r') - 1; s.v = 0.5; if (stepJob(T, 0.5, s, H)) bad.push('boarded too far');
      s.x = 98; s.v = 8; if (stepJob(T, 0.5, s, H)) bad.push('boarded moving');
      s.v = 0.5; if (stepJob(T, 0.5, s, H) !== 'board') bad.push('board');
      s.v = 10; stepJob(T, 0.5, s, H); s.crash = isCrash(10, 0, 0.25); if (stepJob(T, 0.5, s, H) !== 'lost' || T.why !== 'crash' || T.earned !== 0) bad.push('crash');
      if (isCrash(10, 7.5, 0.25) || isCrash(1.5, 0, 1 / 60)) bad.push('1 g braking or a kerb at walking pace is no crash');
      // deliveries: the time allowed follows the distance; early earns the tip, late nothing
      const D = createJob('deliver', 'nico', 4); s.x = 0; s.z = 0; s.v = 1.2; s.crash = false; H.depot(D);
      if (stepJob(D, 0.5, s, H) !== 'box' || Math.abs(D.tAll - deliveryTime(400)) > 1e-9) bad.push('box');
      s.z = 398; if (stepJob(D, 1, s, H) !== 'drop' || D.last !== price('delivery') + pv('deliv_tip')) bad.push('early tip');
      s.z = 0; stepJob(D, 0.5, s, H); s.z = 398; D.t = 0.2 * D.tAll; if (stepJob(D, 1, s, H) !== 'drop' || D.last !== price('delivery')) bad.push('no tip');
      s.z = 0; stepJob(D, 0.5, s, H); let e = null; for (let i = 0; i < 400 && !e; i++) e = stepJob(D, 1, s, H); if (e !== 'late' || D.n !== 2) bad.push('late');
      return { pass: bad.length === 0, info: { bad, allowed400: +deliveryTime(400).toFixed(1), earned: D.earned } };
    },
  },
  {
    name: 'economy_save_mid_fare', tag: 'F', covers: [],
    run() {
      const H = { fare(J) { J.ax = 50; J.az = 0; return true; }, dest(J) { J.bx = 50; J.bz = 3000; return true; } };
      const J = createJob('taxi', 'lena', 9), W = createWallet({ lena: 20, nico: 0 }), s = { ...still, x: 50, v: 0.2 }; J.next = 0;
      stepJob(J, 0.5, s, H); stepJob(J, 0.5, s, H);   // the fare, then aboard
      s.v = 9; for (let i = 0; i < 40; i++) { s.z += 4.5; stepJob(J, 0.5, s, H); }
      const saved = JSON.stringify({ economy: { wallet: W, job: J } }), back = JSON.parse(saved).economy;
      const J2 = restoreJob(back.job), W2 = restoreWallet(back.wallet);
      const drive = (K, V) => { const t = { ...s }; let e = null; for (let i = 0; i < 1000 && e !== 'paid'; i++) { t.z = Math.min(3000, t.z + 4.5); t.v = t.z >= 3000 ? 0 : 9; e = stepJob(K, 0.5, t, H); } earn(V, 'lena', K.last, 'Taxi fare'); return e; };
      const e1 = drive(J, W), e2 = drive(J2, W2), want = taxiFare(J.km, J.wait);
      const pass = J2.phase === 'wait' && e1 === 'paid' && e2 === 'paid' && J.last === J2.last && J.last === want && money(W, 'lena') === money(W2, 'lena') && money(W2, 'lena') === 20 + want;
      return { pass, info: { km: +J.km.toFixed(3), wait: +J.wait.toFixed(2), fare: J.last, restored: J2.last, wallet: money(W2, 'lena') } };
    },
  },
  {
    name: 'economy_bots_earn_the_wage', tag: 'S', covers: [...JOB_IDS, 'eur_wage_hour'],
    run() {
      // a taxi shift from the stand by the ferry mole and deliveries from Marisa's bar, 09:00-17:00 on a Wednesday, on the
      // real street graph; four seeds each; per game hour against the level-5 hourly wage
      const { G, doors } = world(), [lo, hi] = P.job_hour_ratio.range, out = { taxi: [], deliver: [] };
      for (const seed of [1, 2, 3, 4]) {
        out.taxi.push(workShift('taxi', G, { x: FEATURES.ferry_mole.x, z: FEATURES.ferry_mole.z, hours: 8, start: 540, date: [2026, 4, 15], seed, doors }));
        out.deliver.push(workShift('deliver', G, { x: FEATURES.marisa_bar.x, z: FEATURES.marisa_bar.z, hours: 8, start: 540, date: [2026, 4, 15], seed, doors, depots: DEPOTS }));
      }
      const mean = (a) => a.reduce((t, r) => t + r.ratio, 0) / a.length, mt = mean(out.taxi), md = mean(out.deliver);
      const pass = mt >= lo && mt <= hi && md >= lo && md <= hi && out.taxi.every((r) => r.n >= 1) && out.deliver.every((r) => r.n >= 1 && !r.events.late);
      return { pass, info: { band: [lo, hi], taxiRatio: +mt.toFixed(3), deliverRatio: +md.toFixed(3), taxiPerHour: out.taxi.map((r) => r.perHour), deliverPerHour: out.deliver.map((r) => r.perHour), fares: out.taxi.map((r) => r.n), drops: out.deliver.map((r) => r.n), doors: doors.length / 2 } };
    },
  },
];
