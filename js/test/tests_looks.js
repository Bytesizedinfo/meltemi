// Looks tests (js/sim/economy/looks.js, data/looks.js baked by tools/fitcheck.py): the fit bake is current (its
// thresholds and fit parameters are today's and every pass or fail follows from them), every accessory on sale passed
// the fit check on both leads and is sold where it should be, prices exist and come from data/prices.js rows, buying
// and dyeing refuse when short and survive a save and load, C cycles owned items only, and what covers the face lowers
// a witness's identification and the match score (and changes nothing when nothing covers it).
import { pv } from '../sim/params.js';
import { makeRng } from '../sim/rng.js';
import { FIT, DYES, ACCESSORIES, SOLD_AT } from '../../data/looks.js';
import { LEAD_AV, DYE_IDS, ACC_IDS, FIT_IDS, fitPass, fitKey, onSale, soldAt, dye, acc, dyePrice, accPrice, dyeMinutes, coverOf, createKit, buyAcc, dyeHair, wear, cycleList, cycle, saveKit, loadKit } from '../sim/economy/looks.js';
import { PRICE_IDS } from '../sim/economy/prices.js';
import { createWallet, money, pay, earn } from '../sim/economy/wallet.js';
import { buildShops } from '../sim/economy/shops.js';
import { describe, createKnowledge, matchScore } from '../sim/police/knowledge.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { shopLights } from '../render/facades.js';

let SHOPS = null;
const shopsOf = () => SHOPS || (SHOPS = buildShops(shopLights(unpackTown(TOWN))));
const BRANDS = ['levi', 'nike', 'adidas', 'zara', 'h&m', 'ovs', 'benetton', 'decathlon', 'zalando', 'garnier', 'oreal', 'new era', 'solognac', 'barts', 'polaroid', 'ray-ban', 'rayban', 'oakley', 'gucci', 'prada', 'armani', 'fresha', 'drezzy', 'amazon'];
const LK_ROWS = PRICE_IDS.filter((id) => id.startsWith('acc_') || id.startsWith('hair_'));
const wallet = (W, k) => ({ money: () => money(W, k), pay: (v, what) => pay(W, k, v, what), where: 'Ottica del Molo' });

export const TESTS_LOOKS = [
  {
    name: 'looks_bake_current', tag: 'F', covers: FIT_IDS,
    run() {
      // data/looks.js was baked with today's thresholds and fit parameters (HEADS, GEO_V), every pass or fail in it
      // follows from them, every accessory was measured on both leads through walk, run, idle and talk (or listen).
      // Fix: python -I tools/fitcheck.py
      const limits = FIT ? FIT_IDS.filter((k) => FIT.limits[k] !== pv(k)) : ['no bake'];
      const flips = [], missing = [];
      for (const av of Object.values(LEAD_AV)) { const L = FIT && FIT.leads[av]; for (const id of ACC_IDS) { const m = L && L.list.find((e) => e.id === id); if (!m) missing.push(av + ':' + id); else if (fitPass(m) !== m.pass) flips.push(av + ':' + id); } }
      const clipsOk = FIT && Object.values(FIT.leads).every((L) => ['walk', 'run', 'idle'].every((c) => L.clips.includes(c)) && (L.clips.includes('talk') || L.clips.includes('listen')));
      const keyOk = !!FIT && FIT.key === fitKey();
      const pass = !!FIT && !limits.length && !flips.length && !missing.length && clipsOk && keyOk;
      return { pass, info: { changedLimits: limits, passFlips: flips, missing, fitParamsChanged: !keyOk, fix: pass ? undefined : 'python -I tools/fitcheck.py', worst: FIT ? Object.entries(FIT.leads).map(([av, L]) => av + ' ' + L.list.map((m) => `${m.id} ${m.poke}/${m.gap}`).join(', ')) : null } };
    },
  },
  {
    name: 'looks_on_sale_fit', tag: 'F', covers: [],
    run() {
      // every accessory a counter offers passed the fit check on both leads; face items are sold at opticians only, head
      // items at clothes shops and haberdashers; each is on sale somewhere; dye at hairdressers, six colours at most; the
      // game's names carry no brand
      const S = shopsOf(), offered = new Map();
      for (const s of S) for (const id of soldAt(s).acc) { if (!offered.has(id)) offered.set(id, new Set()); offered.get(id).add(s.trade || s.type); }
      const unfit = [...offered.keys()].filter((id) => !Object.values(LEAD_AV).every((av) => { const m = FIT && FIT.leads[av].list.find((e) => e.id === id); return m && m.pass; }));
      const wrongPlace = [...offered].filter(([id, ts]) => [...ts].some((t) => !SOLD_AT[acc(id).slot].includes(t))).map(([id]) => id);
      const nowhere = ACC_IDS.filter((id) => onSale(id) && !offered.has(id)), hair = S.filter((s) => soldAt(s).dyes).map((s) => s.trade);
      const names = [...DYE_IDS.map((id) => dye(id).name), ...ACC_IDS.map((id) => acc(id).name)], branded = names.filter((n) => BRANDS.some((b) => n.toLowerCase().includes(b)));
      const pass = offered.size > 0 && !unfit.length && !wrongPlace.length && !nowhere.length && hair.length > 0 && hair.every((t) => t === 'hairdresser') && DYE_IDS.length <= 6 && !branded.length && ACC_IDS.every(onSale);
      return { pass, info: { offered: Object.fromEntries([...offered].map(([id, ts]) => [id, [...ts]])), hairdressers: hair.length, unfit, wrongPlace, nowhere, branded, notOnSale: ACC_IDS.filter((id) => !onSale(id)) } };
    },
  },
  {
    name: 'looks_prices', tag: 'F', covers: LK_ROWS.map((id) => 'eur_' + id),
    run() {
      // every colour and accessory has a price from a data/prices.js row; lighter colours (bleached first) cost more;
      // washing out costs a colour; every row is used
      const rows = [...Object.values(DYES).map((d) => d[2]), ...Object.values(ACCESSORIES).map((a) => a[2]), 'hair_colour'];
      const missing = rows.filter((r) => !PRICE_IDS.includes(r)), unused = LK_ROWS.filter((r) => !rows.includes(r));
      const table = { ...Object.fromEntries(DYE_IDS.map((id) => [id, dyePrice(id)])), washOut: dyePrice(null), ...Object.fromEntries(ACC_IDS.map((id) => [id, accPrice(id)])) };
      const pass = !missing.length && !unused.length && Object.values(table).every((v) => v > 0) && dyePrice('blonde') > dyePrice('chestnut') && dyePrice(null) === dyePrice('black');
      return { pass, info: { missing, unused, table } };
    },
  },
  {
    name: 'looks_buy_dye_and_save', tag: 'F', covers: ['looks_min_buy', 'looks_min_colour', 'looks_min_bleach', 'looks_min_wash'],
    run() {
      // an accessory is paid in full or refused (the wallet untouched when short), then owned and worn; one owned goes on
      // free; a colour is paid or refused, the bleached colours take longer at the salon; the kit (colour, what is worn,
      // what is owned) survives a save and load as JSON; junk in a save is dropped
      const p = accPrice('shades_round'), Wl = createWallet({ lena: p - 0.01, nico: 1000 }), K = createKit();
      const short = buyAcc(K, 'lena', 'shades_round', wallet(Wl, 'lena')), afterShort = money(Wl, 'lena');
      earn(Wl, 'lena', 0.01, 'a cent more'); const m0 = money(Wl, 'lena');
      const ok = buyAcc(K, 'lena', 'shades_round', wallet(Wl, 'lena')), m1 = money(Wl, 'lena');
      K.lena.face = null; const again = buyAcc(K, 'lena', 'shades_round', wallet(Wl, 'lena'));
      const dShort = dyeHair(K, 'lena', 'blonde', wallet(Wl, 'lena'));
      const n0 = money(Wl, 'nico'), dOk = dyeHair(K, 'nico', 'chestnut', wallet(Wl, 'nico')), n1 = money(Wl, 'nico'), dBl = dyeHair(K, 'nico', 'grey', wallet(Wl, 'nico')), dOut = dyeHair(K, 'nico', null, wallet(Wl, 'nico'));
      dyeHair(K, 'nico', 'auburn', wallet(Wl, 'nico')); buyAcc(K, 'nico', 'cap', wallet(Wl, 'nico'));
      const back = loadKit(JSON.parse(JSON.stringify(saveKit(K)))), junk = loadKit({ lena: { dye: 'purple', head: 'crown', face: 'shades_square', own: ['crown', 'shades_round'] } });
      const pass = !short.ok && Math.abs(afterShort - (p - 0.01)) < 1e-9 && ok.ok && Math.abs(m0 - m1 - p) < 0.005 && ok.minutes === pv('looks_min_buy') && K.lena.own.includes('shades_round')
        && again.ok && again.total === 0 && K.lena.face === 'shades_round' && !dShort.ok && K.lena.dye === null
        && dOk.ok && Math.abs(n0 - n1 - dyePrice('chestnut')) < 0.005 && dOk.minutes === pv('looks_min_colour') && dBl.minutes === pv('looks_min_bleach') && dOut.minutes === pv('looks_min_wash') && dyeMinutes(null) === pv('looks_min_wash')
        && back.nico.dye === 'auburn' && back.nico.head === 'cap' && back.lena.face === 'shades_round' && back.lena.own.join() === K.lena.own.join()
        && junk.lena.dye === null && junk.lena.head === null && junk.lena.face === null && junk.lena.own.join() === 'shades_round';
      return { pass, info: { price: p, short: short.ok, paid: +(m0 - m1).toFixed(2), minutes: { buy: ok.minutes, colour: dOk.minutes, bleach: dBl.minutes, wash: dOut.minutes }, saved: saveKit(K), junk: junk.lena } };
    },
  },
  {
    name: 'looks_cycle_owned', tag: 'F', covers: ['looks_wear_s'],
    run() {
      // C cycles what is worn on the head and face among the items owned and nothing: every step is owned items only,
      // the cycle comes back to where it started, nothing owned changes nothing; wear() refuses what is not owned
      const K = createKit(), seq = [];
      K.lena.own = ['shades_round']; K.lena.face = 'shades_round';
      const one = [cycle(K, 'lena'), cycle(K, 'lena')];
      K.lena.own = ['cap', 'shades_round', 'bandana']; K.lena.head = 'cap'; K.lena.face = 'shades_round';
      const n = cycleList(K, 'lena').length; for (let i = 0; i < n; i++) seq.push(cycle(K, 'lena'));
      const allOwned = seq.every(([h, f]) => (!h || K.lena.own.includes(h)) && (!f || K.lena.own.includes(f)));
      const none = cycle(K, 'nico'), refused = !wear(K, 'nico', 'sunhat', 'head') && wear(K, 'lena', 'bandana', 'head') && K.lena.head === 'bandana';
      const pass = one[0][0] === null && one[0][1] === null && one[1][0] === null && one[1][1] === 'shades_round'
        && n === 6 && allOwned && new Set(seq.map((x) => x.join())).size === n && seq[n - 1].join() === 'cap,shades_round' && none[0] === null && none[1] === null && refused
        && pv('looks_wear_s') > 0 && pv('looks_wear_s') < 5;
      return { pass, info: { oneItem: one, states: n, sequence: seq.map((x) => x.map((v) => v || '-').join('+')), wearS: pv('looks_wear_s') } };
    },
  },
  {
    name: 'looks_face_cover', tag: 'S', covers: ['face_cover_shades', 'face_cover_head'],
    run() {
      // what covers the face lowers how well a witness's description fixes who it was (Nyman et al. 2023: sunglasses
      // the most; a hat or hood less): fewer witnesses name the lead, and a profile matches the lead in sunglasses less
      // well; with nothing covering the face (cover 0 or absent) both are exactly as before
      const truth = (cover) => ({ who: 'Lena', sex: 'f', outfit: 'brown', vkind: null, vcolour: null, plate: null, ...(cover === undefined ? {} : { cover }) });
      const named = (cover) => { const rng = makeRng(11); let n = 0; for (let i = 0; i < 4000; i++) if (describe(rng, truth(cover), { d: 8, lux: 10000, role: 'witness' }).who) n++; return n / 4000; };
      const same = (() => { const a = makeRng(5), b = makeRng(5); for (let i = 0; i < 300; i++) { const x = describe(a, truth(undefined), { d: 3 + (i % 30), lux: 10000, role: 'witness' }), y = describe(b, truth(0), { d: 3 + (i % 30), lux: 10000, role: 'witness' }); if (JSON.stringify(x) !== JSON.stringify(y)) return false; } return true; })();
      const shades = coverOf(null, 'shades_round'), both = coverOf('cap', 'shades_square'), hat = coverOf('sunhat', null);
      const K = createKnowledge(), rng = makeRng(7); for (let i = 0; i < 6; i++) K.merge(describe(rng, truth(0), { d: 6, lux: 10000, role: 'witness' }), 1);
      const look = (cover) => ({ who: 'Lena', sex: 'f', outfit: 'brown', vkind: null, vcolour: null, plate: null, ...(cover === undefined ? {} : { cover }) });
      const s0 = matchScore(K.profile, look(undefined), 6, 10000), sz = matchScore(K.profile, look(0), 6, 10000), ss = matchScore(K.profile, look(shades), 6, 10000), sb = matchScore(K.profile, look(both), 6, 10000);
      const r0 = named(0), rs = named(shades), rh = named(hat);
      const pass = same && s0 === sz && ss < s0 - 0.02 && sb < ss && rs < r0 * (1 - shades) + 0.03 && rs > r0 * (1 - shades) - 0.03 && rh < r0 && rh > rs && coverOf(null, null) === 0 && Math.abs(both - (1 - (1 - pv('face_cover_shades')) * (1 - pv('face_cover_head')))) < 1e-12;
      return { pass, info: { cover: { shades: +shades.toFixed(3), hat: +hat.toFixed(3), capAndShades: +both.toFixed(3) }, namedShare: { bare: r0, shades: rs, hat: rh }, match: { bare: +s0.toFixed(3), shades: +ss.toFixed(3), capAndShades: +sb.toFixed(3) }, unchangedWithoutCover: same && s0 === sz } };
    },
  },
];
