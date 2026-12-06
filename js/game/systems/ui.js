// HUD panels in the look mockup's style (js/ui/hud_panels.js): objective, money, heat and banner, subtitles, dialogue choices.
// Publishes ctx.ui: objective(text, metres | label), money(eur), heat(n0to5, banner), say(speaker, line) (queued, timed by
// the subtitle rule), choices([texts], { timeout, fallback }) -> Promise<index> (keys 1-4), clear() (objective, subtitles and
// choices; money and heat stay), mapExtras() (what the minimap draws besides the markers: { search, markers }), skip()
// (the subtitles on screen and queued), waypoint(key, { x, z } | null) (a minimap marker: 'mission', 'phone'); say takes an
// optional speaker colour and a timed choice shows a bar (systems/dialogue.js, systems/phone.js).
// Reads: ctx.police.status() -> { known 0..5, searching, area {x,z,r} | null, banner } if the police system exists (it then
// drives heat, banner and the search circle; ctx.ui.heat() applies while it does not), ctx.lead() (leads), ctx.clock, ctx.DATE.
// ?uidemo[=harbour|coast|lane|night] fills the panels with the mockup's sample content for that view (default: ?view).
import { createPanels, createSubtitles, createChoices, weekdayName, wrapText } from '../../ui/hud_panels.js';

// the mockup's four HUD states (mockup/index.html, VIEWS); dist is a label or metres; marks: police dots (metres from the lead)
const DEMO = {
  harbour: { obj: ['Meet Nico at the ferry dock', 240], money: 12480, day: 'Thu', heat: [0, ''] },
  coast: { obj: ['Deliver the crate to Capo Faro', 1400], money: 12480, day: 'Thu', heat: [0, ''] },
  lane: { obj: ['Find out who moved the nets', 'Old town'], money: 3950, day: 'Fri', heat: [0, ''],
    sub: ['Signora Marta', 'You are the Baresi boy. Your father still owes me for the nets.'],
    choices: ['I will settle it this week.', 'That is between you and him.', 'Say nothing and keep walking.'] },
  night: { obj: ['Stay out of sight until the search ends', ''], money: 12480, day: 'Sat', heat: [2, 'Police are searching the harbour'],
    search: [-28, 18, 58], marks: [[-34, 12], [-60, 30]] },
};

export function create(ctx) {
  const $ = (id) => document.getElementById(id);
  const els = { obj: $('ui-obj'), money: $('ui-money'), pips: $('ui-pips'), alert: $('ui-alert'), day: $('ui-day'), sub: $('ui-sub'), choices: $('ui-choices') };
  if (!els.obj) return {};   // a page without the panels (tests)
  const P = createPanels(els);
  const subs = createSubtitles(P.showSub, P.hideSub), ch = createChoices(P.showChoices, P.hideChoices);
  const name = ctx.q.get('uidemo') || (ctx.q.has('uidemo') ? ctx.q.get('view') : null), demo = DEMO[name] || null;
  let manualHeat = 0, manualBanner = '';
  const wp = {}, marks = [];   // waypoints (drawn as the minimap's lead dots until it has a marker of their own)
  const extras = { search: null, markers: [] }, area = { x: 0, z: 0, r: 0 }, dots = [{ x: 0, z: 0, kind: 'police' }, { x: 0, z: 0, kind: 'police' }];

  const ui = {
    objective: P.objective, money: P.money,
    heat(n, banner) { manualHeat = n; manualBanner = banner || ''; },
    say: (speaker, line, colour) => subs.say(speaker, line, colour),
    skip: () => subs.clear(),
    waypoint(key, p, kind) { if (p) { wp[key] = wp[key] || { x: 0, z: 0, kind: kind || 'lead', waypoint: key }; wp[key].x = p.x; wp[key].z = p.z; } else wp[key] = null; marks.length = 0; for (const k in wp) if (wp[k]) marks.push(wp[k]); },
    choices: (texts, opt) => ch.open(texts, opt),
    clear() { P.objective(''); subs.clear(); ch.clear(); },
    mapExtras: () => extras,
    get subtitleActive() { return subs.active(); },
    get choicesActive() { return ch.active(); },
  };
  ctx.ui = ui;
  for (let n = 1; n <= 4; n++) { ctx.onKey('Digit' + n, () => ch.press(n)); ctx.onKey('Numpad' + n, () => ch.press(n)); }
  ctx.expose({ get ui() { return ui; } });

  if (demo) {
    P.objective(...demo.obj); P.money(demo.money);
    if (demo.sub) P.showSub(demo.sub[0], wrapText(demo.sub[1])[0]);
    if (demo.choices) P.showChoices(demo.choices);
  }

  return {
    step(dt) { subs.update(dt); ch.update(dt); },
    hud() {
      const L = ctx.lead && ctx.lead(), st = ctx.police && ctx.police.status ? ctx.police.status() : null;
      P.setDay(demo ? demo.day : weekdayName(ctx.DATE, ctx.clock));
      let n = manualHeat, banner = manualBanner, a = null;
      if (st) { n = st.known; banner = st.banner || ''; a = st.area; }
      if (demo) { n = demo.heat[0]; banner = demo.heat[1]; if (demo.search && L) { const p = L.car ? L.car.cur.p : L.cur; area.x = p.x + demo.search[0]; area.z = p.z + demo.search[1]; area.r = demo.search[2]; a = area; } }
      P.heat(n, banner);
      extras.search = a;
      if (demo && demo.marks && L) { const p = L.car ? L.car.cur.p : L.cur; extras.markers = dots; demo.marks.forEach(([dx, dz], i) => { dots[i].x = p.x + dx; dots[i].z = p.z + dz; }); } else extras.markers = marks.length ? marks : EMPTY;
    },
  };
}
const EMPTY = [];
