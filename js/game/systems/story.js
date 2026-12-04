// The story in the game: owns the hidden state (js/sim/social: relationships, flags, evidence, disclosures, lies, the
// log) and the mission engine (js/sim/missions), saves them under one key, shows the current objective and the purse,
// lets the days pass with the calendar (the gossip moves, R7) and counts the leads' free time together (R3). Missions
// run one after another: scene beats are played by systems/dialogue.js when the lead talks to their cast, places are
// reached on foot, set pieces are handed to systems/setpieces.js (those not built yet are skipped with a subtitle note,
// the bot's first outcome).
// ?nostory leaves the story systems out (performance comparisons). ?mission=m05 starts there, the missions before it
// played by a bot (?storybot=warm|others|cold|cross|slow, default warm); ?fresh starts a new story.
// Publishes: ctx.story { flag(n), setFlag(n), has(e), give(e), rel(holder, target) -> { trust, warmth, commitment },
//   tier(h, t), bond(tier), address(speaker, addressee), money(lead), apply(effects, scene), test(cond, scene), mission()
//   -> { id, title, beats: [{ ref, kind, objective, at, lead }] } | null, pending(), beatWith(castId, lead), complete(ref,
//   outcome), retry(ref), beginScene(id), endScene(id), quiet(), log (the choices, skips and timeouts), api (the scene
//   runner's), date(), state }
// Reads: ctx.ui (objective, money, waypoint), ctx.lead(), ctx.leads, ctx.player(), ctx.clock, ctx.timeScale,
//   ctx.calendar (optional: the days), ctx.economy (optional: the purse), ctx.weather (optional: the storm), ctx.cast.
// Saves: story (the state, with the mission's checkpoints and a scene in progress).
import { createState, restore, snapshot, rel } from '../../sim/social/state.js';
import { test, apply, setFlag, tier, bond, address, leisure, passDays, links } from '../../sim/social/relations.js';
import { storyApi, begin, pending, complete, retry, current, objective, placeOf, beginScene, endScene, playMission, readyThreads, playScene, pushLog } from '../../sim/missions/engine.js';
import { MISSIONS } from '../../sim/missions/defs.js';
import { pv } from '../../sim/params.js';
import { SCENES } from '../../../data/dialogue/index.js';
import { FEATURES } from '../../../data/dialogue/state.js';

const LEAD_ID = ['lena', 'nico'];   // ctx.leads order (systems/leads.js)

export async function create(ctx) {
  const { q } = ctx;
  if (q.has('nostory')) return {};
  let S = createState();
  // ?mission=mNN: the missions before it played by a bot, so the state is what a player could have made of them
  if (q.get('mission')) {
    const want = q.get('mission'), bot = await import('../../test/story_bots.js'), name = q.get('storybot') || 'warm';
    const hooks = { choose: bot.chooser(name), stub: bot.stubber(name) }, read = {};
    for (const M of MISSIONS) { if (M.id === want) break; playMission(S, M.id, hooks); for (const id of readyThreads(S, read)) { read[id] = 1; playScene(S, id, (e, r) => hooks.choose(e, r, S)); } }
    S.log.length = 0;
  }
  let api = storyApi(S);
  const lead = () => ctx.lead();
  const leadId = () => LEAD_ID[ctx.active] || 'lena';
  const pos = () => ctx.player();

  // the pending beats, worked out again only when the mission's cursor moves (the step, the HUD, the cast and quiet()
  // read them several times a second; no allocation between moves)
  let cM = undefined, cI = -1, cL = -1, cN = -1, cacheP = [], cacheB = [], cacheQ = false;
  function refresh() {
    const m = S.m, i = m ? m.i : -1, l = m && m.t ? m.t.lena : -1, n = m && m.t ? m.t.nico : -1;
    if (m === cM && i === cI && l === cL && n === cN) return;
    cM = m; cI = i; cL = l; cN = n;
    cacheP = pending(S);
    cacheB = cacheP.map((p) => ({ ref: p.ref, beat: p.beat, kind: p.beat.scene ? 'scene' : p.beat.go ? 'go' : p.beat.stub ? 'stub' : 'do',
      objective: objective(S, p.beat), at: placeOf(p.beat), lead: p.beat.scene ? SCENES[p.beat.scene].pov : p.beat.lead || null, track: p.track || null,
      switchText: '' }));
    for (const b of cacheB) if (b.lead) b.switchText = `Switch to ${b.lead === 'lena' ? 'Lena' : 'Nico'}: ${b.objective}`;
    cacheQ = cacheP.some((p) => !!p.beat.quiet);
  }
  const beats = () => { refresh(); return cacheB; };
  const story = {
    get state() { return S; },
    get api() { return api; },
    flag: (n) => !!S.flags[n], setFlag: (n) => setFlag(S, n),
    has: (e) => !!S.evidence[e], give: (e) => { S.evidence[e] = 1; links(S); },
    rel: (h, t) => { const r = rel(S, h, t); return { trust: r.t, warmth: r.w, commitment: r.c }; },
    tier: (h, t) => tier(S, h, t), bond, address: (a, b) => address(S, a, b),
    money: (l) => (ctx.economy && typeof ctx.economy.money === 'function' ? ctx.economy.money(l) : S.purse[l] || 0),
    apply: (d, scene) => apply(S, d, scene), test: (c, scene) => test(S, c, scene),
    mission() { const M = current(S); return M ? { id: M.id, title: M.title, beats: beats() } : null; },
    pending: () => { refresh(); return cacheP; },
    // the pending scene beat this cast member is in, played from this lead's point of view
    beatWith(castId, l) { refresh(); for (const p of cacheP) { const b = p.beat; if (!b.scene || (ctx.setpieces && ctx.setpieces.holds(b))) continue; const s = SCENES[b.scene]; if (s.pov === l && s.cast.includes(castId)) return { ref: p.ref, beat: b }; } return null; },
    complete(ref, outcome) { const r = complete(S, ref, outcome); S.scene = null; return r; },
    retry: (ref) => retry(S, ref),
    beginScene: (id) => beginScene(S, id), endScene: (id) => endScene(S, id),
    // a procession window (bible 1.3, 10.7): police, fights and sprinting should hold off while it is true
    quiet: () => { refresh(); return cacheQ; },
    get log() { return S.log; },
    logEvent: (e) => pushLog(S, e),
    date: () => S.date,
    placeOf: (f) => (ctx.cast && ctx.cast.standAt ? ctx.cast.standAt(f) : FEATURES[f] ? { x: FEATURES[f].x, y: 0, z: FEATURES[f].z } : null),
  };
  ctx.story = story;
  ctx.expose({ story });

  // ---- the objective, the purse, the mission's places ----
  const uidemo = q.has('uidemo'); let lastMoney = null;
  function hudMission() {
    if (!ctx.ui || uidemo) return;
    const eur = story.money(leadId()); if (eur !== lastMoney) { lastMoney = eur; ctx.ui.money(eur); }   // the DOM only on a change
    const M = current(S);
    if (!M) { ctx.ui.objective(''); if (ctx.ui.waypoint) ctx.ui.waypoint('mission', null); return; }
    const list = beats(), me = leadId(); let b = null, mine = false;
    for (let i = 0; i < list.length; i++) { const x = list[i]; if (x.lead === me) mine = true; if (!b && (!x.lead || x.lead === me)) b = x; }
    if (!b) b = list[0] || null;
    if (!b) { ctx.ui.objective(''); return; }
    if (b.lead && b.lead !== me && !mine) { ctx.ui.objective(b.switchText, 'Tab'); if (ctx.ui.waypoint) ctx.ui.waypoint('mission', null); return; }
    // while this beat's scene plays, the objective stays without the distance (the lead is there)
    if (b.beat.scene && ctx.dialogue && ctx.dialogue.active() === b.beat.scene) { ctx.ui.objective(b.objective, ''); if (ctx.ui.waypoint) ctx.ui.waypoint('mission', null); return; }
    const at = b.at && story.placeOf(b.at), p = pos();
    ctx.ui.objective(b.objective, at ? Math.round(Math.hypot(at.x - p.x, at.z - p.z) / 10) * 10 : '');   // to the 10 m the chip shows
    if (ctx.ui.waypoint) ctx.ui.waypoint('mission', at || null);
  }

  // ---- beats the story system finishes itself: places reached, set pieces skipped (stubs) ----
  let tick = 0, stubRef = null, stubT = 0, ended = false;
  function advance(dt) {
    if (!S.m) {   // the next mission, until the story is over; the set pieces' runner sets the calendar and clock to its first hour
      if (!ended) { const M = begin(S); if (!M) ended = true; else if (ctx.setpieces) { ctx.setpieces.began(M); lastDay = dayKey(); lastClock = ctx.clock; } }
      return;
    }
    if (ctx.dialogue && ctx.dialogue.active()) return;
    const me = leadId(), L = lead(), p = pos(), list = beats();
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.lead && b.lead !== me) continue;
      const at = b.at && story.placeOf(b.at), there = !at || Math.hypot(at.x - p.x, at.z - p.z) < pv('story_arrive');
      if (b.kind === 'go' && there) { complete(S, b.ref, 'ok'); return; }
      if (b.kind === 'stub' && ctx.setpieces && ctx.setpieces.has(b.beat.stub)) {   // a built set piece (systems/setpieces.js) starts itself and hands back its outcome
        const o = ctx.setpieces.offer(b.ref, b.beat); if (!o) return;
        pushLog(S, { kind: 'piece', name: b.beat.stub, outcome: o }); complete(S, b.ref, o); return;
      }
      if (b.kind === 'stub' && there && !(L && (L.car || L.ride) && b.beat.kind !== 'race' && b.beat.kind !== 'boat')) {
        // a set piece the mission packages will build: a note, then the first outcome
        if (stubRef !== b.ref) { stubRef = b.ref; stubT = 3; if (ctx.ui) ctx.ui.say('Set piece', `Not built yet: ${b.beat.obj}.`); return; }
        if ((stubT -= dt) > 0) return;
        const o = Object.keys(b.beat.out).find((k) => b.beat.out[k] !== 'retry'); pushLog(S, { kind: 'stub', name: b.beat.stub, outcome: o });
        complete(S, b.ref, o); stubRef = null; return;
      }
    }
  }

  // ---- the days (the calendar's midnight, else the clock wrapping), free time together, the storm ----
  // the calendar's day as a number (no string per check); without a calendar, the clock wrapping past midnight
  const dayKey = () => { const c = ctx.calendar; return c ? c.y * 512 + c.m * 32 + c.d : 0; };
  let lastDay = dayKey(), lastClock = ctx.clock, togetherT = 0;
  function days() {
    const k = dayKey();
    if ((ctx.calendar && k !== lastDay) || (!ctx.calendar && ctx.clock < lastClock - 720)) passDays(S, 1);
    lastDay = k; lastClock = ctx.clock;
  }
  function together(dt) {
    const a = ctx.leads[0], b = ctx.leads[1]; if (!a || !b || a.car || b.car || a.ride || b.ride) return;
    if (Math.hypot(a.cur.x - b.cur.x, a.cur.z - b.cur.z) > pv('r3_together') || (ctx.dialogue && ctx.dialogue.active())) return;
    togetherT += dt * ctx.timeScale / 3600; if (togetherT < 0.25) return;   // in quarter hours of game time
    leisure(S, 'lena', 'nico', togetherT); togetherT = 0;
  }
  let stormOn = false;
  function weather() {
    const W = ctx.weather; if (!W || !W.force) return;
    const want = !!S.m && S.m.id === 'm11';
    if (want && !stormOn) { W.force('storm', Infinity, true); stormOn = true; }   // held for the whole mission, released after it
    else if (!want && stormOn) { if (W.release) W.release(); stormOn = false; }
  }

  return {
    step(dt) {
      tick -= dt; if (tick > 0) return; tick = 0.25;
      days(); together(0.25); advance(0.25); weather();
    },
    hud() { hudMission(); },
    stats: () => ({ storyMission: S.m ? S.m.id : '-', storyDay: S.day, storyQueue: S.queue.length }),
    save: () => ({ story: snapshot(S) }),
    load(data) { if (!data.story || q.get('mission')) return; S = restore(data.story); api = storyApi(S); ended = false; },
  };
}
