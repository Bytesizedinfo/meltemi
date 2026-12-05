// The story's hidden state (docs/story-bible.md section 5.1): directed trust, warmth and commitment per pair, flags,
// evidence, disclosures, lies, the purses, the story day and date, the leisure hours, the gossip queue and the log.
// Plain JSON-able objects, so a save is a copy. Pure module (runs under Node). The rules that change it are in
// relations.js (R1-R8) and gossip.js (R7); the names come from data/dialogue/state.js.
//   const S = createState()            a new game
//   rel(S, holder, target)             -> { t, w, c, cap } (trust, warmth, commitment, trust ceiling), made from START on first use
//   addSteps(S, holder, target, k, n)  k 'trust' | 'warmth' | 'commitment'; n steps of STEP, clamped to 0..1 (trust to its cap)
//   pairOf(key, pov) -> [holder, target]   'a>b', or a bare id: that character's view of the scene's pov lead
//   snapshot(S) -> a deep copy (saves, checkpoints); restore(obj) -> a state (fills keys a save lacks)
//   isPerson(id)                       a named character (the chorus roles have no relationships)
import { register, S as Src, C, pv } from '../params.js';
import { CAST, START, STEP, TIERS } from '../../../data/dialogue/state.js';

register({
  johnson_mislin: { t: 'Johnson & Mislin, "Cultures of Kindness" (working paper of the 2011 trust-game meta-analysis): 84 replications, 11,913 participants; mean fraction of the endowment sent 0.509 (SD 0.138)', u: 'https://www.mercatus.org/media/45726/download' },
  hall2019: { t: 'Hall (2019), How many hours does it take to make a friend? J. Social and Personal Relationships (University of Kansas release): 40-60 h to casual friend, 80-100 h to friend, more than 200 h to close friend; leisure counts, work much less', u: 'https://news.ku.edu/news/article/2018/03/06/study-reveals-number-hours-it-takes-make-friend' },
  ecb_space2024: { t: 'ECB, Study on the payment attitudes of consumers in the euro area (SPACE) 2024, section 4.4.1: a median of 59 euros of cash readily available at the beginning of the day in the euro area (82 in Cyprus and Luxembourg, 35 in the Netherlands)', u: 'https://www.ecb.europa.eu/stats/ecb_surveys/space/html/ecb.space2024~19d46f0f17.en.html' },
}, {
  rel_trust_start: Src(0.5, 'fraction', 'johnson_mislin', 'default trust of a stranger: the trust game\'s mean fraction sent, 0.509, as the data rounds it (START in data/dialogue/state.js)'),
  rel_warmth_start: C(0.3, 'fraction', 'hall2019', 'ESTIMATE: default warmth, the acquaintance tier: islanders know of each other (a design value, data/dialogue/state.js)', [0.2, 0.4]),
  rel_step: C(0.05, 'fraction', 'hall2019', 'ESTIMATE: one effect step of trust, warmth or commitment (the bible\'s STEP, a design choice: about 20 steps span the range)', [0.02, 0.1]),
  purse_lena: C(300, 'EUR', 'ecb_space2024', 'ESTIMATE: Lena\'s wallet at the start (cash and card; js/sim/economy/wallet.js): above the euro-area median of 59 in cash and the story\'s largest single payment (60); a deck officer\'s wage', [59, 2000]),
  purse_nico: C(150, 'EUR', 'ecb_space2024', 'ESTIMATE: Nico\'s wallet at the start: less than Lena\'s (he is in debt), still above the largest payment (60)', [59, 2000]),
});

const KEYS = { trust: 't', warmth: 'w', commitment: 'c' };
export const isPerson = (id) => !!(CAST[id] && CAST[id].full);
export const pairKey = (a, b) => a + '>' + b;
export const bondKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);   // an unordered pair (the disclosure ladder)
export function pairOf(key, pov) { const i = key.indexOf('>'); return i < 0 ? [key, pov] : [key.slice(0, i), key.slice(i + 1)]; }

export function createState() {
  return {
    v: 1,
    rel: {},        // 'holder>target' -> { t, w, c, cap }
    flags: {},      // name -> 1
    evidence: {},   // id -> 1
    disc: {},       // 'who:topic' -> [listener, ...]
    ladder: {},     // 'a|b' -> { L, by, d, at }  the disclosure ladder (R6): level and the disclosure waiting for an answer
    shared: {},     // 'a|b' -> scenes the two shared (R6's "same or next shared scene")
    lies: { told: {}, found: {}, confessed: {} },
    purse: { lena: pv('purse_lena'), nico: pv('purse_nico') },   // euros; with the economy system the wallet is bound and this mirrors it
    day: 0,         // story days since the start (R3: one leisure step a day; R7: gossip spreads by the day)
    date: 'good_friday',
    dayOf: null,    // the calendar day of the story date ([y, m, d], missions/defs.js STORY_DATES)
    leisure: {},    // 'holder>target' -> { h, day }  leisure hours together (R3) and the last day a step came of them
    queue: [],      // R7: effects on absent holders waiting for the gossip to reach them
    m: null,        // the mission engine's progress (missions/engine.js)
    scene: null,    // the scene being played, for a save in the middle of it ({ id, node, entered, seed, picks })
    log: [],        // choices (authored index and display position), skips, timeouts, scene ends (bible item 11)
    seq: 0,
  };
}

export function rel(S, a, b) {
  const k = a + '>' + b; let r = S.rel[k];
  if (!r) { const s = START[k]; r = S.rel[k] = { t: s ? s.trust : pv('rel_trust_start'), w: s ? s.warmth : pv('rel_warmth_start'), c: s ? s.commitment : 0, cap: 1 }; }
  return r;
}

export function addSteps(S, a, b, key, n) {
  if (!n || a === b) return 0;
  const r = rel(S, a, b), f = KEYS[key], step = pv('rel_step') * n, before = r[f];
  let v = Math.max(0, Math.min(1, before + step));
  if (f === 't') v = Math.min(v, r.cap);
  r[f] = Math.round(v * 1e6) / 1e6;   // keeps 0.55 + 0.05 from drifting under 0.6
  return r[f] - before;
}

// the bond tiers of the data (TIERS): warmth from which each tier starts
export const tierStart = () => ({ acquaintance: TIERS.acquaintance, friend: TIERS.friend, close: TIERS.close });

export const snapshot = (S) => JSON.parse(JSON.stringify(S));
export function restore(o) {
  const S = createState();
  if (!o || typeof o !== 'object') return S;
  for (const k of Object.keys(S)) if (o[k] !== undefined) S[k] = JSON.parse(JSON.stringify(o[k]));
  S.lies = { told: {}, found: {}, confessed: {}, ...(S.lies || {}) };
  return S;
}

export { KEYS as REL_KEYS, STEP as DATA_STEP };
