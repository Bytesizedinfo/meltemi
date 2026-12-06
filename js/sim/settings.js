// Settings: the player's choices kept between visits (apart from the saved game: a new game keeps them), the three
// graphics presets and the steps each switch takes. Pure (no DOM): systems/settings.js stores, applies and shows them.
//   DEFAULTS          the settings of a first visit: Balanced (today's game exactly) and the sound as it was
//   PRESETS           { performance, balanced, quality }: the graphics keys of each (registry estimates)
//   GFX, SOUND        the graphics keys and the sound keys
//   OPTIONS[key]      the values a switch steps through (A D in the panel), lowest first
//   validate(obj)     a stored object made usable: unknown keys dropped, values snapped into their steps (so clamped),
//                     the scale floor kept at or under its ceiling; anything not an object gives the defaults
//   parse(text)       validate(JSON.parse(text)), or the defaults when the text is missing or broken
//   presetOf(s)       'performance' | 'balanced' | 'quality' when the graphics keys are exactly one, else 'custom'
//   withPreset(s, n)  s with preset n's graphics keys (the sound keys kept)
//   stepped(s, k, d)  s with key k moved d steps along OPTIONS[k] (stopping at the ends); the floor and the ceiling
//                     push each other
//   rangeK(s)         the share of the level differences the mix keeps (mix.js gainOf): snd_range, or the reduced one
// Keys: shadow (the sun's shadow map in pixels, 0 = none), reflect (the sea's mirrored pass), facade (m: the radius of
// detailed facades), flora (share of the plants drawn), floor and ceil (the adaptive render scale's bounds), volume
// (0..1), mute, range ('normal' | 'reduced').
import { register, C, pv } from './params.js';
import './audio/mix.js';   // snd_range, the normal range (its source: quebec_noise)

register({
  three_lightshadow: { t: 'three.js documentation, LightShadow.mapSize: the width and height of the shadow map; higher values give better quality shadows at the cost of computation time; values must be powers of two', u: 'https://threejs.org/docs/pages/LightShadow.html' },
}, {
  // Balanced is the game as the look and performance baselines were taken (js/render/env.js, town.js DETAIL_R, flora.js,
  // the shell's adaptive scale): these must not move
  set_shadow_perf: C(1024, 'px', 'three_lightshadow', 'ESTIMATE (design): Performance shadow map, a quarter of the texels of Balanced over the same 120 m square (11.7 cm a texel)', [512, 2048]),
  set_shadow_bal: C(2048, 'px', 'three_lightshadow', 'ESTIMATE (design): Balanced shadow map, the one the game has always had (5.9 cm a texel over 120 m)', [1024, 4096]),
  set_shadow_qual: C(2048, 'px', 'three_lightshadow', 'ESTIMATE (design): Quality shadow map; 4096 would cost the Iris Xe a 16-megapixel depth pass, so it stays at Balanced (4096 is offered as a switch)', [2048, 4096]),
  set_refl_perf: C(0, '', 'three_lightshadow', 'ESTIMATE (design): Performance leaves out the sea\'s mirrored pass (half the frames render the reflected scene)', [0, 1]),
  set_refl_bal: C(1, '', 'three_lightshadow', 'ESTIMATE (design): Balanced keeps the sea\'s reflection, as the game always had', [0, 1]),
  set_refl_qual: C(1, '', 'three_lightshadow', 'ESTIMATE (design): Quality keeps the sea\'s reflection', [0, 1]),
  set_facade_perf: C(56, 'm', 'three_lightshadow', 'ESTIMATE (design): Performance radius of detailed facades (the chunk the camera is in and the nearest edges of its neighbours)', [40, 80]),
  set_facade_bal: C(80, 'm', 'three_lightshadow', 'ESTIMATE (design): Balanced radius of detailed facades, town.js DETAIL_R as it has been (one to five of the 128 m chunks)', [56, 112]),
  set_facade_qual: C(112, 'm', 'three_lightshadow', 'ESTIMATE (design): Quality radius of detailed facades (most of the 3 x 3 chunks round the camera); further than 128 m changes nothing (the ring is one chunk)', [80, 128]),
  set_flora_perf: C(0.6, '', 'three_lightshadow', 'ESTIMATE (design): Performance share of the plants drawn (the rest dropped by a fixed hash of their place, so the same ones always)', [0.4, 0.8]),
  set_flora_bal: C(1, '', 'three_lightshadow', 'ESTIMATE (design): Balanced draws every plant, as the game always has', [0.6, 1]),
  set_flora_qual: C(1, '', 'three_lightshadow', 'ESTIMATE (design): Quality draws every plant (there are no more to draw)', [1, 1]),
  set_floor_perf: C(0.45, '', 'three_lightshadow', 'ESTIMATE (design): Performance floor of the adaptive render scale', [0.4, 0.55]),
  set_floor_bal: C(0.55, '', 'three_lightshadow', 'ESTIMATE (design): Balanced floor of the adaptive render scale, the shell\'s as it has been', [0.45, 0.65]),
  set_floor_qual: C(0.75, '', 'three_lightshadow', 'ESTIMATE (design): Quality floor of the adaptive render scale (the soak\'s fixed 0.75 holds 30 frames a second at the harbour)', [0.65, 0.85]),
  set_ceil_perf: C(0.85, '', 'three_lightshadow', 'ESTIMATE (design): Performance ceiling of the adaptive render scale (headroom spent on a cooler laptop, not on pixels)', [0.7, 1]),
  set_ceil_bal: C(1, '', 'three_lightshadow', 'ESTIMATE (design): Balanced ceiling of the adaptive render scale, the shell\'s as it has been', [1, 1]),
  set_ceil_qual: C(1, '', 'three_lightshadow', 'ESTIMATE (design): Quality ceiling of the adaptive render scale', [1, 1]),
  set_snd_reduced: C(0.5, '', 'quebec_noise', 'ESTIMATE (design): Reduced share of the real level differences kept in the mix (snd_range is the Normal one): rain about 25 dB under a siren at 10 m instead of 37, for laptop speakers; nobody has listened yet', [0.4, 0.6]),
});

export const GFX = ['shadow', 'reflect', 'facade', 'flora', 'floor', 'ceil'];
export const SOUND = ['volume', 'mute', 'range'];
export const PRESET_NAMES = ['performance', 'balanced', 'quality'];
const PRE = { performance: 'perf', balanced: 'bal', quality: 'qual' };
const preset = (n) => { const s = PRE[n]; return { shadow: pv('set_shadow_' + s), reflect: pv('set_refl_' + s) > 0, facade: pv('set_facade_' + s), flora: pv('set_flora_' + s), floor: pv('set_floor_' + s), ceil: pv('set_ceil_' + s) }; };
export const PRESETS = Object.fromEntries(PRESET_NAMES.map((n) => [n, preset(n)]));
export const DEFAULTS = Object.freeze({ ...PRESETS.balanced, volume: 1, mute: false, range: 'normal' });

const steps = (a, b, d) => { const o = []; for (let k = 0; a + k * d <= b + 1e-9; k++) o.push(+(a + k * d).toFixed(2)); return o; };
export const OPTIONS = {
  shadow: [0, 1024, 2048, 4096],
  reflect: [false, true],
  facade: [40, 56, 80, 112, 128],
  flora: [0.4, 0.6, 0.8, 1],
  floor: steps(0.4, 0.85, 0.05),
  ceil: steps(0.6, 1, 0.05),
  volume: steps(0, 1, 0.1),
  mute: [false, true],
  range: ['normal', 'reduced'],
};
const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b);
// the option nearest a number (a value off the ends comes to the end: the clamp), or a listed value as it is
function snap(k, v) {
  const o = OPTIONS[k];
  if (typeof o[0] === 'number') { if (typeof v !== 'number' || !Number.isFinite(v)) return undefined; let best = o[0]; for (const x of o) if (Math.abs(x - v) < Math.abs(best - v)) best = x; return best; }
  return o.find((x) => x === v);
}

export function validate(obj) {
  const s = { ...DEFAULTS };
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return s;
  for (const k of Object.keys(DEFAULTS)) { if (!(k in obj)) continue; const v = snap(k, obj[k]); if (v !== undefined) s[k] = v; }
  if (s.floor > s.ceil) s.floor = OPTIONS.floor.filter((x) => x <= s.ceil + 1e-9).pop();
  return s;
}
export function parse(text) {
  if (typeof text !== 'string' || !text) return { ...DEFAULTS };
  try { return validate(JSON.parse(text)); } catch (e) { return { ...DEFAULTS }; }
}
export function presetOf(s) {
  for (const n of PRESET_NAMES) if (GFX.every((k) => same(s[k], PRESETS[n][k]))) return n;
  return 'custom';
}
export function withPreset(s, n) { return PRESETS[n] ? { ...s, ...PRESETS[n] } : { ...s }; }
export function stepped(s, k, d) {
  const o = OPTIONS[k]; if (!o) return { ...s };
  let i = o.findIndex((x) => same(x, s[k])); if (i < 0) i = 0;
  const r = { ...s, [k]: o[Math.max(0, Math.min(o.length - 1, i + d))] };
  if (k === 'floor' && r.floor > r.ceil) r.ceil = snap('ceil', r.floor);
  if (k === 'ceil' && r.floor > r.ceil) r.floor = snap('floor', r.ceil);
  return validate(r);
}
export const rangeK = (s) => (s.range === 'reduced' ? pv('set_snd_reduced') : pv('snd_range'));
