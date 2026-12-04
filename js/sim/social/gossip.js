// Who has heard what (rule R7, docs/story-bible.md 5.2): an effect on a holder who was not in the scene, or a witness
// fact the social engine tracks, waits in a queue and reaches the holder by retellings along the island's talk network.
// A retelling happens on a story day with the chance that one of the day's chats is about this absent person; after
// about five retellings the story keeps who and good or bad and loses the size (Allport and Postman's serial
// reproduction). Lies are never found here: only a scene finds a lie. Pure module.
//   enqueue(S, item, witnesses)   item { holder, target, key, steps, scene } or { holder, fact: flag, scene }
//   hops(from[], to) -> retellings needed (shortest path in the talk network)
//   advanceDays(S, days, seed) -> items delivered (each day each item moves on one retelling with pv chance)
//   chanceToday() -> the daily chance that a piece of news moves on one retelling
import { register, S as Src, C, pv } from '../params.js';
import { makeRng, hashStr } from '../rng.js';
import { CAST, LEADS } from '../../../data/dialogue/state.js';
import { addSteps } from './state.js';

register({
  robbins_karan: { t: 'Robbins & Karan (2019), Who gossips and how in everyday life? SPPS (UC Riverside release): 467 adults, gossip about 14% of conversation (52 min a day), mostly neutral, about acquaintances', u: 'https://webarchive.ucr.edu/news.ucr.edu/articles/2019/05/03/uc-riverside-study-busts-myths-about-gossip.html' },
  allport_postman: { t: 'Allport & Postman (1947), The Psychology of Rumor: about 70% of a message\'s details lost within the first five or six mouth-to-mouth transmissions (levelling, sharpening, assimilation)', u: 'https://en.wikipedia.org/wiki/Rumor' },
}, {
  tale_share: Src(0.14, 'fraction', 'robbins_karan', 'share of everyday conversation that is about absent people'),
  tale_chats: C(6, 'chats/day', 'robbins_karan', 'ESTIMATE: conversations a day in which an islander could pass news on (the source measures the share, not the count)', [3, 12]),
  tale_detail_hops: Src(5, 'retellings', 'allport_postman', 'detail is mostly gone after five or six retellings: past this the story keeps who and good or bad, one step'),
  tale_island_hops: C(2, 'retellings', 'robbins_karan', 'ESTIMATE: retellings from a deed nobody named saw (the leads alone) to the holder: found out, then told', [1, 4]),
});

// the talk network (who tells whom; invented for the fiction, docs/story-bible.md section 2). 'island' is the street:
// the chorus, the bars and the balconies.
const LINKS = {
  tonino: ['bebe', 'valli', 'aldo', 'russo', 'tano', 'priest', 'island'],
  russo: ['ciro', 'bebe', 'crew', 'island'],
  tano: ['davide', 'marisa', 'peppe', 'island'],
  marta: ['teresa', 'priest', 'peppino', 'assunta', 'island'],
  marisa: ['titina', 'giulia', 'island'],
  teresa: ['assunta', 'priest', 'lena'],
  assunta: ['giulia', 'nico'],
  davide: ['marshal', 'comandante', 'island'],
  marshal: ['officer', 'island'],
  valli: ['aldo'],
  peppino: ['carrier', 'island'],
  peppe: ['comandante', 'driver'],
  lena: ['nico', 'comandante', 'marisa'],
  nico: ['bebe', 'marisa', 'giulia'],
};
const ADJ = {};
const link = (a, b) => { (ADJ[a] ||= new Set()).add(b); (ADJ[b] ||= new Set()).add(a); };
for (const [a, list] of Object.entries(LINKS)) for (const b of list) link(a, b);
for (const id of Object.keys(CAST)) if (!CAST[id].full) link(id, 'island');   // every chorus role talks in the street

export function hops(from, to) {
  if (from.includes(to)) return 0;
  const seen = new Set(from), q = from.map((f) => [f, 0]);
  while (q.length) { const [n, d] = q.shift(); for (const m of ADJ[n] || []) { if (seen.has(m)) continue; if (m === to) return d + 1; seen.add(m); q.push([m, d + 1]); } }
  return 6;   // nobody connects them: the long way round
}

export function enqueue(S, item, witnesses) {
  // the leads do not spread a deed of their own; a scene with nobody else in it starts the story in the street
  const w = witnesses.filter((x) => !LEADS.includes(x) && x !== item.holder);
  const need = w.length ? Math.max(1, hops(w, item.holder)) : pv('tale_island_hops');
  S.queue.push({ ...item, need, at: 0, day: S.day });
}

export const chanceToday = () => 1 - Math.pow(1 - pv('tale_share'), pv('tale_chats'));

export function advanceDays(S, days, seed = 0) {
  const out = [];
  if (!S.queue.length || days <= 0) return out;
  const rng = makeRng(hashStr('gossip:' + S.day + ':' + S.queue.length) ^ seed), p = chanceToday();
  for (let d = 0; d < days; d++) {
    for (let i = 0; i < S.queue.length; i++) { const it = S.queue[i]; if (rng.next() < p) it.at++; }
    for (let i = S.queue.length - 1; i >= 0; i--) { const it = S.queue[i]; if (it.at >= it.need) { S.queue.splice(i, 1); deliver(S, it); out.push(it); } }
  }
  return out;
}

// the holder hears: a long chain keeps only the direction of the news
function deliver(S, it) {
  if (it.fact) { S.flags[it.fact] = 1; return; }
  const steps = it.at > pv('tale_detail_hops') ? Math.sign(it.steps) : it.steps;
  it.applied = steps;
  addSteps(S, it.holder, it.target, it.key, steps);
}
