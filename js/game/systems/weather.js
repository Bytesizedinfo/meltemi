// Weather and the calendar's days (js/sim/weather.js, js/sim/calendar.js): the island's weather for the date, drawn from
// the Naples climate normals and the same on a date every time; missions force it (ctx.weather.force, release). It sets
// the sky, fog and sun (env.setWeather), the sea the boats ride (env.setSea: the rides' own swells and clock), the wet
// surfaces (the lamp map's uWet: every lit material), the rain's streaks (js/render/rain.js) and the wet grip every car's
// tyres read (js/sim/vehicle/tyre.js GRIP); the rides read ctx.weather.gripFactor and .sea, the traffic and the crowd its
// street-life multipliers, the dressing its parasols, the HUD its glyph.
// ?weather=clear|cloudy|rain|storm forces a preset from the start (a saved forced weather is then not restored, and the
// preset is never saved: it is a switch, not a game state; a mission's force() replaces it); ?date= sets the
// calendar (the shell's switch; a saved date is then not restored); ?norain leaves the streaks out (performance A/B).
// Publishes: ctx.weather (js/sim/weather.js: rain, rate, wet, film, cloud, overcast, wind { speed, dir, gust, from },
//   regime, sea { hs, period, dir }, whitecap, ferries { hydrofoil, ferry }, seaTemp, traffic { speed, volume }, walk,
//   parasols, gripFactor(surface), force(preset | partial, hours, now), release(), forced).
// Reads: ctx.calendar, ctx.clock (shell), ctx.simTime and ctx.DT (the sea's clock: the rides' boats ride the same swells),
//   ctx.env (sky, sea), ctx.camera, ctx.scene.
// Saves: weather { date: [y, m, d], v, film, hs, dir, forced } (the calendar's date and the weather's lagged state).
import { createWeather } from '../../sim/weather.js';
import { GRIP } from '../../sim/vehicle/tyre.js';
import { createRain } from '../../render/rain.js';
import { LAMP_U } from '../../render/lampmap.js';
import { pv } from '../../sim/params.js';
import { hashStr } from '../../sim/rng.js';

const STEPS = 6;   // the weather moves on every sixth fixed step (0.1 s; 3 game seconds at the default time scale)
export function create(ctx) {
  const { q, calendar: cal, env, scene, camera } = ctx;
  const W = createWeather({ seed: hashStr('vessara-weather'), date: cal.date, minute: ctx.clock, grip: GRIP });
  const preset = q.get('weather');
  // a preset from the URL is a switch, not a game state: it is not saved (a mission's force or release replaces it)
  let urlForce = !!preset && W.force(preset, Infinity, true);
  if (preset && !urlForce) console.warn('weather: no preset ' + preset);
  const force0 = W.force, release0 = W.release;
  W.force = (...a) => { urlForce = false; return force0(...a); }; W.release = () => { urlForce = false; release0(); };
  ctx.weather = W;
  // (debug and review shots: __game.clock sets the game clock, e.g. a ?view's framing at another hour)
  ctx.expose({ get weather() { return W; }, calendar: cal, get clock() { return ctx.clock; }, set clock(v) { ctx.clock = ((+v % 1440) + 1440) % 1440; } });
  const rain = q.has('norain') ? null : createRain(scene);
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  let n = 0; const times = new Float32Array(240); let ti = 0, tn = 0;
  const sync = () => { env.setWeather(W.overcast, W.rain, W.wind.speed); LAMP_U.uWet.value.set(W.wet, Math.max(0, Math.min(1, (W.film - pv('wx_film_full')) / (pv('wx_film_cap') - pv('wx_film_full'))))); };
  sync();
  return {
    step() {
      if (n++ % STEPS) return;
      const t0 = performance.now();
      W.update(cal.y, cal.m, cal.d, ctx.clock); sync();
      times[ti] = performance.now() - t0; ti = (ti + 1) % times.length; tn = Math.min(times.length, tn + 1);
    },
    frame(dt, alpha) {
      // the sea at the time of the boats' interpolated poses (rides.js steps them at ctx.simTime before it advances)
      env.setSea(W.sea, ctx.simTime + (alpha - 2) * ctx.DT, W.whitecap, W.wind.dir);
      if (rain) { const T = env.state && env.state.T; rain.update(camera, ctx.interior && ctx.interior() ? 0 : W.rain, W.wind, T ? lum(T.hor) * 0.9 : 0.5, dt); }
    },
    stats: () => { const a = Array.from(times.subarray(0, tn)).sort((x, y) => x - y); return { wxRain: +W.rain.toFixed(2), wxWet: +W.wet.toFixed(2), wxHs: +W.sea.hs.toFixed(2), wxWind: +W.wind.speed.toFixed(1), wxStepP95: tn ? +a[Math.floor(0.95 * (tn - 1))].toFixed(4) : 0, ...(rain ? rain.stats() : {}) }; },
    save: () => { const s = W.save(); if (urlForce) s.forced = null; return { weather: { date: [cal.y, cal.m, cal.d], ...s } }; },
    load(data) {
      const s = data.weather; if (!s) return;
      if (!q.has('date') && Array.isArray(s.date) && s.date.length === 3) cal.set(+s.date[0], +s.date[1], +s.date[2]);
      W.load(s, cal.y, cal.m, cal.d, ctx.clock, !!preset); sync();
    },
  };
}
