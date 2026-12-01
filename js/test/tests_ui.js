// HUD panel tests: the subtitle timing rule (Netflix English), line breaking at 42 characters, the subtitle queue, the
// choices on keys 1-4 (js/ui/hud_panels.js), the weekday from the game date and the money and distance formats.
import { pv } from '../sim/params.js';
import { wrapText, subtitleSeconds, createSubtitles, createChoices, weekdayName, formatMoney, formatDistance } from '../ui/hud_panels.js';

export const TESTS_UI = [
  {
    name: 'ui_subtitle_timing', tag: 'S', covers: ['sub_cps', 'sub_min', 'sub_max', 'sub_pad'],
    run() {
      // max(0.83, chars / 20) + 0.3, no event longer than 7 s
      const cases = [[0, 0.83 + 0.3], [10, 0.83 + 0.3], [20, 1.3], [42, 2.4], [84, 4.5], [400, 7]];
      const bad = cases.filter(([c, t]) => Math.abs(subtitleSeconds(c) - Math.min(7, t)) > 1e-9);
      return { pass: !bad.length && pv('sub_cps') === 20 && pv('sub_max') === 7, info: { bad, at84: subtitleSeconds(84) } };
    },
  },
  {
    name: 'ui_subtitle_wrap', tag: 'S', covers: ['sub_line', 'sub_lines'],
    run() {
      const txt = 'You are the Baresi boy. Your father still owes me for the nets, and he knows it very well indeed, so tell him I said so.';
      const pages = wrapText(txt), lines = pages.flat();
      const long = wrapText('x'.repeat(100)).flat();
      const ok = lines.every((l) => l.length <= 42) && pages.every((p) => p.length <= 2) && pages.length >= 2 && lines.join(' ') === txt && long.every((l) => l.length <= 42) && long.join('').length === 100;
      return { pass: ok, info: { pages: pages.length, widest: Math.max(...lines.map((l) => l.length)) } };
    },
  },
  {
    name: 'ui_subtitle_queue', tag: 'F',
    run() {
      // two lines queue: shown one after the other, each for max(0.83, chars/20)+0.3 s, the speaker only on a page's first part
      const log = []; let t = 0;
      const s = createSubtitles((sp, lines) => log.push([+t.toFixed(2), sp, lines.join('|')]), () => log.push([+t.toFixed(2), 'hide']));
      s.say('Marta', 'Come in.'); s.say('Nico', 'Good morning, Signora, how is the family?');
      const dt = 1 / 60; for (; t < 6; t += dt) s.update(dt);
      const first = log[0], second = log[1], gone = log[2], want1 = subtitleSeconds('Come in.'.length), want2 = subtitleSeconds('Good morning, Signora, how is the family?'.length);
      const ok = first && first[1] === 'Marta' && second && second[1] === 'Nico' && Math.abs(second[0] - want1) < 0.05 && gone && gone[1] === 'hide' && Math.abs(gone[0] - want1 - want2) < 0.05 && !s.active();
      return { pass: !!ok, info: { log, want1, want2 } };
    },
  },
  {
    name: 'ui_choices_keys', tag: 'F',
    async run() {
      let shown = null, hidden = 0;
      const c = createChoices((t) => { shown = t; }, () => { hidden++; });
      const results = [];
      const a = c.open(['one', 'two', 'three']); const wrong = c.press(4), ok = c.press(2); results.push(await a);
      const b = c.open(['a', 'b', 'c', 'd', 'e']); const five = shown.length; c.press(4); results.push(await b);
      const d = c.open(['x', 'y'], { timeout: 1, fallback: 0 }); for (let i = 0; i < 70; i++) c.update(1 / 60); results.push(await d);
      const e = c.open(['x', 'y']); c.clear(); results.push(await e);
      return { pass: !wrong && ok && five === 4 && results.join() === '1,3,0,-1' && !c.active() && hidden === 4, info: { results, five, hidden } };
    },
  },
  {
    name: 'ui_formats', tag: 'F',
    run() {
      // 15 July 2026 was a Wednesday; the clock running past midnight moves the day on
      const d = [2026, 7, 15], got = [weekdayName(d, 0), weekdayName(d, 1500), weekdayName([2026, 7, 18], 0)], m = formatMoney(12480), km = formatDistance(1400), mm = formatDistance(243);
      return { pass: got.join() === 'Wed,Thu,Sat' && m === '€12,480' && km === '1.4 km' && mm === '240 m', info: { got, m, km, mm } };
    },
  },
];
