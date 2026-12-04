// The HUD panels in the look mockup's style: objective chip, money, heat diamonds and police banner, subtitles with the
// Netflix timing rule, and the dialogue choices (keys 1-4). The logic (line breaking, timing, the queue, choices) is
// plain and runs under Node for tests; createPanels(els) is the only part that touches the DOM.
//   wrapText(text) -> pages: [[line, line], ...]   words broken at 42 characters, 2 lines a page
//   subtitleSeconds(chars)                         max(0.83, chars / 20) + 0.3, at most 7
//   createSubtitles(show, hide)                    .say(speaker, line, colour?), .update(dt), .clear(), .active()
//   createChoices(show, hide)                      .open(texts, { timeout, fallback }) -> Promise<index>, .press(n), .update(dt), .clear()
//   formatDistance(m), formatMoney(eur), weekdayName(date, clockMinutes)
//   createPanels(els) -> { objective, money, heat, showSub, hideSub, showChoices, hideChoices, setDay }   els: DOM elements by role
//   (showSub takes an optional speaker colour; showChoices an optional timeout in seconds, drawn as a bar that empties)
import { register, S, C, pv } from '../sim/params.js';

register({
  netflix_en: { t: 'Netflix Timed Text Style Guide (English): 20 characters per second for adults, 42 per line, 2 lines, events of 5/6 s (0.83 s) to 7 s', u: 'https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977' },
}, {
  sub_cps: S(20, 'chars/s', 'netflix_en', 'adult English reading speed'),
  sub_line: S(42, 'chars', 'netflix_en', 'characters per subtitle line'),
  sub_lines: S(2, 'lines', 'netflix_en', 'lines per subtitle event'),
  sub_min: S(0.83, 's', 'netflix_en', 'shortest event (5/6 s)'),
  sub_max: S(7, 's', 'netflix_en', 'longest event'),
  sub_pad: C(0.3, 's', 'netflix_en', 'ESTIMATE: extra time added to the characters-per-second duration (from the research notes, not measured)', [0, 0.6]),
});

const MAX_CHOICES = 4;   // keys 1-4: a layout limit, not a measured number

// Words are put on lines of at most `width` characters; a word longer than a line is cut. Lines go two to a page.
export function wrapText(text, width = pv('sub_line'), perPage = pv('sub_lines')) {
  const lines = []; let cur = '';
  for (let w of String(text).trim().split(/\s+/).filter(Boolean)) {
    while (w.length > width) { if (cur) { lines.push(cur); cur = ''; } lines.push(w.slice(0, width)); w = w.slice(width); }
    if (!cur) cur = w; else if (cur.length + 1 + w.length <= width) cur += ' ' + w; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  const pages = []; for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
  return pages;
}

export const subtitleSeconds = (chars) => Math.min(pv('sub_max'), Math.max(pv('sub_min'), chars / pv('sub_cps')) + pv('sub_pad'));

// Subtitles queue up: each page of a line is its own event, shown for its own time, the speaker on the first page only.
export function createSubtitles(show, hide) {
  const queue = []; let cur = null, left = 0;
  const next = () => { cur = queue.shift() || null; if (cur) { left = cur.time; show(cur.speaker, cur.lines, cur.colour); } else hide(); };
  return {
    say(speaker, line, colour) {
      wrapText(line).forEach((lines, i) => queue.push({ speaker: i ? '' : speaker, lines, colour, time: subtitleSeconds(lines.join(' ').length) }));
      if (!cur) next();
    },
    update(dt) { if (!cur) return; left -= dt; if (left <= 0) next(); },
    clear() { queue.length = 0; if (cur) { cur = null; hide(); } },
    active: () => !!cur || queue.length > 0,
    get queued() { return queue.length; },
  };
}

// One question at a time. Keys 1-4 (press(n), n from 1) resolve the promise with the 0-based index; the timeout, if
// given in seconds, resolves it with `fallback` (default -1, nothing chosen); clear() resolves it with -1.
export function createChoices(show, hide) {
  let texts = null, res = null, left = Infinity, fallback = -1;
  const finish = (i) => { const r = res; texts = null; res = null; left = Infinity; hide(); if (r) r(i); };
  return {
    open(list, opt = {}) {
      if (res) finish(-1);
      texts = list.slice(0, MAX_CHOICES); fallback = opt.fallback === undefined ? -1 : opt.fallback; left = opt.timeout > 0 ? opt.timeout : Infinity;
      return new Promise((resolve) => { res = resolve; show(texts, left < Infinity ? left : 0); });
    },
    press(n) { if (!texts || n < 1 || n > texts.length) return false; finish(n - 1); return true; },
    update(dt) { if (texts && (left -= dt) <= 0) finish(fallback); },
    clear() { if (texts) finish(-1); },
    active: () => !!texts,
  };
}

export const formatDistance = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(m / 10) * 10)} m`);
export const formatMoney = (eur) => '€' + Math.round(eur).toLocaleString('en-US');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// date is the game's [year, month 1-12, day]; the clock counts minutes since midnight and may run past a day
export const weekdayName = (date, clockMinutes = 0) => DAYS[(new Date(Date.UTC(date[0], date[1] - 1, date[2])).getUTCDay() + Math.floor(clockMinutes / 1440)) % 7];

export function createPanels(els) {
  const { obj, money, pips, alert, day, sub, choices } = els;
  const pipEls = pips ? [...pips.children] : [];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  let lastHeat = -1, lastBanner = null, lastObj = '';
  return {
    objective(text, dist) {
      const key = text ? text + '|' + dist : ''; if (key === lastObj) return; lastObj = key;
      obj.hidden = !text; if (!text) return;
      obj.replaceChildren(document.createTextNode(text));
      const d = typeof dist === 'number' ? formatDistance(dist) : dist; if (d) { obj.append(' '); obj.append(el('em', '', d)); }
    },
    money(eur) { money.hidden = eur == null; if (eur != null) money.textContent = formatMoney(eur); },
    heat(n, banner) {
      n = Math.max(0, Math.min(5, Math.round(n || 0)));
      if (n !== lastHeat) { lastHeat = n; pipEls.forEach((p, i) => p.classList.toggle('on', i < n)); }
      banner = banner || ''; if (banner !== lastBanner) { lastBanner = banner; alert.textContent = banner; alert.hidden = !banner; }
    },
    setDay(t) { if (day.textContent !== t) day.textContent = t; },
    showSub(speaker, lines, colour) {
      sub.replaceChildren();
      lines.forEach((l, i) => { if (i) sub.append(el('br')); if (i === 0 && speaker) { const b = el('b', '', speaker + ':'); if (colour) b.style.color = colour; sub.append(b, ' '); } sub.append(l); });
      sub.hidden = false;
    },
    hideSub() { sub.hidden = true; },
    showChoices(texts, timeout) {
      choices.replaceChildren(...texts.map((t, i) => { const r = el('span', 'ui-ch'); r.append(el('span', 'key', String(i + 1)), t); return r; }));
      choices.hidden = false;
      if (timeout > 0) {   // a timed choice: a bar that empties over the time left (laid out shown, then set going)
        const bar = el('i'); bar.style.cssText = 'display:block;height:3px;width:100%;background:var(--heat);border-radius:2px;margin-top:2px;transition:width linear';
        bar.style.transitionDuration = timeout + 's'; choices.append(bar); void bar.offsetWidth; bar.style.width = '0%';
      }
    },
    hideChoices() { choices.hidden = true; },
  };
}
