// The scene runner: plays any scene of data/dialogue (format: docs/story-bible.md section 7) one node at a time, for
// the game (systems/dialogue.js, systems/phone.js) and for the Node bot alike. Pure module; the story state is reached
// through `api`, so the same runner works on the game's story and on a test's.
//   const r = createRunner(id, api, { seed, resume })   api: { test(cond, scene), apply(effects, scene), log(entry) }
//   r.current() -> the event at the cursor, entering its node (its `do` applies once, when shown):
//     { kind: 'line', who, line, act } | { kind: 'beat', act } |
//     { kind: 'choice', who, line, act, options: [{ text, index, pos }], timeout: { s, fallback (a position) } | null } |
//     { kind: 'end', outcome, act }
//   r.advance()            past a line or beat;   r.choose(pos, how)   'key' | 'timeout' | 'bot' | 'phone' (logged)
//   r.skip()               log that the current line was skipped (the game cuts the subtitle short)
//   r.save() -> { id, node, entered, seed }   createRunner(id, api, { resume: saved }) carries on from there
//   canPlay(id, test) (scene-level `if`), inHours(h, [a, b]) (wraps midnight), inWindow(scene, date, hour)
//   romanceScene(scene), romanceChoice(scene, node): romance choices are never timed (the runner drops the timer)
//   eligibleAmbient(test, date, hour, zone, features) -> ambient scene ids that fit the time and the place
//   threadReady(scene, test, dateIndex, hour) -> a phone thread whose `if` holds and whose date has come
// Display order of choices: shuffled per node from the seed (dlg_shuffle), and each pick logged with its authored index
// and its position on screen, since nothing measures option-position bias and the writing puts the warmer option first.
import { register, C, pv } from './params.js';
import { makeRng, hashStr } from './rng.js';
import { SCENES } from '../../data/dialogue/index.js';
import { ROMANCE, DATES } from '../../data/dialogue/state.js';

register({
  freed_metrics: { t: 'Alexander Freed, "Six Metrics for Better Game Narrative": log where players skip or fast-forward scenes and which option they pick (research found no published data on option-position bias)', u: 'https://www.alexanderfreed.com/?p=1023' },
  kendon_heenan: { t: 'Heenan et al., Designing social greetings in human-robot interaction, after Kendon (1990): final approach at about 3 m or less, close salutation at about 1.6 m or less', u: 'https://utouch.cpsc.ucalgary.ca/docs/HRIGreetings_DIS.pdf' },
  dunbar1995: { t: 'Dunbar, Duncan & Nettle (1995), Size and structure of freely forming conversational groups, Human Nature 6: about four speakers at most', u: 'https://link.springer.com/article/10.1007/BF02734136' },
  palin2019: { t: 'Palin et al. (2019), How do people type on mobile devices? Observations from a study with 37,000 volunteers, MobileHCI: 36.2 words a minute on average', u: 'https://doi.org/10.1145/3338286.3340120' },
}, {
  dlg_shuffle: C(1, 'on/off', 'freed_metrics', 'ESTIMATE: a design decision, not a measurement: choices are shown in a shuffled order and the position is logged (no data on position bias exists)', [0, 1]),
  talk_reach: C(3, 'm', 'kendon_heenan', 'ESTIMATE: the talk key works within this of a cast member (Kendon: the final approach starts at about 3 m)', [1.6, 4]),
  conv_max: C(4, 'people', 'dunbar1995', 'ESTIMATE: people staged in one circle; the rest stand back (free conversations hold about four)', [3, 5]),
  amb_radius: C(18, 'm', 'robbins_karan', 'ESTIMATE: earshot for overheard chatter from a passer-by in view (loud street talk)', [6, 25]),
  amb_gap: C(25, 's', 'robbins_karan', 'ESTIMATE: real seconds at least between two overheard exchanges (gossip is 14% of talk, not all of it)', [10, 60]),
  amb_repeat: C(240, 's', 'robbins_karan', 'ESTIMATE: real seconds before the same overheard exchange can come round again', [120, 600]),
  face_reach: C(6, 'm', 'kendon_heenan', 'ESTIMATE: a cast member turns to face a lead who comes this near (the approach before the final 3 m)', [3, 10]),
  phone_reply_s: C(1.4, 's', 'palin2019', 'ESTIMATE: the other side "typing" before a phone answer shows; a short reply at the measured 36 words a minute takes 10-15 s, which the game compresses to a beat', [0.5, 4]),
  cast_max: C(4, 'people', 'dunbar1995', 'ESTIMATE: named characters drawn as skinned people at once (the draw budget: at most 10 draws with four in view)', [2, 6]),
  cast_radius: C(45, 'm', 'kendon_heenan', 'ESTIMATE: a cast member farther than this from the camera is not drawn (a face is not told apart; the distance salutation starts nearer)', [30, 80]),
});

const ROMANCE_FLAGS = new Set(['lena_nico_kissed', 'lena_davide_kissed', 'nico_marisa_kissed', 'chose_davide', 'chose_marisa', 'lena_nico_together',
  'lena_davide_together', 'nico_marisa_together', 'lena_nico_notyet', 'lena_davide_notyet', 'nico_marisa_dance', 'lena_davide_dinner', 'said_it_first']);
const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export const sceneOf = (id) => SCENES[id] || null;
const VIEWS = new Map();
export function sceneView(id) { let v = VIEWS.get(id); if (!v && SCENES[id]) VIEWS.set(id, v = { ...SCENES[id], id }); return v || null; }
export const dateIndex = (name) => (name ? DATES.indexOf(name) : -1);
export const canPlay = (id, test) => { const s = SCENES[id]; return !!s && (!s.if || test(s.if, s)); };
export const inHours = (h, w) => (!w ? true : w[0] <= w[1] ? h >= w[0] && h <= w[1] : h >= w[0] || h <= w[1]);
export const inWindow = (s, date, hour) => (!s.when || ((!s.when.date || s.when.date === date) && inHours(hour, s.when.hours)));

export function romanceScene(s) {
  const pair = ROMANCE.some(([a, b]) => s.cast.includes(a) && s.cast.includes(b));
  return pair && Object.values(s.nodes).some((n) => n.act === 'kiss' || n.act === 'embrace' || n.act === 'hold_hand' || n.act === 'cutaway');
}
export function romanceChoice(s, n) {
  if (romanceScene(s)) return true;
  return arr(n.choices).some((c) => c.do && arr(c.do.flag).some((f) => ROMANCE_FLAGS.has(f)));
}

export function createRunner(id, api, opt = {}) {
  const s = SCENES[id]; if (!s) throw new Error('no scene ' + id);
  const seed = opt.resume ? opt.resume.seed : (opt.seed | 0);
  const scene = sceneView(id);   // the scene with its id, for the effects' witness rule (the data itself is not touched)
  let node = opt.resume ? opt.resume.node : s.start, entered = opt.resume ? !!opt.resume.entered : false, ev = null, done = false, outcome = null;
  const log = (e) => { if (api.log) api.log({ scene: id, node, ...e }); };

  function build(n) {
    if (n.end !== undefined) { done = true; outcome = n.end; return { kind: 'end', outcome: n.end, act: n.act || null, node }; }
    if (n.choices) {
      const vis = []; n.choices.forEach((c, i) => { if (!c.if || api.test(c.if, scene)) vis.push(i); });
      if (pv('dlg_shuffle') && vis.length > 1) {
        const rng = makeRng(hashStr(id + ':' + node) ^ seed);
        for (let i = vis.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); const t = vis[i]; vis[i] = vis[j]; vis[j] = t; }
      }
      const options = vis.map((i, pos) => ({ text: n.choices[i].text, index: i, pos }));
      let timeout = null;
      if (n.timeout && !romanceChoice(s, n)) { const f = vis.indexOf(n.timeout.fallback); if (f >= 0) timeout = { s: n.timeout.s, fallback: f }; }
      return { kind: 'choice', who: n.who || null, line: n.line || null, act: n.act || null, options, timeout, node };
    }
    if (n.line !== undefined) return { kind: 'line', who: n.who, line: n.line, act: n.act || null, node };
    return { kind: 'beat', act: n.act || null, node };
  }

  function current() {
    if (ev) return ev;
    for (let guard = 0; guard < 64; guard++) {
      const n = s.nodes[node]; if (!n) throw new Error(`${id}: node ${node} missing`);
      if (!entered) { entered = true; if (n.do) api.apply(n.do, scene); }
      if (n.branch) { const arm = n.branch.find((b) => !b.if || api.test(b.if, scene)); node = arm.next; entered = false; continue; }
      ev = build(n); if (ev.kind === 'end') log({ kind: 'end', outcome: ev.outcome });
      return ev;
    }
    throw new Error(`${id}: branches loop`);
  }
  function go(next) { node = next; entered = false; ev = null; }

  return {
    id, scene, seed,
    current,
    get node() { return node; }, get done() { return done; }, get outcome() { return outcome; },
    advance() { const e = current(); if (e.kind === 'line' || e.kind === 'beat') go(s.nodes[node].next); },
    choose(pos, how = 'key') {
      const e = current(); if (e.kind !== 'choice') return false;
      const o = e.options[pos]; if (!o) return false;
      const c = s.nodes[node].choices[o.index];
      log({ kind: how === 'timeout' ? 'timeout' : 'choice', index: o.index, pos, n: e.options.length, how, shuffled: !!pv('dlg_shuffle') });
      if (c.do) api.apply(c.do, scene);
      go(c.next); return true;
    },
    skip() { const e = current(); if (e.kind === 'line') log({ kind: 'skip' }); },
    save: () => ({ id, node, entered, seed }),
  };
}

const AMBIENT = Object.keys(SCENES).filter((id) => SCENES[id].ambient);
export function eligibleAmbient(test, date, hour, zone, features, out = []) {   // out: a caller's array, refilled (no allocation)
  out.length = 0;
  for (let i = 0; i < AMBIENT.length; i++) {
    const id = AMBIENT[i], s = SCENES[id];
    if (!inWindow(s, date, hour) || (s.if && !test(s.if, s))) continue;
    const w = s.where || {};
    if (w.feature ? features.includes(w.feature) : w.zone === zone) out.push(id);
  }
  return out;
}

export function threadReady(s, test, di, hour) {
  if (!s.phone || (s.if && !test(s.if, s))) return false;
  const d = s.when ? dateIndex(s.when.date) : -1;
  if (d > di) return false;
  if (d === di && s.when.hours && hour < s.when.hours[0] && s.when.hours[0] <= s.when.hours[1]) return false;   // not yet today
  return true;
}
