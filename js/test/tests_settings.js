// Settings tests (js/sim/settings.js): the defaults are Balanced and Balanced is the game as it was built (the look and
// performance baselines); the presets are ordered on every axis; a broken, foreign or old stored object validates to
// something usable; a preset is recognised from its values and "custom" otherwise; stepping stops at the ends and
// keeps the scale floor under its ceiling; the Reduced range goes through mix.js gainOf and back.
import { pv } from '../sim/params.js';
import { DEFAULTS, PRESETS, PRESET_NAMES, GFX, OPTIONS, validate, parse, presetOf, withPreset, stepped, rangeK } from '../sim/settings.js';
import { gainOf, setRange } from '../sim/audio/mix.js';

const AXES = ['shadow', 'refl', 'facade', 'flora', 'floor', 'ceil'];
const ids = (s) => AXES.map((a) => `set_${a}_${s}`);
const num = (v) => (typeof v === 'boolean' ? +v : v);

export const TESTS_SETTINGS = [
  {
    name: 'settings_defaults_are_balanced_as_built', tag: 'F', covers: ids('bal'),
    run() {
      // the game as it was built: env.js shadow map 2048, the sea's reflection on, town.js DETAIL_R 80 m, every plant,
      // the shell's adaptive scale between 0.55 and 1
      const built = { shadow: 2048, reflect: true, facade: 80, flora: 1, floor: 0.55, ceil: 1 };
      const asBuilt = GFX.every((k) => DEFAULTS[k] === built[k] && PRESETS.balanced[k] === built[k]);
      const sound = DEFAULTS.volume === 1 && DEFAULTS.mute === false && DEFAULTS.range === 'normal';
      const listed = Object.keys(DEFAULTS).every((k) => OPTIONS[k] && OPTIONS[k].some((o) => o === DEFAULTS[k]));
      return { pass: asBuilt && sound && listed && presetOf(DEFAULTS) === 'balanced', info: { balanced: PRESETS.balanced, sound, listed } };
    },
  },
  {
    name: 'settings_presets_ordered', tag: 'F', covers: [...ids('perf'), ...ids('qual')],
    run() {
      const { performance: P, balanced: B, quality: Q } = PRESETS, bad = [];
      for (const k of GFX) {
        if (!(num(P[k]) <= num(B[k]) && num(B[k]) <= num(Q[k]))) bad.push(k + ' out of order');
        if (!(num(P[k]) < num(B[k]))) bad.push(k + ': Performance not cheaper');
        for (const n of PRESET_NAMES) if (!OPTIONS[k].some((o) => o === PRESETS[n][k])) bad.push(`${n}.${k} not a step`);
      }
      if (Q.floor !== 0.75 || Q.facade <= B.facade) bad.push('Quality: floor 0.75 and a longer facade radius');
      return { pass: bad.length === 0, info: { P, Q, bad } };
    },
  },
  {
    name: 'settings_stored_object_validates', tag: 'F', covers: ['set_shadow_bal', 'set_floor_bal'],
    run() {
      const usable = (s) => Object.keys(s).length === Object.keys(DEFAULTS).length && Object.keys(DEFAULTS).every((k) => OPTIONS[k].some((o) => o === s[k])) && s.floor <= s.ceil;
      const def = (s) => Object.keys(DEFAULTS).every((k) => s[k] === DEFAULTS[k]);
      const broken = [null, undefined, 42, 'x', [], [1, 2]].map(validate), texts = [undefined, '', '{bad json', 'null', '[]', '"x"'].map(parse);
      const wild = validate({ shadow: 3000, facade: 1e9, flora: -1, volume: 'loud', mute: 'yes', range: 'tiny', floor: 0.85, ceil: 0.6, extra: 1, __proto__x: 2 });
      const old = parse(JSON.stringify({ shadow: 1024, reflect: false }));   // an older object without the later keys
      const r = {
        brokenGiveDefaults: broken.every(def) && texts.every(def),
        wild, wildUsable: usable(wild) && wild.shadow === 2048 && wild.facade === 128 && wild.flora === 0.4 && wild.volume === 1 && wild.mute === false && wild.range === 'normal' && !('extra' in wild),
        oldMerged: old.shadow === 1024 && old.reflect === false && old.facade === DEFAULTS.facade && old.volume === 1 && usable(old),
        roundTrip: PRESET_NAMES.every((n) => presetOf(parse(JSON.stringify(withPreset(DEFAULTS, n)))) === n),
      };
      return { pass: r.brokenGiveDefaults && r.wildUsable && r.oldMerged && r.roundTrip, info: r };
    },
  },
  {
    name: 'settings_preset_recognised', tag: 'F', covers: ['set_facade_perf', 'set_floor_qual'],
    run() {
      const each = PRESET_NAMES.every((n) => presetOf(PRESETS[n]) === n && presetOf(withPreset({ ...DEFAULTS, volume: 0.3, mute: true }, n)) === n);
      const keepsSound = (() => { const s = withPreset({ ...DEFAULTS, volume: 0.3, range: 'reduced' }, 'performance'); return s.volume === 0.3 && s.range === 'reduced'; })();
      const custom = presetOf(stepped(PRESETS.performance, 'facade', 1)) === 'custom' && presetOf(stepped(DEFAULTS, 'shadow', 1)) === 'custom';
      let s = { ...DEFAULTS }; for (let i = 0; i < 20; i++) s = stepped(s, 'shadow', 1); const top = s.shadow === 4096;
      for (let i = 0; i < 20; i++) s = stepped(s, 'shadow', -1); const bottom = s.shadow === 0;
      const pushUp = stepped({ ...DEFAULTS, floor: 0.85, ceil: 0.85 }, 'ceil', -1), pushDown = stepped({ ...DEFAULTS, floor: 0.8, ceil: 0.8 }, 'floor', 1);
      const push = pushUp.floor <= pushUp.ceil && pushUp.ceil === 0.8 && pushDown.ceil === 0.85 && pushDown.floor === 0.85;
      const back = presetOf(stepped(stepped(DEFAULTS, 'facade', 1), 'facade', -1)) === 'balanced';
      return { pass: each && keepsSound && custom && top && bottom && push && back, info: { each, keepsSound, custom, top, bottom, push, pushUp, pushDown, back } };
    },
  },
  {
    name: 'settings_reduced_range_through_gainOf', tag: 'F', covers: ['set_snd_reduced', 'snd_range'],
    run() {
      const ref = pv('snd_ref'), lo = Math.max(pv('snd_floor') + 1, ref - 30), gap = (g1, g2) => 20 * Math.log10(g1 / g2);
      const normal = gap(gainOf(ref), gainOf(lo));
      setRange(rangeK({ range: 'reduced' })); const reduced = gap(gainOf(ref), gainOf(lo));
      setRange(null); const restored = gap(gainOf(ref), gainOf(lo));
      const k = pv('set_snd_reduced'), dl = ref - lo;
      const pass = Math.abs(normal - pv('snd_range') * dl) < 1e-6 && Math.abs(reduced - k * dl) < 1e-6 && Math.abs(restored - normal) < 1e-9
        && rangeK({ range: 'normal' }) === pv('snd_range') && k < pv('snd_range') && gainOf(pv('snd_floor') - 1) === 0;
      return { pass, info: { levels: [ref, lo], normalDb: +normal.toFixed(2), reducedDb: +reduced.toFixed(2), k } };
    },
  },
];
