// Shops: every ground-floor opening of the town is a shop with a type, a name and the hours it keeps
// (js/sim/economy/shops.js; the facades light the same openings by the same hours, js/sim/world/lighting.js). On foot
// within reach of an opening a chip shows its name, its type and "open until 13:00" or "closed, opens 17:00"; E at an
// open one shows its counter (js/ui/shop.js, the phone's style): W S choose, E buy, A or Esc leave. A purchase goes
// through ctx.economy.pay (refused with a line when short) onto the ledger; eating or drinking takes its minutes on the
// clock behind a short fade, and with the other lead beside them (the story's together distance, r3_together) the
// minutes count once as the leads' leisure; a restaurant's meal is then for two and the buyer pays twice. Clothes
// shops sell the leads' outfits (systems/clothes.js); hairdressers, pharmacies and the other trades open and close and
// have nothing to sell yet (ctx.shops.sell adds goods to a type). E is left to a car door, a ride or the taxi stand when one is in reach. No save key (the wallet is
// the economy's). ?noshops leaves it out; ?shopdemo=bar|closed|panel|short|street (with &foot) puts Lena at the nearest
// open bar (its chip; its counter; the counter refusing a cappuccino), a shop shut at the hour, or 7 m out in the
// densest street of shopfronts, for review shots.
// Publishes: ctx.shops { near(x, z) -> shop | null, open(shop) -> open now, list() -> shops, sell(type, items) (items as
//   js/sim/economy/shops.js ITEM, which may carry stocked(shop, lead), label(lead) and buy(lead, shop)), panel() -> the shop at the counter | null, last (the last counter event: { what:
//   'counter' | 'closed' | 'nothing' | 'bought' | 'short', id, ... }, for tools) }
// Reads: ctx.buildings, ctx.lead(), ctx.leads, ctx.active, ctx.clock, ctx.calendar, ctx.economy (money, pay), ctx.story
//   (state: the leisure), ctx.dialogue (busy), ctx.phone (isOpen), ctx.interior, ctx.interiors (busy), ctx.setpieces
//   (running), ctx.carNear, ctx.rideNear, ctx.places (the taxi stand), ctx.ui (say), ctx.isl, ctx.streamAt, ctx.cam (demo).
import { shopLights } from '../../render/facades.js';
import { buildShops, shopGrid, shopOpen, nextChange, goodsTable, consume } from '../../sim/economy/shops.js';
import { price } from '../../sim/economy/prices.js';
import { createShopUI } from '../../ui/shop.js';
import { pv } from '../../sim/params.js';

const eur = (v) => 'EUR ' + v.toFixed(2);
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function create(ctx) {
  const { q } = ctx;
  if (q.has('noshops')) return {};
  const t0 = performance.now(), shops = buildShops(shopLights(ctx.buildings)), G = shopGrid(shops), goods = goodsTable(), cal = ctx.calendar;
  const hudEl = typeof document !== 'undefined' ? document.getElementById('hud') : null, ui = hudEl ? createShopUI(hudEl) : null;
  const stand = ctx.places && ctx.places.get ? ctx.places.get('ferry_mole') : null;
  console.log(`shops: ${shops.length} (${Math.round(performance.now() - t0)} ms)`);
  let near = null, at = null, sel = 0, line = '', bad = false, hold = null, tick = 0, fadeT = -1, pending = 0, dirty = true, chipKey = '';

  const isOpen = (s) => shopOpen(s, cal, ctx.clock);
  // what this shop has for the played lead: an item with stocked(shop, lead) is in some shops of its type only (clothes)
  const stock = (s) => (goods[s.type] || []).filter((it) => !it.stocked || it.stocked(s, ctx.active));
  const say = (who, text) => { if (ctx.ui && ctx.ui.say) ctx.ui.say(who, text); else if (ctx.say) ctx.say(text); };
  const busy = () => !!((ctx.dialogue && ctx.dialogue.busy && ctx.dialogue.busy()) || (ctx.phone && ctx.phone.isOpen && ctx.phone.isOpen())
    || (ctx.interiors && ctx.interiors.busy && ctx.interiors.busy()) || (ctx.interior && ctx.interior()) || (ctx.setpieces && ctx.setpieces.running && ctx.setpieces.running()));
  // E there belongs to a car door, a ride or the taxi stand (systems/leads.js, systems/economy.js)
  const free = (L) => !(ctx.carNear && ctx.carNear(L)) && !(ctx.rideNear && ctx.rideNear(L)) && !(stand && Math.hypot(L.cur.x - stand.x, L.cur.z - stand.z) < 6.5);
  const beside = () => {
    const L = ctx.lead(), o = ctx.leads[1 - ctx.active];
    return !!(L && o && !L.car && !L.ride && !o.car && !o.ride && Math.hypot(L.cur.x - o.cur.x, L.cur.z - o.cur.z) <= pv('r3_together'));
  };
  function status(s) {
    const n = nextChange(s, cal, ctx.clock), open = isOpen(s);
    if (!n) return open ? 'open' : 'closed';
    const day = Math.floor(n.at / 1440), when = (open || day <= 0 ? '' : day === 1 ? 'tomorrow ' : WD[(cal.dow + day) % 7] + ' ') + hhmm(n.at);
    return (open ? 'open until ' : 'closed, opens ') + when;
  }
  function advance(min) {   // the minutes at the counter (the shell turns the calendar at midnight; so do we)
    let c = ctx.clock + min; while (c >= 1440) { c -= 1440; if (cal) cal.next(); }
    ctx.clock = c;
  }

  // ---- the counter ----
  function openCounter(s) {
    const L = ctx.lead();
    if (!isOpen(s)) { say(s.name, `Closed: ${status(s).replace('closed, ', '')}.`); api.last = { what: 'closed', id: s.id }; return; }
    const list = stock(s);
    if (!list.length) { say(s.name, 'Nothing for you here yet.'); api.last = { what: 'nothing', id: s.id }; return; }
    at = s; sel = 0; line = ''; bad = false; dirty = true;
    hold = { x: L.cur.x, y: L.cur.y, z: L.cur.z, yaw: L.walker.state.yaw, L };
    if (ui) ui.show(true);
    api.last = { what: 'counter', id: s.id };
  }
  function close() { at = null; hold = null; if (ui) ui.show(false); }
  function buy() {
    const list = at && stock(at), it = list && list[sel]; if (!it || fadeT >= 0) return;
    dirty = true;
    if (!ctx.economy) { line = 'No wallet: the economy is off.'; bad = true; return; }
    const lead = ctx.active, two = beside(), n = it.two && two ? 2 : 1;
    const r = it.buy ? it.buy(lead, at) : consume(it, { n, money: () => ctx.economy.money(lead), pay: (v, what) => ctx.economy.pay(lead, v, what), S: ctx.story ? ctx.story.state : null, together: two, where: at.name });
    if (!r.ok) {
      line = r.line || `Not enough money: ${eur(r.total)}, you have ${eur(ctx.economy.money(lead))}.`; bad = true;
      api.last = { what: 'short', id: at.id, item: it.id, total: r.total };
      return;
    }
    line = r.line || `${it.name}${n > 1 ? ' for two' : ''}: ${eur(r.total)} paid.`; bad = false;
    if (r.minutes > 0) { pending = r.minutes; fadeT = 0; if (ui) ui.fade(true); }
    api.last = { what: 'bought', id: at.id, item: it.id, total: r.total, minutes: r.minutes, n, together: two };
  }
  function model() {
    const list = stock(at), two = beside();
    return {
      name: at.name, label: at.label, status: status(at), money: ctx.economy ? eur(ctx.economy.money(ctx.active)) : '-', line, bad,
      rows: list.map((it, i) => { const k = it.two && two ? 2 : 1; return { name: it.name + (k > 1 ? ' for two' : ''), price: it.label ? it.label(ctx.active) : eur(price(it.price) * k), sel: i === sel }; }),
      hint: '<b>W S</b> choose · <b>E</b> buy · <b>A</b> leave',
    };
  }
  const api = {
    near: (x, z) => G.near(x, z), open: isOpen, list: () => shops, panel: () => at, last: null,
    sell(type, items) { const l = goods[type] || (goods[type] = []); for (const it of items) if (it && !l.some((o) => o.id === it.id)) l.push(it); },
  };
  ctx.shops = api;
  ctx.expose({ shops: api, get shopClock() { return ctx.clock; }, set shopClock(v) { ctx.clock = v; } });

  ctx.onKey('KeyE', () => {
    if (at) { buy(); return; }
    const L = ctx.lead(); if (near && L && !L.car && !L.ride && fadeT < 0 && !busy() && free(L)) openCounter(near);
  });
  const pick = (d) => () => { if (!at || fadeT >= 0) return; const n = stock(at).length; sel = Math.max(0, Math.min(n - 1, sel + d)); line = ''; dirty = true; };
  for (const k of ['KeyW', 'ArrowUp']) ctx.onKey(k, pick(-1));
  for (const k of ['KeyS', 'ArrowDown']) ctx.onKey(k, pick(1));
  for (const k of ['KeyA', 'ArrowLeft', 'Escape']) ctx.onKey(k, () => { if (at && fadeT < 0) close(); });

  // ---- ?shopdemo: review shots ----
  const demo = q.get('shopdemo'); let demoDone = !demo;
  function runDemo() {
    const L = ctx.lead(); if (!L || L.car || L.ride) return;
    const p = L.cur, d = (s) => Math.hypot(s.x - p.x, s.z - p.z), by = (f) => shops.filter(f).sort((a, b) => d(a) - d(b))[0];
    let s = null, out = 2.0;
    let tx = 0, tz = 0;
    if (demo === 'street') {   // the longest straight row of shopfronts on a street at least 5 m wide, looked along from its kerb
      let best = -1;
      for (const a of shops) {
        const r = ctx.isl.road(a.x + a.nx * 3, a.z + a.nz * 3); if (!r || r.road.width < 5) continue;
        let c = 0, side = 0;
        for (const b of shops) { const dx = b.x - a.x, dz = b.z - a.z; if (Math.hypot(dx, dz) < 30 && b.nx * a.nx + b.nz * a.nz > 0.9 && Math.abs(dx * a.nx + dz * a.nz) < 2) { c++; side += dx * a.nz - dz * a.nx; } }
        if (c > best) { best = c; s = a; tx = side >= 0 ? a.nz : -a.nz; tz = side >= 0 ? -a.nx : a.nx; }
      }
      out = 3.5;
    } else s = by((x) => x.kind === (demo === 'closed' ? 2 : 4) && (demo === 'closed' ? x.cls === 1 && !isOpen(x) : isOpen(x)));
    if (!s) return;
    const x = s.x + s.nx * out, z = s.z + s.nz * out, fx = demo === 'street' ? tx - 0.45 * s.nx : -s.nx, fz = demo === 'street' ? tz - 0.45 * s.nz : -s.nz;
    L.walker.place(x, ctx.isl.height(x, z) + 0.1, z, Math.atan2(fx, fz)); L.prev = L.walker.feet(); L.cur = { ...L.prev };
    if (ctx.streamAt) ctx.streamAt(x, z);
    if (ctx.cam) { ctx.cam.yaw = Math.atan2(fx, fz); ctx.cam.init = false; }   // the view cut to behind her
    near = s;
    if (demo === 'panel' || demo === 'short') {
      if (demo === 'short' && ctx.economy) { const m = ctx.economy.money(ctx.active); if (m > 0.8) ctx.economy.pay(ctx.active, m - 0.8, 'Spent'); }
      openCounter(s); if (demo === 'short') { sel = 1; buy(); }
    }
  }

  return {
    step(dt) {
      if (fadeT >= 0) {   // to black, the minutes pass, back
        fadeT += dt;
        if (pending && fadeT >= 0.6) { advance(pending); pending = 0; if (ui) ui.fade(false); }
        if (fadeT >= 1.2) fadeT = -1;
      }
      if (!demoDone && ctx.frames > 40) { demoDone = true; runDemo(); }
      if (at && hold) { const L = hold.L; if (L !== ctx.lead() || L.car || L.ride || busy()) close(); else L.walker.place(hold.x, hold.y, hold.z, hold.yaw); }
      tick -= dt; if (tick > 0) return; tick = 0.2;   // the nearest opening, five times a second
      const L = ctx.lead();
      near = !L || L.car || L.ride || busy() ? null : G.near(L.cur.x, L.cur.z);
      if (near && !free(L)) near = null;
      if (at && fadeT < 0 && !isOpen(at)) { say(at.name, 'We are closing.'); close(); }
    },
    hud() {
      if (!ui) return;
      if (at) { ui.chip(''); chipKey = ''; if (dirty || ctx.frames % 60 === 0) { ui.render(model()); dirty = false; } return; }
      const k = near ? near.id + '|' + Math.floor(ctx.clock) : '';
      if (k === chipKey) return; chipKey = k;
      const yours = near && ctx.property && ctx.property.owns && ctx.property.owns(near.id) ? ' · yours' : '';   // a bar the played lead bought (systems/property.js)
      ui.chip(near ? `${isOpen(near) ? '<span class="key">E</span>' : ''}${near.name} · ${near.label}${yours} · <em>${status(near)}</em>` : '');
    },
    stats: () => ({ shops: shops.length }),
  };
}
