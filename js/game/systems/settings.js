// Pause and settings: Esc (with the mouse free; while it is captured the browser takes Esc to let it go, and the mouse
// let go by the browser is the same request) pauses the game and opens one panel (js/ui/settings.js) with four pages:
// Graphics (a preset and the switches behind it, with the frame time and render scale live), Sound (volume, mute, the
// difference between quiet and loud), Controls (every key by context) and Game (a new game, E twice). On the page
// list W S choose, E or D open, A or Esc resume; on a page W S choose, A D change (applied at once), E acts, Esc goes
// back. M mutes here too. A click back into the game (the mouse captured again) resumes. It opens only when no other
// panel, conversation, fade or the loading screen is up. While open: ctx.paused (no fixed step, the clock stands, the
// render goes on; the sound suspended) and every other key handler is held off.
// The rules (presets, steps, validation) are js/sim/settings.js. The choices are kept in localStorage under one key,
// apart from the save: a new game keeps them. URL switches win over them and are not stored: ?preset=performance|
// balanced|quality and ?set=facade:80,floor:0.75 (single switches over the preset; both for measurements), ?scale=
// (fixes the render scale), ?norefl. ?nosettings leaves the system out.
// Publishes: ctx.paused (true while open), ctx.settings { isOpen(), open(), close(), values(), preset(), hear() }
//   (hear: the Sound page is open, so the sound plays on though the game is paused and a change can be heard).
// Reads: ctx.gfx (shell: reflect, bounds, scale), ctx.env (setShadow, clearReflection), ctx.town (setDetail), ctx.flora
//   (setDensity), ctx.sound (systems/audio.js), and for "another panel is up" ctx.phone, ctx.shops, ctx.property,
//   ctx.dialogue, ctx.interiors (all optional).
import { DEFAULTS, PRESETS, PRESET_NAMES, parse, validate, presetOf, withPreset, stepped, rangeK } from '../../sim/settings.js';
import { createSettingsUI } from '../../ui/settings.js';

const KEY = 'meltemi.settings';
const PAGES = ['Graphics', 'Sound', 'Controls', 'Game'];
const K = (k, what) => `<b>${k}</b> ${what}`, L = (...a) => a.join(' &nbsp; ');
const CONTROLS = [
  ['On foot', L(K('W A S D', 'walk'), K('Shift', 'run'), K('click', 'capture the mouse to look around'), K('E', 'get in a car or on a ride, a door, a counter'), K('T', 'talk'), K('Tab', 'play the other lead'), K('C', 'hat and glasses'), K('P', 'phone'), K('Z', 'wait for the hour the story needs'))],
  ['A fight', L(K('J', 'or <b>click</b> punch'), K('K', 'heavy'), K('Q', 'block'), K('Space', 'dodge'), K('F', 'shove'))],
  ['Car', L(K('W A S D', 'drive'), K('Space', 'handbrake'), K('E', 'get out'), K('R', 'back to the road'))],
  ['Scooter', L(K('W', 'throttle'), K('S', 'brake'), K('A D', 'lean'), K('E', 'get off'))],
  ['Boat', L(K('W', 'ahead'), K('S', 'astern'), K('A D', 'helm'), K('E', 'step ashore at a landing'))],
  ['Conversation', L(K('1-4', 'choose'), K('Enter', 'skip the line'))],
  ['Phone', L(K('P', 'open and close'), K('W S', 'choose'), K('E', 'open'), K('A D', 'tabs'), K('1-4', 'reply'), K('A', 'back'))],
  ['Shops and home', L(K('W S', 'choose'), K('E', 'buy or do'), K('A', 'or <b>Esc</b> leave'))],
  ['Sound and pause', L(K('M', 'mute'), K('Esc', 'pause and this panel (with the mouse captured, Esc frees it and pauses)'))],
];
const NAV = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function create(ctx) {
  const { q } = ctx;
  if (q.has('nosettings') || typeof document === 'undefined') return {};
  const fixedScale = q.has('scale'), noRefl = q.has('norefl'), urlPreset = PRESETS[q.get('preset')] ? q.get('preset') : null;
  let base; try { base = parse(localStorage.getItem(KEY)); } catch (e) { base = { ...DEFAULTS }; }   // the player's own choices (stored)
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(base)); } catch (e) { /* storage unavailable */ } };
  let cur = urlPreset ? withPreset(base, urlPreset) : { ...base };   // what runs: the stored choices under the URL's preset
  if (q.get('set')) { const o = {}; for (const kv of q.get('set').split(',')) { const [k, v] = kv.split(':'); o[k] = v === 'true' ? true : v === 'false' ? false : Number.isNaN(+v) ? v : +v; } cur = validate({ ...cur, ...o }); }

  // apply what differs from prev (at start: from the game as it was built, DEFAULTS, so the defaults touch nothing)
  function apply(s, prev) {
    const ch = (k) => s[k] !== prev[k];
    if (ch('shadow')) ctx.env.setShadow(s.shadow);
    if (ch('reflect') || ctx.gfx.reflect !== (s.reflect && !noRefl)) { ctx.gfx.reflect = s.reflect && !noRefl; if (!ctx.gfx.reflect) ctx.env.clearReflection(); }
    if (ch('facade') && ctx.town.setDetail) ctx.town.setDetail(s.facade);
    if (ch('flora') && ctx.flora) ctx.flora.setDensity(s.flora);
    if (ch('floor') || ch('ceil')) ctx.gfx.bounds(s.floor, s.ceil);
    if (ctx.sound) {
      if (ch('volume')) ctx.sound.volume(s.volume);
      if (s.mute !== ctx.sound.muted()) ctx.sound.mute(s.mute);
      if (ch('range')) ctx.sound.range(s.range === 'reduced' ? rangeK(s) : null);
    }
  }
  apply(cur, DEFAULTS);
  // a change made in the panel goes to what runs and to what is stored (a URL switch's own values never are)
  function set(next) {
    const prev = cur; cur = next;
    for (const k in next) if (next[k] !== prev[k]) base[k] = next[k];
    apply(cur, prev); store(); dirty = true;
  }

  // ---- the panel ----
  const hudEl = document.getElementById('hud'), ui = hudEl ? createSettingsUI(hudEl) : null;
  let open = false, page = -1, sel = 0, confirm = false, dirty = true, liveN = 0;
  const loading = () => { const l = document.getElementById('load'); return !!(l && l.isConnected); };
  const others = () => !!((ctx.phone && ctx.phone.isOpen && ctx.phone.isOpen()) || (ctx.shops && ctx.shops.panel && ctx.shops.panel())
    || (ctx.property && ctx.property.panel && ctx.property.panel()) || (ctx.dialogue && ctx.dialogue.busy && ctx.dialogue.busy())
    || (ctx.interiors && ctx.interiors.busy && ctx.interiors.busy()) || document.querySelector('[class*="fade"].on') || loading()
    || [...document.body.children].some((e) => e.style.position === 'fixed' && +e.style.opacity > 0));   // a set piece's or a door's veil
  function openPanel() {
    if (open || !ui || others()) return false;
    open = true; ctx.paused = true; page = -1; sel = 0; confirm = false; ui.show(true); render(); return true;
  }
  function closePanel() { if (!open) return; open = false; ctx.paused = false; confirm = false; ui.show(false); }

  const onOff = (v) => (v ? 'On' : 'Off');
  function rows() {
    if (page < 0) return [...PAGES.map((n, i) => ({ name: n, value: [cap(presetOf(cur)), ctx.sound ? (cur.mute ? 'muted' : Math.round(cur.volume * 100) + ' %') : 'off', '', ''][i], go: i, fixed: true })), { name: 'Resume', value: '', go: -1, fixed: true }];
    if (page === 0) return [
      { name: 'Preset', value: cap(presetOf(cur)), step: (d) => { const i = PRESET_NAMES.indexOf(presetOf(cur)); set(withPreset(cur, PRESET_NAMES[i < 0 ? 1 : Math.max(0, Math.min(2, i + d))])); } },
      { name: 'Sun shadows', value: cur.shadow ? cur.shadow + ' px' : 'Off', key: 'shadow' },
      noRefl ? { name: 'Sea reflection', value: 'Off (?norefl)', fixed: true, dim: true } : { name: 'Sea reflection', value: onOff(cur.reflect), key: 'reflect' },
      { name: 'Detailed facades', value: 'to ' + cur.facade + ' m', key: 'facade' },
      ctx.flora ? { name: 'Plants', value: Math.round(cur.flora * 100) + ' %', key: 'flora' } : { name: 'Plants', value: 'Off (?noflora)', fixed: true, dim: true },
      fixedScale ? { name: 'Render scale', value: 'fixed (?scale=)', fixed: true, dim: true } : { name: 'Render scale, lowest', value: cur.floor.toFixed(2), key: 'floor' },
      ...(fixedScale ? [] : [{ name: 'Render scale, highest', value: cur.ceil.toFixed(2), key: 'ceil' }]),
    ];
    if (page === 1) {
      if (!ctx.sound) return [{ name: 'Sound', value: 'left out (?nosound)', fixed: true, dim: true }];
      return [
        { name: 'Volume', value: Math.round(cur.volume * 100) + ' %', key: 'volume' },
        { name: 'Mute (M)', value: onOff(cur.mute), key: 'mute' },
        { name: 'Quiet and loud', value: cur.range === 'reduced' ? 'Reduced' : 'Normal', key: 'range' },
      ];
    }
    if (page === 2) return CONTROLS.map(([name, keys]) => ({ name, keys }));
    return [{ name: 'New game', value: confirm ? 'press E again' : 'E', fixed: true, act: newGame }];
  }
  const NOTES = ['', 'Reduced brings the quiet sounds (rain, the sea, a bell far off) closer to the loud ones (a siren, an engine close by): easier on laptop speakers.',
    '', 'The story starts again from the beginning and the saved game is lost. These settings are kept.'];
  const HINTS = ['<b>W S</b> choose · <b>A D</b> change · <b>Esc</b> back', '<b>W S</b> choose · <b>A D</b> change · <b>M</b> mute · <b>Esc</b> back', '<b>W S</b> scroll · <b>Esc</b> back', '<b>E</b> new game · <b>Esc</b> back'];
  function liveLine() {
    const s = window.__perf && window.__perf.summary ? window.__perf.summary() : null; if (!s) return '';
    return `Frame <b>${s.interval.p50 ?? '-'}</b> ms (95 %: ${s.interval.p95 ?? '-'}) · GPU ${s.gpu.p50 ?? 'n/a'} ms · scale <b>${(+ctx.gfx.scale).toFixed(2)}</b>${fixedScale ? ' fixed' : ''} · ${s.draws} draws`;
  }
  function render() {
    const R = rows(); sel = Math.max(0, Math.min(R.length - 1, sel));
    ui.render({
      title: 'Paused', tabs: PAGES.map((n, i) => ({ name: n, on: i === page })),
      rows: R.map((r, i) => ({ ...r, sel: i === sel })),
      note: page < 0 ? '' : page === 0 && urlPreset ? `?preset=${urlPreset} in the address: changes here are kept for the next visit without it.` : NOTES[page],
      live: page === 0 ? liveLine() : '',
      hint: page < 0 ? '<b>W S</b> choose · <b>E</b> open · <b>A</b> or <b>Esc</b> resume' : HINTS[page],
    });
    dirty = false;
  }
  function newGame() {
    if (!confirm) { confirm = true; dirty = true; return; }
    ctx.saves.fresh();   // systems/saves.js: the save dropped, none written on the way out, the page again
  }
  function key(code) {
    const R = rows(), r = R[sel];
    if (code === 'Escape' || code === 'Backspace') { if (page >= 0) { sel = page; page = -1; confirm = false; dirty = true; } else if (code === 'Escape') closePanel(); return; }
    if (code === 'KeyM') { if (ctx.sound) set({ ...cur, mute: !cur.mute }); return; }
    if (code === 'KeyW' || code === 'ArrowUp') { sel = Math.max(0, sel - 1); confirm = false; dirty = true; return; }
    if (code === 'KeyS' || code === 'ArrowDown') { sel = Math.min(R.length - 1, sel + 1); confirm = false; dirty = true; return; }
    const d = code === 'KeyA' || code === 'ArrowLeft' ? -1 : code === 'KeyD' || code === 'ArrowRight' ? 1 : 0, act = code === 'KeyE' || code === 'Enter';
    if (page < 0) {
      if (d < 0) { closePanel(); return; }
      if ((d > 0 || act) && r) { if (r.go < 0) closePanel(); else { page = r.go; sel = 0; dirty = true; } }
      return;
    }
    if (!r) return;
    if (d && r.step) r.step(d); else if (d && r.key) set(stepped(cur, r.key, d));
    else if (act && r.act) r.act();
  }
  // capture phase, ahead of the shell's key listener: while open no other system sees a key down (keys up still go
  // through, so nothing stays held); Esc that opens the panel is kept from the other systems too
  addEventListener('keydown', (e) => {
    if (!open) { if (e.code === 'Escape' && !e.repeat && openPanel()) { e.stopPropagation(); e.preventDefault(); } return; }
    e.stopPropagation(); if (e.code !== 'F5' && e.code !== 'F11' && e.code !== 'F12') e.preventDefault();
    if (e.repeat && !NAV.includes(e.code)) return;
    key(e.code); if (open && dirty) render();
  }, true);
  // the mouse let go by the browser (Esc while captured, the window left) pauses; captured again (a click), resumes.
  // The game's own code never lets it go; were it to, document.exitPointerLock marks the release as the game's.
  let locked = false, ours = false;
  if (document.exitPointerLock) { const ex = document.exitPointerLock.bind(document); document.exitPointerLock = () => { ours = true; return ex(); }; }
  document.addEventListener('pointerlockchange', () => {
    const now = !!document.pointerLockElement;
    if (locked && !now && !ours) openPanel();
    else if (!locked && now && open) closePanel();
    locked = now; ours = false;
  });

  const api = { isOpen: () => open, open: openPanel, close: closePanel, values: () => ({ ...cur }), preset: () => presetOf(cur), hear: () => open && page === 1 };
  ctx.settings = api;
  ctx.expose({ settings: { ...api, key, stored: () => ({ ...base }), state: () => ({ open, page, sel, paused: !!ctx.paused, clock: ctx.clock, reflect: ctx.gfx.reflect, lo: ctx.gfx.lo, hi: ctx.gfx.hi, scale: ctx.gfx.scale, preset: presetOf(cur) }) } });

  return {
    hud() {
      // M outside the panel: the stored choice follows
      if (ctx.sound && ctx.sound.muted() !== cur.mute) { cur = { ...cur, mute: ctx.sound.muted() }; base.mute = cur.mute; store(); dirty = true; }
      if (!open || !ui) return;
      if (dirty) render(); else if (page === 0 && ++liveN % 5 === 0) ui.live(liveLine());
    },
  };
}
