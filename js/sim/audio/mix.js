// The island's sound, as rules: how loud each source is at the listener, which sources get one of the few voices, the
// siren's two tones, the bells' schedule and partials, the air temperature the cicadas need, the cicadas' season and
// hours, the sea, wind and rain from the weather, the crowd's murmur, footstep cadence, the ferry's signal on leaving.
// Pure module (no DOM, WebAudio, three.js or Rapier): the game's sound (js/game/sound/graph.js, systems/audio.js) and
// the offline check (tools/audiocheck.html) read these. Levels are A-weighted dB at a stated distance; a point source
// loses 6 dB per doubling of distance, a line source (the shore) 3.
//   dbAt(L0, d0, d) level at d of a source of L0 at d0 (d under snd_dmin is held: finite at zero)
//   rangeOf(L0, d0, floor?) the distance at which it falls to the floor (nothing is computed beyond it)
//   gainOf(db) linear gain for a level at the listener (0 under the floor; snd_ref plays at 1, differences scaled by
//     snd_range, or by the factor setRange(k) chose: the settings' Reduced; setRange(null) goes back to snd_range)
//   vehicleDb(kind 'car' | 'scooter' | 'boat', v m/s) level at the pass-by distance; firing(kind, v) engine Hz
//   doppler(vs, vo) frequency ratio (vs: source speed toward the listener, vo: listener speed toward the source, m/s)
//   sirenFreq(t) Hz at t s after the siren starts; sirenCycle() s
//   bellPlan(minuteOfDay, out) -> strokes this minute rings (0 most minutes), out[k] = seconds after the minute
//   bellPartials(outF, outTau, outAmp) -> n (Hz, 1/e decay s, relative amplitude), BELL_AMP
//   airTemp(month 1-12, hour 0-24, weather { overcast, rain } | null, day = 15) C
//   cicadas(month, hour, tempC, rain 0..1) -> 0 | 1
//   seaDb(hs m, dShore m) at the listener; rainDb(rate mm/h); windDb(speed m/s)
//   talkDb(d) one talker at d; murmurDb(energy) the crowd from sum 10^(talkDb/10) over the people near
//   cadence(v m/s) steps a minute (0 standing)
//   ferryLeaves(prevRamp, ramp) true when the ferry's ramp is up and she pulls off (pieces.js ferryAt): the horn
//   loudest(levels, count, n, out) -> m: indices of the m <= n loudest of levels[0..count-1], loudest first
import { register, S, C, K, pv } from '../params.js';
import '../weather.js';            // ctt_naples (the climate normals), ams_rain, frontiers_gulf; jolt_engine (vehicle specs)
import '../vehicle/twowheel.js';   // wiki_primavera (the scooter's engine)
import '../peds/schedule.js';      // speed_purpose (walking speeds)

register({
  sfu_inverse: { t: 'SFU Handbook for Acoustic Ecology, Inverse square law: a point source in free field loses 6 dB per doubling of distance (line source 3 dB: seen only in a search summary of the Engineering Toolbox)', u: 'https://sfu.ca/sonic-studio-webdav/handbook/Inverse-Square_Law.html' },
  quebec_noise: { t: 'Gouvernement du Quebec, Noise measurement: normal conversation 60 dBA, moderate rain 50 dBA, busy street 70 dBA, noisy restaurant 80 dBA', u: 'https://www.quebec.ca/en/health/advice-and-prevention/health-and-environment/the-effects-of-environmental-noise-on-health/noise-measurement/' },
  chalmers_passby: { t: 'Chalmers thesis (snippet only): ISO 362 pass-by, microphone 7.5 m from the centre line at 50 km/h; EU type-approval average about 72 dB(A)', u: 'https://publications.lib.chalmers.se/records/fulltext/242350/242350.pdf' },
  eu_moped: { t: 'Regulation (EU) 168/2013 Annex VI (snippet only): mopeds up to 25 and up to 45 km/h, limits 66 and 71 dB (column unclear)', u: 'https://legislation.gov.uk/eur/2013/168/annex/VI/2016-01-01/data.xht' },
  svantek_bells: { t: 'Svantek, church bells noise (snippet only): roughly 110 to 125 dB near the tower, distance not given', u: 'https://svantek.com/services/church-bells-noise/' },
  colreg_annex3: { t: 'COLREG Annex III, technical details of sound signal appliances: whistle fundamental 250-700 Hz for a vessel under 75 m; 130 dB at 1 m for 20 to under 75 m', u: 'https://cultofsea.com/colregs/annexes/annex-iii-technical-details-of-sound-signal-appliances' },
  cfr_8334: { t: '33 CFR 83.34, manoeuvring and warning signals: a vessel leaving a berth sounds one prolonged blast', u: 'https://www.law.cornell.edu/cfr/text/33/83.34' },
  colreg_rule34: { t: 'COLREG Rule 34 (snippet only): a short blast about 1 s, a prolonged blast 4 to 6 s', u: 'https://www.cultofsea.com/colregs/part-d-sound-and-light-signals-rules-32-37/rule-34-manoeuvring-and-warning-signals/' },
  wiki_strike: { t: 'Wikipedia, Strike tone: bell partials relative to the prime, hum 0.500, prime 1.000, tierce 1.183, quint 1.506, nominal 2.000; the hum lingers longest, inharmonic partials die quickly', u: 'https://en.wikipedia.org/wiki/Strike_tone' },
  trieste_bells: { t: 'Diocese of Trieste, rules for ringing bells (CEI circular 33 of 2002): ordinary daily ringing only between 07:00 and 21:00', u: 'https://www.diocesi.trieste.it/wp-content/uploads/2021/02/Regolamentazione-del-suono-delle-campane.pdf' },
  wiki_angelus: { t: 'Wikipedia, Angelus: rung morning, noon and evening, three strokes three times with pauses (nine in all)', u: 'https://en.wikipedia.org/wiki/Angelus' },
  cicadasong_orni: { t: 'cicadasong.eu article 4, Cicada orni song: peak 4825 +/- 486 Hz, 4.7 echemes a second, an echeme 0.08 s; recorded June to August, 09:00-18:00, at 23-38 C', u: 'https://www.cicadasong.eu/files/article-4.pdf' },
  eje_orni: { t: 'European Journal of Entomology 2011 (France): Cicada orni peak 4.84 +/- 0.24 kHz', u: 'https://www.eje.cz/artkey/eje-201103-0005.php' },
  geopop_cicadas: { t: 'Geopop (snippet only): cicadas sing only above about 22 C', u: 'https://www.geopop.it/perche-le-cicale-si-sentono-solo-in-estate-cantano-solo-sopra-i-22-c/' },
  unifi_siren: { t: 'University of Florence, a real-time siren detector (snippet only, page 403): the Italian two-tone 392 Hz (G) and 660 Hz (E)', u: 'https://flore.unifi.it/bitstream/2158/356835/1/A%20REAL-TIME%20SIREN%20DETECTOR%20TO%20IMPROVE%20SAFETY%20OF%20GUIDE%20IN%20TRAFFIC.pdf' },
  certifico_dm1980: { t: 'D.M. 17 October 1980, the acoustic characteristics of supplementary warning devices (title and date read; the figures, in a PDF attachment, were not)', u: 'https://www.certifico.com/id/10124' },
  umass_cadence: { t: 'UMass, Tudor-Locke on walking cadence (snippet only): about 100 steps a minute is moderate walking, about 130 vigorous', u: 'https://www.umass.edu/news/article/tudor-locke-examines-walking-cadence' },
  wiki_voice: { t: 'Wikipedia, Voice frequency (snippet only): speech fundamental 90-155 Hz for men, 165-255 Hz for women', u: 'https://en.wikipedia.org/wiki/Voice_frequency' },
  wiki_c_sound: { t: 'Wikipedia, Speed of sound: 343 m/s in dry air at 20 C', u: 'https://en.wikipedia.org/wiki/Speed_of_sound' },
}, {
  // ---- distance and the mix ----
  snd_drop: S(6, 'dB per doubling', 'sfu_inverse', 'a point source in free field'),
  snd_line_drop: C(3, 'dB per doubling', 'sfu_inverse', 'ESTIMATE: a line source (the surf along the shore) loses 3 dB per doubling; seen only in a search summary', [3, 4.5]),
  snd_dmin: C(1, 'm', 'sfu_inverse', 'ESTIMATE: nearer than this a source is no point source and its level is held (finite at distance zero)', [0.3, 2]),
  snd_floor: C(40, 'dBA', 'quebec_noise', 'ESTIMATE: a source quieter than this at the listener is not computed (10 dB under moderate rain, masked by any ambience)', [30, 45]),
  snd_ref: C(85, 'dBA', 'quebec_noise', 'ESTIMATE (design): the level that plays at gain 1 (0 dB); a noisy restaurant (80 dBA) plays a few dB under it', [75, 95]),
  snd_range: C(0.75, '', 'quebec_noise', 'ESTIMATE (design): share of the real level differences kept in the mix (laptop speakers cannot play 50 dB of range); 1 keeps them all', [0.5, 1]),
  snd_indoor_db: C(-20, 'dB', 'quebec_noise', 'ESTIMATE: the outside heard through walls and shut windows (an open window takes about 10 dB, a shut one 20-30)', [-30, -10]),
  snd_indoor_lp: C(600, 'Hz', 'quebec_noise', 'ESTIMATE: walls pass the low end; the outside is low-passed here indoors', [300, 1200]),
  snd_c: K(343, 'm/s', 'wiki_c_sound', 'speed of sound in air at 20 C (the Doppler shift of passing sources)'),
  // ---- levels read on the page ----
  snd_conv: S(60, 'dBA', 'quebec_noise', 'normal conversation'),
  snd_conv_d: C(1, 'm', 'quebec_noise', 'ESTIMATE: the page gives no distance for conversation; about 1 m', [0.5, 2]),
  snd_rain: S(50, 'dBA', 'quebec_noise', 'moderate rain'),
  snd_street: S(70, 'dBA', 'quebec_noise', 'busy street (the traffic model\'s check)'),
  snd_restaurant: S(80, 'dBA', 'quebec_noise', 'noisy restaurant: the most the crowd\'s murmur reaches'),
  // ---- vehicles (the pass-by test: snippet only) ----
  snd_car: C(72, 'dBA', 'chalmers_passby', 'ESTIMATE: a car passing at 50 km/h, 7.5 m from its path (ISO 362; EU type-approval average about 72 dB(A), snippet only)', [68, 76]),
  snd_passby_d: C(7.5, 'm', 'chalmers_passby', 'ISO 362: the microphone 7.5 m from the path (snippet only)', [7.5, 7.5]),
  snd_passby_v: C(50, 'km/h', 'chalmers_passby', 'ISO 362: the pass-by at 50 km/h (snippet only)', [50, 50]),
  snd_speed_slope: C(30, 'dB per decade of speed', 'chalmers_passby', 'ESTIMATE: rise of the pass-by level with speed (tyre and engine noise; leans on the 50 km/h test)', [20, 40]),
  snd_idle: C(58, 'dBA', 'chalmers_passby', 'ESTIMATE: a vehicle at walking pace or idling, at the pass-by distance (14 dB under the 50 km/h pass)', [52, 64]),
  snd_scooter: C(71, 'dBA', 'eu_moped', 'ESTIMATE: a scooter passing at the pass-by distance and speed; the EU limit for mopeds up to 45 km/h (66 and 71, snippet only, column unclear)', [66, 76]),
  snd_boat: C(72, 'dBA', 'chalmers_passby', 'ESTIMATE: a gozzo\'s inboard diesel under way, at the pass-by distance (nothing found: taken as a car\'s pass-by)', [65, 80]),
  snd_car_rpm: C(2200, 'rpm', 'jolt_engine', 'ESTIMATE: a car in town cruises between idle (900) and the torque peak (3,000 rpm) of the game\'s supermini; a four-cylinder four-stroke fires twice a turn', [1500, 3000]),
  snd_scooter_rpm: C(7000, 'rpm', 'wiki_primavera', 'ESTIMATE: the CVT holds the 125 cc single between its torque (6,000) and power (7,700 rpm) peaks under way; it fires once every two turns', [6000, 7700]),
  snd_tyre_f: C(1000, 'Hz', 'chalmers_passby', 'ESTIMATE: centre of the tyre-road noise band that dominates a pass at speed', [700, 1400]),
  // ---- the siren (the decree\'s figures not readable) ----
  snd_siren_lo: C(392, 'Hz', 'unifi_siren', 'ESTIMATE: the low tone of the Italian two-tone (G; snippet only)', [360, 420]),
  snd_siren_hi: C(660, 'Hz', 'unifi_siren', 'ESTIMATE: the high tone (E; snippet only)', [620, 700]),
  snd_siren_tone: C(1, 's', 'certifico_dm1980', 'ESTIMATE: each tone lasts about 1 s (the decree\'s timing not read)', [0.5, 1.5]),
  snd_siren: C(120, 'dBA', 'quebec_noise', 'ESTIMATE: a siren at 1 m (nothing found); leans on audibility: 10 dB over a busy street (70 dBA) at 100 m is 80 dBA there, 120 at 1 m', [110, 125]),
  // ---- bells ----
  snd_bell: C(115, 'dBA', 'svantek_bells', 'ESTIMATE: a parish bell at 1 m; "110 to 125 dB close to the tower" (snippet only, distance not given)', [110, 125]),
  snd_bell_strike: C(500, 'Hz', 'wiki_strike', 'ESTIMATE: strike note (the prime) of a 300-600 kg parish bell, roughly 400-600 Hz (own reasoning, unsourced)', [400, 600]),
  snd_bell_ratio: S([0.5, 1, 1.183, 1.506, 2], '', 'wiki_strike', 'partials relative to the prime: hum, prime, tierce, quint, nominal'),
  snd_bell_tau: C(10, 's', 'wiki_strike', 'ESTIMATE: the hum\'s decay (1/e of its amplitude); the source gives no seconds, only that the hum lingers longest', [5, 20]),
  snd_bell_q: C(1, '', 'wiki_strike', 'ESTIMATE: a partial\'s decay time falls as (hum frequency / its frequency)^q, so higher partials die sooner', [0.5, 1.5]),
  snd_bell_open: S(7, 'h', 'trieste_bells', 'ordinary ringing from 07:00'),
  snd_bell_close: S(21, 'h', 'trieste_bells', 'ordinary ringing until 21:00 (nothing rings from 21:00)'),
  snd_angelus_group: S(3, 'strokes', 'wiki_angelus', 'three strokes three times with pauses: nine in all'),
  snd_angelus_am: C(7, 'h', 'wiki_angelus', 'ESTIMATE: the morning Angelus at the window\'s start (traditionally 06:00; nothing rings before 07:00)', [7, 8]),
  snd_angelus_noon: S(12, 'h', 'wiki_angelus', 'the noon Angelus'),
  snd_angelus_pm: C(18, 'h', 'wiki_angelus', 'ESTIMATE: the evening Angelus (traditionally 18:00; parishes move it with sunset)', [17, 20]),
  snd_stroke_s: C(2, 's', 'wiki_angelus', 'ESTIMATE: time between strokes', [1.2, 3]),
  snd_angelus_pause: C(6, 's', 'wiki_angelus', 'ESTIMATE: the pause between the Angelus\'s groups of three', [3, 10]),
  // ---- the ferry\'s whistle ----
  snd_horn: S(130, 'dB', 'colreg_annex3', 'whistle at 1 m, vessel of 20 to under 75 m (the island ferry is under 75 m: an inference from her length)'),
  snd_horn_f: C(300, 'Hz', 'colreg_annex3', 'ESTIMATE: the fundamental, inside the 250-700 Hz band for vessels under 75 m', [250, 700]),
  snd_horn_s: C(5, 's', 'colreg_rule34', 'ESTIMATE: a prolonged blast lasts 4 to 6 s (snippet only)', [4, 6]),
  snd_horn_leave: S(1, 'blasts', 'cfr_8334', 'leaving a berth: one prolonged blast'),
  // ---- cicadas (Cicada orni) ----
  snd_cicada_f: S(4825, 'Hz', 'cicadasong_orni', 'peak frequency (4.84 kHz in a second study, eje_orni)'),
  snd_cicada_rate: S(4.7, '1/s', 'cicadasong_orni', 'echemes a second'),
  snd_cicada_echeme: S(0.08, 's', 'cicadasong_orni', 'one echeme'),
  snd_cicada_months: S([6, 8], 'month', 'cicadasong_orni', 'recorded June to August'),
  snd_cicada_hours: S([9, 18], 'h', 'cicadasong_orni', 'recorded 09:00 to 18:00'),
  snd_cicada_temp: C(23, 'C', 'geopop_cicadas', 'ESTIMATE: they sing from about 22-24 C (popular sources, snippet only; the recordings were made at 23-38 C)', [22, 24]),
  snd_cicada_rain: C(0.05, '', 'cicadasong_orni', 'ESTIMATE: rain (0..1 of a downpour) that silences them (no recording in rain)', [0, 0.2]),
  snd_cicada: C(65, 'dBA', 'cicadasong_orni', 'ESTIMATE: a chorus among the pines, heard there (nothing found; over conversation, under a busy street)', [58, 72]),
  // ---- the sea, wind, rain ----
  snd_sea: C(55, 'dBA', 'quebec_noise', 'ESTIMATE: small waves lapping the quay, at the edge (a hiss like moderate rain\'s 50 dBA; nothing found)', [48, 62]),
  snd_sea_hs: C(0.25, 'm', 'frontiers_gulf', 'ESTIMATE: the wave height of that level, a summer sea in the gulf (a few tens of cm)', [0.1, 0.5]),
  snd_sea_slope: C(20, 'dB per decade of Hs', 'frontiers_gulf', 'ESTIMATE: surf power follows the wave energy (Hs squared)', [10, 25]),
  snd_sea_d0: C(2, 'm', 'quebec_noise', 'ESTIMATE: the distance from the water\'s edge at which snd_sea holds', [1, 5]),
  snd_wind: C(45, 'dBA', 'quebec_noise', 'ESTIMATE: wind in the ears and the leaves at snd_wind_v (under moderate rain; nothing found)', [38, 52]),
  snd_wind_v: C(5, 'm/s', 'quebec_noise', 'ESTIMATE: the wind speed of snd_wind', [5, 5]),
  snd_wind_slope: C(40, 'dB per decade of wind speed', 'quebec_noise', 'ESTIMATE: wind noise grows steeply with speed (aerodynamic noise as a high power of speed)', [25, 60]),
  snd_rain_rate: C(5, 'mm/h', 'ams_rain', 'ESTIMATE: the rate taken as moderate rain (the middle of the AMS band, 2.6-7.6 mm/h)', [2.6, 7.6]),
  snd_rain_slope: C(10, 'dB per decade of rain rate', 'quebec_noise', 'ESTIMATE: the sound power follows the drops landing per second, so the rate', [7, 15]),
  // ---- people ----
  snd_talk_share: C(0.35, '', 'quebec_noise', 'ESTIMATE: share of the people near who are talking at a time', [0.15, 0.6]),
  snd_crowd_r: C(40, 'm', 'quebec_noise', 'ESTIMATE: the murmur sums the people within this distance', [20, 60]),
  snd_voice_m: C(115, 'Hz', 'wiki_voice', 'ESTIMATE: a man\'s speech fundamental (90-155 Hz typical, snippet only)', [90, 155]),
  snd_voice_f: C(200, 'Hz', 'wiki_voice', 'ESTIMATE: a woman\'s speech fundamental (165-255 Hz typical, snippet only)', [165, 255]),
  snd_step: C(56, 'dBA', 'quebec_noise', 'ESTIMATE: a hard-soled footstep on stone paving at 1 m (quieter than conversation; heard from the camera a few metres behind)', [45, 62]),
  snd_cadence: C(115, 'steps/min', 'umass_cadence', 'ESTIMATE: walking at the work-trip pace (1.34 m/s); about 100 is moderate and 130 vigorous walking (snippet only)', [100, 130]),
  snd_cadence_exp: C(0.4, '', 'umass_cadence', 'ESTIMATE: cadence grows as speed^p (the step lengthens too); a 3.1 m/s jog then takes about 160 steps a minute', [0.3, 0.6]),
  // ---- air temperature (Naples 1991-2020 normals, read on the page 2026-12-06) ----
  snd_tmin: S([4.7, 5, 7.3, 9.9, 14, 18.1, 20.4, 21, 17.2, 13.5, 9.4, 5.9], 'C', 'ctt_naples', 'mean daily minimum, January to December'),
  snd_tmax: S([13.5, 14, 16.5, 19.5, 23.8, 28, 30.6, 31.2, 27, 23.2, 18.5, 14.4], 'C', 'ctt_naples', 'mean daily maximum, January to December'),
  snd_t_hmin: C(6, 'h', 'ctt_naples', 'ESTIMATE: the coolest hour (about sunrise)', [4, 7]),
  snd_t_hmax: C(15, 'h', 'ctt_naples', 'ESTIMATE: the warmest hour (mid-afternoon)', [13, 16]),
  snd_t_cloud: C(0.6, '', 'ctt_naples', 'ESTIMATE: share of the day\'s swing an overcast sky takes away', [0.3, 0.8]),
  snd_t_rain: C(3, 'C', 'ctt_naples', 'ESTIMATE: rain cools the air by up to this', [1, 5]),
});

const LOG2 = Math.log10(2);
// level at d of a source of L0 at d0 (6 dB per doubling; d held at snd_dmin and over)
export function dbAt(L0, d0, d) { return L0 - pv('snd_drop') * Math.log10(Math.max(d, pv('snd_dmin')) / d0) / LOG2; }
export function rangeOf(L0, d0, floor = pv('snd_floor')) { return d0 * 10 ** ((L0 - floor) * LOG2 / pv('snd_drop')); }
let rangeSet = null;   // the settings' range factor (systems/audio.js ctx.sound.range); null: the registry's snd_range
export function setRange(k) { rangeSet = typeof k === 'number' && k > 0 ? k : null; }
export function gainOf(db) { return db > pv('snd_floor') ? 10 ** ((rangeSet ?? pv('snd_range')) * (db - pv('snd_ref')) / 20) : 0; }

// vehicles: the pass-by level grows with speed (log), never under the idle level; a boat under way is at its level
export function vehicleDb(kind, v) {
  const kmh = Math.abs(v) * 3.6, idle = pv('snd_idle') - pv('snd_car');
  if (kind === 'boat') return pv('snd_boat') + (kmh > 3.6 ? 0 : idle);
  const L = kind === 'scooter' ? pv('snd_scooter') : pv('snd_car');
  return Math.max(L + idle, L + pv('snd_speed_slope') * Math.log10(Math.max(kmh, 1) / pv('snd_passby_v')));
}
// engine firing frequency: a four-cylinder four-stroke fires twice a turn, a single four-stroke once every two turns
// (the rpm rises a little with speed from the cruise value; a boat's diesel turns at about the car's cruise)
export function firing(kind, v) {
  const k = Math.min(1.3, 0.75 + Math.abs(v) / 40);
  if (kind === 'scooter') return pv('snd_scooter_rpm') * k / 120;
  if (kind === 'boat') return pv('snd_car_rpm') * 0.75 / 40;   // a three-cylinder diesel: 1.5 firings a turn
  return pv('snd_car_rpm') * k / 30;
}
export function doppler(vs, vo) { const c = pv('snd_c'); return (c + Math.max(-0.5 * c, vo)) / (c - Math.min(0.5 * c, vs)); }

// the siren: low and high tones of snd_siren_tone each
export function sirenFreq(t) { return Math.floor(Math.max(0, t) / pv('snd_siren_tone')) % 2 === 0 ? pv('snd_siren_hi') : pv('snd_siren_lo'); }
export function sirenCycle() { return 2 * pv('snd_siren_tone'); }

// bells: inside the ordinary window, the Angelus (three times three) at its three hours and, a design choice (no
// source for Campania), the hour's count (1-12) on every other hour; nothing at any other minute
export function bellPlan(minuteOfDay, out) {
  const m = Math.floor(minuteOfDay);
  if (m % 60 !== 0) return 0;
  const h = m / 60, st = pv('snd_stroke_s');
  if (h < pv('snd_bell_open') || h >= pv('snd_bell_close')) return 0;
  if (h === pv('snd_angelus_am') || h === pv('snd_angelus_noon') || h === pv('snd_angelus_pm')) {
    const g = pv('snd_angelus_group'), gap = (g - 1) * st + pv('snd_angelus_pause');
    for (let i = 0; i < g; i++) for (let k = 0; k < g; k++) out[i * g + k] = i * gap + k * st;
    return g * g;
  }
  const n = h % 12 || 12; for (let k = 0; k < n; k++) out[k] = k * st;
  return n;
}
// the partials: hum, prime, tierce, quint, nominal; relative amplitudes at the stroke (a timbre choice: the nominal
// strongest, the quint weak, as a struck bell is usually heard)
export const BELL_AMP = [0.45, 0.75, 0.55, 0.25, 1];
export function bellPartials(outF, outTau, outAmp) {
  const R = pv('snd_bell_ratio'), f0 = pv('snd_bell_strike'), q = pv('snd_bell_q');
  for (let i = 0; i < R.length; i++) { outF[i] = f0 * R[i]; outTau[i] = pv('snd_bell_tau') * (R[0] / R[i]) ** q; if (outAmp) outAmp[i] = BELL_AMP[i]; }
  return R.length;
}

// air temperature: the month's mean minimum and maximum (interpolated by day between the months' middles), a daily
// curve between the coolest and warmest hours, the swing narrowed under overcast and the air cooled in rain
export function airTemp(month, hour, weather = null, day = 15) {
  const lo = pv('snd_tmin'), hi = pv('snd_tmax'), f = (month - 1) + (day - 15) / 30.4, i0 = ((Math.floor(f) % 12) + 12) % 12, i1 = (i0 + 1) % 12, w = f - Math.floor(f);
  const tmin = lo[i0] + (lo[i1] - lo[i0]) * w, tmax = hi[i0] + (hi[i1] - hi[i0]) * w;
  const a = pv('snd_t_hmin'), b = pv('snd_t_hmax'), h = ((hour % 24) + 24) % 24;
  const c = h >= a && h <= b ? 0.5 - 0.5 * Math.cos(Math.PI * (h - a) / (b - a)) : 0.5 + 0.5 * Math.cos(Math.PI * (((h - b) + 24) % 24) / (24 - (b - a)));
  const mean = (tmin + tmax) / 2, oc = weather ? Math.min(1, Math.max(0, weather.overcast || 0)) : 0, rn = weather ? Math.min(1, Math.max(0, weather.rain || 0)) : 0;
  return mean + (tmin + (tmax - tmin) * c - mean) * (1 - pv('snd_t_cloud') * oc) - pv('snd_t_rain') * rn;
}
// cicadas sing in their months, in their hours, warm enough, dry
export function cicadas(month, hour, tempC, rain) {
  const M = pv('snd_cicada_months'), H = pv('snd_cicada_hours');
  return month >= M[0] && month <= M[1] && hour >= H[0] && hour < H[1] && tempC >= pv('snd_cicada_temp') && !(rain > pv('snd_cicada_rain')) ? 1 : 0;
}

// the sea along the shore: its level grows with the wave height and falls as a line source inland
export function seaDb(hs, dShore) {
  const d0 = pv('snd_sea_d0');
  return pv('snd_sea') + pv('snd_sea_slope') * Math.log10(Math.max(hs, 0.02) / pv('snd_sea_hs')) - pv('snd_line_drop') * Math.log10(Math.max(dShore, d0) / d0) / LOG2;
}
export function rainDb(rate) { return rate > 0 ? pv('snd_rain') + pv('snd_rain_slope') * Math.log10(rate / pv('snd_rain_rate')) : -Infinity; }
export function windDb(speed) { return speed > 0 ? pv('snd_wind') + pv('snd_wind_slope') * Math.log10(speed / pv('snd_wind_v')) : -Infinity; }

// the crowd: each talker's level at the listener; the murmur is the energy sum of the share who talk, at most a
// noisy restaurant
export function talkDb(d) { return dbAt(pv('snd_conv'), pv('snd_conv_d'), d); }
export function murmurDb(energy) { return energy > 0 ? Math.min(pv('snd_restaurant'), 10 * Math.log10(pv('snd_talk_share') * energy)) : -Infinity; }

// footsteps a minute from the walking speed (the reference walk is the work-trip pace)
export function cadence(v) { return v > 0.2 ? pv('snd_cadence') * (v / pv('speed_purpose').work) ** pv('snd_cadence_exp') : 0; }

// the ferry leaves when her ramp is up (pieces.js ferryAt: ramp 1 at ferry_ramp_s after the lift, then she pulls off)
export function ferryLeaves(prevRamp, ramp) { return prevRamp < 1 && ramp >= 1; }

// the n loudest (not the nearest): a partial insertion sort into out, no allocation
export function loudest(levels, count, n, out) {
  let m = 0;
  for (let i = 0; i < count; i++) {
    const L = levels[i]; if (!(L > -Infinity)) continue;
    if (m === n && L <= levels[out[m - 1]]) continue;
    let j = m < n ? m++ : m - 1;
    while (j > 0 && levels[out[j - 1]] < L) { out[j] = out[j - 1]; j--; }
    out[j] = i;
  }
  return m;
}
