// Who is out of doors, why, in what groups and how fast (research report, "Lunch at 13:20 or 14:20 sets the street
// clock" and "Pedestrians step out on a 3.3-second gap and walk in groups"). Pure module.
//   peopleOut(minutes, summer, out?) -> { residents, visitors, total, mix: { work, errand, leisure, tourist } } people out
//                                  of doors on the island at that time (mix: shares of them by trip purpose; written into
//                                  out when given)
//   outdoorShare(minutes, summer) share of residents out of doors (0..1)
//   groupSizeShares(purpose)    [p1, p2, p3, p4, p5]: share of PEOPLE walking alone, in pairs, threes, fours, five or more
//   groupSizePick(purpose, u)   group size for a newly formed group (u uniform 0..1): shares of people -> of groups
//   baseSpeed(purpose, age, z)  desired level-walking speed of one person (z: a standard normal draw)
//   groupSpeed(memberSpeeds, n) the speed a group of n walks at (Moussaid et al. 2010: v = 1.26 - 0.04 n)
//   gradeFactor(grade, older)   horizontal walking speed on a slope over level speed (Fujiyama & Tyler 2004 trend)
//   strollWeight(minutes, summer) extra pull of the shore during the evening stroll (1 outside it)
//   shopsOpen(minutes)          true when small shops are open (closed 13:00-15:00 and at night)
// Purposes: 'work' (commuting), 'errand' (household and family: shopping and errands), 'leisure' (residents out for
// leisure and social life), 'tourist' (visitors). Ages: 'child' | 'young' | 'adult' | 'middle' | 'older' (the avatar
// age bands in js/render/characters.js).
import { register, S, C, pv } from '../params.js';
import '../daily.js';   // registers the Eurostat source (eurostat_tus) these tables come from

register({
  procida_pop: { t: 'Wikipedia (it): Isola di Procida, 9,991 residents on 31 May 2026 (research report, "Only Procida matches the brief on both size and population")', u: 'https://it.wikipedia.org/wiki/Isola_di_Procida' },
  nova_2022: { t: 'Agenzia Nova (2022): the Capital of Culture year drew about 600,000 presences; about 2,000 beds essentially full from spring to autumn (research report 2)', u: 'https://www.agenzianova.com/news/capitale-della-cultura-procida-passa-il-testimone-a-bergamo-e-brescia/' },
  italia_hours: { t: 'Italia.it, opening hours in Italy: shops that close for lunch do so at roughly 13:00-15:00 (research report)', u: 'https://www.italia.it/it/italia/informazioni/orari-e-festivita-in-italia' },
  trova_aperto: { t: 'Trova Aperto listing: a clothes shop on Via Vittorio Emanuele, Procida, open 09:00-13:00 and 17:00-20:00 (research report 2)', u: 'https://trova-aperto.it/procida/ponente-by-divise-divise-2493157' },
  britannica_volta: { t: 'Britannica, volta: "at sundown much of the population strolls up and down the main street or, on the islands, along the shore" (search summary; research report)', u: 'https://britannica.com/topic/volta-Greek-leisure' },
  moussaid2010: { t: 'Moussaid, Perozo, Garnier, Helbing & Theraulaz (2010), The walking behaviour of pedestrian social groups and its impact on crowd dynamics, PLoS ONE 5(4): e10047 (Toulouse shopping street)', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2850937/' },
  fujiyama2004: { t: 'Fujiyama & Tyler (2004), Pedestrian speeds on stairs: an initial step for a simulation model (UCL): horizontal speeds on four real stairs, ages 25-60 and 60-81', u: 'https://discovery.ucl.ac.uk/id/eprint/1243/1/2004_21.pdf' },
}, {
  // Italy, Eurostat harmonised time-use survey (2008-09 fieldwork): share of the population whose main activity in each
  // hour (00..23, hourly means of ten-minute slots) is the given one. The sleep profile is it_asleep_by_hour (daily.js).
  it_leisure_by_hour: S([4.5, 1.8, 0.9, 0.4, 0.2, 0.2, 0.7, 2.1, 4.8, 8.7, 14.6, 16.6, 11.7, 11.9, 24.8, 30.3, 30.2, 32.3, 30.9, 20.4, 13.4, 16.7, 16.2, 10.6], '%', 'eurostat_tus', 'Italy: leisure and social life (TV excluded), by hour 00-23'),
  it_household_by_hour: S([1.6, 0.7, 0.4, 0.3, 0.2, 0.8, 3.2, 12.7, 23.6, 32.8, 35.1, 36.2, 27.9, 18.5, 19.9, 21.1, 24.7, 27.4, 32.3, 29.7, 19.4, 13.3, 5.8, 3.1], '%', 'eurostat_tus', 'Italy: household and family care (includes shopping and errands), by hour 00-23'),
  it_commute_by_hour: S([0.1, 0.0, 0.0, 0.0, 0.1, 0.6, 2.4, 7.5, 5.0, 1.2, 0.5, 0.5, 2.2, 4.9, 3.2, 2.0, 1.9, 3.0, 3.2, 2.1, 1.2, 0.4, 0.2, 0.1], '%', 'eurostat_tus', 'Italy: travel to and from work or study, by hour 00-23'),
  it_eating_by_hour: S([0.3, 0.1, 0.1, 0.0, 0.1, 0.7, 2.6, 9.5, 8.6, 4.9, 2.1, 1.7, 23.6, 36.7, 13.9, 2.9, 2.2, 1.8, 3.6, 23.1, 36.3, 14.4, 4.0, 1.2], '%', 'eurostat_tus', 'Italy: eating, by hour 00-23 (lunch peak 13:20, dinner 20:20)'),
  // how much of each activity happens in the streets (none of this is measured: the diaries record what, not where)
  out_leisure: C(0.3, '', 'eurostat_tus', 'ESTIMATE: share of leisure and social time spent out in the streets, squares and the harbour front (the rest is at home, in friends\' homes, in bars and on beaches)', [0.15, 0.5]),
  out_household: C(0.15, '', 'eurostat_tus', 'ESTIMATE: share of household and family time spent walking to shops and on errands', [0.08, 0.25]),
  out_commute: C(0.5, '', 'eurostat_tus', 'ESTIMATE: share of commuting done on foot on a small island town (the rest by car and scooter)', [0.3, 0.8]),
  island_residents: S(9991, 'people', 'procida_pop', 'residents on 31 May 2026'),
  summer_visitors: C(3000, 'people', 'nova_2022', 'ESTIMATE: visitors on the island on a July day: about 2,000 beds full plus day visitors (600,000 presences a year over a season of about 200 days is about 3,000 a day)', [2000, 6000]),
  visitor_out: C(0.55, '', 'nova_2022', 'ESTIMATE: share of visitors out in the streets at the evening peak (the rest on beaches, boats, in rooms and restaurants); through the day they follow the residents\' out-of-doors curve', [0.35, 0.75]),
  summer_shift: C(1.0, 'h', 'eurostat_tus', 'ESTIMATE: in July the evening (leisure from 16:00 on) runs this much later than the annual average in the diaries; the shift is not in the data', [0, 2]),
  stroll_window: S([17.5, 19.5], 'h', 'eurostat_tus', 'Italian evening stroll window, set by the leisure peak at 17:40 (research report; annual average, before summer_shift)'),
  stroll_shore: C(3.0, '', 'britannica_volta', 'ESTIMATE: how much more the harbour front draws people out for leisure during the evening stroll than other streets ("on the islands, along the shore")', [1.5, 5]),
  shop_hours: S([[9, 13], [17, 20]], 'h', 'trova_aperto', 'small shop hours, Procida listing; the lunch closure matches roughly 13:00-15:00 in italia_hours'),
  // groups (share of PEOPLE by group size): Lower Manhattan by trip purpose, and the share in groups on a shopping street
  group_tourist: S([12.2, 42.8, 22.0, 14.3, 8.6], '% of people', 'nyc_ped', 'tourists: alone, pairs, threes, fours, larger (n = 523)'),
  group_nonwork: S([33.9, 45.4, 14.9, 5.3, 0.5], '% of people', 'nyc_ped', 'non-work trips (n = 731); the 0.5 % in larger groups is the remainder'),
  group_work: S([72.9, 21.7, 5.4], '% of people', 'nyc_ped', 'work trips (n = 4,325): 72.9 alone, 21.7 pairs; the remaining 5.4 % (larger groups) are taken as threes'),
  group_share: S([55, 70], '% of people', 'moussaid2010', 'in groups on a Toulouse shopping street: low density weekday, moderate density Saturday'),
  group_speed: S([1.26, -0.04], 'm/s', 'moussaid2010', 'walking speed of a group of n at low density: v = 1.26 - 0.04 n'),
  group_spacing: S(0.78, 'm', 'moussaid2010', 'pairs walk abreast this far apart at low density (0.54 m at moderate density)'),
  speed_desired_sd: S(0.2, 'm/s', 'moussaid2010', 'SD of desired speed in the group model (mean 1.3 m/s)'),
  // walking speed by purpose and age (Lower Manhattan, 8,871 pedestrians; ft/s converted)
  speed_purpose: S({ work: 1.34, tourist: 1.16, errand: 1.19, leisure: 1.19 }, 'm/s', 'nyc_ped', 'median speeds: work trips 1.34, tourists 1.16, casual non-work 1.19'),
  speed_age: S({ child: 1.11, adult: 1.31, older: 1.11 }, 'm/s', 'nyc_ped', 'mean speeds: under 14, ages 14-65, over 65'),
  stair_speed: S([[24.6, 0.76, 0.73], [38.8, 0.48, 0.44]], '[deg, m/s ages 25-60, m/s ages 60-81]', 'fujiyama2004', 'horizontal speed going up real stairs, by pitch'),
});

const hourly = (T, h) => { const i = Math.floor(h) % 24, f = h - Math.floor(h); return T[i] + (T[(i + 1) % 24] - T[i]) * f; };
// the hour to read the annual diaries at: in summer the evening and night run later (from 15:00, fully from 18:00)
function diaryHour(minutes, summer) {
  const h = (((minutes / 60) % 24) + 24) % 24; if (!summer) return h;
  const sh = pv('summer_shift'), w = h >= 18 || h < 4 ? 1 : h > 15 ? (h - 15) / 3 : h < 6 ? (6 - h) / 2 : 0;
  return (h - sh * w + 24) % 24;
}

export function outdoorShare(minutes, summer = true) {
  const h = diaryHour(minutes, summer);
  return (pv('out_leisure') * hourly(pv('it_leisure_by_hour'), h) + pv('out_household') * hourly(pv('it_household_by_hour'), h) + pv('out_commute') * hourly(pv('it_commute_by_hour'), h)) / 100;
}

let PEAK = 0;
function peakShare() { if (!PEAK) for (let m = 0; m < 1440; m += 10) PEAK = Math.max(PEAK, outdoorShare(m, false)); return PEAK; }

export function peopleOut(minutes, summer = true, out = { mix: {} }) {
  const h = diaryHour(minutes, summer), N = pv('island_residents');
  const lei = pv('out_leisure') * hourly(pv('it_leisure_by_hour'), h) / 100, hh = pv('out_household') * hourly(pv('it_household_by_hour'), h) / 100, co = pv('out_commute') * hourly(pv('it_commute_by_hour'), h) / 100;
  const residents = N * (lei + hh + co);
  // visitors keep the residents' rhythm (their out-of-doors curve, shifted with summer), at their own level
  const visitors = summer ? pv('summer_visitors') * pv('visitor_out') * (lei + hh + co) / peakShare() : 0;
  const total = residents + visitors, k = total > 0 ? 1 / total : 0, m = out.mix;
  out.residents = residents; out.visitors = visitors; out.total = total; m.work = N * co * k; m.errand = N * hh * k; m.leisure = N * lei * k; m.tourist = visitors * k;
  return out;
}

export function strollWeight(minutes, summer = true) {
  const h = diaryHour(minutes, summer), [a, b] = pv('stroll_window');
  if (h < a - 0.75 || h > b + 0.75) return 1;
  const ramp = h < a ? (h - a + 0.75) / 0.75 : h > b ? (b + 0.75 - h) / 0.75 : 1;
  return 1 + (pv('stroll_shore') - 1) * ramp;
}

// how much people want a café table or a bench now, 0..1: leisure plus half the eating share, over the leisure peak
export function seatDemand(minutes, summer = true) {
  const h = diaryHour(minutes, summer), T = pv('it_leisure_by_hour'), lei = hourly(T, h), eat = hourly(pv('it_eating_by_hour'), h);
  let peak = 0; for (let i = 0; i < T.length; i++) peak = Math.max(peak, T[i]);
  return Math.min(1, (lei + 0.5 * eat) / peak);
}

export function shopsOpen(minutes) { const h = (((minutes / 60) % 24) + 24) % 24; return pv('shop_hours').some(([a, b]) => h >= a && h < b); }

export function groupSizeShares(purpose) { return pv(purpose === 'tourist' ? 'group_tourist' : purpose === 'work' ? 'group_work' : 'group_nonwork'); }
// shares of people in groups of size k -> shares of groups of size k (a group of k holds k people); larger means 5
export function groupSizePick(purpose, u) {
  const P = groupSizeShares(purpose); let tot = 0; for (let k = 0; k < P.length; k++) tot += P[k] / (k + 1);
  let acc = 0; for (let k = 0; k < P.length; k++) { acc += P[k] / (k + 1) / tot; if (u < acc) return k + 1; }
  return P.length;
}

export function baseSpeed(purpose, age, z = 0) {
  const SP = pv('speed_purpose'), SA = pv('speed_age'), ageK = (age === 'child' ? SA.child : age === 'older' ? SA.older : SA.adult) / SA.adult;
  const v = (SP[purpose] || SP.errand) * ageK, cv = pv('speed_desired_sd') / 1.3;   // the group model's SD around its 1.3 m/s mean, as a fraction
  return Math.max(0.5, v * (1 + cv * Math.max(-2.5, Math.min(2.5, z))));
}

// a group's pace: its members' mean pace, slowed with size along Moussaid's line (relative to a person alone)
export function groupSpeed(memberSpeeds, n) {
  let m = 0; for (let i = 0; i < n; i++) m += memberSpeeds[i]; m /= n;
  const [a, b] = pv('group_speed'); return m * (a + b * n) / (a + b);
}

// Horizontal speed on a slope over level speed. The stair data fall linearly with pitch and extrapolate back to about
// level walking speed at 0 degrees (0.76 m/s at 24.6 deg, 0.48 at 38.8 deg -> 1.24 m/s at 0), so a ramp is read off the
// same line: an extrapolation from stairs to ramps (no ramp measurement was found). Downhill is taken as level.
export function gradeFactor(grade, older = false) {
  if (grade <= 0) return 1;
  const T = pv('stair_speed'), j = older ? 2 : 1, slope = (T[1][j] - T[0][j]) / (T[1][0] - T[0][0]), v0 = T[0][j] - slope * T[0][0];
  const deg = Math.atan(grade) * 180 / Math.PI; return Math.max(0.3, (v0 + slope * deg) / v0);
}
