// Sun position by date, clock time and place: NOAA General Solar Position Calculations. Pure module.
// World frame: +x east, -z north, y up.
import { register, S, pv } from './params.js';

register({
  noaa_solar: { t: 'NOAA Global Monitoring Laboratory: General Solar Position Calculations', u: 'https://gml.noaa.gov/grad/solcalc/solareqns.PDF' },
  tad_naples_jun: { t: 'timeanddate: Naples sun, June 2026 (sunrise 05:31, sunset 20:38, noon sun 72.6 deg)', u: 'https://www.timeanddate.com/sun/italy/naples?month=6&year=2026' },
  tad_naples_dec: { t: 'timeanddate: Naples sun, December 2026 (sunrise 07:23, sunset 16:38, noon sun 25.8 deg)', u: 'https://www.timeanddate.com/sun/italy/naples?month=12&year=2026' },
}, {
  island_lat: S(40.76, 'deg', 'wiki_procida', 'the fictional island sits where Procida is'),
  island_lon: S(14.02, 'deg', 'wiki_procida', ''),
  naples_jun_sun: S([5 * 60 + 31, 20 * 60 + 38, 72.6], 'min, min, deg', 'tad_naples_jun', 'sunrise, sunset (local, CEST), noon elevation on 21 June 2026'),
  naples_dec_sun: S([7 * 60 + 23, 16 * 60 + 38, 25.8], 'min, min, deg', 'tad_naples_dec', 'sunrise, sunset (local, CET), noon elevation on 21 December 2026'),
});

const RAD = Math.PI / 180;

// day of year (1-366) for a calendar date
export function dayOfYear(y, m, d) { return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000); }

// European summer time: last Sunday of March to last Sunday of October (local offset +2 h, otherwise +1 h)
export function utcOffset(y, m, d) {
  const lastSunday = (mm) => { const t = new Date(Date.UTC(y, mm, 0)); return t.getUTCDate() - t.getUTCDay(); };
  const md = m * 100 + d, start = 300 + lastSunday(3), end = 1000 + lastSunday(10);
  return md >= start && md < end ? 2 : 1;
}

function solarTerms(doy, hourUtc) {
  const g = (2 * Math.PI / 365) * (doy - 1 + (hourUtc - 12) / 24);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  return { eqtime, decl };
}

// Sun at local clock time `minutes` (0-1440) on day-of-year `doy`, at lat/lon (deg), local offset `tz` hours.
// Returns elevation and azimuth (deg, azimuth clockwise from north) and a unit direction toward the sun.
export function sunPosition(doy, minutes, lat, lon, tz) {
  const { eqtime, decl } = solarTerms(doy, minutes / 60 - tz);
  const tst = minutes + eqtime + 4 * lon - 60 * tz, ha = (tst / 4 - 180) * RAD, la = lat * RAD;
  const cz = Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(ha), zen = Math.acos(Math.max(-1, Math.min(1, cz)));
  let az = Math.acos(Math.max(-1, Math.min(1, (Math.sin(la) * Math.cos(zen) - Math.sin(decl)) / (Math.cos(la) * Math.sin(zen) || 1e-9)))) / RAD;
  az = ha > 0 ? (az + 180) % 360 : (540 - az) % 360;
  const el = 90 - zen / RAD, ce = Math.cos(el * RAD);
  return { elevation: el, azimuth: az, dir: { x: Math.sin(az * RAD) * ce, y: Math.sin(el * RAD), z: -Math.cos(az * RAD) * ce } };
}

// Sunrise and sunset (local clock minutes) with the standard 0.833 deg refraction and disc allowance.
export function sunTimes(doy, lat, lon, tz) {
  let rise = 360, set = 1080;
  for (let it = 0; it < 3; it++) {                       // iterate so the terms use the time of the event itself
    const t = (k, ev) => { const { eqtime, decl } = solarTerms(doy, ev / 60 - tz), la = lat * RAD;
      const ha = Math.acos(Math.max(-1, Math.min(1, Math.cos(90.833 * RAD) / (Math.cos(la) * Math.cos(decl)) - Math.tan(la) * Math.tan(decl)))) / RAD;
      return 720 - 4 * (lon + k * ha) - eqtime + 60 * tz; };
    rise = t(1, rise); set = t(-1, set);
  }
  return { rise, set };
}

export function noonElevation(doy, lat, lon, tz) {
  let best = -90; for (let m = 600; m <= 900; m += 1) best = Math.max(best, sunPosition(doy, m, lat, lon, tz).elevation); return best;
}

// game clock helpers for the island
export function islandSun(dateY, dateM, dateD, minutes) {
  return sunPosition(dayOfYear(dateY, dateM, dateD), minutes, pv('island_lat'), pv('island_lon'), utcOffset(dateY, dateM, dateD));
}
