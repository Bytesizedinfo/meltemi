// Story engine tests (js/sim/social, js/sim/dialogue.js, js/sim/missions): the relationship rules R1-R8 with the
// bible's numbers (docs/story-bible.md 5.2), the gossip queue (R7), every condition and effect key of the dialogue
// format (7.4, 7.5), the scene runner over every scene under random choices, timed choices and their fallback, the five
// bot policies of 5.6 through all twelve mission stubs, and save and load in the middle of a mission and of a scene.
import { pv } from '../sim/params.js';
import { makeRng } from '../sim/rng.js';
import { SCENES } from '../../data/dialogue/index.js';
import { CAST, START, STEP, TIERS, LIES, FLAGS, EVIDENCE, DISCLOSURES, DATES } from '../../data/dialogue/state.js';
import { createState, rel, addSteps, snapshot, restore } from '../sim/social/state.js';
import { test, apply, missionEnded, leisure, passDays, lieTold, lieFound, confess, disclose, sharedScene, ladderLevel, tier, bond, address, links, caseComplete } from '../sim/social/relations.js';
import { enqueue, advanceDays, hops, chanceToday } from '../sim/social/gossip.js';
import { createRunner, canPlay, inHours, romanceChoice, eligibleAmbient, threadReady, dateIndex } from '../sim/dialogue.js';
import { storyApi, begin, pending, complete, playAll, playMission, playScene, readyThreads, quiet } from '../sim/missions/engine.js';
import { MISSIONS, SCHEDULE, CAST_AV } from '../sim/missions/defs.js';
import { chooser, stubber } from './story_bots.js';

const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const sc = (cast, pov, id = 'test') => ({ id, cast, pov });
const R = (S, a, b) => rel(S, a, b);

// a state with random flags, evidence, lies, disclosures, purses and relationships (the runner test plays every scene
// from many such states so that every branch arm and conditional option gets its turn)
function randomState(seed) {
  const S = createState(), rng = makeRng(seed * 7919 + 13);
  for (const f of Object.keys(FLAGS)) if (rng.next() < 0.3) S.flags[f] = 1;
  for (const e of Object.keys(EVIDENCE)) if (rng.next() < 0.4) S.evidence[e] = 1;
  for (const l of Object.keys(LIES)) { if (rng.next() < 0.35) S.lies.told[l] = 1; if (S.lies.told[l] && rng.next() < 0.4) S.lies.found[l] = 1; }
  for (const d of Object.keys(DISCLOSURES)) if (rng.next() < 0.3) S.disc[d] = ['lena', 'nico'];
  const ids = Object.keys(CAST).filter((c) => CAST[c].full);
  for (const a of ids) for (const b of ['lena', 'nico']) if (a !== b) { const r = R(S, a, b); r.t = rng.next(); r.w = rng.next(); r.c = rng.next() * 0.6; }
  for (const b of ids) for (const a of ['lena', 'nico']) if (a !== b) { const r = R(S, a, b); r.t = rng.next(); r.w = rng.next(); r.c = rng.next() * 0.6; }
  S.purse.lena = rng.int(0, 120); S.purse.nico = rng.int(0, 120);
  return S;
}

function runBot(name) {
  const S = createState(), trace = [], before = {};
  const hooks = { choose: chooser(name, trace), stub: stubber(name) };
  const read = {};
  for (const M of MISSIONS) {
    if (M.id === 'm09') for (const k of ['lena>nico', 'nico>lena']) before[k] = { ...R(S, ...k.split('>')) };
    playMission(S, M.id, hooks);
    for (const id of readyThreads(S, read)) { read[id] = 1; playScene(S, id, (e, r) => hooks.choose(e, r, S)); }
  }
  return { S, trace, before, epilogue: S.log.some((e) => e.kind === 'end' && e.scene === 'm12_epilogue') };
}

export const TESTS_STORY = [
  {
    name: 'story_registry_matches_data', tag: 'F', covers: ['rel_step', 'rel_trust_start', 'rel_warmth_start', 'tier_acquaintance', 'tier_friend', 'tier_close'],
    run() {
      // the registry carries the data's design numbers (data/dialogue/state.js), so a change shows up in both places
      const S = createState(), dflt = R(S, 'priest', 'lena');
      const ok = near(pv('rel_step'), STEP.trust) && near(STEP.trust, STEP.warmth) && near(STEP.warmth, STEP.commitment)
        && near(pv('tier_acquaintance'), TIERS.acquaintance) && near(pv('tier_friend'), TIERS.friend) && near(pv('tier_close'), TIERS.close)
        && near(dflt.t, pv('rel_trust_start')) && near(dflt.w, pv('rel_warmth_start')) && dflt.c === 0
        && near(R(S, 'teresa', 'lena').t, START['teresa>lena'].trust) && near(R(S, 'lena', 'nico').w, 0.2) && near(R(S, 'marisa', 'nico').w, 0.55);
      return { pass: ok, info: { step: pv('rel_step'), trustStart: dflt.t, warmthStart: dflt.w } };
    },
  },
  {
    name: 'story_r1_shared_goal', tag: 'F', covers: ['r1_steps'],
    run() {
      // warmth +1 step each way between the leads when missions 2-8 end, and only then
      const got = [];
      for (let n = 1; n <= 12; n++) { const S = createState(); missionEnded(S, n); got.push(+(R(S, 'lena', 'nico').w - 0.2).toFixed(3), +(R(S, 'nico', 'lena').w - 0.2).toFixed(3)); }
      const want = []; for (let n = 1; n <= 12; n++) { const d = n >= 2 && n <= 8 ? pv('r1_steps') * STEP.warmth : 0; want.push(d, d); }
      return { pass: got.every((g, i) => near(g, want[i], 1e-9)), info: { got } };
    },
  },
  {
    name: 'story_r2_investment', tag: 'F', covers: ['r2_steps'],
    run() {
      // commitment +1 step each way when missions 6-12 end, except for a lead who has chosen another
      const c = (n, flag) => { const S = createState(); if (flag) S.flags[flag] = 1; missionEnded(S, n); return [R(S, 'lena', 'nico').c, R(S, 'nico', 'lena').c]; };
      const s = pv('r2_steps') * STEP.commitment;
      const ok = c(5).every((x) => x === 0) && c(6).every((x) => near(x, s)) && c(12).every((x) => near(x, s))
        && near(c(7, 'chose_davide')[0], 0) && near(c(7, 'chose_davide')[1], s) && near(c(7, 'chose_marisa')[1], 0) && near(c(7, 'chose_marisa')[0], s);
      return { pass: ok, info: { m5: c(5), m6: c(6), davide: c(7, 'chose_davide'), marisa: c(7, 'chose_marisa') } };
    },
  },
  {
    name: 'story_r3_leisure_hours', tag: 'S', covers: ['r3_factor', 'r3_work', 'hall_casual_h', 'hall_friend_h', 'hall_close_h'],
    run() {
      // Hall: 40-60 h to casual friend, 80-100 to friend, 200+ to close; leisure far more than work; one step a day
      const S = createState(), f = pv('r3_factor'), w0 = R(S, 'lena', 'nico').w;
      const hCasual = pv('hall_casual_h') / f;
      leisure(S, 'lena', 'nico', hCasual * 0.98);
      const below = R(S, 'lena', 'nico').w;                  // under 50 h: nothing
      leisure(S, 'lena', 'nico', hCasual * 0.04);
      const one = R(S, 'lena', 'nico').w;                    // past 50 h: one step
      leisure(S, 'lena', 'nico', 20);                         // a lot more the same day: still one step
      const sameDay = R(S, 'lena', 'nico').w;
      const steps = []; for (let d = 0; d < 12; d++) { S.day++; leisure(S, 'lena', 'nico', 0.01); steps.push(R(S, 'lena', 'nico').w); }   // one a day toward close (0.7)
      // work: the same hours count r3_work as much
      const W = createState(); leisure(W, 'lena', 'nico', hCasual * 1.02, true);
      const ok = near(below, w0) && near(one, w0 + STEP.warmth) && near(sameDay, one) && near(steps[steps.length - 1], pv('tier_close'))
        && near(W.leisure['lena>nico'].h, hCasual * 1.02 * f * pv('r3_work'), 1e-6) && near(R(W, 'lena', 'nico').w, w0)
        && pv('hall_casual_h') >= 40 && pv('hall_casual_h') <= 60 && pv('hall_friend_h') >= 80 && pv('hall_friend_h') <= 100 && pv('hall_close_h') >= 200;
      return { pass: ok, info: { w0, below, one, sameDay, steps } };
    },
  },
  {
    name: 'story_r4_lies_ceilings', tag: 'S', covers: ['r4_found_steps', 'r4_confess_steps', 'r4_confess_bonus'],
    run() {
      // a found lie drops trust 3 steps and caps it at the lie's ceiling for good; apologies stop at the cap; a
      // confessed lie drops 2 steps and caps 0.1 higher (Schweitzer et al.: deception "never fully recovers")
      const bad = [], rows = {};
      for (const [id, L] of Object.entries(LIES)) {
        const S = createState(), t0 = R(S, L.to, L.liar).t;
        lieTold(S, id); lieFound(S, id);
        const t1 = R(S, L.to, L.liar).t; addSteps(S, L.to, L.liar, 'trust', 3); addSteps(S, L.to, L.liar, 'trust', 3); addSteps(S, L.to, L.liar, 'trust', 3);
        const t2 = R(S, L.to, L.liar).t;
        const C = createState(); lieTold(C, id); confess(C, id); const c1 = R(C, L.to, L.liar).t; for (let k = 0; k < 8; k++) addSteps(C, L.to, L.liar, 'trust', 3);
        const c2 = R(C, L.to, L.liar).t; lieFound(C, id); const c3 = R(C, L.to, L.liar).t;
        rows[id] = [t0, t1, t2, c1, c2];
        if (!near(t1, Math.min(L.ceiling, Math.max(0, t0 - pv('r4_found_steps') * STEP.trust)))) bad.push(id + ' found drop');
        if (!near(t2, L.ceiling)) bad.push(id + ' cap');
        if (!near(c1, Math.min(L.ceiling + pv('r4_confess_bonus'), Math.max(0, t0 - pv('r4_confess_steps') * STEP.trust)))) bad.push(id + ' confess drop');
        if (!near(c2, Math.min(1, L.ceiling + pv('r4_confess_bonus')))) bad.push(id + ' confess cap');
        if (!near(c3, c2)) bad.push(id + ' found after confessing');
      }
      // the m01 case in the data: "Trust me" found in m02 (Lena 0.5 -> 0.35, cap 0.8)
      const S = createState(); lieTold(S, 'nico_tag_hidden'); lieFound(S, 'nico_tag_hidden');
      if (!near(R(S, 'lena', 'nico').t, 0.35) || R(S, 'lena', 'nico').cap !== 0.8) bad.push('nico_tag_hidden');
      return { pass: bad.length === 0, info: { bad, nico_tag_hidden: rows.nico_tag_hidden, lena_davide_fishing: rows.lena_davide_fishing } };
    },
  },
  {
    name: 'story_r5_no_healing_by_time', tag: 'S', covers: ['r5_heal'],
    run() {
      // time since the offence correlates about .02 with forgiveness: a year passing changes nothing
      const S = createState(); lieTold(S, 'lena_hid_offer'); lieFound(S, 'lena_hid_offer'); addSteps(S, 'nico', 'lena', 'warmth', -2);
      const before = JSON.stringify(S.rel); passDays(S, 365);
      return { pass: JSON.stringify(S.rel) === before && S.day === 365 && pv('r5_heal') === 0, info: { nicoLena: S.rel['nico>lena'] } };
    },
  },
  {
    name: 'story_r6_disclosure_ladder', tag: 'S', covers: ['r6_steps', 'r6_window'],
    run() {
      // level 1 at L 0 is safe (+1); a level-3 confession at L 0 is too much, too early (-1); answering a level-2
      // disclosure with one of level 2 in the same scene raises L to 2, after which level 3 is safe
      const S = createState(), scene = sc(['lena', 'nico'], 'nico');
      sharedScene(S, scene);
      const w0 = R(S, 'lena', 'nico').w;
      disclose(S, 'nico:boats', scene); const a = R(S, 'lena', 'nico').w;
      disclose(S, 'nico:counted', scene); const b = R(S, 'lena', 'nico').w;   // L 0: level 3 is over-intimate
      const T = createState(); sharedScene(T, scene);
      disclose(T, 'nico:debt', scene); const l0 = ladderLevel(T, 'lena', 'nico'), wl = R(T, 'lena', 'nico').w;   // level 2 at L 0: too early
      disclose(T, 'lena:house', scene); const l1 = ladderLevel(T, 'lena', 'nico');                                // answered: L = 2
      const wn = R(T, 'nico', 'lena').w;                                                                          // Lena's level 2 at L 2: Nico +1
      disclose(T, 'nico:counted', scene); const c = R(T, 'lena', 'nico').w;                                      // level 3 at L 2: safe
      // an answer two shared scenes later does not count
      const U = createState(); sharedScene(U, scene); disclose(U, 'nico:boats', scene); sharedScene(U, scene); sharedScene(U, scene); disclose(U, 'lena:sea', scene);
      const ok = near(a, w0 + STEP.warmth) && near(b, a - STEP.warmth) && l0 === 0 && near(wl, w0 - STEP.warmth) && l1 === 2 && near(wn, 0.2 + STEP.warmth)
        && near(c, wl + STEP.warmth) && ladderLevel(U, 'lena', 'nico') === 0;
      return { pass: ok, info: { w0, safe: a, tooEarly: b, answeredL: l1, afterL2: c, late: ladderLevel(U, 'lena', 'nico') } };
    },
  },
  {
    name: 'story_r7_witness_rule', tag: 'S', covers: ['tale_share', 'tale_chats', 'tale_island_hops'],
    run() {
      // m06: Nico hands Valli the box; Tonino is not there, so his trust in Nico moves only when Valli's word reaches him
      const S = createState(), t0 = R(S, 'tonino', 'nico').t, scene = { ...SCENES.m06_delivery, id: 'm06_delivery' };
      apply(S, { trust: { 'tonino>nico': +1 } }, scene);
      const queued = S.queue.length === 1 && S.queue[0].need === 1 && near(R(S, 'tonino', 'nico').t, t0);
      let days = 0; while (S.queue.length && days < 60) { passDays(S, 1); days++; }
      // a deed only the leads saw starts in the street (gossip_island_hops retellings); a present holder gets it at once
      const T = createState(); apply(T, { trust: { 'russo>lena': -2 } }, { ...SCENES.m03_inside, id: 'm03_inside' });
      const U = createState(); apply(U, { trust: { bebe: +1 } }, { ...SCENES.m01_dismantle, id: 'm01_dismantle' });
      const p = chanceToday();
      const ok = queued && near(R(S, 'tonino', 'nico').t, t0 + STEP.trust) && days >= 1 && T.queue[0].need === pv('tale_island_hops') && U.queue.length === 0
        && near(R(U, 'bebe', 'nico').t, 0.55) && near(p, 1 - Math.pow(1 - 0.14, pv('tale_chats')), 1e-9) && hops(['valli'], 'tonino') === 1;
      return { pass: ok, info: { daysToHear: days, dailyChance: +p.toFixed(3), islandHops: T.queue[0].need, russo: hops(['crew'], 'russo') } };
    },
  },
  {
    name: 'story_gossip_loses_detail', tag: 'S', covers: ['tale_detail_hops'],
    run() {
      // the story keeps who and good or bad: past five retellings a -3 arrives as -1; within five it arrives whole
      const S = createState();
      S.queue.push({ holder: 'teresa', target: 'nico', key: 'warmth', steps: -3, need: pv('tale_detail_hops') + 2, at: 0, day: 0 });
      S.queue.push({ holder: 'assunta', target: 'lena', key: 'warmth', steps: 3, need: 3, at: 0, day: 0 });
      let days = 0, got = []; while (S.queue.length && days < 400) { got = got.concat(advanceDays(S, 1, 5)); days++; S.day++; }
      const far = got.find((x) => x.holder === 'teresa'), close = got.find((x) => x.holder === 'assunta');
      const ok = far && close && far.applied === -1 && close.applied === 3 && near(R(S, 'teresa', 'nico').w, 0.1 - STEP.warmth) && near(R(S, 'assunta', 'lena').w, 0.1 + 3 * STEP.warmth);
      return { pass: !!ok, info: { far: far && far.applied, close: close && close.applied, days } };
    },
  },
  {
    name: 'story_r8_bond_tiers', tag: 'S', covers: ['dist_stranger', 'dist_acquaintance', 'dist_close'],
    run() {
      // warmth selects the tier; the tier sets the conversation distance (Sorokowska et al., Italy: 0.94, 0.68, 0.42 m)
      const S = createState(), dist = {}, at = (w) => { R(S, 'marta', 'lena').w = w; const t = tier(S, 'marta', 'lena'); dist[t] = bond(t).distance; return t; };
      const tiers = [at(0.1), at(0.3), at(0.55), at(0.75)];
      S.flags.lena_nico_kissed = 1; const partner = tier(S, 'lena', 'nico'); S.flags.lena_nico_broke = 1; const broke = tier(S, 'lena', 'nico');
      const ok = tiers.join() === 'stranger,acquaintance,friend,close' && dist.stranger === 0.94 && dist.acquaintance === 0.68 && dist.friend === 0.68 && dist.close === 0.42
        && partner === 'partner' && bond(partner).distance === 0.42 && broke === 'stranger' && bond('stranger').greet === 'nod' && bond('close').greet === 'cheek_kiss'
        && address(createState(), 'nico', 'lena') === 'Scotto' && address(createState(), 'tonino', 'lena') === 'bella mia';
      return { pass: ok, info: { tiers, dist, addr: [address(createState(), 'lena', 'nico'), address(createState(), 'davide', 'lena'), address(createState(), 'marshal', 'nico')] } };
    },
  },
  {
    name: 'story_conditions_every_key', tag: 'F', covers: [],
    run() {
      // section 7.4: flag, evidence, disclosed, lie, lieFound, trust, warmth, commitment (bare id and holder>target),
      // money, or; '!' and arrays; every key must hold (AND)
      const S = createState(), scene = sc(['lena', 'nico', 'teresa'], 'lena');
      S.flags.pact = 1; S.evidence.logbook = 1; disclose(S, 'lena:house', scene); lieTold(S, 'nico_tag_hidden'); S.purse.lena = 40;
      const cases = [
        [{ flag: 'pact' }, true], [{ flag: '!pact' }, false], [{ flag: ['pact', '!feud_ended'] }, true], [{ flag: ['pact', 'feud_ended'] }, false],
        [{ evidence: 'logbook' }, true], [{ evidence: '!logbook' }, false], [{ evidence: ['logbook', '!spreadsheet'] }, true],
        [{ disclosed: 'lena:house' }, true], [{ disclosed: 'lena:house>nico' }, true], [{ disclosed: 'lena:house>davide' }, false], [{ disclosed: '!lena:father' }, true],
        [{ lie: 'nico_tag_hidden' }, true], [{ lie: '!nico_tag_hidden' }, false], [{ lieFound: 'nico_tag_hidden' }, false], [{ lieFound: '!nico_tag_hidden' }, true],
        [{ trust: { teresa: '>=0.8' } }, true], [{ trust: { teresa: '>0.8' } }, false], [{ warmth: { nico: '<0.25' } }, true], [{ warmth: { 'lena>nico': '<=0.2' } }, true],
        [{ commitment: { nico: '>0' } }, false], [{ commitment: { 'lena>nico': '<0.1' } }, true], [{ money: '>=35' }, true], [{ money: '>=60' }, false],
        [{ or: [{ flag: 'feud_ended' }, { evidence: 'logbook' }] }, true], [{ or: [{ flag: 'feud_ended' }, { money: '>99' }] }, false],
        [{ flag: 'pact', money: '<10' }, false], [{ flag: 'pact', trust: { teresa: '>=0.8' }, or: [{ lie: 'nico_tag_hidden' }, { flag: 'x' }] }, true],
      ];
      const bad = cases.filter(([c, want]) => test(S, c, scene) !== want).map(([c]) => JSON.stringify(c));
      return { pass: bad.length === 0, info: { cases: cases.length, bad } };
    },
  },
  {
    name: 'story_effects_every_key', tag: 'F', covers: [],
    run() {
      // section 7.5: trust, warmth, commitment (steps, caps), flag, unflag, evidence, loseEvidence (and the link flags),
      // disclose, lie, lieFound, confess, money
      const S = createState(), scene = sc(['lena', 'nico'], 'lena'), bad = [];
      apply(S, { trust: { nico: +2 }, warmth: { 'lena>nico': -1 }, commitment: { nico: +1 } }, scene);
      if (!near(R(S, 'nico', 'lena').t, 0.6) || !near(R(S, 'lena', 'nico').w, 0.15) || !near(R(S, 'nico', 'lena').c, 0.05)) bad.push('steps');
      apply(S, { flag: ['pact', 'feud_ended'] }, scene); apply(S, { unflag: 'pact' }, scene); if (S.flags.pact || !S.flags.feud_ended) bad.push('flags');
      apply(S, { evidence: ['file_signout', 'cold_ledger'] }, scene); if (!S.flags.link_sign || !S.flags.link_pay || !S.flags.link_sea || !caseComplete(S)) bad.push('links');
      apply(S, { loseEvidence: 'cold_ledger' }, scene); if (S.flags.link_pay || caseComplete(S)) bad.push('loseEvidence');
      apply(S, { disclose: 'lena:sea' }, scene); if (!test(S, { disclosed: 'lena:sea>nico' }, scene)) bad.push('disclose');
      apply(S, { lie: 'lena_davide_fishing' }, sc(['lena', 'davide'], 'lena')); if (!S.lies.told.lena_davide_fishing) bad.push('lie');
      apply(S, { confess: 'lena_davide_fishing' }, sc(['lena', 'davide'], 'lena')); if (!near(R(S, 'davide', 'lena').t, 0.4) || !near(R(S, 'davide', 'lena').cap, 0.9)) bad.push('confess');
      apply(S, { lie: 'lena_hid_offer' }, scene); apply(S, { lieFound: 'lena_hid_offer' }, scene); if (!near(R(S, 'nico', 'lena').t, 0.45) || R(S, 'nico', 'lena').cap !== 0.6) bad.push('lieFound');
      apply(S, { trust: { nico: +3 } }, scene); apply(S, { trust: { nico: +3 } }, scene); if (!near(R(S, 'nico', 'lena').t, 0.6)) bad.push('cap holds');
      const m0 = S.purse.lena; apply(S, { money: -12 }, scene); if (S.purse.lena !== m0 - 12) bad.push('money');
      for (let k = 0; k < 30; k++) apply(S, { warmth: { nico: +3 } }, scene); if (R(S, 'nico', 'lena').w !== 1) bad.push('clamp');
      return { pass: bad.length === 0, info: { bad } };
    },
  },
  {
    name: 'story_runner_plays_every_scene', tag: 'F', covers: ['dlg_shuffle'],
    run() {
      // all 134 scenes to an end under random choices from 200 random states: no error, never a hidden choice, never
      // a choice node with nothing to offer; display positions are logged with the authored index
      const ids = Object.keys(SCENES), bad = []; let runs = 0, choices = 0, logged = 0, moved = 0;
      for (let seed = 0; seed < 200 && bad.length < 5; seed++) {
        const S = randomState(seed), api = storyApi(S), rng = makeRng(seed + 1);
        for (const id of ids) {
          try {
            const r = createRunner(id, api, { seed });
            for (let g = 0; ; g++) {
              if (g > 400) { bad.push(id + ': no end'); break; }
              const e = r.current();
              if (e.kind === 'end') break;
              if (e.kind !== 'choice') { r.advance(); continue; }
              const node = SCENES[id].nodes[e.node];
              if (!e.options.length) { bad.push(`${id}.${e.node}: nothing to choose (seed ${seed})`); break; }
              for (const o of e.options) { const c = node.choices[o.index]; if (c.if && !test(S, c.if, { ...SCENES[id], id })) bad.push(`${id}.${e.node}: hidden choice offered`); if (o.index !== o.pos) moved++; }
              choices++; const n0 = S.log.length; r.choose(Math.floor(rng.next() * e.options.length)); if (S.log.length > n0 && S.log[S.log.length - 1].pos !== undefined) logged++;
            }
            runs++;
          } catch (err) { bad.push(`${id} (seed ${seed}): ${err.message}`); }
        }
        S.log.length = 0;
      }
      return { pass: bad.length === 0 && runs === ids.length * 200 && logged === choices && moved > 0 && ids.length === 134, info: { scenes: ids.length, runs, choices, shuffled: moved, bad: bad.slice(0, 5) } };
    },
  },
  {
    name: 'story_timed_choices_fall_back', tag: 'F', covers: [],
    run() {
      // the two timed choices (the lane, the fire) take their unconditional fallback on time out; romance choices are
      // never timed: no romance scene has a timeout, and the runner drops one put on a romance choice
      const S = createState(), api = storyApi(S), info = {}, bad = [];
      for (const [id, nodeId, wantNext] of [['m05_bebe', 'e', 'f3'], ['m11_coldstore', 'k', 'l1a']]) {
        const r = createRunner(id, api, { resume: { id, node: nodeId, entered: false, seed: 3 } }), e = r.current();
        if (e.kind !== 'choice' || !e.timeout) { bad.push(id + ' not timed'); continue; }
        r.choose(e.timeout.fallback, 'timeout');
        info[id] = { s: e.timeout.s, fallbackIndex: e.options[e.timeout.fallback].index, next: r.node };
        if (r.node !== wantNext || S.log[S.log.length - 1].kind !== 'timeout') bad.push(id + ' fallback');
      }
      let timedRomance = 0;
      for (const [id, s] of Object.entries(SCENES)) for (const n of Object.values(s.nodes)) if (n.timeout && romanceChoice(s, n)) timedRomance++;
      // a romance choice with a timer put on it: the runner shows it untimed
      const jetty = SCENES.m09_jetty.nodes.k; jetty.timeout = { s: 5, fallback: 2 };
      const T = createState(); Object.assign(R(T, 'lena', 'nico'), { w: 0.8, t: 0.8 }); Object.assign(R(T, 'nico', 'lena'), { w: 0.8, t: 0.8 });
      const ev = createRunner('m09_jetty', storyApi(T), { resume: { id: 'm09_jetty', node: 'k', entered: false, seed: 1 } }).current();
      delete jetty.timeout;
      return { pass: bad.length === 0 && timedRomance === 0 && ev.kind === 'choice' && ev.timeout === null, info: { ...info, timedRomance, romanceTimer: ev.timeout, bad } };
    },
  },
  {
    name: 'story_bot_policies_reach_the_endings', tag: 'S', covers: [],
    run() {
      // the five play styles of 5.6 through all twelve mission stubs: warm and honest -> together, Expose, "ti amo";
      // the other love interests -> Lena with Davide, Nico with Marisa, the leads friends, Take over; cold with lies ->
      // the jar breaks at the Sagra, estranged, Take over; crossing Tonino in m06 -> Lena tempted, pretends, tells at
      // once, together, Expose; and "not yet" at the Sagra -> together in September. Every one completes the chain.
      const out = {}, bad = [];
      for (const name of ['warm', 'others', 'cold', 'cross', 'slow']) {
        const { S, before, epilogue } = runBot(name), f = S.flags;
        out[name] = { items: Object.keys(S.evidence).length, complete: caseComplete(S), ending: f.ending_expose ? 'expose' : f.ending_takeover ? 'takeover' : '-',
          sagra: before['lena>nico'] && { lenaNico: [before['lena>nico'].w, before['lena>nico'].t], nicoLena: [before['nico>lena'].w, before['nico>lena'].t] } };
        if (!caseComplete(S) || !MISSIONS.every((m) => f[m.id + '_done'])) bad.push(name + ': chain or missions');
        const want = {
          warm: () => f.lena_nico_together && f.ending_expose && epilogue,
          others: () => f.lena_davide_together && f.nico_marisa_together && f.lena_nico_friends && f.ending_takeover && !f.lena_nico_together,
          cold: () => f.lena_nico_broke && !f.lena_nico_friends && !f.lena_nico_together && f.ending_takeover,
          cross: () => f.nico_asked_meltemi && f.tempted_lena && S.lies.told.lena_fake_accept && f.offer_told && f.lena_nico_together && f.ending_expose,
          slow: () => f.lena_nico_notyet && f.lena_nico_together && f.ending_expose && epilogue,
        }[name];
        if (!want()) bad.push(name + ': outcome');
      }
      return { pass: bad.length === 0, info: { bad, ...out } };
    },
  },
  {
    name: 'story_save_roundtrip', tag: 'F', covers: ['purse_lena', 'purse_nico'],
    run() {
      // a save in the middle of a mission (m05, three beats in) and in the middle of a scene (m04_steps at its choice)
      // carries on to exactly the story an unbroken run reaches
      const hooks = { choose: chooser('warm'), stub: stubber('warm') }, bad = [];
      const full = createState(); playAll(full, hooks);
      const S = createState(), read0 = {};
      for (const id of ['m01', 'm02', 'm03', 'm04']) { playMission(S, id, hooks); for (const t of readyThreads(S, read0)) { read0[t] = 1; playScene(S, t, (e, r) => hooks.choose(e, r, S)); } }
      begin(S, 'm05');
      for (let k = 0; k < 3; k++) { const p = pending(S)[0]; complete(S, p.ref, playScene(S, p.beat.scene, (e, r) => hooks.choose(e, r, S))); }
      const mid = restore(JSON.parse(JSON.stringify(snapshot(S))));
      if (JSON.stringify(mid) !== JSON.stringify(S)) bad.push('mission snapshot');
      // finish the game from the restored state exactly as the unbroken run did
      const finishFrom = (T) => { const read = { ...read0 }; for (const M of MISSIONS) { if (T.flags[M.id + '_done']) continue;
        if (!T.m || T.m.id !== M.id) begin(T, M.id);
        for (let g = 0; g < 400 && T.m && T.m.id === M.id; g++) { const p = pending(T)[0]; if (p.beat.scene) complete(T, p.ref, playScene(T, p.beat.scene, (e, r) => hooks.choose(e, r, T))); else complete(T, p.ref, hooks.stub(p.beat)); }
        for (const id of readyThreads(T, read)) { read[id] = 1; playScene(T, id, (e, r) => hooks.choose(e, r, T)); } } return T; };
      finishFrom(mid);
      const a = JSON.stringify({ f: full.flags, r: full.rel, e: full.evidence }), b = JSON.stringify({ f: mid.flags, r: mid.rel, e: mid.evidence });
      if (a !== b) bad.push('after a mid-mission load');
      // mid-scene: stop at m04_steps' choice, save the story and the runner, load both, finish
      const T = createState(); for (const id of ['m01', 'm02', 'm03']) playMission(T, id, hooks); begin(T, 'm04');
      const U = JSON.parse(JSON.stringify(snapshot(T))), V = restore(U);
      const play = (X, cut) => { const r = createRunner('m04_steps', storyApi(X), { seed: 9 }); let saved = null;
        for (let g = 0; g < 100; g++) { const e = r.current(); if (e.kind === 'end') return { out: e.outcome, saved };
          if (e.kind === 'choice') { if (cut && !saved) { saved = { run: r.save(), story: snapshot(X) }; return { saved }; } r.choose(hooks.choose(e, r, X), 'bot'); } else r.advance(); } };
      const whole = play(T, false), cutAt = play(V, true), W = restore(JSON.parse(JSON.stringify(cutAt.saved.story)));
      const r2 = createRunner('m04_steps', storyApi(W), { resume: cutAt.saved.run }); let out2 = null;
      for (let g = 0; g < 100 && !out2; g++) { const e = r2.current(); if (e.kind === 'end') out2 = e.outcome; else if (e.kind === 'choice') r2.choose(hooks.choose(e, r2, W), 'bot'); else r2.advance(); }
      if (whole.out !== out2 || JSON.stringify(T.rel) !== JSON.stringify(W.rel) || JSON.stringify(T.flags) !== JSON.stringify(W.flags)) bad.push('after a mid-scene load');
      if (createState().purse.lena !== pv('purse_lena') || createState().purse.nico !== pv('purse_nico')) bad.push('purses');
      return { pass: bad.length === 0, info: { bad, savedBytes: JSON.stringify(snapshot(S)).length, midScene: cutAt.saved.run } };
    },
  },
  {
    name: 'story_missions_checkpoint_and_soft_fail', tag: 'F', covers: [],
    run() {
      // a retry restores the story as it was when the beat began; a soft fail costs and carries on; scenes whose
      // `if` fails pass silently; quiet() holds during the procession beats; m01-m12 each set mNN_done
      const S = createState(), bad = [];
      begin(S, 'm01');
      let p = pending(S)[0]; complete(S, p.ref, playScene(S, 'm01_teresa', () => 0));
      p = pending(S)[0]; complete(S, p.ref, 'ok');                         // the walk up
      p = pending(S)[0]; if (p.beat.stub !== 'archive_unseen') bad.push('order');
      const before = JSON.stringify(S.flags); S.flags.scratch = 1;
      if (complete(S, p.ref, 'seen') !== 'retry' || JSON.stringify(S.flags) !== before || S.m.tries[p.ref] !== 1) bad.push('retry');
      complete(S, p.ref, 'ok');
      // quiet: the carriers and the carry
      let quietSeen = false; for (let g = 0; g < 30 && S.m; g++) { p = pending(S)[0]; if (p.beat.quiet && S.m) quietSeen = true; complete(S, p.ref, p.beat.scene ? playScene(S, p.beat.scene, () => 0) : 'ok'); }
      if (!quietSeen || !S.flags.m01_done || !S.flags.marta_saw_lena) bad.push('m01 flags');
      // m03_patrol needs the boat: by scooter it passes silently
      const T = createState(); playMission(T, 'm01', { choose: () => 0 }); playMission(T, 'm02', { choose: () => 0 });
      playMission(T, 'm03', { choose: (e, r) => (r.id === 'm03_quay' ? e.options.findIndex((o) => o.index === 1) : 0) });
      if (!T.flags.m03_escaped_scooter || T.flags.m03_escaped_boat || T.log.some((e) => e.scene === 'm03_patrol')) bad.push('silent skip');
      // soft fail: the breakwater fight lost takes the contract photo
      const U = createState(); for (const M of MISSIONS.slice(0, 8)) playMission(U, M.id, { choose: chooser('cold'), stub: stubber('cold') });
      playMission(U, 'm09', { choose: chooser('cold'), stub: (b) => (b.stub === 'breakwater_fight' ? 'lost' : Object.keys(b.out)[0]) });
      if (U.evidence.sale_contract || !U.flags.m09_fight_breakwater) bad.push('soft fail');
      return { pass: bad.length === 0, info: { bad, missions: MISSIONS.length, m01Date: S.date } };
    },
  },
  {
    name: 'story_ambient_phone_and_schedule', tag: 'F', covers: ['talk_reach', 'conv_max', 'amb_radius', 'amb_gap', 'amb_repeat', 'face_reach', 'phone_reply_s', 'story_arrive', 'r3_together', 'cast_max', 'cast_radius'],
    run() {
      // ambient chatter by hour (wrapping midnight), place and story; phone threads by `if` and date; every cast member
      // has a schedule at known places; the staging limits stay inside Kendon's approach (3 m) and Dunbar's four
      const S = createState(), t = (c, s) => test(S, c, s), bad = [];
      if (!inHours(23, [22, 2]) || !inHours(1, [22, 2]) || inHours(12, [22, 2]) || !inHours(5.5, [5.5, 6])) bad.push('hours');
      const night = eligibleAmbient(t, 'sagra', 23.5, 'Marina Grande', ['breakwater', 'piazza_marina']);
      if (!night.includes('ambient_no_lights') || !night.includes('ambient_sagra_ferry')) bad.push('ambient night ' + night);
      S.flags.m01_done = 1; if (!eligibleAmbient(t, 'easter_tuesday', 10, 'Marina Grande', []).includes('ambient_gossip_thieves')) bad.push('ambient story');
      S.flags.m04_done = 1; if (eligibleAmbient(t, 'june', 10, 'Marina Grande', []).includes('ambient_gossip_thieves')) bad.push('ambient story ends');
      S.flags.numbers_swapped = 1;
      if (threadReady(SCENES.phone_nico_first, t, dateIndex('easter_tuesday'), 23) || !threadReady(SCENES.phone_nico_first, t, dateIndex('san_michele_may'), 23)
        || threadReady(SCENES.phone_nico_first, t, dateIndex('san_michele_may'), 10) || !threadReady(SCENES.phone_nico_first, t, dateIndex('june'), 3)) bad.push('phone date');
      if (threadReady(SCENES.phone_davide, t, dateIndex('june'), 12)) bad.push('phone if');
      for (const [id, rows] of Object.entries(SCHEDULE)) { if (!CAST[id]) bad.push('schedule ' + id); for (const r of rows) if (!r.at) bad.push(`schedule ${id} place`); }
      for (const id of Object.keys(CAST)) if (CAST[id].full && id !== 'lena' && id !== 'nico' && !SCHEDULE[id]) bad.push('no schedule ' + id);
      const ok = pv('talk_reach') <= 3 && pv('conv_max') <= 4 && pv('cast_max') === 4 && pv('cast_radius') > pv('amb_radius') && pv('amb_gap') >= 10;
      // the staging radii: talk (Kendon's 3 m final approach) inside both the turn to face and the arrival at a place, and
      // a place inside the radius the cast is drawn in; the leads count
      // as together inside Hall's social distance (3.7 m) and farther apart than a stranger's conversation (0.94 m); the
      // same overheard exchange waits longer than the gap between two; a phone answer comes faster than typing it would
      // (a 40-character reply, 8 words, at 36.2 words a minute: 13 s)
      if (!(pv('talk_reach') < pv('face_reach') && pv('talk_reach') < pv('story_arrive') && pv('story_arrive') < pv('cast_radius'))) bad.push('radii order');
      if (!(pv('r3_together') <= 3.7 + 1e-9 && pv('r3_together') > pv('dist_stranger'))) bad.push('together');
      if (!(pv('amb_repeat') > pv('amb_gap') && pv('phone_reply_s') > 0 && pv('phone_reply_s') < 8 / 36.2 * 60)) bad.push('timings');
      return { pass: bad.length === 0 && ok && DATES.length === 11, info: { bad, night } };
    },
  },
  {
    name: 'story_pair_keys', tag: 'F', covers: [],
    run() {
      // bible 7.5: a bare id is that character's view of the scene's pov lead (in a Nico scene `lena` is lena>nico, in a
      // Lena scene `nico` is nico>lena); 'holder>target' names both; the same keys read back through `if`
      const S = createState(), bad = [], nico = sc(['lena', 'nico', 'marisa'], 'nico'), lena = sc(['lena', 'nico'], 'lena');
      apply(S, { warmth: { lena: +2, marisa: +1, 'nico>marisa': -1 } }, nico);
      if (!near(R(S, 'lena', 'nico').w, 0.3) || !near(R(S, 'marisa', 'nico').w, 0.6) || !near(R(S, 'nico', 'marisa').w, 0.45)) bad.push('nico scene');
      apply(S, { trust: { nico: +1 } }, lena);
      if (!near(R(S, 'nico', 'lena').t, 0.55) || !near(R(S, 'lena', 'nico').t, 0.5)) bad.push('lena scene');
      if (!test(S, { warmth: { lena: '>=0.3' } }, nico) || test(S, { warmth: { nico: '>=0.3' } }, lena) || !test(S, { trust: { nico: '>0.5', 'lena>nico': '<=0.5' } }, lena)) bad.push('if');
      return { pass: bad.length === 0, info: { bad, lenaNico: R(S, 'lena', 'nico'), nicoLena: R(S, 'nico', 'lena') } };
    },
  },
  {
    name: 'story_expose_rule_matches_data', tag: 'F', covers: [],
    run() {
      // bible 3.3: the Expose case is complete with sign and pay, plus lets or sea. The engine's rule and the data's own
      // branches (m12_expose tests the link flags twice) agree on all 32 combinations of the five links
      const conds = [SCENES.m12_expose.nodes.a.branch[0].if, SCENES.m12_expose.nodes.i.branch[0].if], bad = [];
      const L = ['sign', 'pay', 'lets', 'sea', 'past'];
      for (let m = 0; m < 32; m++) {
        const S = createState(); L.forEach((l, i) => { if (m & (1 << i)) S.flags['link_' + l] = 1; });
        const want = !!(m & 1) && !!(m & 2) && (!!(m & 4) || !!(m & 8));
        if (caseComplete(S) !== want || conds.some((c) => test(S, c, sc(['lena', 'nico'], 'nico')) !== want)) bad.push(m);
      }
      // the links follow the items held: one item per link, then each item's loss
      const T = createState(); apply(T, { evidence: ['file_signout', 'feast_recording', 'let_photos'] }, sc(['lena'], 'lena'));
      const before = caseComplete(T); apply(T, { loseEvidence: 'feast_recording' }, sc(['lena'], 'lena'));
      return { pass: bad.length === 0 && before && !caseComplete(T) && !T.flags.link_pay && T.flags.link_sign === 1, info: { bad } };
    },
  },
  {
    name: 'story_engine_flags_reachable', tag: 'F', covers: [],
    run() {
      // bible 8: every flag the engine owns is set by some play: the five policies with their own set-piece outcomes, and
      // again with each set piece's second and third outcomes (spotted, lost, arrested, missed...)
      const engine = Object.keys(FLAGS).filter((f) => FLAGS[f] === 'engine'), seen = new Set();
      const alt = (k) => (b, tries) => { const o = Object.keys(b.out), n = o[Math.min(o.length - 1, k)]; return b.out[n] === 'retry' && tries > 0 ? o[0] : n; };
      for (const name of ['warm', 'others', 'cold']) for (const k of [-1, 1, 2]) {
        const S = createState(); playAll(S, { choose: chooser(name), stub: k < 0 ? stubber(name) : alt(k) });
        for (const f of engine) if (S.flags[f]) seen.add(f);
        if (!MISSIONS.every((M) => S.flags[M.id + '_done'])) seen.add('unfinished:' + name + k);
      }
      const never = engine.filter((f) => !seen.has(f)), stuck = [...seen].filter((f) => f.startsWith('unfinished'));
      return { pass: never.length === 0 && stuck.length === 0 && engine.length === 35, info: { engineFlags: engine.length, never, stuck } };
    },
  },
  {
    name: 'story_cast_faces', tag: 'F', covers: [],
    run() {
      // every character seen in a scene has an avatar, and no scene has two characters with one face (faces are shared
      // only between people who never meet; js/game/systems/cast.js also never draws two alike at once)
      const bad = [], VOICE = ['radio', 'announcer'];
      for (const [id, s] of Object.entries(SCENES)) {
        if (s.phone) continue;
        const faces = {};
        for (const w of s.cast) {
          if (w === 'lena' || w === 'nico' || VOICE.includes(w)) continue;
          if (!CAST_AV[w]) { bad.push(`${id}: ${w} has no avatar`); continue; }
          const f = CAST_AV[w][0]; if (faces[f]) bad.push(`${id}: ${faces[f]} and ${w} share ${f}`); faces[f] = w;
        }
      }
      const unused = Object.keys(CAST).filter((c) => c !== 'lena' && c !== 'nico' && !VOICE.includes(c) && !CAST_AV[c]);
      return { pass: bad.length === 0 && unused.length === 0, info: { bad: bad.slice(0, 5), unused, avatars: Object.keys(CAST_AV).length } };
    },
  },
  {
    name: 'story_quiet_windows', tag: 'F', covers: [],
    run() {
      // bible 1.3 and 10.7: quiet() holds exactly while a procession beat is current (the m01 carry, the m04 statue and
      // tail, the m12 procession) and at no other beat of the twelve missions
      const S = createState(), hooks = { choose: chooser('warm'), stub: stubber('warm') }, quietAt = [];
      for (const M of MISSIONS) {
        begin(S, M.id);
        for (let g = 0; g < 400 && S.m && S.m.id === M.id; g++) {
          const p = pending(S)[0], key = p.beat.scene || p.beat.stub || p.beat.go;
          if (quiet(S)) quietAt.push(key);
          complete(S, p.ref, p.beat.scene ? playScene(S, p.beat.scene, (e, r) => hooks.choose(e, r, S)) : p.beat.stub ? hooks.stub(p.beat) : 'ok');
        }
      }
      const want = ['m01_carriers', 'm01_procession', 'carry', 'm04_feast', 'm04_tail', 'tail_tonino', 'm12_procession', 'procession'];
      return { pass: quietAt.join() === want.join(), info: { quietAt } };
    },
  },
];
