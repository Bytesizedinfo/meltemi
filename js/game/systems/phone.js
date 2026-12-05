// The phone: the threads of data/dialogue/phone.js arrive on the pov lead's phone once their `if` holds and their date
// has come (js/sim/dialogue.js threadReady), played by the same scene runner as conversations: the sender's messages
// arrive, the replies are choices (keys 1-4), the lead's full message follows and "Seen" shows under it once the other
// has read it; voice notes and dictated messages show as text, marked. Contacts are the people the lead has met; G sets
// a minimap waypoint where they are now. Jobs (systems/economy.js) starts and ends a taxi shift or deliveries; Wallet shows
// the lead's money, what is owed and the ledger. P opens and closes it (on foot); W S choose, E opens, A goes back.
// ?phone=<thread> delivers that thread at once and opens it (screenshots).
// Publishes: ctx.phone { open(tab?), close(), isOpen(), notify(threadId), threads() }
// Reads: ctx.story (api, test, date, beginScene, endScene), ctx.cast (where people are), ctx.ui (waypoint), ctx.lead(),
//   ctx.leads, ctx.clock, ctx.hud, ctx.economy (optional: menu, money, owed, ledger, the Jobs and Wallet tabs). Saves: phone (each thread's messages, place in its scene and read state).
import { createRunner, threadReady, dateIndex, sceneOf } from '../../sim/dialogue.js';
import { createPhoneUI } from '../../ui/phone.js';
import { pv } from '../../sim/params.js';
import { SCENES } from '../../../data/dialogue/index.js';
import { CAST } from '../../../data/dialogue/state.js';

const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const IDS = Object.keys(SCENES).filter((id) => SCENES[id].phone);
const TABS = ['messages', 'contacts', 'jobs', 'wallet'], TABS2 = ['messages', 'contacts'];

export function create(ctx) {
  const { q } = ctx;
  if (q.has('nostory') || !ctx.hud) return {};
  const ui = createPhoneUI(document.getElementById('hud'));
  const T = {};   // id -> { id, msgs, run, unread, done, wait (a choice event), typing }
  let open = false, tab = 'messages', sel = 0, inThread = null, dirty = true, hold = null, notifyText = '', wp = null;
  const story = () => ctx.story;
  const pov = (id) => SCENES[id].pov;
  const other = (id) => SCENES[id].cast.find((c) => c !== SCENES[id].pov);
  // how a sender writes (bible 7.7: Assunta sends voice notes, Tonino dictates to his nephew); the format has no field
  // for it, so the sender decides, then the scene's note
  const MEDIUM = { assunta: 'Voice note', tonino: 'Dictated' };
  const voice = (id) => MEDIUM[other(id)] || (/voice note/i.test(SCENES[id].note || '') ? 'Voice note' : /dictat/i.test(SCENES[id].note || '') ? 'Dictated' : '');

  // move a thread on to its next reply or its end, the messages arriving as they go
  function pump(t) {
    const S = story();
    for (let g = 0; g < 40; g++) {
      const e = t.run.current();
      if (e.kind === 'end') { if (!t.done) { t.done = true; S.endScene(t.id); } for (const m of t.msgs) m.seen = true; t.wait = null; break; }
      if (e.kind === 'beat') { t.run.advance(); continue; }
      if ((e.kind === 'line' || e.kind === 'choice') && e.line && !e.shown) {
        const mine = e.who === pov(t.id);
        if (!mine) for (const m of t.msgs) if (m.mine) m.seen = true;
        t.msgs.push({ mine, text: e.line, time: fmt(ctx.clock), seen: false, voice: mine ? '' : voice(t.id) }); if (!mine) t.unread++;
        e.shown = true;
      }
      if (e.kind === 'choice') { t.wait = e; break; }
      t.run.advance();
    }
    dirty = true;
  }
  function deliver(id) {
    const S = story(), run = createRunner(id, S.api, { seed: id.length * 977 });
    const t = T[id] = { id, msgs: [], run, unread: 0, done: false, wait: null, typing: 0 };
    S.beginScene(id); pump(t);
    notify(id);
  }
  function notify(id) {
    const t = T[id]; if (!t) return;
    const lead = pov(id), name = CAST[other(id)].name, played = ctx.lead() && ctx.lead().name.toLowerCase();
    notifyText = played === lead ? `New message · ${name}` : `New message for ${CAST[lead].name} · ${name}`;
    ui.notify(open ? '' : notifyText);
  }
  function reply(n) {
    const t = inThread && T[inThread]; if (!t || !t.wait || t.typing > 0) return;
    const e = t.wait; if (n < 0 || n >= e.options.length) return;
    const onRead = /on read/i.test(e.options[n].text);
    t.wait = null; t.run.choose(n, 'phone'); t.typing = pv('phone_reply_s');   // the other side "typing" before the answer shows
    // the lead's own message goes at once; the answer after the other side has typed. "Leave it on read" sends nothing:
    // the data writes it as the lead's line "Seen.", shown as the read mark the sender gets
    const e2 = t.run.current();
    if (e2.kind === 'line' && e2.who === pov(t.id)) { t.msgs.push(onRead ? { sys: true, text: 'Seen ' + fmt(ctx.clock), mine: true, time: '', seen: false, voice: '' } : { mine: true, text: e2.line, time: fmt(ctx.clock), seen: false, voice: '' }); e2.shown = true; t.run.advance(); }
    dirty = true;
  }

  // where a contact is now: the other lead wherever they are (on foot, in a car, on a ride), a cast member at their place
  const LEAD = { lena: 0, nico: 1 };
  function spot(id) {
    const L = LEAD[id] !== undefined ? ctx.leads[LEAD[id]] : null;
    if (L) { const p = L.car ? L.car.cur.p : L.ride ? L.ride.pos : L.cur; return { x: p.x, z: p.z }; }
    return ctx.cast && ctx.cast.where && ctx.cast.where(id) ? ctx.cast.get(id) : null;
  }
  // ---- the lists ----
  const mine = () => { const L = ctx.lead(); return L ? L.name.toLowerCase() : 'lena'; };
  const threadList = () => IDS.filter((id) => T[id] && pov(id) === mine());
  // the people this lead has shared a scene with (the story's R6 count), and whoever has written to them
  function contacts() {
    const me = mine(), S = story().state, out = new Set();
    for (const k of Object.keys(S.shared)) { const [a, b] = k.split('|'); const o = a === me ? b : b === me ? a : null; if (o && CAST[o] && CAST[o].full) out.add(o); }
    for (const id of threadList()) out.add(other(id));
    out.delete(me);
    return [...out].sort((a, b) => CAST[a].name.localeCompare(CAST[b].name));
  }
  function model() {
    const me = mine(), hint = inThread ? '<b>1</b>-<b>4</b> reply &nbsp; <b>A</b> back &nbsp; <b>P</b> close' : '<b>W S</b> choose &nbsp; <b>E</b> open &nbsp; <b>A D</b> tabs &nbsp; ' + (tab === 'contacts' ? '<b>G</b> waypoint &nbsp; ' : '') + '<b>P</b> close';
    const m = { lead: CAST[me].name, clock: fmt(ctx.clock), tab, tabs: tabs(), head: '', list: [], thread: null, hint };
    if (!inThread && (tab === 'jobs' || tab === 'wallet') && ctx.economy) { econModel(m); m.hint = (tab === 'jobs' ? '<b>W S</b> choose &nbsp; <b>E</b> start or end &nbsp; ' : '') + '<b>A D</b> tabs &nbsp; <b>P</b> close'; return m; }
    if (inThread && T[inThread]) {
      const t = T[inThread], o = other(inThread);
      m.thread = { name: CAST[o].name, note: voice(inThread) === 'Dictated' ? 'Dictated to his nephew' : '', msgs: t.msgs, replies: t.wait && t.typing <= 0 ? t.wait.options.map((x) => x.text) : null, typing: t.typing > 0 };
    } else if (tab === 'messages') {
      const ids = threadList().reverse();
      m.list = ids.map((id, i) => { const t = T[id], last = t.msgs[t.msgs.length - 1]; return { name: CAST[other(id)].name, sub: last ? (last.mine && !last.sys ? 'You: ' : '') + last.text : '', unread: t.unread > 0 || !!t.wait, sel: i === sel }; });
    } else {
      const where = (id) => { if (LEAD[id] !== undefined) return 'Out and about'; const w = ctx.cast && ctx.cast.where ? ctx.cast.where(id) : null; return w ? 'Now: ' + w.replace(/_/g, ' ') : 'Not out now'; };
      m.list = contacts().map((id, i) => ({ name: CAST[id].name, sub: `${CAST[id].role.split(';')[0]} · ${where(id)}`, unread: false, sel: i === sel }));
    }
    return m;
  }
  function count() { return inThread ? 0 : tab === 'messages' ? threadList().length : tab === 'jobs' ? (ctx.economy ? ctx.economy.menu().length : 0) : tab === 'wallet' ? 0 : contacts().length; }
  // the tabs: Messages, Contacts, and with the economy system Jobs and Wallet
  const tabs = () => (ctx.economy ? TABS : TABS2), turn = (k) => { const t = tabs(), i = t.indexOf(tab); tab = t[(i + k + t.length) % t.length]; sel = 0; };
  function econModel(m) {
    const E = ctx.economy, me = mine(), eu = (v) => 'EUR ' + v.toFixed(2);
    if (tab === 'jobs') { m.list = E.menu().map((r, i) => ({ name: r.name, sub: r.sub, unread: false, sel: i === sel })); return; }
    const ow = E.owed(me); m.head = eu(E.money(me)) + (ow > 0 ? ' · owed ' + eu(ow) : '');
    const y = ctx.calendar ? ctx.calendar.y : 2026, day = (d) => (d ? new Date(Date.UTC(y, 0, d)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
    m.list = E.ledger(me).slice(-8).reverse().map((e) => ({ name: (e.c >= 0 ? '+' : '-') + eu(Math.abs(e.c) / 100) + ' · ' + e.what, sub: day(e.day) + (e.owed ? ' · owed ' + eu(e.owed / 100) : ''), unread: false, sel: false }));
  }

  // ---- keys ----
  function setOpen(on) {
    const L = ctx.lead();
    if (on && (!L || L.car || L.ride || (ctx.dialogue && ctx.dialogue.active() && !SCENES[ctx.dialogue.active()]?.walk))) return;
    open = on; ui.show(on); dirty = true; sel = 0; inThread = null;
    hold = on ? { x: L.cur.x, y: L.cur.y, z: L.cur.z, yaw: L.walker.state.yaw, L } : null;
    ui.notify(on ? '' : '');
    if (!on) notifyText = '';
  }
  const key = (fn) => () => { if (open) { fn(); dirty = true; } };
  ctx.onKey('KeyP', () => setOpen(!open));
  for (const k of ['KeyW', 'ArrowUp']) ctx.onKey(k, key(() => { if (!inThread) sel = Math.max(0, sel - 1); }));
  for (const k of ['KeyS', 'ArrowDown']) ctx.onKey(k, key(() => { if (!inThread) sel = Math.min(Math.max(0, count() - 1), sel + 1); }));
  for (const k of ['KeyA', 'ArrowLeft', 'Backspace', 'Escape']) ctx.onKey(k, key(() => { if (inThread) inThread = null; else if (k === 'KeyA' || k === 'ArrowLeft') turn(-1); else setOpen(false); }));
  for (const k of ['KeyD', 'ArrowRight']) ctx.onKey(k, key(() => { if (!inThread) turn(1); }));
  for (const k of ['KeyE', 'Enter']) ctx.onKey(k, key(() => { if (!inThread && tab === 'jobs' && ctx.economy) { const r = ctx.economy.menu()[sel]; if (r) { r.run(); sel = 0; } return; } if (!inThread && tab === 'messages') { const id = threadList().reverse()[sel]; if (id) { inThread = id; T[id].unread = 0; } } }));
  for (let n = 1; n <= 4; n++) { ctx.onKey('Digit' + n, key(() => reply(n - 1))); ctx.onKey('Numpad' + n, key(() => reply(n - 1))); }
  ctx.onKey('KeyG', key(() => {
    if (inThread || tab !== 'contacts' || !ctx.ui || !ctx.ui.waypoint) return;
    const id = contacts()[sel], p = id && spot(id);
    wp = p ? { x: p.x, z: p.z } : null; ctx.ui.waypoint('phone', wp);
    if (ctx.ui.say) ctx.ui.say('Phone', p ? `Waypoint set: ${CAST[id].name}.` : `${CAST[id].name} is not out right now.`);
  }));

  ctx.phone = {
    open: (t) => { setOpen(true); if (open && t && tabs().includes(t)) tab = t; }, close: () => setOpen(false), isOpen: () => open,
    notify: (id) => { if (T[id]) notify(id); },
    threads: () => Object.values(T).map((t) => ({ id: t.id, msgs: t.msgs.length, done: t.done, waiting: !!t.wait, unread: t.unread })),
  };
  ctx.expose({ phone: ctx.phone });

  let checkT = 2, demo = q.get('phone');
  return {
    step(dt) {
      // held where the phone came out (the walking keys choose in the phone)
      if (open && hold) { const L = hold.L; if (L !== ctx.lead() || L.car || L.ride) setOpen(false); else L.walker.place(hold.x, hold.y, hold.z, hold.yaw); }
      for (const id in T) { const t = T[id]; if (t.typing > 0 && (t.typing -= dt) <= 0) { pump(t); if (inThread !== id) notify(id); } }
      if (demo && ctx.frames > 40 && SCENES[demo] && SCENES[demo].phone) { const id = demo; demo = null; if (!T[id]) deliver(id); setOpen(true); inThread = id; T[id].unread = 0; }
      checkT -= dt; if (checkT > 0) return; checkT = 2;
      const S = story(); if (!S) return;
      // the waypoint set from the contacts goes once the lead is there
      const L = ctx.lead(), p = L && ctx.player();
      if (wp && p && Math.hypot(wp.x - p.x, wp.z - p.z) < pv('story_arrive')) { wp = null; if (ctx.ui && ctx.ui.waypoint) ctx.ui.waypoint('phone', null); }
      const di = dateIndex(S.date()), h = ctx.clock / 60;
      for (const id of IDS) if (!T[id] && threadReady(SCENES[id], S.test, di < 0 ? 99 : di, h)) { deliver(id); break; }
    },
    hud() { if (open && dirty) { ui.render(model()); dirty = false; } else if (open && ctx.frames % 60 === 0) dirty = true; },
    save: () => ({ phone: Object.fromEntries(Object.values(T).map((t) => [t.id, { msgs: t.msgs, run: t.run.save(), unread: t.unread, done: t.done }])) }),
    load(data) {
      if (!data.phone) return;
      for (const [id, s] of Object.entries(data.phone)) {
        if (!sceneOf(id)) continue;
        const run = createRunner(id, story().api, { resume: s.run }), t = T[id] = { id, msgs: s.msgs || [], run, unread: s.unread || 0, done: !!s.done, wait: null, typing: 0 };
        for (const m of t.msgs) m.seen = m.seen || t.done;
        if (!t.done) { const entered = !!s.run.entered, e = run.current(); if (entered) e.shown = true; if (e.kind === 'choice') t.wait = e; else pump(t); }
      }
    },
  };
}
