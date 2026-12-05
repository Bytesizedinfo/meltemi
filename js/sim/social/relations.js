// The relationship rules R1-R8 (docs/story-bible.md 5.2) and the dialogue format's conditions (`if`, 7.4) and effects
// (`do`, 7.5). Pure module. A scene here is the data's scene object (cast, pov); who is in it is its cast.
//   test(S, cond, scene) -> bool           every key of 7.4: flag, evidence, disclosed, lie, lieFound, trust, warmth,
//                                          commitment, money, or
//   apply(S, effects, scene)               every key of 7.5; effects on a holder not in the scene are queued (R7)
//   disclose(S, id, scene)                 R6 for everyone present
//   lieTold / lieFound / confess(S, id)    R4
//   missionEnded(S, n)                     R1 (missions 2-8) and R2 (missions 6-12)
//   leisure(S, a, b, gameHours, work)      R3: hours together toward Hall's thresholds, one step a day at most
//   passDays(S, n)                         R5: time alone changes nothing (r5_heal is zero); the gossip moves on
//   tier(S, holder, target) -> 'stranger' | 'acquaintance' | 'friend' | 'close' | 'partner'     R8
//   bond(tier) -> { distance (m), greet (an act), touch }   R8: what the tier allows
//   address(S, speaker, addressee) -> how the speaker names the addressee at this tier (bible 2.5)
//   links(S) -> recomputes link_* from the evidence held; caseComplete(S): sign and pay, plus lets or sea
import { register, S as Src, C, pv } from '../params.js';
import { CAST, LEADS, EVIDENCE, DISCLOSURES, LIES, ROMANCE } from '../../../data/dialogue/state.js';
import { rel, addSteps, pairOf, bondKey, isPerson } from './state.js';
import { enqueue, advanceDays } from './gossip.js';
import { purseMoney, purseAdd } from '../economy/wallet.js';

register({
  sorokowska2017: { t: 'Sorokowska et al. (2017), Preferred interpersonal distances: a global comparison, J. Cross-Cultural Psychology 48(4): 8,943 people in 42 countries; the participant is figure A and marks on a 0-220 cm scale where figure B should stop for a comfortable conversation (so the distance is between the two people); Italy read off Figure 2 at about 94 / 68 / 42 cm (stranger / acquaintance / close person)', u: 'https://wrap.warwick.ac.uk/100226/7/WRAP-preferred-interpersonal-distances-global-comparison-Realo-2017.pdf' },
  schweitzer2006: { t: 'Schweitzer, Hershey & Bradlow (2006), Promises and lies: restoring violated trust, OBHDP 101: trust harmed by deception "never fully recovers", even after a promise, an apology and consistent trustworthy actions', u: 'https://doi.org/10.1016/j.obhdp.2006.05.005' },
  fehr2010: { t: 'Fehr, Gelfand & Nag (2010), The road to forgiveness, Psychological Bulletin 136: 175 studies; apology r = .42, empathy .51, anger -.41; time since the offence r = .02', u: 'https://ggsc.berkeley.edu/images/uploads/Fehr_et_al_2010_The_road_to_forgiveness-_A_meta-analytic_synthesis_of_its_situational_and_dispositional_correlates.pdf' },
  collins_miller1994: { t: 'Collins & Miller (1994), Self-disclosure and liking: a meta-analytic review, Psychological Bulletin 116: disclosers are liked more (d = .28); intimate disclosure by a stranger lowered liking in field studies', u: 'https://labs.psych.ucsb.edu/collins/nancy/UCSB_Close_Relationships_Lab/Publications_files/Collins%20and%20Miller,%201994.pdf' },
  sherif_goals: { t: 'Realistic conflict theory (Sherif): hostility between rival groups fell only under superordinate goals needing joint action; the classic studies are weaker than textbooks say', u: 'https://en.wikipedia.org/wiki/Realistic_conflict_theory' },
  le_agnew2003: { t: 'Le & Agnew (2003), Commitment and its theorized determinants: a meta-analysis of the investment model, Personal Relationships 10: commitment rises with investment and falls with good alternatives', u: 'https://scholarship.haverford.edu/psychology_facpubs/108' },
  cultural_atlas_it: { t: 'Cultural Atlas, Italian culture: greetings (handshake with eye contact; two cheek kisses for people known well; titles and Lei until invited to first names)', u: 'https://theculturalatlas.org/italian-culture/italian-culture-greetings' },
  hall1966: { t: 'Hall (1966), The Hidden Dimension: proxemic zones, intimate to 0.46 m, personal to 1.2 m, social to 3.7 m, public beyond', u: 'https://en.wikipedia.org/wiki/Proxemics' },
}, {
  dist_stranger: Src(0.94, 'm', 'sorokowska2017', 'comfortable conversation distance to a stranger, Italy'),
  dist_acquaintance: Src(0.68, 'm', 'sorokowska2017', 'to an acquaintance, Italy (also used for the friend tier)'),
  dist_close: Src(0.42, 'm', 'sorokowska2017', 'to a close person, Italy (also used for partners)'),
  tier_acquaintance: C(0.3, 'warmth', 'cultural_atlas_it', 'ESTIMATE: warmth from which a pair are acquaintances (TIERS in the data)', [0.2, 0.4]),
  tier_friend: C(0.5, 'warmth', 'cultural_atlas_it', 'ESTIMATE: warmth from which they are friends (TIERS)', [0.4, 0.6]),
  tier_close: C(0.7, 'warmth', 'cultural_atlas_it', 'ESTIMATE: warmth from which they are close (TIERS)', [0.6, 0.8]),
  r1_steps: C(1, 'steps', 'sherif_goals', 'ESTIMATE: warmth each way between the leads when a mission from 2 to 8 ends (shared goals; the size is not measured)', [0, 2]),
  r2_steps: C(1, 'steps', 'le_agnew2003', 'ESTIMATE: commitment each way between the leads when a mission from 6 to 12 ends (investment)', [0, 2]),
  r3_factor: C(20, 'h per game h', 'hall2019', 'ESTIMATE: hours of real friendship time one game hour together stands for (a coffee scene stands for many coffees)', [8, 40]),
  r3_work: C(0.25, 'weight', 'hall2019', 'ESTIMATE: an hour working together counts this much of a leisure hour (Hall: "much less")', [0, 0.5]),
  r3_together: C(3.7, 'm', 'hall1966', 'ESTIMATE: the leads on foot within this of each other in free roam are spending time together (the outer edge of Hall\'s social distance)', [1.2, 5]),
  hall_casual_h: Src(50, 'h', 'hall2019', 'acquaintance to casual friend: 40-60 h (the middle)'),
  hall_friend_h: Src(90, 'h', 'hall2019', 'to friend: 80-100 h (the middle)'),
  hall_close_h: Src(200, 'h', 'hall2019', 'to good or close friend: more than 200 h'),
  r4_found_steps: C(3, 'steps', 'schweitzer2006', "ESTIMATE: trust lost when a lie is found (the bible's 3); the ceiling then holds for good", [2, 4]),
  r4_confess_steps: C(2, 'steps', 'schweitzer2006', 'ESTIMATE: trust lost when the liar owns up first', [1, 3]),
  r4_confess_bonus: C(0.1, 'trust', 'schweitzer2006', 'ESTIMATE: a confessed lie caps trust this much higher than a found one', [0.05, 0.2]),
  r5_heal: C(0, 'steps/day', 'fehr2010', 'ESTIMATE: none; time since the offence correlates about .02 with forgiveness, so nothing heals on a clock', [0, 0]),
  r6_steps: C(1, 'steps', 'collins_miller1994', "ESTIMATE: the listener's warmth for a disclosure at the right rung (+) or an over-intimate one (-)", [1, 2]),
  r6_window: C(1, 'scenes', 'collins_miller1994', 'ESTIMATE: an answering disclosure counts in the same shared scene or the next one', [0, 2]),
});

const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const FIELD = { trust: 't', warmth: 'w', commitment: 'c' };
const present = (scene) => (scene && scene.cast) || [];

// ---- conditions ----
// The game tests conditions every second (ambient chatter, phone threads, the cast's places), so a condition is walked
// without building arrays or strings: the data's few hundred names, pairs and comparisons are parsed once and kept.
const CMPS = new Map(), BARE = new Map(), DISC = new Map(), PAIRS = new Map(), KEYS2 = new Map();
// 'cmp' is '<', '<=', '>' or '>=' and a number ('>=0.6')
function parseCmp(s) { s = String(s); const a = s.charCodeAt(0), eq = s.charCodeAt(1) === 61; return (a === 60 || a === 62) ? { lt: a === 60, eq, x: +s.slice(eq ? 2 : 1) } : null; }   // 60 '<', 62 '>', 61 '='
function cmp(v, s) {
  let c = CMPS.get(s); if (c === undefined) CMPS.set(s, c = parseCmp(s));
  if (!c) return false; const x = c.x, e = 1e-9;
  return c.lt ? (c.eq ? v <= x + e : v < x - e) : (c.eq ? v >= x - e : v > x + e);
}
function held(set, n) {   // a name, or '!name' (33 is '!')
  if (n.charCodeAt(0) !== 33) return !!set[n];
  let b = BARE.get(n); if (b === undefined) BARE.set(n, b = n.slice(1)); return !set[b];
}
function each(set, v) { if (typeof v === 'string') return held(set, v); for (let i = 0; i < v.length; i++) if (!held(set, v[i])) return false; return true; }
// 'who:topic', 'who:topic>listener', with '!' allowed
function disclosedOne(S, d) {
  let p = DISC.get(d);
  if (p === undefined) { const no = d.charCodeAt(0) === 33, s = no ? 1 : 0, gt = d.indexOf('>'); DISC.set(d, p = { no, id: gt < 0 ? d.slice(s) : d.slice(s, gt), to: gt < 0 ? null : d.slice(gt + 1) }); }
  const l = S.disc[p.id];
  return (!!l && (!p.to || l.includes(p.to))) !== p.no;
}
// a pair key: 'holder>target', or a bare id (that character's view of the pov lead); the key strings are kept
function relOf(S, p, pov) {
  const i = p.indexOf('>');
  if (i < 0) {
    let m = KEYS2.get(p); if (!m) KEYS2.set(p, m = new Map());
    let k = m.get(pov); if (k === undefined) m.set(pov, k = p + '>' + pov);
    return S.rel[k] || rel(S, p, pov);
  }
  if (S.rel[p]) return S.rel[p];
  let ab = PAIRS.get(p); if (!ab) PAIRS.set(p, ab = [p.slice(0, i), p.slice(i + 1)]);
  return rel(S, ab[0], ab[1]);
}
export function test(S, c, scene) {
  if (!c) return true;
  const pov = scene ? scene.pov : null;
  for (const k in c) {
    const v = c[k];
    switch (k) {
      case 'flag': if (!each(S.flags, v)) return false; break;
      case 'evidence': if (!each(S.evidence, v)) return false; break;
      case 'disclosed': if (typeof v === 'string') { if (!disclosedOne(S, v)) return false; } else for (let i = 0; i < v.length; i++) if (!disclosedOne(S, v[i])) return false; break;
      case 'lie': if (!each(S.lies.told, v)) return false; break;
      case 'lieFound': if (!each(S.lies.found, v)) return false; break;
      case 'trust': case 'warmth': case 'commitment': { const f = FIELD[k]; for (const p in v) if (!cmp(relOf(S, p, pov)[f], v[p])) return false; break; }
      case 'money': if (!cmp(purseMoney(S, pov), v)) return false; break;   // the lead's wallet (economy/wallet.js)
      case 'or': { let any = false; for (let i = 0; i < v.length && !any; i++) any = test(S, v[i], scene); if (!any) return false; break; }
      default: return false;   // an unknown key never holds (tests_dialogue checks the data has none)
    }
  }
  return true;
}

// ---- effects ----
export function apply(S, d, scene) {
  if (!d) return;
  const pov = scene.pov, here = present(scene);
  for (const [k, v] of Object.entries(d)) {
    switch (k) {
      case 'trust': case 'warmth': case 'commitment':
        for (const [p, n] of Object.entries(v)) {
          const [a, b] = pairOf(p, pov);
          if (here.length && !here.includes(a)) enqueue(S, { holder: a, target: b, key: k, steps: n, scene: scene.id || '' }, here);   // R7
          else addSteps(S, a, b, k, n);
        }
        break;
      case 'flag': for (const f of arr(v)) setFlag(S, f); break;
      case 'unflag': for (const f of arr(v)) delete S.flags[f]; break;
      case 'evidence': for (const e of arr(v)) S.evidence[e] = 1; links(S); break;
      case 'loseEvidence': for (const e of arr(v)) delete S.evidence[e]; links(S); break;
      case 'disclose': for (const x of arr(v)) disclose(S, x, scene); break;
      case 'lie': for (const l of arr(v)) lieTold(S, l); break;
      case 'lieFound': for (const l of arr(v)) lieFound(S, l); break;
      case 'confess': for (const l of arr(v)) confess(S, l); break;
      case 'money': if (pov) purseAdd(S, pov, v, scene.title || scene.id || 'Story'); break;   // through the wallet: a cost the lead cannot meet is not paid
      default: break;
    }
  }
}

// witness and gossip facts the social engine follows (bible 8): set when the other lead hears of it
const WITNESS = { lena_davide_kissed: ['nico', 'nico_saw_lena_davide'], lena_davide_dinner: ['nico', 'nico_saw_lena_davide'], nico_marisa_kissed: ['lena', 'lena_saw_nico_marisa'], nico_marisa_dance: ['lena', 'lena_saw_nico_marisa'] };
export function setFlag(S, f) {
  if (S.flags[f]) return; S.flags[f] = 1;
  const w = WITNESS[f]; if (w && !S.flags[w[1]]) enqueue(S, { holder: w[0], fact: w[1], scene: f }, ['island']);
}

export function links(S) {
  const held = { sign: 0, pay: 0, lets: 0, sea: 0, past: 0 };
  for (const e of Object.keys(S.evidence)) for (const l of (EVIDENCE[e] || { links: [] }).links) held[l] = 1;
  for (const [l, on] of Object.entries(held)) { if (on) S.flags['link_' + l] = 1; else delete S.flags['link_' + l]; }
  return held;
}
export const caseComplete = (S) => !!(S.flags.link_sign && S.flags.link_pay && (S.flags.link_lets || S.flags.link_sea));

// ---- R4 lies ----
export function lieTold(S, id) {
  const L = LIES[id]; if (!L || S.lies.told[id]) return;
  S.lies.told[id] = S.day + 1;
  if (/hid_offer$/.test(id)) enqueue(S, { holder: L.to, fact: 'gossip_offer', scene: id }, ['island']);   // the island will talk
}
export function lieFound(S, id) {
  const L = LIES[id]; if (!L || S.lies.found[id]) return;
  S.lies.found[id] = S.day + 1; S.lies.told[id] ||= S.day + 1;
  if (S.lies.confessed[id]) return;   // owned up before it was found: the confession's cost stands
  addSteps(S, L.to, L.liar, 'trust', -pv('r4_found_steps'));
  const r = rel(S, L.to, L.liar); r.cap = Math.min(r.cap, L.ceiling); r.t = Math.min(r.t, r.cap);
}
export function confess(S, id) {
  const L = LIES[id]; if (!L || S.lies.confessed[id] || S.lies.found[id]) return;
  S.lies.confessed[id] = S.day + 1; S.lies.told[id] ||= S.day + 1;
  addSteps(S, L.to, L.liar, 'trust', -pv('r4_confess_steps'));
  const r = rel(S, L.to, L.liar); r.cap = Math.min(r.cap, L.ceiling + pv('r4_confess_bonus')); r.t = Math.min(r.t, r.cap);
}

// ---- R6 the disclosure ladder ----
export function sharedScene(S, scene) {
  const who = present(scene).filter(isPerson);
  for (let i = 0; i < who.length; i++) for (let j = i + 1; j < who.length; j++) { const k = bondKey(who[i], who[j]); S.shared[k] = (S.shared[k] || 0) + 1; }
}
export function disclose(S, id, scene) {
  const D = DISCLOSURES[id]; if (!D) return;
  const by = D.who, d = D.level, list = S.disc[id] || (S.disc[id] = []);
  for (const h of present(scene)) {
    if (h === by || !isPerson(h) || list.includes(h)) continue;
    list.push(h);
    const k = bondKey(by, h), lad = S.ladder[k] || (S.ladder[k] = { L: 0, by: null, d: 0, at: -9 }), now = S.shared[k] || 0;
    // an answer: the other side disclosed first and this matches it, in the same shared scene or the next
    if (lad.by === h && d >= lad.d && now - lad.at <= pv('r6_window')) { lad.L = Math.max(lad.L, lad.d); lad.by = null; }
    addSteps(S, h, by, 'warmth', d <= lad.L + 1 ? pv('r6_steps') : -pv('r6_steps'));   // the right rung, or too much too early
    lad.by = by; lad.d = d; lad.at = now;   // waits for an answer either way: a matched answer raises the ladder
  }
}
export const ladderLevel = (S, a, b) => (S.ladder[bondKey(a, b)] || { L: 0 }).L;

// ---- R1, R2 at a mission's end ----
export function missionEnded(S, n) {
  const [a, b] = LEADS;
  if (n >= 2 && n <= 8) { addSteps(S, a, b, 'warmth', pv('r1_steps')); addSteps(S, b, a, 'warmth', pv('r1_steps')); }
  if (n >= 6 && n <= 12) {
    if (!S.flags.chose_davide) addSteps(S, a, b, 'commitment', pv('r2_steps'));   // unless Lena has chosen another
    if (!S.flags.chose_marisa) addSteps(S, b, a, 'commitment', pv('r2_steps'));   // unless Nico has
  }
}

// ---- R3 leisure ----
export function leisureTarget(h) {
  if (h >= pv('hall_close_h')) return pv('tier_close');
  if (h >= pv('hall_friend_h')) return pv('tier_friend');
  if (h >= pv('hall_casual_h')) return (pv('tier_acquaintance') + pv('tier_friend')) / 2;   // a casual friend
  return 0;
}
export function leisure(S, a, b, gameHours, work = false) {
  let stepped = 0;
  for (const [x, y] of [[a, b], [b, a]]) {
    if (!isPerson(x) || !isPerson(y) || x === y) continue;
    const k = x + '>' + y, L = S.leisure[k] || (S.leisure[k] = { h: 0, day: -1 });
    L.h += gameHours * pv('r3_factor') * (work ? pv('r3_work') : 1);
    if (L.day !== S.day && rel(S, x, y).w < leisureTarget(L.h) - 1e-9) { addSteps(S, x, y, 'warmth', 1); L.day = S.day; stepped++; }
  }
  return stepped;
}

// ---- R5: days pass; nothing heals by itself, the gossip moves ----
export function passDays(S, n, seed = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    S.day++;
    const heal = pv('r5_heal'); if (heal) for (const k of Object.keys(S.rel)) { const [a, b] = k.split('>'); addSteps(S, a, b, 'trust', heal); }
    out.push(...advanceDays(S, 1, seed));
  }
  return out;
}

// ---- R8 bond tiers ----
const PARTNER = { 'lena|nico': ['lena_nico_kissed', 'lena_nico_together'], 'davide|lena': ['lena_davide_kissed', 'chose_davide', 'lena_davide_together'], 'marisa|nico': ['nico_marisa_kissed', 'chose_marisa', 'nico_marisa_together'] };
export function tier(S, a, b) {
  const k = bondKey(a, b), p = PARTNER[k];
  if (p && p.some((f) => S.flags[f]) && !(k === 'lena|nico' && S.flags.lena_nico_broke)) return 'partner';
  const w = rel(S, a, b).w;
  return w >= pv('tier_close') - 1e-9 ? 'close' : w >= pv('tier_friend') - 1e-9 ? 'friend' : w >= pv('tier_acquaintance') - 1e-9 ? 'acquaintance' : 'stranger';
}
// greeting stage and touch from the research: a nod at a distance, a handshake for acquaintances, a hand on the arm for
// friends, two cheek kisses for people known well, an embrace for partners (kisses only inside ROMANCE, by the data)
const BONDS = {
  stranger: { d: 'dist_stranger', greet: 'nod', touch: 'none' },
  acquaintance: { d: 'dist_acquaintance', greet: 'handshake', touch: 'hands' },
  friend: { d: 'dist_acquaintance', greet: 'hand_on_arm', touch: 'arm' },
  close: { d: 'dist_close', greet: 'cheek_kiss', touch: 'embrace' },
  partner: { d: 'dist_close', greet: 'embrace', touch: 'kiss' },
};
export const bond = (t) => { const b = BONDS[t] || BONDS.stranger; return { distance: pv(b.d), greet: b.greet, touch: b.touch }; };
export const romancePair = (a, b) => ROMANCE.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

// the form of address (bible 2.5): the authored pairs first, then the tier's default
const ADDRESS = {
  'lena>nico': { stranger: 'Esposito', acquaintance: 'Nico', friend: 'Nico', close: 'Nicò', partner: 'Nicò' },
  'nico>lena': { stranger: 'Scotto', acquaintance: 'Lena', friend: 'Lena', close: 'Capità', partner: 'Capità' },
  'davide>lena': { stranger: 'Signorina Scotto', acquaintance: 'Lena', friend: 'Lena', close: 'Lena', partner: 'Lena' },
  'lena>davide': { stranger: 'Davide', acquaintance: 'Davide', friend: 'Capo', close: 'Capo', partner: 'Davide' },
  'marisa>nico': { stranger: 'amore', acquaintance: 'amore', friend: 'amore', close: 'Nico', partner: 'Nico' },
  'teresa>nico': { stranger: 'an Esposito', acquaintance: 'Esposito', friend: 'Esposito', close: 'Nicola', partner: 'Nicola' },
  'assunta>lena': { stranger: "Mezzanotte's granddaughter", acquaintance: 'child', friend: 'child', close: 'child', partner: 'child' },
  'russo>lena': { stranger: 'cugina', acquaintance: 'cugina', friend: 'cugina', close: 'cugina', partner: 'cugina' },
  'bebe>nico': { stranger: 'cugino', acquaintance: 'cugino', friend: 'cugino', close: 'cugino', partner: 'cugino' },
  'nico>bebe': { stranger: 'cugino', acquaintance: 'cugino', friend: 'cugino', close: 'cugino', partner: 'cugino' },
};
const SURNAME = { lena: 'Scotto', nico: 'Esposito' };
const WOMEN = new Set(['lena', 'teresa', 'assunta', 'marta', 'marshal', 'marisa', 'titina', 'giulia']);
export function address(S, a, b) {
  const t = tier(S, a, b), own = ADDRESS[a + '>' + b];
  if (own) return own[t];
  if (a === 'tonino') return WOMEN.has(b) ? 'bella mia' : 'figlio mio';
  if (b === 'tonino') return "Zi' Tonino";
  if (a === 'valli' || a === 'marshal' || t === 'stranger') return (WOMEN.has(b) ? (CAST[b].age < 35 ? 'Signorina ' : 'Signora ') : 'Signor ') + (SURNAME[b] || CAST[b].name);
  return CAST[b].name;
}
