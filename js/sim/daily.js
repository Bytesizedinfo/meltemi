// The islanders' day, from Eurostat's harmonised time-use surveys (research report, "Lunch at 13:20 or 14:20 sets
// the street clock"). Pure module.
//   asleepShare(minutes)     share of people asleep or in personal care at that local time (0..1)
//   litWindowShare(minutes)  share of home windows lit, if it is dark outside (0..1)
import { register, S, C, pv } from './params.js';

register({
  eurostat_tus: { t: 'Eurostat harmonised European time-use surveys: participation by time of day (tus_00startime), Italy 2008-09; hourly means of ten-minute slots (research report)', u: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/tus_00startime?format=JSON&lang=EN&geo=IT&geo=EL&sex=T' },
}, {
  it_asleep_by_hour: S([[0, 90.0], [8, 29.3], [10, 7.2], [13, 4.0], [14, 8.1], [16, 7.5], [18, 5.1], [20, 5.1], [22, 36.2]], '[hour, %]', 'eurostat_tus', 'Italy: share of the population asleep or in personal care'),
  night_sleep_hold: C(6, 'h', 'eurostat_tus', 'ESTIMATE: the extract has no sample between 00:00 and 08:00, so the 00:00 share holds until this hour and then falls linearly to the 08:00 share', [5, 7]),
  lit_per_awake: C(0.5, '', 'eurostat_tus', "ESTIMATE: share of a home's street-facing windows lit while its people are awake after dark (not measured)", [0.3, 0.7]),
});

export function asleepShare(minutes) {
  const h = (((minutes / 60) % 24) + 24) % 24, T = pv('it_asleep_by_hour'), hold = pv('night_sleep_hold');
  const pts = [...T, [hold, T[0][1]]].sort((a, b) => a[0] - b[0]);   // [0,90] [6,90] [8,29.3] ... [22,36.2]
  pts.push([24, T[0][1]]);
  let i = 1; while (pts[i][0] < h) i++;
  const [h0, v0] = pts[i - 1], [h1, v1] = pts[i];
  return (v0 + (v1 - v0) * (h - h0) / Math.max(h1 - h0, 1e-6)) / 100;
}

export const litWindowShare = (minutes) => pv('lit_per_awake') * (1 - asleepShare(minutes));
