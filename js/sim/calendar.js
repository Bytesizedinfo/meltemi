// The game's calendar: the date (Gregorian), the day of the week and of the year, leap years, and the next day at
// midnight. Pure module (no DOM, three.js or Rapier); no allocation after creation.
//   const cal = createCalendar(y, m, d)   cal.y, cal.m (1-12), cal.d, cal.dow (0 Sunday .. 6 Saturday), cal.doy (1-366),
//     cal.holiday (a Sunday or a public holiday),
//     cal.date ([y, m, d], one array kept up to date in place: systems that hold it see the new day)
//   cal.set(y, m, d) (an impossible date is clamped into its month), cal.next() (midnight: the day after), cal.key ('2026-07-15')
//   isLeap(y), daysIn(y, m), dayOfWeek(y, m, d), dayOfYear(y, m, d), addDays(y, m, d, n, out) -> out [y, m, d],
//   parseDate('2026-04-03') -> [y, m, d] | null, easter(y, out) -> out [m, d], isHoliday(y, m, d) (cal.holiday for the day)
export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const ML = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const daysIn = (y, m) => (m === 2 && isLeap(y) ? 29 : ML[m - 1]);
// Sakamoto's method (Gregorian), 0 = Sunday
const SK = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
export function dayOfWeek(y, m, d) { const yy = m < 3 ? y - 1 : y; return (yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) + SK[m - 1] + d) % 7; }
export function dayOfYear(y, m, d) { let n = d; for (let k = 1; k < m; k++) n += daysIn(y, k); return n; }
export function addDays(y, m, d, n, out = [0, 0, 0]) {
  while (n > 0) { d++; if (d > daysIn(y, m)) { d = 1; m++; if (m > 12) { m = 1; y++; } } n--; }
  while (n < 0) { d--; if (d < 1) { m--; if (m < 1) { m = 12; y--; } d = daysIn(y, m); } n++; }
  out[0] = y; out[1] = m; out[2] = d; return out;
}
// Public holidays: every Sunday, the fixed national days, Easter Monday and the comune's own patronal day, as the table of
// current holidays at https://en.wikipedia.org/wiki/Public_holidays_in_Italy gives them (read 2026-12-06): 1 and 6 January,
// 25 April, 1 May, 2 June, 15 August, 4 October, 1 November, 8, 25 and 26 December. Easter Sunday by the anonymous
// Gregorian algorithm (Meeus, Jones, Butcher). The island's patron is San Michele, kept on 8 May: the story's feast
// (js/sim/missions/defs.js DATES.san_michele_may), a choice of the story, not a sourced date.
const FIXED = [101, 106, 425, 501, 602, 815, 1004, 1101, 1208, 1225, 1226];
export const PATRON = [5, 8];
export function easter(y, out = [0, 0]) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  out[0] = Math.floor(n / 31); out[1] = n % 31 + 1; return out;
}
const ES = [0, 0], EM = [0, 0, 0];
export function isHoliday(y, m, d) {
  if (dayOfWeek(y, m, d) === 0 || FIXED.includes(m * 100 + d) || (m === PATRON[0] && d === PATRON[1])) return true;
  easter(y, ES); addDays(y, ES[0], ES[1], 1, EM); return m === EM[1] && d === EM[2];   // Easter Monday
}
export function parseDate(s) {
  const r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim()); if (!r) return null;
  const y = +r[1], m = +r[2], d = +r[3];
  return m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m) ? [y, m, d] : null;
}
const pad = (n) => (n < 10 ? '0' : '') + n;

export function createCalendar(y, m, d) {
  const date = [y, m, d];
  const cal = {
    y, m, d, dow: 0, doy: 1, holiday: false, date,
    get key() { return cal.y + '-' + pad(cal.m) + '-' + pad(cal.d); },
    set(y1, m1, d1) {
      m1 = Math.min(12, Math.max(1, m1 | 0)); d1 = Math.min(daysIn(y1, m1), Math.max(1, d1 | 0));
      cal.y = date[0] = y1 | 0; cal.m = date[1] = m1; cal.d = date[2] = d1;
      cal.dow = dayOfWeek(cal.y, cal.m, cal.d); cal.doy = dayOfYear(cal.y, cal.m, cal.d); cal.holiday = isHoliday(cal.y, cal.m, cal.d);
      return cal;
    },
    next() { addDays(cal.y, cal.m, cal.d, 1, date); return cal.set(date[0], date[1], date[2]); },
  };
  return cal.set(y, m, d);
}
