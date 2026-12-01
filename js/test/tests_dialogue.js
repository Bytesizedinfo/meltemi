// Dialogue data tests (data/dialogue/*.js, format in docs/story-bible.md "Dialogue format"): every scene's graph reaches an
// end from its start with no dead ends or unreachable nodes; every condition and effect names a defined variable, flag,
// evidence item, disclosure or lie, and every flag, item, disclosure and lie the story defines is actually used; lines fit
// one subtitle event (2 x 42 characters, the HUD's own wrapText) and choices one line; the content envelope holds (no
// banned words; kisses only inside the romance pairs; a fade to black ends its scene).
import { wrapText, subtitleSeconds } from '../ui/hud_panels.js';
import { ISLAND } from '../../data/island.js';
import { MODULES } from '../../data/dialogue/index.js';
import { CAST, LEADS, ZONES, FEATURES, START, EVIDENCE, DISCLOSURES, LIES, FLAGS, ACTS, ROMANCE, DATES } from '../../data/dialogue/state.js';

const scenes = () => Object.entries(MODULES).flatMap(([mod, S]) => Object.entries(S).map(([id, s]) => ({ mod, id, s })));
const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const bare = (n) => String(n).replace(/^!/, '');
const ROADS = new Set(ISLAND.roads.map((r) => r.id));
const CMP_UNIT = /^(<|<=|>|>=)(0|1|0?\.\d+|1\.0+)$/, CMP_MONEY = /^(<|<=|>|>=)\d+$/;
const NUM_KEYS = ['trust', 'warmth', 'commitment'];
const COND_KEYS = new Set(['flag', 'evidence', 'disclosed', 'lie', 'lieFound', 'money', 'or', ...NUM_KEYS]);
const DO_KEYS = new Set(['flag', 'unflag', 'evidence', 'loseEvidence', 'disclose', 'lie', 'lieFound', 'confess', 'money', ...NUM_KEYS]);
const SCENE_KEYS = new Set(['title', 'where', 'when', 'cast', 'pov', 'start', 'nodes', 'if', 'walk', 'ambient', 'phone', 'note']);
const NODE_KEYS = new Set(['who', 'line', 'next', 'choices', 'branch', 'end', 'do', 'act', 'timeout']);

// walk every node: f(node, id) for each, plus each choice and branch arm
function edges(n) { return [n.next, ...arr(n.choices).map((c) => c.next), ...arr(n.branch).map((b) => b.next)].filter((x) => x !== undefined); }

// a pair key in trust / warmth / commitment: a character id (their view of the scene's lead) or 'holder>target'
function pairOk(key, pov) {
  if (key.includes('>')) { const [a, b] = key.split('>'); return !!CAST[a] && !!CAST[b] && a !== b; }
  return !!CAST[key] && key !== pov;
}

function checkCond(c, pov, bad, where) {
  if (!c || typeof c !== 'object') { bad.push(`${where}: condition is not an object`); return; }
  for (const [k, v] of Object.entries(c)) {
    if (!COND_KEYS.has(k)) { bad.push(`${where}: unknown condition ${k}`); continue; }
    if (k === 'or') { if (!Array.isArray(v) || v.length < 2) bad.push(`${where}: or needs 2+ arms`); else v.forEach((x, i) => checkCond(x, pov, bad, `${where}.or${i}`)); continue; }
    if (k === 'flag') for (const f of arr(v)) { if (!(bare(f) in FLAGS)) bad.push(`${where}: flag ${f}`); }
    if (k === 'evidence') for (const e of arr(v)) { if (!EVIDENCE[bare(e)]) bad.push(`${where}: evidence ${e}`); }
    if (k === 'disclosed') for (const d of arr(v)) { const [id, to] = bare(d).split('>'); if (!DISCLOSURES[id] || (to && !CAST[to])) bad.push(`${where}: disclosed ${d}`); }
    if (k === 'lie' || k === 'lieFound') for (const l of arr(v)) { if (!LIES[bare(l)]) bad.push(`${where}: ${k} ${l}`); }
    if (k === 'money' && !CMP_MONEY.test(String(v))) bad.push(`${where}: money ${v}`);
    if (NUM_KEYS.includes(k)) for (const [p, cmp] of Object.entries(v)) { if (!pairOk(p, pov) || !CMP_UNIT.test(String(cmp))) bad.push(`${where}: ${k}.${p} ${cmp}`); }
  }
}

function checkDo(d, scene, bad, where) {
  for (const [k, v] of Object.entries(d)) {
    if (!DO_KEYS.has(k)) { bad.push(`${where}: unknown effect ${k}`); continue; }
    if (k === 'flag' || k === 'unflag') for (const f of arr(v)) { if (!(f in FLAGS) || f.startsWith('!')) bad.push(`${where}: ${k} ${f}`); }
    if (k === 'evidence' || k === 'loseEvidence') for (const e of arr(v)) { if (!EVIDENCE[e]) bad.push(`${where}: ${k} ${e}`); }
    if (k === 'disclose') for (const x of arr(v)) { if (!DISCLOSURES[x]) bad.push(`${where}: disclose ${x}`); else if (!scene.cast.includes(DISCLOSURES[x].who)) bad.push(`${where}: ${x} discloser not in cast`); }
    if (k === 'lie') for (const l of arr(v)) { if (!LIES[l]) bad.push(`${where}: lie ${l}`); else if (LIES[l].liar !== scene.pov || !scene.cast.includes(LIES[l].to)) bad.push(`${where}: lie ${l} told by ${scene.pov} to someone absent`); }
    if (k === 'lieFound' || k === 'confess') for (const l of arr(v)) { if (!LIES[l]) bad.push(`${where}: ${k} ${l}`); }
    if (k === 'money' && !Number.isInteger(v)) bad.push(`${where}: money ${v}`);
    if (NUM_KEYS.includes(k)) for (const [p, n] of Object.entries(v)) { if (!pairOk(p, scene.pov) || !Number.isInteger(n) || n === 0 || Math.abs(n) > 3) bad.push(`${where}: ${k}.${p} ${n}`); }
  }
}

// every condition and effect in the story, with its scene
function* conds(s) { if (s.if) yield s.if; for (const n of Object.values(s.nodes)) { for (const c of arr(n.choices)) if (c.if) yield c.if; for (const b of arr(n.branch)) if (b.if) yield b.if; } }
function* dos(s) { for (const n of Object.values(s.nodes)) { if (n.do) yield n.do; for (const c of arr(n.choices)) if (c.do) yield c.do; } }
function* flatCond(c) { yield c; for (const x of arr(c.or)) yield* flatCond(x); }

// words that never appear on screen: weapons, drugs (PEGI's drugs descriptor also covers alcohol and tobacco use), real
// brands and operators, real places and people the fiction stands in for. Slurs are base64-encoded so the list is not
// printed in the repo; they are checked the same way.
const BANNED = [
  'gun', 'guns', 'gunman', 'pistol', 'pistols', 'rifle', 'shotgun', 'revolver', 'bullet', 'bullets', 'firearm', 'firearms', 'ammo',
  'ammunition', 'holster', 'sniper', 'shoot', 'shoots', 'shooting', 'shot', 'shots', 'knife', 'knives', 'blade', 'stab', 'stabbed', 'blood', 'bloody',
  'drug', 'drugs', 'cocaine', 'coke', 'heroin', 'weed', 'cannabis', 'marijuana', 'hashish', 'meth', 'ecstasy', 'dealer', 'dealers',
  'dope', 'narcotic', 'narcotics', 'stoned', 'overdose', 'pills',
  'wine', 'beer', 'limoncello', 'spritz', 'grappa', 'vodka', 'whisky', 'whiskey', 'liqueur', 'liquor', 'booze', 'drunk', 'cocktail',
  'aperitivo', 'prosecco', 'cigarette', 'cigarettes', 'cigar', 'cigars', 'tobacco', 'smoking', 'smokes',
  'fiat', 'ferrari', 'lancia', 'alfa', 'vespa', 'piaggio', 'suzuki', 'jimny', 'panda', 'toyota', 'hilux', 'mercedes', 'bmw', 'audi',
  'volkswagen', 'renault', 'peugeot', 'ducati', 'honda', 'yamaha', 'lavazza', 'illy', 'kimbo', 'nespresso', 'nutella', 'ferrero',
  'coca', 'pepsi', 'peroni', 'aperol', 'campari', 'caremar', 'medmar', 'snav', 'alilauro', 'ippocampo', 'iphone', 'samsung',
  'whatsapp', 'instagram', 'facebook', 'tiktok', 'google', 'airbnb', 'vrbo', 'uber', 'rolex', 'gucci', 'prada', 'armani', 'versace',
  'amazon', 'netflix', 'paypal', 'mastercard',
  'procida', 'murata', 'vivara', 'lamartine', 'turchini', 'caracciolo', 'camorra',
];
// whole words (slurs in English and Italian, and the Neapolitan words for women that the research glossary marks as insults)
const SLURS_B64 = ['bmlnZ2Vy', 'bmlnZ2E=', 'ZmFnZ290', 'ZmFn', 'cmV0YXJk', 'c3BpYw==', 'a2lrZQ==', 'Y2hpbms=', 'dHJhbm55', 'ZnJvY2lv',
  'cmljY2hpb25l', 'bmVncm8=', 'dGVycm9uZQ==', 'cG9sZW50b25l', 'emluZ2Fybw==', 'Z3lwc3k=', 'dnJlbnpvbGE=', 'emV6YQ==', 'amFuYXJh',
  'cHV0dGFuYQ==', 'dHJvaWE='];
// roots matched inside words (strong profanity; PEGI 12 allows only mild language)
const ROOTS_B64 = ['Y2F6eg==', 'dmFmZmE=', 'bWluY2hpYQ==', 'c3Ryb256', 'ZnVjaw==', 'c2hpdA==', 'Y3VudA==', 'Yml0Y2g='];
const b64 = (s) => (typeof atob === 'function' ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, 'base64').toString('utf8'));
const SLURS = SLURS_B64.map(b64), ROOTS = ROOTS_B64.map(b64);

function texts(s) {
  const out = [s.title];
  for (const n of Object.values(s.nodes)) { if (n.line) out.push(n.line); for (const c of arr(n.choices)) out.push(c.text); }
  return out;
}

export const TESTS_DIALOGUE = [
  {
    name: 'dialogue_scene_shape', tag: 'F', covers: [],
    run() {
      const bad = [], ids = new Set(); let n = 0;
      for (const { mod, id, s } of scenes()) {
        n++;
        if (ids.has(id)) bad.push(`${id}: duplicate scene id`); ids.add(id);
        if (!id.startsWith(mod + '_')) bad.push(`${id}: id must start with its module name ${mod}_`);
        for (const k of Object.keys(s)) if (!SCENE_KEYS.has(k)) bad.push(`${id}: unknown scene key ${k}`);
        if (typeof s.title !== 'string' || !s.title) bad.push(`${id}: title`);
        if (!Array.isArray(s.cast) || !s.cast.length || s.cast.some((c) => !CAST[c])) bad.push(`${id}: cast ${s.cast}`);
        if (!s.ambient && !LEADS.includes(s.pov)) bad.push(`${id}: pov must be a lead`);
        if (s.pov && !s.cast.includes(s.pov)) bad.push(`${id}: pov not in cast`);
        if (!s.phone) {
          const w = s.where || {};
          if (!ZONES.includes(w.zone)) bad.push(`${id}: where.zone ${w.zone}`);
          if (w.road && !ROADS.has(w.road)) bad.push(`${id}: where.road ${w.road}`);
          if (w.feature && !FEATURES[w.feature]) bad.push(`${id}: where.feature ${w.feature}`);
          for (const k of Object.keys(w)) if (!['zone', 'road', 'feature'].includes(k)) bad.push(`${id}: where.${k}`);
        }
        if (s.when) {
          if (s.when.date && !DATES.includes(s.when.date)) bad.push(`${id}: when.date ${s.when.date}`);
          const h = s.when.hours; if (h && !(Array.isArray(h) && h.length === 2 && h.every((x) => x >= 0 && x <= 24))) bad.push(`${id}: when.hours`);
        }
        if (s.ambient && s.when === undefined) bad.push(`${id}: ambient scenes need when.hours`);
        const used = new Set();
        for (const [nid, node] of Object.entries(s.nodes || {})) {
          for (const k of Object.keys(node)) if (!NODE_KEYS.has(k)) bad.push(`${id}.${nid}: unknown node key ${k}`);
          const exits = ['next', 'choices', 'branch', 'end'].filter((k) => node[k] !== undefined).length;
          if (exits !== 1) bad.push(`${id}.${nid}: needs exactly one of next, choices, branch, end`);
          if (node.line !== undefined && !node.who) bad.push(`${id}.${nid}: line without who`);
          if (node.who) { used.add(node.who); if (!s.cast.includes(node.who)) bad.push(`${id}.${nid}: ${node.who} not in cast`); }
          if (node.act && !ACTS.includes(node.act)) bad.push(`${id}.${nid}: act ${node.act}`);
          if (node.choices && (node.choices.length < 1 || node.choices.length > 4)) bad.push(`${id}.${nid}: ${node.choices.length} choices`);
          if (node.branch) { const last = node.branch[node.branch.length - 1]; if (!last || last.if) bad.push(`${id}.${nid}: branch needs a final default arm`); }
          if (node.timeout && !(node.choices && node.timeout.s > 0 && node.choices[node.timeout.fallback] && !node.choices[node.timeout.fallback].if)) bad.push(`${id}.${nid}: timeout needs choices and an unconditional fallback`);
          if (s.ambient && (node.choices || node.do)) bad.push(`${id}.${nid}: ambient chatter has no choices or effects`);
        }
        for (const c of s.cast) if (!used.has(c)) bad.push(`${id}: ${c} in cast but never speaks`);
      }
      return { pass: bad.length === 0 && n > 0, info: { scenes: n, modules: Object.keys(MODULES).length, bad: bad.slice(0, 30) } };
    },
  },
  {
    name: 'dialogue_graphs_reach_an_end', tag: 'F', covers: [],
    run() {
      const bad = []; let nodes = 0;
      for (const { id, s } of scenes()) {
        const N = s.nodes || {}; nodes += Object.keys(N).length;
        if (!N[s.start]) { bad.push(`${id}: start ${s.start} missing`); continue; }
        for (const [nid, n] of Object.entries(N)) for (const e of edges(n)) if (!N[e]) bad.push(`${id}.${nid}: next ${e} missing`);
        // forward from the start
        const seen = new Set([s.start]), q = [s.start];
        while (q.length) for (const e of edges(N[q.shift()] || {})) if (N[e] && !seen.has(e)) { seen.add(e); q.push(e); }
        for (const nid of Object.keys(N)) if (!seen.has(nid)) bad.push(`${id}.${nid}: unreachable`);
        // backward from the ends: every reachable node must lead to an end
        const into = {}; for (const [nid, n] of Object.entries(N)) for (const e of edges(n)) (into[e] ||= []).push(nid);
        const live = new Set(Object.keys(N).filter((k) => N[k].end !== undefined)), b = [...live];
        if (!live.size) bad.push(`${id}: no end node`);
        while (b.length) for (const p of into[b.shift()] || []) if (!live.has(p)) { live.add(p); b.push(p); }
        for (const nid of seen) if (!live.has(nid)) bad.push(`${id}.${nid}: cannot reach an end`);
      }
      return { pass: bad.length === 0, info: { nodes, bad: bad.slice(0, 30) } };
    },
  },
  {
    name: 'dialogue_state_names_defined', tag: 'F', covers: [],
    run() {
      const bad = [];
      for (const { id, s } of scenes()) {
        if (s.if) checkCond(s.if, s.pov, bad, `${id}.if`);
        for (const [nid, n] of Object.entries(s.nodes || {})) {
          if (n.do) checkDo(n.do, s, bad, `${id}.${nid}.do`);
          arr(n.choices).forEach((c, i) => { if (c.if) checkCond(c.if, s.pov, bad, `${id}.${nid}.c${i}.if`); if (c.do) checkDo(c.do, s, bad, `${id}.${nid}.c${i}.do`); });
          arr(n.branch).forEach((b, i) => { if (b.if) checkCond(b.if, s.pov, bad, `${id}.${nid}.b${i}.if`); });
        }
      }
      for (const k of Object.keys(START)) if (!pairOk(k, null)) bad.push(`START ${k}`);
      for (const [k, d] of Object.entries(DISCLOSURES)) if (!CAST[d.who] || !k.startsWith(d.who + ':') || !(d.level >= 1 && d.level <= 4)) bad.push(`DISCLOSURES ${k}`);
      for (const [k, l] of Object.entries(LIES)) if (!CAST[l.liar] || !CAST[l.to] || !(l.ceiling > 0 && l.ceiling < 1)) bad.push(`LIES ${k}`);
      for (const [k, f] of Object.entries(FEATURES)) if (!ZONES.includes(f.zone) || !Number.isFinite(f.x) || !Number.isFinite(f.z)) bad.push(`FEATURES ${k}`);
      for (const [a, b] of ROMANCE) if (!CAST[a] || !CAST[b]) bad.push(`ROMANCE ${a}-${b}`);
      return { pass: bad.length === 0, info: { bad: bad.slice(0, 30) } };
    },
  },
  {
    name: 'dialogue_state_used_consistently', tag: 'F', covers: [],
    run() {
      // what the scenes set and read
      const set = { flag: new Set(), evidence: new Set(), disclose: new Set(), lie: new Set(), found: new Set() };
      const read = { flag: new Set(), evidence: new Set(), lieFound: new Set() };
      for (const { s } of scenes()) {
        for (const d of dos(s)) {
          arr(d.flag).forEach((f) => set.flag.add(f)); arr(d.evidence).forEach((e) => set.evidence.add(e));
          arr(d.disclose).forEach((x) => set.disclose.add(x)); arr(d.lie).forEach((l) => set.lie.add(l));
          arr(d.lieFound).concat(arr(d.confess)).forEach((l) => set.found.add(l));
        }
        for (const c of conds(s)) for (const x of flatCond(c)) {
          arr(x.flag).forEach((f) => read.flag.add(bare(f))); arr(x.evidence).forEach((e) => read.evidence.add(bare(e)));
          arr(x.lieFound).forEach((l) => read.lieFound.add(bare(l)));
        }
      }
      const bad = [];
      for (const f of read.flag) if (FLAGS[f] === 'dialogue' && !set.flag.has(f)) bad.push(`flag ${f} read but never set`);
      for (const [f, src] of Object.entries(FLAGS)) if (src === 'dialogue' && !set.flag.has(f)) bad.push(`flag ${f} declared but never set`);
      for (const [f, src] of Object.entries(FLAGS)) if (src !== 'dialogue' && src !== 'engine') bad.push(`flag ${f} source ${src}`);
      for (const f of set.flag) if (FLAGS[f] === 'engine') bad.push(`flag ${f} belongs to the engine but a scene sets it`);
      for (const e of Object.keys(EVIDENCE)) if (!set.evidence.has(e)) bad.push(`evidence ${e} never granted`);
      for (const e of read.evidence) if (!set.evidence.has(e)) bad.push(`evidence ${e} read but never granted`);
      for (const x of Object.keys(DISCLOSURES)) if (!set.disclose.has(x)) bad.push(`disclosure ${x} never made`);
      for (const l of Object.keys(LIES)) if (!set.lie.has(l)) bad.push(`lie ${l} never told`);
      for (const l of set.found) if (!set.lie.has(l)) bad.push(`lie ${l} found but never told`);
      for (const l of read.lieFound) if (!set.found.has(l)) bad.push(`lie ${l} tested as found but never found`);
      return { pass: bad.length === 0, info: { flags: set.flag.size, evidence: set.evidence.size, disclosures: set.disclose.size, lies: set.lie.size, bad: bad.slice(0, 30) } };
    },
  },
  {
    name: 'dialogue_subtitles_fit', tag: 'F', covers: [],
    run() {
      const bad = []; let lines = 0, choices = 0, longest = 0, longestChoice = 0;
      for (const { id, s } of scenes()) for (const [nid, n] of Object.entries(s.nodes || {})) {
        if (n.line !== undefined) {
          lines++; const L = String(n.line); longest = Math.max(longest, L.length);
          const pages = wrapText(L);
          if (!L.trim() || L.length > 84 || pages.length !== 1 || subtitleSeconds(L.length) > 7) bad.push(`${id}.${nid}: ${L.length} chars, ${pages.length} events`);
        }
        for (const c of arr(n.choices)) {
          choices++; const T = String(c.text || ''); longestChoice = Math.max(longestChoice, T.length);
          const pages = wrapText(T);
          if (!T.trim() || T.length > 42 || pages.length !== 1 || pages[0].length !== 1) bad.push(`${id}.${nid}: choice "${T}" (${T.length})`);
        }
      }
      return { pass: bad.length === 0, info: { lines, choices, longest, longestChoice, bad: bad.slice(0, 30) } };
    },
  },
  {
    name: 'dialogue_banned_words', tag: 'F', covers: [],
    run() {
      const list = [...BANNED, ...SLURS].map((w) => w.toLowerCase()), hits = [];
      for (const { id, s } of scenes()) for (const t of texts(s)) {
        const words = String(t).toLowerCase().normalize('NFC').split(/[^a-zÀ-ſ']+/).map((w) => w.replace(/^'+|'+$/g, ''));
        for (const w of list) if (words.includes(w)) hits.push(`${id}: "${w}"`);
        for (const r of ROOTS) if (words.some((w) => w.includes(r))) hits.push(`${id}: a strong-language root`);
      }
      return { pass: hits.length === 0, info: { words: list.length + ROOTS.length, hits: hits.slice(0, 30) } };
    },
  },
  {
    name: 'dialogue_content_envelope', tag: 'F', covers: [],
    run() {
      const bad = []; let kisses = 0, cutaways = 0;
      const pairIn = (cast) => ROMANCE.some(([a, b]) => cast.includes(a) && cast.includes(b));
      for (const { id, s } of scenes()) for (const [nid, n] of Object.entries(s.nodes || {})) {
        if (n.act === 'kiss' || n.act === 'embrace' || n.act === 'cutaway') {
          if (n.act === 'kiss') kisses++;
          if ((n.act === 'kiss' || n.act === 'cutaway') && !pairIn(s.cast)) bad.push(`${id}.${nid}: ${n.act} outside a romance pair`);
        }
        if (n.act === 'cutaway') {
          cutaways++;
          if (n.end === undefined && !(s.nodes[n.next] && s.nodes[n.next].end !== undefined)) bad.push(`${id}.${nid}: a cut-away must end its scene`);
        }
      }
      // each route reaches its kiss somewhere in the story
      const routes = ROMANCE.map(([a, b]) => scenes().some(({ s }) => s.cast.includes(a) && s.cast.includes(b) && Object.values(s.nodes).some((n) => n.act === 'kiss')));
      if (routes.some((r) => !r)) bad.push(`a romance route has no kiss: ${ROMANCE.filter((_, i) => !routes[i]).map((p) => p.join('-'))}`);
      return { pass: bad.length === 0, info: { kisses, cutaways, bad } };
    },
  },
  {
    name: 'dialogue_arc_complete', tag: 'F', covers: [],
    run() {
      // all twelve missions, ambient chatter and a phone thread with every main character
      const mods = Object.keys(MODULES), missing = [];
      for (let i = 1; i <= 12; i++) { const m = 'm' + String(i).padStart(2, '0'); if (!mods.includes(m) || !Object.keys(MODULES[m]).length) missing.push(m); }
      if (!MODULES.ambient) missing.push('ambient');
      const amb = MODULES.ambient ? Object.values(MODULES.ambient).reduce((t, s) => t + Object.values(s.nodes).filter((n) => n.line).length, 0) : 0;
      const threads = new Set(Object.values(MODULES.phone || {}).flatMap((s) => s.cast));
      for (const c of ['lena', 'nico', 'davide', 'marisa', 'tonino', 'valli', 'teresa', 'assunta', 'marshal']) if (!threads.has(c)) missing.push(`phone:${c}`);
      const endings = ['ending_expose', 'ending_takeover'].filter((f) => !scenes().some(({ s }) => [...dos(s)].some((d) => arr(d.flag).includes(f))));
      return { pass: !missing.length && amb >= 30 && amb <= 80 && !endings.length, info: { missing, ambientLines: amb, missingEndings: endings } };
    },
  },
];
