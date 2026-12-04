// The mission engine: runs the beats of js/sim/missions/defs.js on the story state, with a checkpoint at each beat,
// soft fails that cost something and carry on, and retries (no hard fails, docs/story-bible.md section 4). It sets the
// engine flags of bible section 8 (mNN_done; outcome flags through the beats; link_* from the evidence) and applies
// R1 and R2 when a mission ends, then lets the days pass to the next mission's date (R5, R7). Pure module.
//   storyApi(S) -> { test, apply, log }        the dialogue runner's view of a story state (js/sim/dialogue.js)
//   begin(S, id?)                               start a mission (default: the first not done)
//   pending(S) -> [{ ref, beat, mission }]      the beats that can be played now (one per track in a two-halves mission)
//   complete(S, ref, outcome) -> 'next' | 'retry' | 'done'    a scene's end string or a stub's outcome name
//   retry(S, ref)                               back to the beat's checkpoint (the story as it was when the beat began)
//   beginScene(S, id) / endScene(S, id, outcome)    shared-scene count (R6) and the hours together (R3)
//   quiet(S)                                    a procession window is current (bible 1.3, 10.7)
//   objective(S, beat) -> text                  the HUD line for a beat
//   playScene(S, id, choose, opt) -> outcome    plays a whole scene synchronously (the bot; choose(event, runner) -> pos)
//   playMission(S, id, hooks) / playAll(S, hooks)   the bot: hooks { choose(event, runner, S), stub(beat, tries, S) -> outcome,
//                                               phone(id) -> bool (read this thread now) }
import { register, C, pv } from '../params.js';
import { MISSIONS, missionById, missionDay, STORY_DATES, LEISURE } from './defs.js';
import { sceneOf, sceneView, canPlay, createRunner, threadReady, dateIndex } from '../dialogue.js';
import { test, apply, missionEnded, links, passDays, leisure, sharedScene, caseComplete } from '../social/relations.js';
import { isPerson } from '../social/state.js';
import { SCENES } from '../../../data/dialogue/index.js';
import { CAST, FEATURES } from '../../../data/dialogue/state.js';

register({}, {
  // a feature is a point (FEATURES), the place round it a doorway, a bar's terrace or a square a few metres across
  story_arrive: C(8, 'm', 'kendon_heenan', 'ESTIMATE: a lead within this of a place has reached it (a go beat, a set piece\'s start); wider than the 3 m of a final approach, as a place is wider than a person', [3, 15]),
});
const LOG_MAX = 600;
export function pushLog(S, e) { S.log.push({ ...e, seq: ++S.seq, day: S.day }); if (S.log.length > LOG_MAX) S.log.splice(0, S.log.length - LOG_MAX); }
export const storyApi = (S) => ({ test: (c, sc) => test(S, c, sc), apply: (d, sc) => apply(S, d, sc), log: (e) => pushLog(S, e) });

const dayNo = (d) => Math.round(Date.UTC(d[0], d[1] - 1, d[2]) / 86400000);
export const daysBetween = (a, b) => Math.max(0, dayNo(b) - dayNo(a));

// ---- cursor ----
// S.m = { id, i, t: { lena: j, nico: k } | null, out: { scene or stub: outcome }, cp: { ref: saved state }, tries: { ref: n } }
export function begin(S, id) {
  const m = id ? missionById(id) : MISSIONS.find((x) => !S.flags[x.id + '_done']);
  if (!m) { S.m = null; return null; }
  if (S.date !== m.date) { const from = S.dayOf || STORY_DATES[S.date] || missionDay(m); passDays(S, daysBetween(from, missionDay(m))); S.date = m.date; }
  S.dayOf = missionDay(m);
  S.m = { id: m.id, i: 0, t: null, out: {}, cp: {}, tries: {} };
  settle(S); return m;
}
const mission = (S) => (S.m ? missionById(S.m.id) : null);
const keyOf = (b) => b.scene || b.stub || (b.go ? 'go:' + b.go : null);

// what a beat does on arrival: 'skip' (when or scene `if` fails), 'done' (a do beat, applied), 'play'
function arrive(S, b) {
  if (b.when && !b.when(S, S.m.out)) return 'skip';
  if (b.date && S.date !== b.date) { passDays(S, daysBetween(S.dayOf || STORY_DATES[S.date], STORY_DATES[b.date])); S.date = b.date; S.dayOf = STORY_DATES[b.date]; }
  if (b.do) { apply(S, typeof b.do === 'function' ? b.do(S) : b.do, { pov: 'lena', cast: [] }); return 'done'; }
  if (b.scene && !canPlay(b.scene, (c, sc) => test(S, c, sc))) return 'skip';
  return 'play';
}
function settle(S) {
  const M = mission(S); if (!M) return;
  for (let guard = 0; guard < 200; guard++) {
    if (S.m.i >= M.beats.length) { finish(S, M); return; }
    const b = M.beats[S.m.i];
    if (b.tracks) {
      if (!S.m.t) S.m.t = Object.fromEntries(Object.keys(b.tracks).map((k) => [k, 0]));
      let open = false;
      for (const [k, list] of Object.entries(b.tracks)) {
        while (S.m.t[k] < list.length) { const r = arrive(S, list[S.m.t[k]]); if (r === 'play') break; S.m.t[k]++; }
        if (S.m.t[k] < list.length) { open = true; mark(S, `${S.m.i}:${k}:${S.m.t[k]}`); }
      }
      if (open) return;
      S.m.i++; S.m.t = null; continue;
    }
    const r = arrive(S, b);
    if (r === 'play') { mark(S, String(S.m.i)); return; }
    S.m.i++;
  }
}
// the checkpoint: the story as it was when this beat came up (everything but the mission cursor itself)
function mark(S, ref) {
  if (S.m.cp[ref]) return;
  const { m, ...rest } = S; S.m.cp[ref] = JSON.stringify(rest);
}
function beatAt(S, ref) {
  const M = mission(S), p = String(ref).split(':');
  return p.length === 1 ? M.beats[+p[0]] : M.beats[+p[0]].tracks[p[1]][+p[2]];
}
export function pending(S) {
  const M = mission(S); if (!M || S.m.i >= M.beats.length) return [];
  const b = M.beats[S.m.i];
  if (!b.tracks) return [{ ref: String(S.m.i), beat: b, mission: M }];
  return Object.entries(b.tracks).filter(([k, l]) => S.m.t && S.m.t[k] < l.length).map(([k, l]) => ({ ref: `${S.m.i}:${k}:${S.m.t[k]}`, beat: l[S.m.t[k]], mission: M, track: k }));
}

export function complete(S, ref, outcome) {
  const b = beatAt(S, ref); if (!b) return 'done';
  const k = keyOf(b);
  if (b.stub) {
    const names = Object.keys(b.out || {}); if (!names.includes(outcome)) outcome = names[0];
    const eff = b.out[outcome];
    if (eff === 'retry') { retry(S, ref); return 'retry'; }
    apply(S, typeof eff === 'function' ? eff(S) : eff, { pov: b.lead || 'lena', cast: [] });
  }
  if (k) S.m.out[k] = outcome;
  delete S.m.cp[ref];
  const p = String(ref).split(':');
  if (p.length === 1) S.m.i++; else S.m.t[p[1]]++;
  const id = S.m.id; settle(S);
  return S.flags[id + '_done'] ? 'done' : 'next';
}

export function retry(S, ref) {
  const saved = S.m.cp[ref]; if (!saved) return;
  const m = S.m, back = JSON.parse(saved);
  for (const k of Object.keys(back)) S[k] = back[k];
  S.m = m; m.tries[ref] = (m.tries[ref] || 0) + 1; S.scene = null;
}

function finish(S, M) {
  S.flags[M.id + '_done'] = 1; links(S);
  missionEnded(S, M.n);
  pushLog(S, { kind: 'mission', mission: M.id, complete: caseComplete(S) });
  const next = MISSIONS.find((x) => !S.flags[x.id + '_done']);
  S.m = null;
  if (next) { passDays(S, daysBetween(S.dayOf || missionDay(M), missionDay(next))); S.date = next.date; S.dayOf = missionDay(next); }
  else if (S.date !== 'christmas') { passDays(S, daysBetween(S.dayOf || missionDay(M), STORY_DATES.christmas)); S.date = 'christmas'; S.dayOf = STORY_DATES.christmas; }
}
export const current = (S) => mission(S);
export const quiet = (S) => pending(S).some((p) => p.beat.quiet);

// ---- scenes: who shared them (R6) and the hours together they stand for (R3) ----
export function beginScene(S, id) { const v = sceneView(id); if (v) sharedScene(S, v); }
export function sceneHours(s) { const h = s.when && s.when.hours; if (!h) return 0.25; return h[1] >= h[0] ? h[1] - h[0] : h[1] + 24 - h[0]; }
export function endScene(S, id) {
  const s = sceneOf(id); if (!s || s.ambient) return;
  const who = s.cast.filter(isPerson), hrs = s.phone ? 0 : sceneHours(s), work = !LEISURE.has(id);
  if (hrs > 0) for (let i = 0; i < who.length; i++) for (let j = i + 1; j < who.length; j++) leisure(S, who[i], who[j], hrs, work);
}

// ---- objectives ----
const PLACE = { teresa_house: "Mamma's house", workshop: 'the float workshop', marta_balcony: "Signora Marta's balcony", marisa_bar: "Marisa's bar", abbey: 'the abbey square',
  piazza_marina: 'the harbour piazza', corricella_wall: 'the Corricella parapet', tano_bar: "Tano's bar", town_hall: 'the town hall', aldo_house: "the clerk's garden",
  cold_stores: 'the cold stores', nico_hut: "Nico's hut", breakwater: 'the breakwater', lee_mole: 'the lee mole', lets: 'the lets', station: 'the Carabinieri station',
  assunta_house: "Nonna Assunta's", valli_villa: "Valli's villa", chiaia_beach: 'Chiaia beach', punta_est_cave: 'the Punta Est cave', corricella_landing: 'the Corricella landing',
  ferry_ramp: 'the ferry ramp', ferry_mole: 'the ferry mole', ticket_booths: 'the ticket booths', old_jetty: 'the old jetty', capo_faro: 'Capo Faro' };
export const placeName = (f) => PLACE[f] || (FEATURES[f] ? f.replace(/_/g, ' ') : f);
export function placeOf(beat) {
  if (beat.at) return beat.at;
  if (beat.go) return beat.go;
  const s = beat.scene && SCENES[beat.scene];
  return s && s.where ? s.where.feature || null : null;
}
export function objective(S, beat) {
  if (beat.go || beat.stub) return beat.obj;
  const s = SCENES[beat.scene], other = s.cast.find((c) => c !== s.pov && CAST[c] && CAST[c].full && c !== 'lena' && c !== 'nico') || s.cast.find((c) => c !== s.pov);
  const f = placeOf(beat);
  return other ? `${s.walk ? 'Walk with' : 'Talk to'} ${CAST[other].name}${f ? ' at ' + placeName(f) : ''}` : `Go to ${placeName(f) || s.title}`;
}

// ---- the bot ----
export function playScene(S, id, choose, opt = {}) {
  const r = createRunner(id, storyApi(S), { seed: opt.seed | 0 });
  beginScene(S, id);
  for (let guard = 0; guard < 400; guard++) {
    const e = r.current();
    if (e.kind === 'end') { endScene(S, id); return e.outcome; }
    if (e.kind === 'choice') { const pos = choose(e, r, S); r.choose(pos, opt.how || 'bot'); } else r.advance();
  }
  throw new Error(id + ': scene too long');
}
export function playMission(S, id, hooks) {
  begin(S, id);
  for (let guard = 0; guard < 400 && S.m && S.m.id === id; guard++) {
    const p = pending(S)[0]; if (!p) break;
    const b = p.beat;
    if (b.scene) complete(S, p.ref, playScene(S, b.scene, (e, r) => hooks.choose(e, r, S), { seed: hooks.seed | 0 }));
    else if (b.stub) complete(S, p.ref, hooks.stub ? hooks.stub(b, S.m.tries[p.ref] || 0, S) : Object.keys(b.out)[0]);
    else complete(S, p.ref, 'ok');
  }
  return S;
}
// the phone threads that have come by the story's date, not yet read
export function readyThreads(S, read, hour = 23) {
  const di = dateIndex(S.date), t = (c, sc) => test(S, c, sc), out = [];
  for (const [id, s] of Object.entries(SCENES)) if (s.phone && !read[id] && threadReady(s, t, di < 0 ? 99 : di, hour)) out.push(id);
  return out;
}
export function playAll(S, hooks) {
  const read = {};
  for (const M of MISSIONS) {
    playMission(S, M.id, hooks);
    for (const id of readyThreads(S, read)) { read[id] = 1; if (!hooks.phone || hooks.phone(id)) playScene(S, id, (e, r) => hooks.choose(e, r, S), { seed: hooks.seed | 0 }); }
  }
  return { S, read };
}
