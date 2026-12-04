// Weather for the island from climate normals (Naples 1991-2020 as the island's proxy): a seeded generator that gives
// the same weather on the same date every time, and the state the game reads. Pure module (no DOM, three.js or
// Rapier); nothing is allocated in update().
// The day: wet or dry from a two-state Markov chain whose wet share is the month's normal wet days (the persistence is
// an estimate); a wind regime (libeccio from the south-west, scirocco from the south-east, tramontana from the north, or
// the light afternoon sea breeze) with estimated shares, wet days leaning to the libeccio; a wind strength around the
// month's mean (lognormal; an estimate); on a wet day one to three rain episodes of a few hours whose amounts share the
// day's total (exponential, mean the month's rain per wet day). The hour: the rain rate (mm/h) from the episodes, the
// wind from the day's values (interpolated noon to noon) with an afternoon maximum and a rise in the rain, the cloud
// from the month's sunshine with overcast round each episode. Lagged state: the water film on the ground (rain in;
// evaporation out, by sun, cloud and wind), the sea (Hs grows toward the wind's sea, H = k U2 / g scaled by the regime's
// fetch, in a few hours and falls more slowly; its travel direction turns to the wind's), and the ferries (hydrofoils
// and ferries stop at thresholds estimated from news reports and sail again below them with a margin).
// Missions force the weather: force(preset | partial, hours) blends it in over a registered time; release() blends back.
//   const W = createWeather({ seed, date: [y, m, d], minute, grip })   grip: a table to keep the wet grip factors in
//     (js/sim/vehicle/tyre.js GRIP, which every car's tyres read); W.update(y, m, d, minute) on any step (game time)
//   W.rain 0..1 (rate / wx_rain_full), W.rate mm/h, W.wet 0..1, W.film mm, W.cloud 0..1, W.overcast 0..1 (what the sky
//   shows), W.wind { speed m/s (10-min mean), dir rad (where it blows to, the x-z plane angle atan2(z, x) like sea.dir),
//   gust m/s, from deg (compass, where it comes from) }, W.regime, W.sea { hs m, period s, dir rad (the swells' travel
//   direction, as js/sim/boat.js seaSample reads it) } (the open sea at the harbour mouth), W.whitecap (share of the sea
//   white), W.ferries { hydrofoil, ferry } (true: sailing), W.seaTemp C, W.traffic { speed, volume } and W.walk
//   (multipliers for the street life), W.parasols 0..1 (the cafes' parasols closed), W.gripFactor(surface),
//   W.force(preset | partial, hours = Infinity, now = false), W.release(), W.forced, W.save(), W.load(state)
//   partial: { rain 0..1 | rate mm/h, cloud, wind m/s, from deg, gust m/s, hs m, period s }; presets: PRESETS
//   gripFactor(surface, wet), gripTable(wet, out), whitecap(U), windDir(fromDeg), fromDeg(dir), streetLife(rate, out)
import { register, S, C, pv, P } from './params.js';
import { hash2 } from './rng.js';
import { dayOfYear, daysIn, addDays } from './calendar.js';
import { SURFACES } from './vehicle/specs.js';
import './sun.js';   // registers island_lat (day length for the sunshine share)

register({
  ctt_naples: { t: 'Climates to Travel, Naples climate (1991-2020 normals): rain mm and days, sunshine hours, sea temperature and mean wind per month; cold winter days under the north wind (tramontana), hot summer days under the scirocco (the south wind from Africa), the summer sea breeze', u: 'https://www.climatestotravel.com/climate/italy/naples' },
  wiki_libeccio: { t: 'Wikipedia, Libeccio: the south-westerly wind of the western Mediterranean; it frequently raises high seas and may give violent westerly squalls', u: 'https://en.wikipedia.org/wiki/Libeccio' },
  windfinder_napoli: { t: 'Windfinder, Naples Capodichino wind statistics (2000-2026): mean direction about 222 deg (south-west), average 6 kn, gusts 23 kn', u: 'https://it.windfinder.com/windstatistics/napoli' },
  frontiers_gulf: { t: 'Frontiers in Marine Science 2020 (Gulf of Naples): Hs of a few tens of cm in June-August, up to 3 m in November-February; a buoy did not exceed 3.5 m in a severe storm', u: 'https://www.frontiersin.org/journals/marine-science/articles/10.3389/fmars.2020.00492/pdf' },
  pm_1964: { t: 'Pierson and Moskowitz 1964, J. Geophys. Res. 69(24): fully developed wind sea, Hs = 0.21 U2 / g and peak frequency 0.877 g / U (U at 19.5 m)', u: 'https://doi.org/10.1029/JZ069i024p05181' },
  fanpage_hydrofoils: { t: 'Fanpage: hydrofoils to Ischia and Procida cancelled in rough seas, "mare forza sei-sette" (no operator threshold given)', u: 'https://www.fanpage.it/napoli/mare-agitato-nel-golfo-di-napoli-cancellati-i-collegamenti-con-ischia-e-procida/' },
  espansione_2022: { t: 'Espansione TV (ANSA), 22 November 2022: wind peaking at 70-80 km/h and waves up to 4 m in the Gulf of Naples stopped every run of the fast craft and the ferries', u: 'https://www.espansionetv.it/2022/11/22/forti-piogge-e-vento-stop-collegamenti-in-golfo-napoli' },
  metoffice_beaufort: { t: 'Met Office, the Beaufort wind force scale: force 7 13.9-17.1 m/s (28-33 kn), force 8 17.2-20.7 m/s (34-40 kn), force 9 from 20.8 m/s', u: 'https://www.metoffice.gov.uk/weather/guides/coast-and-sea/beaufort-scale' },
  ams_rain: { t: 'AMS Glossary of Meteorology, Rain: light up to 2.5 mm/h, moderate 2.6-7.6 mm/h, heavy above 7.6 mm/h', u: 'https://glossary.ametsoc.org/wiki/Rain' },
  fhwa_weather: { t: 'FHWA, Empirical Studies on Traffic Flow in Inclement Weather: heavy rain cuts freeway capacity 14-15 %, light rain none; rain cuts speeds 5-12 %', u: 'https://ops.fhwa.dot.gov/publications/weatherempirical/sect2.htm' },
  mcgill_walk: { t: 'McGill University, To walk or not to walk: rain or snow cut walking by 32 % on average across nine cities', u: 'https://www.mcgill.ca/channels/news/walk-or-not-walk-question-175296' },
  cabrera_2018: { t: 'Cabrera et al. 2018: wet asphalt of pendulum value 57 and 37 gives locked-wheel friction about 0.44 and 0.36 at 50 km/h and more (a two-point fit: 0.20 + 0.0042 x pendulum value)', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5876603/' },
  marshalls_setts: { t: 'Marshalls DoP ME-354, granite setts: declared wet slip (pendulum) 16 polished, 75 flamed', u: 'https://dop.marshalls.co.uk/dop/declarations/marshallscouk/me-354-oberon-granite-setts-en1342-ec-dop_eu.pdf' },
  kubielas_2026: { t: 'Kubielas-Walasek, Swirska-Perkowska and Pawlik 2026: the pendulum simulates a locked wheel near 10 km/h; peak friction exceeds locked-wheel friction by more than 1.2 times', u: 'https://sjsutst.polsl.pl/archives/2026/vol131/103_SJSUTST131_2026_KubielasWalasek_SwirskaPerkowska_Pawlik.pdf' },
  monahan_1980: { t: 'Monahan and O\'Muircheartaigh 1980, J. Phys. Oceanogr. 10: whitecap coverage W = 3.84e-6 U10^3.41', u: 'https://journals.ametsoc.org/view/journals/phoc/10/12/1520-0485_1980_010_2094_opldoo_2_0_co_2.xml' },
  gunn_kinzer: { t: 'Gunn and Kinzer 1949, J. Meteor. 6: terminal velocity of water drops in still air (a 2 mm drop about 6.5 m/s)', u: 'https://journals.ametsoc.org/view/journals/atsc/6/4/1520-0469_1949_006_0243_ttvoff_2_0_co_2.xml' },
}, {
  // ---- climate normals (Naples 1991-2020) ----
  wx_rain_mm: S([105, 100, 85, 75, 50, 35, 25, 40, 80, 130, 160, 120], 'mm', 'ctt_naples', 'rain per month, January to December'),
  wx_rain_days: S([10, 10, 10, 9, 6, 4, 2, 4, 6, 8, 11, 11], 'days', 'ctt_naples', 'days with rain per month'),
  wx_sun_h: S([3.5, 4.5, 5, 6.5, 8, 9.5, 10, 9.5, 8, 6, 4, 3.5], 'h/day', 'ctt_naples', 'sunshine per day'),
  wx_sea_temp: S([15, 14, 14.5, 15.5, 18.5, 22.5, 25.5, 27, 25, 22, 19, 16.5], 'C', 'ctt_naples', 'sea temperature (14 C in February, 27 C in August)'),
  wx_wind_kmh: S([8.6, 9.8, 9.8, 9.1, 8.7, 8.3, 8.2, 7.6, 7.8, 7.4, 8.0, 9.2], 'km/h', 'ctt_naples', 'mean wind per month (7.4-9.8 km/h)'),
  wx_wind_mean_dir: S(222, 'deg', 'windfinder_napoli', 'annual mean wind direction at the airport (from the south-west)'),
  wx_lib_from: S(225, 'deg', 'wiki_libeccio', 'where the libeccio comes from (the south-west)'),
  wx_tra_from: S(0, 'deg', 'ctt_naples', 'where the tramontana comes from (the north wind)'),
  wx_sci_from: C(150, 'deg', 'ctt_naples', 'ESTIMATE: the scirocco, south-east in the wind rose, "the south wind from Africa" in the source', [135, 180]),
  wx_breeze_from: C(230, 'deg', 'ctt_naples', 'ESTIMATE: the afternoon sea breeze off the open sea to the west', [200, 300]),
  // ---- the day ----
  wx_wet_persist: C(0.4, '', 'ctt_naples', 'ESTIMATE: lag-one correlation of wet days (wet spells cluster; the research notes assume a wet-to-wet chance of 0.6-0.7 in winter, which this gives)', [0.3, 0.55]),
  wx_dry_shares: C(0.5, '', 'ctt_naples', 'ESTIMATE: share of dry days with only the light sea breeze; the rest split tramontana 0.25, libeccio 0.15, scirocco 0.10 (no directional frequency table exists for the station)', [0.3, 0.7]),
  wx_wet_lib: C(0.55, '', 'wiki_libeccio', 'ESTIMATE: share of wet days under the libeccio (the squally south-westerly off the open sea); tramontana 0.25, scirocco 0.2 (no directional rain statistics for the station)', [0.4, 0.7]),
  wx_wind_exposure: C(1.4, '', 'windfinder_napoli', 'ESTIMATE: the island\'s open coast against the inland airport station\'s mean wind', [1.0, 2.0]),
  wx_wind_sd: C(0.45, '', 'windfinder_napoli', 'ESTIMATE: day-to-day spread of the wind in mid-winter (log standard deviation; 0.55 of it in mid-summer)', [0.3, 0.6]),
  wx_wind_wet: C(1.6, '', 'windfinder_napoli', 'ESTIMATE: wind on a wet day against a dry day of the same regime', [1.2, 2.2]),
  wx_k_regime: C(1.4, '', 'windfinder_napoli', 'ESTIMATE: strength of the libeccio, tramontana and scirocco against the month\'s mean (the breeze 0.6 of it); 1.5, 1.3, 1.3 times this over 1.4', [1.1, 2.0]),
  wx_dir_spread: C(20, 'deg', 'ctt_naples', 'ESTIMATE: spread of a day wind direction either side of its regime', [10, 30]),
  wx_diurnal: C(0.25, '', 'ctt_naples', 'ESTIMATE: afternoon maximum of the wind (sea breeze), as a share of the day\'s mean', [0.1, 0.4]),
  wx_gust: C(1.5, '', 'windfinder_napoli', 'ESTIMATE: gust over the 10-minute mean on an open coast', [1.3, 1.7]),
  wx_rain_wind: C(0.4, '', 'ctt_naples', 'ESTIMATE: the wind\'s rise in a downpour (rain 1)', [0.2, 0.8]),
  wx_episodes_max: C(3, '', 'ctt_naples', 'ESTIMATE: rain episodes on a wet day, at most', [2, 4]),
  wx_episode_h: C(2.5, 'h', 'ctt_naples', 'ESTIMATE: mean length of a rain episode', [1.5, 4]),
  wx_wet_sun: C(0.2, '', 'ctt_naples', 'ESTIMATE: share of the possible sunshine on a wet day (the dry days\' share follows from the month\'s sunshine)', [0.1, 0.35]),
  wx_cloud_sd: C(0.15, '', 'ctt_naples', 'ESTIMATE: day-to-day spread of the cloud on dry days', [0.05, 0.25]),
  // ---- rain ----
  wx_rain_light: S(2.5, 'mm/h', 'ams_rain', 'light rain: up to 2.5 mm/h'),
  wx_rain_heavy: S(7.6, 'mm/h', 'ams_rain', 'heavy rain: above 7.6 mm/h'),
  wx_rain_full: C(8, 'mm/h', 'ams_rain', 'ESTIMATE: the rate drawn as rain 1 (heavy)', [6, 12]),
  wx_drop_v: S(6.5, 'm/s', 'gunn_kinzer', 'fall speed of a 2 mm raindrop (the streaks)'),
  // ---- the water film on the ground ----
  wx_film_cap: C(1.0, 'mm', 'cabrera_2018', 'ESTIMATE: water the paving holds before it runs off (depression storage)', [0.5, 2.0]),
  wx_film_full: C(0.25, 'mm', 'cabrera_2018', 'ESTIMATE: film at which a surface is fully wet (dark, glossy, the wet grip)', [0.1, 0.5]),
  wx_evap_sun: C(0.6, 'mm/h', 'ctt_naples', 'ESTIMATE: evaporation from wet paving in full sun overhead (a summer road dries in an hour or two)', [0.3, 1.0]),
  wx_evap_base: C(0.03, 'mm/h', 'ctt_naples', 'ESTIMATE: evaporation at night or under overcast, calm (a winter road stays damp for hours)', [0.01, 0.08]),
  wx_evap_wind: C(0.15, '1/(m/s)', 'ctt_naples', 'ESTIMATE: rise of the evaporation per m/s of wind', [0.05, 0.3]),
  // ---- the sea ----
  wx_pm_k: S(0.21, '', 'pm_1964', 'fully developed sea: Hs = 0.21 U2 / g'),
  wx_pm_wp: S(0.877, '', 'pm_1964', 'fully developed sea: peak angular frequency 0.877 g / U'),
  wx_fetch: C(0.7, '', 'frontiers_gulf', 'ESTIMATE: share of the fully developed sea the libeccio raises (long fetch across the Tyrrhenian); the scirocco 0.5, the tramontana 0.2 (from the mainland across the gulf), the breeze 0.5, as this times 5/7, 2/7, 5/7', [0.4, 1.0]),
  wx_hs_swell: C(0.95, 'm', 'frontiers_gulf', 'ESTIMATE: background swell from storms elsewhere in the Tyrrhenian, mid-winter (a cosine to mid-summer)', [0.5, 1.2]),
  wx_hs_swell_summer: C(0.22, 'm', 'frontiers_gulf', 'ESTIMATE: background swell in mid-summer', [0.1, 0.35]),
  wx_swell_sd: C(0.35, '', 'frontiers_gulf', 'ESTIMATE: day-to-day spread of the background swell (log standard deviation)', [0.2, 0.5]),
  wx_hs_up_h: C(3, 'h', 'frontiers_gulf', 'ESTIMATE: time constant of the sea rising to the wind\'s', [1.5, 6]),
  wx_hs_down_h: C(9, 'h', 'frontiers_gulf', 'ESTIMATE: time constant of the sea going down after it', [4, 16]),
  wx_dir_turn_h: C(3, 'h', 'frontiers_gulf', 'ESTIMATE: time constant of the swells turning to a new wind', [1, 6]),
  wx_tp_min: C(4, 's', 'frontiers_gulf', 'ESTIMATE: period of the background swell in a calm', [3, 5]),
  wx_hs_cap: S(3.5, 'm', 'frontiers_gulf', 'the generator\'s cap (the gulf buoy did not exceed 3.5 m)'),
  wx_hs_summer: C(0.3, 'm', 'frontiers_gulf', 'ESTIMATE: typical Hs in June-August (0.2-0.5 m)', [0.2, 0.5]),
  wx_hs_winter: C(1.0, 'm', 'frontiers_gulf', 'ESTIMATE: typical Hs in November-February (0.8-1.5 m)', [0.8, 1.5]),
  wx_hs_storm: C(3.0, 'm', 'frontiers_gulf', 'ESTIMATE: Hs in winter storms (2.5-3.5 m)', [2.5, 3.5]),
  wx_storm_hs: S(4.0, 'm', 'espansione_2022', 'waves up to 4 m in the 2022 storm (mission 11 forces about 4 m at the harbour mouth)'),
  wx_wc_a: S(3.84e-6, '', 'monahan_1980', 'whitecap coverage coefficient'),
  wx_wc_b: S(3.41, '', 'monahan_1980', 'whitecap coverage exponent'),
  // ---- ferries ----
  wx_bft: S([13.9, 17.2, 20.8], 'm/s', 'metoffice_beaufort', 'lower bounds of force 7, 8 and 9'),
  wx_hf_hs: C(2.0, 'm', 'fanpage_hydrofoils', 'ESTIMATE: hydrofoils stop at this Hs (no operator rule; "sea force 6-7")', [1.5, 2.5]),
  wx_hf_gust_kn: C(37, 'kn', 'espansione_2022', 'ESTIMATE: hydrofoils stop in gusts of 35-40 kn', [35, 40]),
  wx_ferry_hs: C(3.0, 'm', 'espansione_2022', 'ESTIMATE: ferries stop at this Hs (or in a sustained force 8)', [2.5, 3.5]),
  wx_ferry_resume: C(0.85, '', 'fanpage_hydrofoils', 'ESTIMATE: they sail again once the sea and wind are below this share of the thresholds', [0.7, 0.95]),
  // ---- grip, street life, missions ----
  mu_wet_asphalt: C(0.48, '', 'cabrera_2018', 'ESTIMATE: peak mu on wet asphalt: locked-wheel 0.36-0.44 (pendulum 37-57) times more than 1.2 (Kubielas-Walasek) is 0.43-0.53; the research takes 0.45-0.55', [0.43, 0.55]),
  mu_wet_cobble: C(0.35, '', 'marshalls_setts', 'ESTIMATE: peak mu on wet worn setts: polished granite reads 13-22 wet (Marshalls 16), so 0.20 + 0.0042 x that, times 1.2 and more (kubielas_2026), is 0.30-0.40', [0.3, 0.4]),
  mu_wet_earth: S(0.55, '', 'hpwizard_mu', 'earth road, wet, peak'),
  mu_wet_grass: C(0.2, '', 'hpwizard_mu', 'ESTIMATE: wet grass (no tyre measurement exists)', [0.1, 0.3]),
  mu_wet_sand: C(0.45, '', 'hpwizard_mu', 'ESTIMATE: damp sand holds as dry sand does (no measurement exists)', [0.35, 0.6]),
  wx_trf_speed: C(0.85, '', 'fhwa_weather', 'ESTIMATE: traffic speed in heavy rain (0.9-0.8; nothing in light rain)', [0.8, 0.9]),
  wx_trf_volume: C(0.87, '', 'fhwa_weather', 'ESTIMATE: traffic volume in heavy rain (0.9-0.85; the capacity loss is 14-15 %)', [0.85, 0.9]),
  wx_walk: S(0.68, '', 'mcgill_walk', 'people out walking in rain against a dry day (32 % fewer)'),
  wx_force_blend_h: C(0.5, 'h', 'espansione_2022', 'ESTIMATE: game hours a mission\'s forced weather takes to blend in or out', [0.25, 2]),
  wx_parasol_wind: C(10, 'm/s', 'ctt_naples', 'ESTIMATE: cafes close their parasols in rain or in a wind above this', [8, 13]),
});

const DEG = Math.PI / 180, G = 9.80665, KN = 0.514444, H24 = 24, range = (id) => P[id].range;
export const REGIMES = ['breeze', 'tramontana', 'libeccio', 'scirocco'];
// the regime's strength against the month's mean and its fetch (shares of the registered libeccio values)
const kReg = () => { const k = pv('wx_k_regime') / 1.4; return [0.6, 1.3 * k, 1.5 * k, 1.3 * k]; };
const fetchReg = () => { const f = pv('wx_fetch'); return [f * 5 / 7, f * 2 / 7, f, f * 5 / 7]; };
const fromReg = () => [pv('wx_breeze_from'), pv('wx_tra_from'), pv('wx_lib_from'), pv('wx_sci_from')];
const dryShares = () => { const b = pv('wx_dry_shares'), r = (1 - b) / 0.5; return [b, 0.25 * r, 0.15 * r, 0.1 * r]; };
const wetShares = () => { const l = pv('wx_wet_lib'), r = (1 - l) / 0.45; return [0, 0.25 * r, l, 0.2 * r]; };

// compass direction the wind comes from (deg) -> the x-z plane angle it blows toward (atan2(z, x); +x east, -z north)
export function windDir(from) { const t = (from + 180) * DEG; return Math.atan2(-Math.cos(t), Math.sin(t)); }
export function fromDeg(dir) { const th = Math.atan2(Math.cos(dir), -Math.sin(dir)) / DEG; return (((th + 180) % 360) + 360) % 360; }
// share of the sea surface white with breaking crests at wind U (m/s, 10 m)
export function whitecap(U) { return Math.min(1, pv('wx_wc_a') * Math.pow(Math.max(0, U), pv('wx_wc_b'))); }
// street life at a rain rate (mm/h): traffic speed and volume nothing in light rain, the heavy-rain factors from the
// heavy-rain rate up; walking falls through light rain to the rainy-day share
const mix = (g, v, f) => (v === v ? g + (v - g) * f : g);   // v NaN: not forced
const sstep = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
export function streetLife(rate, out = { speed: 1, volume: 1, walk: 1 }) {
  const lo = pv('wx_rain_light'), hi = pv('wx_rain_heavy'), k = sstep((rate - lo) / (hi - lo)), kw = sstep(rate / lo);
  out.speed = 1 - (1 - pv('wx_trf_speed')) * k; out.volume = 1 - (1 - pv('wx_trf_volume')) * k; out.walk = 1 - (1 - pv('wx_walk')) * kw;
  return out;
}
// wet grip: the surface's peak mu wet against what the tyre model uses dry, by how wet it is (0..1)
const WET_MU = { asphalt: 'mu_wet_asphalt', asphalt_wet: 'mu_wet_asphalt', cobble: 'mu_wet_cobble', earth: 'mu_wet_earth', grass: 'mu_wet_grass', sand: 'mu_wet_sand' };
export function gripFactor(surface, wet) {
  const id = WET_MU[surface] || 'mu_wet_asphalt', s = SURFACES[surface] || SURFACES.asphalt, dry = surface === 'asphalt_wet' ? pv('mu_asphalt_dry') : s.mu();
  return 1 - Math.min(1, Math.max(0, wet)) * (1 - Math.min(1, pv(id) / dry));
}
const WET_KEYS = Object.keys(WET_MU);
export function gripTable(wet, out = {}) { for (let i = 0; i < WET_KEYS.length; i++) out[WET_KEYS[i]] = gripFactor(WET_KEYS[i], wet); return out; }

// presets for ?weather= and missions (numbers from the registry): clear is the summer day the game had before weather
// (the rides' default sea, 0.3 m and 4 s); the storm is mission 11's early libeccio, force 7 gusting 8, about 4 m
export const PRESETS = {
  clear: () => ({ rate: 0, cloud: 0.15, wind: pv('wx_wind_kmh')[6] / 3.6 * pv('wx_wind_exposure'), from: pv('wx_breeze_from'), hs: pv('wx_hs_summer'), period: pv('wx_tp_min') }),
  cloudy: () => ({ rate: 0, cloud: 0.9, wind: pv('wx_wind_kmh')[10] / 3.6 * pv('wx_wind_exposure'), from: pv('wx_lib_from'), hs: range('wx_hs_winter')[0] }),
  rain: () => ({ rate: (pv('wx_rain_light') + pv('wx_rain_heavy')) / 2, cloud: 1, wind: pv('wx_wind_kmh')[10] / 3.6 * pv('wx_wind_exposure') * pv('wx_wind_wet'), from: pv('wx_lib_from'), hs: pv('wx_hs_winter') }),
  storm: () => { const b = pv('wx_bft'); return { rate: pv('wx_rain_heavy') * 1.2, cloud: 1, wind: (b[0] + b[1]) / 2, gust: (b[1] + b[2]) / 2, from: pv('wx_lib_from'), hs: pv('wx_storm_hs') }; },
};

// ---- the day's plan ----
const mkPlan = () => ({ y: 0, m: 0, d: 0, doy: 0, wet: 0, regime: 0, dir: 0, speed: 0, swell: 1, cloud: 0, n: 0, total: 0, st: new Float64Array(4), du: new Float64Array(4), pk: new Float64Array(4), ph: new Float64Array(4), decl: 0, tz: 1 });
// European summer time, as js/sim/sun.js utcOffset, without a Date object
const lastSunday = (y, m) => { const d = daysIn(y, m); return d - ((dayOfWeekLocal(y, m, d) + 7) % 7); };
const SK = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
function dayOfWeekLocal(y, m, d) { const yy = m < 3 ? y - 1 : y; return (yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) + SK[m - 1] + d) % 7; }
const tzOf = (y, m, d) => { const md = m * 100 + d; return md >= 300 + lastSunday(y, 3) && md < 1000 + lastSunday(y, 10) ? 2 : 1; };
// day length (h) at the island on day of year doy
function dayLength(doy) { const la = pv('island_lat') * DEG, de = -23.44 * DEG * Math.cos(2 * Math.PI * (doy + 10) / 365); return 2 * Math.acos(Math.max(-1, Math.min(1, -Math.tan(la) * Math.tan(de)))) / (15 * DEG); }

export function createWeather(opts = {}) {
  const seed = (opts.seed ?? 0x5eed) | 0, grip = opts.grip || null;
  const U = (key, ch) => hash2(key ^ seed, ch * 7919 + 13);
  const nrm = (key, ch) => Math.sqrt(-2 * Math.log(Math.max(1e-9, U(key, ch)))) * Math.cos(2 * Math.PI * U(key, ch + 1));
  const n1 = (x, ch) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return hash2(i, ch) * (1 - s) + hash2(i + 1, ch) * s; };   // value noise, 0..1

  // ---- the month's numbers ----
  const RAIN = pv('wx_rain_mm'), DAYS = pv('wx_rain_days'), SUN = pv('wx_sun_h'), WIND = pv('wx_wind_kmh'), SEAT = pv('wx_sea_temp');
  const KR = kReg(), FR = fetchReg(), FROM = fromReg(), DS = dryShares(), WS = wetShares(), rho = pv('wx_wet_persist');
  const piM = new Float64Array(13), perDay = new Float64Array(13), cloudDry = new Float64Array(13), windBase = new Float64Array(13);
  for (let m = 1; m <= 12; m++) {
    const N = daysIn(2026, m), W = DAYS[m - 1], p = W / N, doy = dayOfYear(2026, m, 15), sf = Math.min(0.95, SUN[m - 1] / dayLength(doy));
    piM[m] = p; perDay[m] = RAIN[m - 1] / W;
    cloudDry[m] = 1 - Math.min(0.95, Math.max(0.05, (sf * N - pv('wx_wet_sun') * W) / (N - W)));
    let kd = 0, kw = 0; for (let r = 0; r < 4; r++) { kd += DS[r] * KR[r]; kw += WS[r] * KR[r]; }
    windBase[m] = WIND[m - 1] / 3.6 * pv('wx_wind_exposure') / ((1 - p) * kd + p * kw * pv('wx_wind_wet'));
  }

  // ---- wet days: a two-state Markov chain through the year, its wet share the month's (two years kept) ----
  const chains = [{ y: NaN, a: new Uint8Array(367) }, { y: NaN, a: new Uint8Array(367) }]; let chainNext = 0;
  function wetYear(y) {
    for (const c of chains) if (c.y === y) return c.a;
    const c = chains[chainNext]; chainNext ^= 1; c.y = y;
    let wet = 0, doy = 0;
    for (let m = 1; m <= 12; m++) for (let d = 1, N = daysIn(y, m); d <= N; d++) {
      doy++; const p = piM[m], u = U(y * 1000 + doy, 1);
      wet = doy === 1 ? (u < p ? 1 : 0) : u < (wet ? p + (1 - p) * rho : p * (1 - rho)) ? 1 : 0;
      c.a[doy] = wet;
    }
    return c.a;
  }
  function plan(y, m, d, P) {
    const doy = dayOfYear(y, m, d), key = y * 1000 + doy, wet = wetYear(y)[doy];
    P.y = y; P.m = m; P.d = d; P.doy = doy; P.wet = wet;
    const sh = wet ? WS : DS; let u = U(key, 2), r = 0; while (r < 3 && u >= sh[r]) { u -= sh[r]; r++; }
    P.regime = r; P.dir = windDir(FROM[r] + (U(key, 3) * 2 - 1) * pv('wx_dir_spread'));
    const win = 0.5 + 0.5 * Math.cos(2 * Math.PI * (doy - 15) / 365), sd = pv('wx_wind_sd') * (0.55 + 0.45 * win);   // summer gales are rarer: a narrower spread
    P.speed = windBase[m] * KR[r] * (wet ? pv('wx_wind_wet') : 1) * Math.exp(sd * Math.min(2.5, nrm(key, 4)) - sd * sd / 2);   // (the tail cut at 2.5 SD)
    const ss = pv('wx_swell_sd'); P.swell = Math.exp(ss * Math.min(2.5, nrm(key, 20)) - ss * ss / 2);
    P.cloud = wet ? 1 - pv('wx_wet_sun') : Math.min(0.95, Math.max(0.03, cloudDry[m] + pv('wx_cloud_sd') * nrm(key, 6)));
    P.n = 0; P.total = 0;
    if (wet) {
      P.total = Math.min(8, -Math.log(Math.max(1e-6, 1 - U(key, 8)))) * perDay[m];
      const nMax = pv('wx_episodes_max'), n = Math.min(nMax, 1 + Math.floor(U(key, 9) * nMax)); let ws = 0;
      for (let i = 0; i < n; i++) { P.du[i] = pv('wx_episode_h') * (0.4 + 1.2 * U(key, 10 + i * 4)); P.st[i] = U(key, 11 + i * 4) * H24; P.ph[i] = U(key, 12 + i * 4) * 50; P.pk[i] = 0.3 + U(key, 13 + i * 4); ws += P.pk[i]; }
      for (let i = 0; i < n; i++) P.pk[i] = P.total * (P.pk[i] / ws) / (P.du[i] * 2 / Math.PI);   // sine-shaped episode: mean 2/pi of its peak
      P.n = n;
    }
    P.decl = -23.44 * DEG * Math.cos(2 * Math.PI * (doy + 10) / 365); P.tz = tzOf(y, m, d);
    return P;
  }
  // rain rate (mm/h) and overcast envelope of a plan at hour tt after its midnight (tt > 24: the day after)
  let ovOut = 0;
  function rainOf(P, tt) {
    let r = 0, ov = 0;
    for (let i = 0; i < P.n; i++) {
      const a = tt - P.st[i], T = P.du[i];
      if (a > -1.5 && a < T + 1) ov = Math.max(ov, a < 0 ? 1 + a / 1.5 : a > T ? 1 - (a - T) : 1);
      if (a > 0 && a < T) r += P.pk[i] * Math.sin(Math.PI * a / T) * (0.7 + 0.6 * n1(tt * 3 + P.ph[i], 977 + i));
    }
    ovOut = ov; return r;
  }

  // ---- state ----
  let Pp = mkPlan(), Pt = mkPlan(), Pn = mkPlan();
  let cy = 0, cm = 0, cd = 0, cmin = 0, inited = false, spinning = false;
  let film = 0, hsGen = 0.3, seaDirGen = 0;
  const gen = { rate: 0, ov: 0, swell: 1, speed: 0, dir: 0, cloud: 0, fetch: 0, regime: 0, sinSun: 0 };
  const F = { target: 0, f: 0, left: Infinity, rate: NaN, cloud: NaN, wind: NaN, dir: NaN, gust: NaN, hs: NaN, period: NaN, name: '' };
  const tmp = [0, 0, 0], tmp2 = [0, 0, 0];
  const W = {
    rain: 0, rate: 0, wet: 0, film: 0, cloud: 0, overcast: 0, regime: 'breeze', whitecap: 0, seaTemp: 20, parasols: 0, walk: 1,
    wind: { speed: 0, dir: 0, gust: 0, from: 0 }, sea: { hs: 0.3, period: 4, dir: 0 }, ferries: { hydrofoil: true, ferry: true }, traffic: { speed: 1, volume: 1 },
    get forced() { return F.target > 0 || F.f > 0; }, get forceName() { return F.name; },
    gripTable: {},
  };
  const GT = W.gripTable;
  W.gripFactor = (surface) => { const v = GT[surface]; return v === undefined ? GT.asphalt : v; };
  const lerpA = (a, b, f) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * f; };

  function evalAt(minute) {
    const t = minute / 60;
    let r = rainOf(Pt, t), ov = ovOut; r += rainOf(Pp, t + H24); ov = Math.max(ov, ovOut);
    if (t > 22.5) { rainOf(Pn, t - H24); ov = Math.max(ov, ovOut); }   // tomorrow's first episode clouds over beforehand
    const A = t < 12 ? Pp : Pt, B = t < 12 ? Pt : Pn, f = t < 12 ? (t + 12) / 24 : (t - 12) / 24;
    const rain = Math.min(1, r / pv('wx_rain_full'));
    gen.rate = r; gen.ov = ov;
    gen.speed = (A.speed + (B.speed - A.speed) * f) * (1 + pv('wx_diurnal') * Math.sin(2 * Math.PI * (t - 9) / 24)) * (1 + pv('wx_rain_wind') * rain);
    gen.dir = lerpA(A.dir, B.dir, f); gen.swell = A.swell + (B.swell - A.swell) * f; gen.fetch = FR[A.regime] + (FR[B.regime] - FR[A.regime]) * f; gen.regime = f < 0.5 ? A.regime : B.regime;
    gen.cloud = Math.max(A.cloud + (B.cloud - A.cloud) * f, 0.97 * ov);
    // the sun's height (for the drying): solar time from the clock, the time zone and the longitude
    const la = pv('island_lat') * DEG, ha = ((minute - 60 * Pt.tz + 4 * pv('island_lon')) / 4 - 180) * DEG;
    gen.sinSun = Math.sin(la) * Math.sin(Pt.decl) + Math.cos(la) * Math.cos(Pt.decl) * Math.cos(ha);
  }
  // the forced weather blended over the generated: the outputs
  function publish(minute) {
    const f = F.f;
    const rate = mix(gen.rate, F.rate, f), cloud = mix(gen.cloud, F.cloud, f), speed = mix(gen.speed, F.wind, f);
    W.rate = rate; W.rain = Math.min(1, rate / pv('wx_rain_full')); W.cloud = cloud; W.overcast = sstep((cloud - 0.55) / 0.4);
    W.wind.speed = speed; W.wind.dir = F.dir === F.dir ? lerpA(gen.dir, F.dir, f) : gen.dir; W.wind.from = fromDeg(W.wind.dir);
    W.wind.gust = F.gust === F.gust ? mix(gen.speed * pv('wx_gust'), F.gust, f) : speed * pv('wx_gust');
    W.regime = REGIMES[f > 0.5 && F.dir === F.dir ? nearestRegime(fromDeg(F.dir)) : gen.regime];
    const hs = mix(hsGen, F.hs, f), Tp = 2 * Math.PI * Math.sqrt(hs / (pv('wx_pm_k') * G)) / pv('wx_pm_wp');
    W.sea.hs = hs; W.sea.period = mix(Math.max(pv('wx_tp_min'), Tp), F.period, f); W.sea.dir = F.dir === F.dir ? lerpA(seaDirGen, F.dir, f) : seaDirGen;
    W.whitecap = whitecap(speed); W.seaTemp = SEAT[Pt.m - 1];
    W.film = film; W.wet = Math.min(1, film / pv('wx_film_full'));
    streetLife(rate, TR); W.traffic.speed = TR.speed; W.traffic.volume = TR.volume; W.walk = TR.walk;
    W.parasols = Math.max(sstep((W.rain - 0.05) / 0.2), sstep((speed - pv('wx_parasol_wind')) / 2));
    // ferries: stop at the thresholds, sail again below them with a margin
    const kn = W.wind.gust / KN, rs = pv('wx_ferry_resume'), fr = W.ferries;
    if (fr.hydrofoil) { if (hs >= pv('wx_hf_hs') || kn >= pv('wx_hf_gust_kn')) fr.hydrofoil = false; }
    else if (hs < pv('wx_hf_hs') * rs && kn < pv('wx_hf_gust_kn') * rs) fr.hydrofoil = true;
    if (fr.ferry) { if (hs >= pv('wx_ferry_hs') || speed >= pv('wx_bft')[1]) fr.ferry = false; }
    else if (hs < pv('wx_ferry_hs') * rs && speed < pv('wx_bft')[1] * rs) fr.ferry = true;
    gripTable(W.wet, GT); if (grip) gripTable(W.wet, grip);
  }
  const TR = { speed: 1, volume: 1, walk: 1 };
  const nearestRegime = (from) => { let best = 2, bd = 999; for (let r = 1; r < 4; r++) { let d = Math.abs(from - FROM[r]) % 360; d = Math.min(d, 360 - d); if (d < bd) { bd = d; best = r; } } return best; };
  // the lagged state over dt hours: the sea from the generated wind; the film from the published rain
  function integrate(dtH) {
    if (dtH <= 0) return;
    const swell = gen.swell * (pv('wx_hs_swell_summer') + (pv('wx_hs_swell') - pv('wx_hs_swell_summer')) * (0.5 + 0.5 * Math.cos(2 * Math.PI * (Pt.doy - 15) / 365)));
    const hw = gen.fetch * pv('wx_pm_k') * gen.speed * gen.speed / G, target = Math.min(pv('wx_hs_cap'), Math.sqrt(swell * swell + hw * hw));
    hsGen = target + (hsGen - target) * Math.exp(-dtH / (target > hsGen ? pv('wx_hs_up_h') : pv('wx_hs_down_h')));
    seaDirGen = lerpA(seaDirGen, gen.dir, 1 - Math.exp(-dtH / pv('wx_dir_turn_h')));
    const E = (pv('wx_evap_sun') * Math.max(0, gen.sinSun) * (1 - 0.75 * W.cloud) + pv('wx_evap_base')) * (1 + pv('wx_evap_wind') * W.wind.speed);
    film = Math.min(pv('wx_film_cap'), Math.max(0, film + (W.rate - E) * dtH));
    if (spinning) return;   // the spin-up replays the generated weather only: a forced weather keeps its blend and hours
    if (F.target !== F.f) { const s = dtH / pv('wx_force_blend_h'); F.f = F.target > F.f ? Math.min(F.target, F.f + s) : Math.max(F.target, F.f - s); }
    if (F.target > 0 && F.left !== Infinity) { F.left -= dtH; if (F.left <= 1e-9) W.release(); }
    if (F.target === 0 && F.f === 0 && F.name) clearForce();
  }
  function rollDay() { addDays(cy, cm, cd, 1, tmp); cy = tmp[0]; cm = tmp[1]; cd = tmp[2]; const o = Pp; Pp = Pt; Pt = Pn; Pn = o; addDays(cy, cm, cd, 1, tmp2); plan(tmp2[0], tmp2[1], tmp2[2], Pn); }
  function setDay(y, m, d) { cy = y; cm = m; cd = d; addDays(y, m, d, -1, tmp); plan(tmp[0], tmp[1], tmp[2], Pp); plan(y, m, d, Pt); addDays(y, m, d, 1, tmp); plan(tmp[0], tmp[1], tmp[2], Pn); }
  // a fresh start at a date (or a jump of the date): two days of the generated weather run in 10-minute steps, so the film
  // and the sea are where they would be; a forced weather is left out of the replay and keeps its blend and its hours
  function spinUp(y, m, d, minute) {
    const ff = F.f; F.f = 0; spinning = true;
    addDays(y, m, d, -2, tmp); setDay(tmp[0], tmp[1], tmp[2]); cmin = minute; film = 0; hsGen = pv('wx_hs_swell_summer'); evalAt(cmin); seaDirGen = gen.dir; hsGen = 0.5;
    for (let k = 0; k < 288; k++) { cmin += 10; if (cmin >= 1440) { cmin -= 1440; rollDay(); } evalAt(cmin); publish(cmin); integrate(10 / 60); }
    spinning = false; F.f = ff;
    if (ff > 0 && F.rate === F.rate && F.rate > 0) film = Math.max(film, pv('wx_film_cap') * ff);   // a forced rain has the ground wet already
    cmin = minute; evalAt(cmin); publish(cmin); inited = true;
  }
  W.update = (y, m, d, minute) => {
    let dtMin;
    if (!inited) { spinUp(y, m, d, minute); return W; }
    if (y === cy && m === cm && d === cd) dtMin = minute - cmin;
    else { addDays(cy, cm, cd, 1, tmp); dtMin = tmp[0] === y && tmp[1] === m && tmp[2] === d ? minute + 1440 - cmin : -1; if (dtMin >= 0) rollDay(); }
    if (dtMin < 0) { spinUp(y, m, d, minute); return W; }   // the clock or the date was set back, or jumped
    cmin = minute;
    evalAt(minute); publish(minute);
    // long steps (a jump forward in the clock) integrate in pieces of at most 10 minutes
    let left = dtMin / 60; while (left > 1e-9) { const h = Math.min(left, 1 / 6); integrate(h); left -= h; }
    publish(minute);
    return W;
  };
  function clearForce() { F.target = 0; F.f = 0; F.left = Infinity; F.rate = F.cloud = F.wind = F.dir = F.gust = F.hs = F.period = NaN; F.name = ''; }
  // force(preset name | partial, hours held (Infinity: until release()), now: no blend, the film as the rain would leave it)
  W.force = (spec, hours = Infinity, now = false) => {
    const name = typeof spec === 'string' ? spec : 'partial', p = typeof spec === 'string' ? (PRESETS[spec] ? PRESETS[spec]() : null) : spec;
    if (!p) return false;
    clearForceKeepF();
    if (p.rate !== undefined) F.rate = p.rate; else if (p.rain !== undefined) F.rate = p.rain * pv('wx_rain_full');
    if (p.cloud !== undefined) F.cloud = p.cloud; if (p.wind !== undefined) F.wind = p.wind; if (p.gust !== undefined) F.gust = p.gust;
    if (p.from !== undefined) F.dir = windDir(p.from); if (p.hs !== undefined) F.hs = p.hs; if (p.period !== undefined) F.period = p.period;
    F.name = name; F.target = 1; F.left = hours;
    if (now) { F.f = 1; if (F.rate === F.rate) film = F.rate > 0 ? pv('wx_film_cap') : 0; }
    if (inited) publish(cmin);
    return true;
  };
  const clearForceKeepF = () => { const f = F.f; clearForce(); F.f = f; };
  W.release = () => { F.target = 0; F.left = Infinity; };
  W.save = () => ({ v: 1, film: +film.toFixed(4), hs: +hsGen.toFixed(4), dir: +seaDirGen.toFixed(4), forced: F.name ? { rate: F.rate, cloud: F.cloud, wind: F.wind, dir: F.dir, gust: F.gust, hs: F.hs, period: F.period, name: F.name, target: F.target, f: F.f, left: F.left === Infinity ? null : F.left } : null });
  // restore at a date and minute (the calendar's, set first); keepForce: a forced weather now (?weather) stays
  W.load = (s, y, m, d, minute, keepForce = false) => {
    if (!s || s.v !== 1) return false;
    setDay(y, m, d); cmin = minute; inited = true;
    film = +s.film || 0; hsGen = +s.hs || 0.3; seaDirGen = +s.dir || 0;
    if (!keepForce) { clearForce(); const f = s.forced; if (f) { for (const k of ['rate', 'cloud', 'wind', 'dir', 'gust', 'hs', 'period']) F[k] = f[k] === null || f[k] === undefined ? NaN : +f[k]; F.name = f.name || 'partial'; F.target = +f.target || 0; F.f = +f.f || 0; F.left = f.left === null || f.left === undefined ? Infinity : +f.left; } }
    evalAt(cmin); publish(cmin); return true;
  };
  // tests and tools
  W.plan = (y, m, d) => plan(y, m, d, mkPlan());
  W.wetYear = (y) => wetYear(y);
  W.forceState = () => ({ f: F.f, target: F.target, left: F.left, name: F.name });
  if (opts.date) W.update(opts.date[0], opts.date[1], opts.date[2], opts.minute || 0);
  return W;
}
