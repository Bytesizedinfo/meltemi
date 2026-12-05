// Fist fights, grapples and falls: the pure model (no DOM, no three.js, no Rapier). Timing windows, hit volumes,
// balance and stamina (no health bar, no blood), knock-downs and get-ups, opponents who fight back, give up or flee,
// bystanders who step in to separate (Philpot et al. 2020; Lindegaard et al. 2022; Liebst et al. 2020), the police
// tackle-struggle-cuff and the falls of people hit by cars. Deterministic for a seed; step() does not allocate.
//   const F = createFight({ seed, bystanders })   bystanders: people within sight when it starts (the crowd's count)
//   const f = F.add({ side: 'player' | 'npc', who: 'Lena' | 'Nico' | null, x, z, yaw, target })   (at most FMAX)
//   F.place(f, x, z, yaw)          where the game's walker put the fighter this step (before F.step)
//   F.press(f, key)                the player's inputs: 'light' | 'heavy' | 'block' (press) | 'dodgeL' | 'dodgeR' | 'dodgeB' | 'shove';
//                                  f.blockHeld: the block key is held
//   F.step(dt)                     timers, decisions, hits; fills F.events (n = F.nEvents, reset every step)
//   f.state (ST), f.t (seconds in the state), f.dur, f.move (MOVE), f.mx, f.mz (wanted movement, world, 0..1),
//   f.face (wanted yaw), f.prone, f.knockdowns, f.stamina, f.balance
//   F.conflict: the bystanders' plan and progress { present, will, count, firstAt, joined, separatedT }
//   createGrapple({ seed, player })  .step(dt, presses) -> null | 'cuffed' | 'escaped'; .phase, .t, .escape
//   fallPlan(severity) -> { stagger, fall, floor, getup }   (seconds); carSeverity(speed m/s) -> 0..1
//   bystanderPlan(rng, present) -> { will, count }; pIntervene(present); firstInterventionHazard(aggression)
import { register, S, C, pv } from './params.js';
import { makeRng } from './rng.js';
import './peds/peds.js';   // registers the CCTV study (philpot2020), the bystander count and the conflict length used here

register({
  gamedev_combat: { t: 'Game Developer, 7 Combat Systems That Every Game Designer Should Study: Batman Arkham Asylum counter window about 40-50 frames; most games use a hit pause of about 10 frames (analyst figures, second-hand)', u: 'https://www.gamedeveloper.com/design/7-combat-systems-that-every-game-designer-should-study' },
  lindegaard2022: { t: 'Lindegaard, Liebst, Philpot, Levine & Bernasco (2022), Does danger level affect bystander intervention in real-life conflicts? Social Psychological and Personality Science 13: 795-802: 80 CCTV conflicts, first intervention a mean 92 s in, odds x19 in 5-s slices with aggression; 148 aggressive acts coded', u: 'https://pure.uva.nl/ws/files/99842199/19485506211042683.pdf' },
  liebst2020: { t: 'Liebst, Philpot, Levine & Lindegaard (2020), Cross-national CCTV footage shows low victimization risk for bystander interveners in public conflicts, Psychology of Violence: 12 of 337 de-escalating interveners (3.6%) physically harmed, mostly one hit or a few shoves', u: 'https://eprints.lancs.ac.uk/146764/1/Postprint_Liebst_Philpot_Levine_Lindegaard_2020_.pdf' },
}, {
  // timing (second-hand measured and estimates; Game Developer and the research notes)
  hit_pause: S(10, 'frames', 'gamedev_combat', 'typical hit pause in action games at 60 fps (167 ms): the ceiling of the hit-stop here'),
  arkham_counter: S(45, 'frames', 'gamedev_combat', 'Arkham Asylum counter window, middle of the 40-50 frames reported'),
  hitstop_light: C(5, 'frames', 'gamedev_combat', 'ESTIMATE: hit-stop on a light hit (research notes: 3-6 frames, 50-100 ms)', [3, 6]),
  hitstop_heavy: C(9, 'frames', 'gamedev_combat', 'ESTIMATE: hit-stop on a heavy hit (research notes: 8-10 frames)', [8, 10]),
  counter_window: C(0.75, 's', 'gamedev_combat', 'ESTIMATE: an opponent\'s telegraphed wind-up, during which a fresh block press counters (0.7-0.8 s at 60 fps, Arkham-like)', [0.7, 0.8]),
  knockdown_s: C(0.8, 's', 'gamedev_combat', 'ESTIMATE: from the blow to lying on the ground', [0.6, 1.0]),
  getup_s: C(1.25, 's', 'gamedev_combat', 'ESTIMATE: getting up from lying', [1.0, 1.5]),
  floor_s: C(1.2, 's', 'gamedev_combat', 'ESTIMATE: time lying before getting up after a punch (a car scales it with severity)', [0.5, 3]),
  jab_windup: C(0.16, 's', 'gamedev_combat', 'ESTIMATE: light punch start-up to contact', [0.1, 0.25]),
  jab_active: C(0.1, 's', 'gamedev_combat', 'ESTIMATE: light punch active frames', [0.05, 0.15]),
  jab_recover: C(0.28, 's', 'gamedev_combat', 'ESTIMATE: light punch recovery', [0.15, 0.4]),
  heavy_windup: C(0.34, 's', 'gamedev_combat', 'ESTIMATE: heavy punch start-up (cross or hook)', [0.25, 0.5]),
  heavy_active: C(0.12, 's', 'gamedev_combat', 'ESTIMATE: heavy punch active frames', [0.08, 0.2]),
  heavy_recover: C(0.5, 's', 'gamedev_combat', 'ESTIMATE: heavy punch recovery', [0.35, 0.7]),
  shove_windup: C(0.22, 's', 'gamedev_combat', 'ESTIMATE: shove start-up', [0.15, 0.35]),
  shove_recover: C(0.45, 's', 'gamedev_combat', 'ESTIMATE: shove recovery', [0.3, 0.6]),
  dodge_s: C(0.4, 's', 'gamedev_combat', 'ESTIMATE: a slip or side-step, head out of the line for most of it', [0.3, 0.6]),
  block_counter_s: C(0.45, 's', 'gamedev_combat', 'ESTIMATE: the counter blow after a successful counter', [0.3, 0.6]),
  stagger_light_s: C(0.35, 's', 'gamedev_combat', 'ESTIMATE: hit reaction after a light hit', [0.25, 0.5]),
  stagger_heavy_s: C(0.65, 's', 'gamedev_combat', 'ESTIMATE: hit reaction after a heavy hit', [0.4, 0.9]),
  // reach and volumes (measured on the baked clips: the fist at contact, ahead of the feet)
  reach_jab: C(0.62, 'm', 'gamedev_combat', 'ESTIMATE: fist ahead of the feet at contact, light punch (the baked jab reaches 0.58 m for women, 0.67 m for men)', [0.5, 0.75]),
  reach_heavy: C(0.58, 'm', 'gamedev_combat', 'ESTIMATE: fist ahead of the feet at contact, heavy punch (the baked cross reaches 0.51 and 0.59 m)', [0.45, 0.75]),
  fist_r: C(0.1, 'm', 'gamedev_combat', 'ESTIMATE: radius of the fist volume', [0.06, 0.14]),
  body_r: C(0.2, 'm', 'gamedev_combat', 'ESTIMATE: radius of the head and torso volume', [0.15, 0.28]),
  dodge_shift: C(0.38, 'm', 'gamedev_combat', 'ESTIMATE: how far a slip moves the head out of the line', [0.25, 0.5]),
  // balance and stamina (no health bar)
  poise_light: C(0.3, '', 'gamedev_combat', 'ESTIMATE: balance lost to a light hit (1 = steady; 0 or below = knocked down)', [0.15, 0.45]),
  poise_heavy: C(0.55, '', 'gamedev_combat', 'ESTIMATE: balance lost to a heavy hit', [0.4, 0.8]),
  block_chip: C(0.2, '', 'gamedev_combat', 'ESTIMATE: share of a blocked blow\'s balance loss that still gets through', [0.1, 0.4]),
  balance_regen: C(0.35, '1/s', 'gamedev_combat', 'ESTIMATE: balance recovered per second', [0.2, 0.6]),
  stamina_punch: C(0.05, '', 'gamedev_combat', 'ESTIMATE: stamina a punch costs (heavy twice)', [0.02, 0.1]),
  stamina_hit: C(0.1, '', 'gamedev_combat', 'ESTIMATE: stamina lost to a hit taken', [0.05, 0.2]),
  stamina_regen: C(0.05, '1/s', 'gamedev_combat', 'ESTIMATE: stamina recovered per second', [0.02, 0.1]),
  giveup_knockdowns: C(2, '', 'gamedev_combat', 'ESTIMATE: an islander gives up after this many knock-downs', [1, 3]),
  flee_stamina: C(0.25, '', 'gamedev_combat', 'ESTIMATE: an islander with less stamina than this gives up after a knock-down', [0.1, 0.4]),
  // the two leads differ slightly
  lena_speed: C(1.1, '', 'gamedev_combat', 'ESTIMATE: Lena\'s timing rate (start-up and recovery divided by it)', [1.0, 1.2]),
  lena_power: C(0.9, '', 'gamedev_combat', 'ESTIMATE: Lena\'s balance damage factor', [0.8, 1.0]),
  nico_speed: C(0.95, '', 'gamedev_combat', 'ESTIMATE: Nico\'s timing rate', [0.85, 1.0]),
  nico_power: C(1.15, '', 'gamedev_combat', 'ESTIMATE: Nico\'s balance damage factor', [1.0, 1.3]),
  // islanders
  npc_fightback: C(0.6, '', 'gamedev_combat', 'ESTIMATE: chance an islander who is hit fights back (else gives up and flees)', [0.3, 0.9]),
  npc_attack_gap: C(1.5, 's', 'gamedev_combat', 'ESTIMATE: mean time between an islander\'s attacks', [0.8, 2.5]),
  npc_block: C(0.35, '', 'gamedev_combat', 'ESTIMATE: chance an islander raises a block against a punch he sees coming', [0.1, 0.6]),
  // Bebè, the one named opponent (m05's lane, m09's breakwater): a big man who hits hard and often, and winds up slowly
  bebe_power: C(1.6, '', 'gamedev_combat', 'ESTIMATE: balance damage factor of Bebè (a big man: a cross costs Nico 0.88 of his balance)', [1.3, 2.0]),
  bebe_gap: C(0.9, 's', 'gamedev_combat', 'ESTIMATE: mean time between the attacks of Bebè (an unguarded Nico loses balance faster than he regains it)', [0.7, 1.2]),
  bebe_block: C(0.5, '', 'gamedev_combat', 'ESTIMATE: chance Bebè raises a block against a punch he sees coming', [0.35, 0.6]),
  bebe_reach: C(0.08, 'm', 'gamedev_combat', 'ESTIMATE: reach of Bebè beyond the baked punch', [0, 0.12]),
  bebe_speed: C(0.9, '', 'gamedev_combat', 'ESTIMATE: timing rate of Bebè (slower wind-ups leave the counter windows open)', [0.85, 1.0]),
  engage_dist: C(0.78, 'm', 'gamedev_combat', 'ESTIMATE: distance an islander keeps from his opponent (inside a jab plus both volumes)', [0.65, 1.0]),
  lock_range: C(4, 'm', 'gamedev_combat', 'ESTIMATE: lock-on reach', [3, 6]),
  lock_cone: C(70, 'deg', 'gamedev_combat', 'ESTIMATE: lock-on half-angle in front', [45, 90]),
  // bystanders (CCTV of 219 real conflicts, and of 80 for timing)
  intervene_any: S(0.909, '', 'philpot2020', 'share of conflicts in which at least one bystander intervened'),
  interveners_mean: S(3.76, 'people', 'philpot2020', 'mean interveners per conflict (all 219 clips; SD interveners_sd)'),
  interveners_sd: S(3.01, 'people', 'philpot2020', 'SD of interveners per conflict'),
  intervene_or: S(1.10, '', 'philpot2020', 'odds of intervention multiply by this per extra bystander'),
  first_intervene_s: S(92, 's', 'lindegaard2022', 'mean time from the start of a conflict to the first intervention'),
  aggression_or: S(19, '', 'lindegaard2022', 'odds of intervention in a 5-s slice with aggression over one without'),
  aggression_acts: S(1.85, 'acts', 'lindegaard2022', 'aggressive acts per conflict (21 + 115 + 12 coded over 80 conflicts)'),
  slice_s: S(5, 's', 'lindegaard2022', 'the coding\'s time slice'),
  peacemaker_hurt: S(0.036, '', 'liebst2020', 'share of de-escalating interveners physically harmed (12 of 337)'),
  intervener_gap: C(3, 's', 'philpot2020', 'ESTIMATE: mean time between one intervener stepping in and the next', [1, 8]),
  separate_s: C(6, 's', 'philpot2020', 'ESTIMATE: how long interveners hold the two apart', [3, 15]),
  calm_prob: C(0.7, '', 'philpot2020', 'ESTIMATE: chance an islander stops fighting once separated', [0.4, 0.9]),
  // the grapple (police) and falls
  tackle_s: C(0.7, 's', 'gamedev_combat', 'ESTIMATE: an officer\'s tackle, lunge to the target on the ground', [0.5, 1.0]),
  struggle_s: C(3.5, 's', 'gamedev_combat', 'ESTIMATE: the struggle on the ground', [2, 6]),
  cuff_s: C(2.2, 's', 'gamedev_combat', 'ESTIMATE: putting the cuffs on a held person', [1.2, 4]),
  escape_npc: C(0.15, '', 'gamedev_combat', 'ESTIMATE: chance an islander wriggles free of the tackle', [0.05, 0.4]),
  escape_press: C(0.09, '', 'gamedev_combat', 'ESTIMATE: escape gained per key press by a struggling player', [0.05, 0.15]),
  escape_decay: C(0.3, '1/s', 'gamedev_combat', 'ESTIMATE: escape lost per second to the officer\'s hold', [0.1, 0.6]),
  fall_stagger_sev: C(0.3, '', 'gamedev_combat', 'ESTIMATE: below this severity a person hit by a car only staggers', [0.1, 0.5]),
  car_fall_speed: C(9, 'm/s', 'gamedev_combat', 'ESTIMATE: impact speed of a car at which a person falls hardest (severity 1; a slower touch scales down)', [6, 14]),
});

export const ST = { guard: 0, windup: 1, active: 2, recover: 3, block: 4, dodge: 5, stagger: 6, falling: 7, floor: 8, getup: 9, held: 10, yield: 11, flee: 12, counter: 13, separated: 14, done: 15 };
export const ST_NAMES = Object.keys(ST);
export const MOVE = { none: 0, jab: 1, cross: 2, hook: 3, shove: 4, counter: 5 };
export const EV = { hit: 1, block: 2, miss: 3, counter: 4, knockdown: 5, getup: 6, yield: 7, flee: 8, intervene: 9, separate: 10, hurt: 11, assault: 12, stagger: 13, resume: 14, fightback: 15 };
const FMAX = 8, EVMAX = 32, D2R = Math.PI / 180;
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// timing of a move for a fighter (seconds): [windup, active, recover]
export function moveTiming(move, speed = 1, telegraph = false) {
  const k = 1 / speed;
  switch (move) {
    case MOVE.jab: return [(telegraph ? pv('counter_window') : pv('jab_windup')) * (telegraph ? 1 : k), pv('jab_active'), pv('jab_recover') * k];
    case MOVE.cross: case MOVE.hook: return [(telegraph ? pv('counter_window') : pv('heavy_windup')) * (telegraph ? 1 : k), pv('heavy_active'), pv('heavy_recover') * k];
    case MOVE.shove: return [pv('shove_windup') * k, 0.1, pv('shove_recover') * k];
    case MOVE.counter: return [0.12, 0.1, pv('block_counter_s') - 0.22];
    default: return [0, 0, 0];
  }
}
const isHeavy = (m) => m === MOVE.cross || m === MOVE.hook || m === MOVE.counter;

// ---- hit volumes: the fist a sphere at reach ahead of the attacker at head height; the defender a vertical capsule
// (chest to crown) shifted sideways by a slip ----
const HEAD_Y = 1.35, CAP_Y0 = 1.05, CAP_Y1 = 1.68;   // the baked punches land at 1.33-1.39 m
export function fistAt(f, out) {
  const reach = (f.move === MOVE.jab ? pv('reach_jab') : pv('reach_heavy')) + (f.reach || 0), lat = f.move === MOVE.hook ? -0.12 : f.move === MOVE.jab ? 0.1 : -0.05;
  const sx = Math.sin(f.yaw), sz = Math.cos(f.yaw);
  out.x = f.x + sx * reach + sz * lat; out.z = f.z + sz * reach - sx * lat; out.y = f.move === MOVE.shove ? 1.25 : HEAD_Y; return out;
}
// distance from point p to the defender's capsule (minus nothing): the head moves with a dodge
export function capsuleDist(d, p) {
  let cx = d.x, cz = d.z, y0 = CAP_Y0, y1 = CAP_Y1;
  if (d.state === ST.dodge) { const k = Math.sin(Math.min(1, d.t / d.dur) * Math.PI), s = pv('dodge_shift') * k; cx += d.dodgeX * s; cz += d.dodgeZ * s; y1 -= 0.18 * k; }
  if (d.state === ST.falling || d.state === ST.floor || d.state === ST.getup || d.state === ST.held) { y0 = 0; y1 = 0.35; }
  const y = Math.max(y0, Math.min(y1, p.y));
  return Math.hypot(p.x - cx, p.y - y, p.z - cz);
}

// ---- bystanders ----
// chance at least one of `present` intervenes: the measured 90.9% at the measured mean count, odds x1.10 per extra
export function pIntervene(present) {
  const p0 = pv('intervene_any'), odds = p0 / (1 - p0) * Math.pow(pv('intervene_or'), present - pv('bystanders'));
  return present <= 0 ? 0 : odds / (1 + odds);
}
// interveners given that someone intervenes: 1 + a negative binomial whose mean and spread reproduce the measured
// per-conflict mean and SD (3.76, 3.01) once the 9.1% of conflicts with nobody are included
function gammaDraw(rng, k) {   // Marsaglia-Tsang (k >= 1; boosted below 1)
  if (k < 1) return gammaDraw(rng, k + 1) * Math.pow(Math.max(1e-12, rng.next()), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { const x = rng.normal(), v0 = 1 + c * x; if (v0 <= 0) continue; const v = v0 * v0 * v0, u = rng.next(); if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
}
function poisson(rng, lam) { if (lam > 30) return Math.max(0, Math.round(lam + Math.sqrt(lam) * rng.normal())); const L = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= rng.next(); } while (p > L); return k - 1; }
export function intervenerMoments() {
  const p = pv('intervene_any'), m = pv('interveners_mean'), sd = pv('interveners_sd');
  const m1 = m / p, e2 = (sd * sd + m * m) / p, v1 = e2 - m1 * m1;   // given at least one
  const mu = m1 - 1, q = Math.min(0.95, mu / v1), r = mu * q / (1 - q);   // NB(r, q) for the extra interveners
  return { m1, v1, mu, r, q };
}
export function bystanderPlan(rng, present) {
  const will = rng.next() < pIntervene(present);
  if (!will) return { will, count: 0 };
  const { r, q } = intervenerMoments(), lam = gammaDraw(rng, r) * (1 - q) / q;
  return { will, count: Math.max(1, Math.min(Math.max(1, present), 1 + poisson(rng, lam))) };
}
// first intervention: a hazard that is x19 in a 5-s slice with aggression; its base is solved so that conflicts with
// the measured density of aggression (1.85 acts in a mean 3.3 min, one act per slice) see the first intervention a
// mean 92 s in
export function realAggressionShare() { return Math.min(1, pv('aggression_acts') / (pv('conflict_min') * 60 / pv('slice_s'))); }
let hz = null;
export function meanFirstIntervention(h0, a = realAggressionShare()) {
  // slices of 5 s, each with aggression at chance a: the expected time to the first intervention under the hazard
  const s = pv('slice_s'), k = pv('aggression_or'), p0 = Math.exp(-h0 * s), p1 = Math.exp(-k * h0 * s), P = (1 - a) * p0 + a * p1;
  return ((1 - a) * (1 - p0) / h0 + a * (1 - p1) / (k * h0)) / (1 - P);
}
export function baseHazard() {
  const key = pv('first_intervene_s') + ':' + pv('aggression_or') + ':' + realAggressionShare() + ':' + pv('slice_s');
  if (hz && hz.key === key) return hz.v;
  let lo = 1e-6, hi = 1; for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); if (meanFirstIntervention(m) > pv('first_intervene_s')) lo = m; else hi = m; }
  hz = { key, v: Math.sqrt(lo * hi) }; return hz.v;
}
export function firstInterventionHazard(aggression) { return baseHazard() * (aggression ? pv('aggression_or') : 1); }

// ---- the fight ----
// a named opponent's own values for F.add({ fighter }) (only Bebè so far)
export const fighterSpec = (id) => (id === 'bebe' ? { power: pv('bebe_power'), gap: pv('bebe_gap'), block: pv('bebe_block'), reach: pv('bebe_reach'), speed: pv('bebe_speed') } : null);
export function createFight({ seed = 1, bystanders = null } = {}) {
  const rng = makeRng(seed * 2654435761 % 4294967291 + 11);
  const fighters = [];
  for (let i = 0; i < FMAX; i++) fighters.push({ i, on: false, side: 'npc', who: null, x: 0, z: 0, yaw: 0, state: ST.guard, t: 0, dur: 0, move: MOVE.none, hitDone: false, blocked: false,
    stamina: 1, balance: 1, knockdowns: 0, speed: 1, power: 1, gap: 0, blockP: -1, reach: 0, blockHeld: false, blockPressT: -9, dodgeX: 0, dodgeZ: 0, target: -1, hitstop: 0, aiT: 1, mx: 0, mz: 0, face: 0, prone: false,
    fightback: true, gaveUp: false, strafe: 1, queued: 0, telegraph: false, hits: 0, landed: 0, aggressor: false, timing: [0, 0, 0], stats: { punches: 0, hits: 0, blocks: 0, counters: 0, dodges: 0 } });
  const events = []; for (let i = 0; i < EVMAX; i++) events.push({ type: 0, a: -1, b: -1, x: 0, z: 0, move: 0, heavy: false, n: 0 });
  const present = bystanders === null ? pv('bystanders') : bystanders;
  const plan = bystanderPlan(rng, present);
  const conflict = { present, will: plan.will, count: plan.count, t: 0, firstAt: -1, joined: 0, nextJoin: 0, separatedT: -1, sliceAggro: false, sliceT: 0, aggroNow: false, assaultReported: false, injuryReported: false, intervenerHurt: 0 };
  const F = { fighters, events, nEvents: 0, conflict, rng, simT: 0 };
  function emit(type, a = -1, b = -1, move = 0, heavy = false) {
    if (F.nEvents >= EVMAX) return null;
    const e = events[F.nEvents++]; e.type = type; e.a = a; e.b = b; e.move = move; e.heavy = heavy; const f = a >= 0 ? fighters[a] : null; e.x = f ? f.x : 0; e.z = f ? f.z : 0; e.n = 0; return e;
  }
  function setState(f, s, dur = 0) { f.state = s; f.t = 0; f.dur = dur; }
  F.add = ({ side = 'npc', who = null, x = 0, z = 0, yaw = 0, target = -1, fightback = null, fighter = null } = {}) => {
    const f = fighters.find((g) => !g.on); if (!f) return null;
    f.on = true; f.side = side; f.who = who; f.x = x; f.z = z; f.yaw = yaw; f.face = yaw; setState(f, ST.guard); f.move = MOVE.none; f.stamina = 1; f.balance = 1; f.knockdowns = 0; f.prone = false;
    f.speed = who === 'Lena' ? pv('lena_speed') : who === 'Nico' ? pv('nico_speed') : 1; f.power = who === 'Lena' ? pv('lena_power') : who === 'Nico' ? pv('nico_power') : 1;
    // a named opponent's own values (fighterSpec): power, speed, attack gap, block chance, extra reach
    f.gap = 0; f.blockP = -1; f.reach = 0; if (fighter) { if (fighter.power) f.power = fighter.power; if (fighter.speed) f.speed = fighter.speed; f.gap = fighter.gap || 0; f.blockP = fighter.block === undefined ? -1 : fighter.block; f.reach = fighter.reach || 0; }
    f.target = target; f.hitstop = 0; f.aiT = 0.6 + rng.next() * (f.gap || pv('npc_attack_gap')); f.blockHeld = false; f.blockPressT = -9; f.mx = f.mz = 0; f.queued = 0; f.telegraph = false; f.hits = 0; f.landed = 0; f.aggressor = false;
    f.gaveUp = false; f.fightback = fightback === null ? rng.next() < pv('npc_fightback') : fightback; f.strafe = rng.next() < 0.5 ? 1 : -1;
    for (const k in f.stats) f.stats[k] = 0;
    return f;
  };
  F.remove = (f) => { f.on = false; for (const g of fighters) if (g.target === f.i) g.target = -1; };
  F.place = (f, x, z, yaw) => { f.x = x; f.z = z; f.yaw = yaw; };
  F.active = () => { let n = 0; for (const f of fighters) if (f.on && f.side === 'npc' && f.state !== ST.flee && f.state !== ST.done && f.state !== ST.yield) n++; return n; };
  const canAct = (f) => f.state === ST.guard || f.state === ST.block || (f.state === ST.recover && f.t > f.dur * 0.6);
  function startMove(f, move) {
    const tel = f.side === 'npc' && move !== MOVE.shove && move !== MOVE.counter;
    f.timing = moveTiming(move, f.speed, tel); f.move = move; f.hitDone = false; f.telegraph = tel; setState(f, ST.windup, f.timing[0]);
    f.stamina = Math.max(0, f.stamina - pv('stamina_punch') * (isHeavy(move) ? 2 : 1)); f.stats.punches++;
    conflict.aggroNow = true;
    // a defender who sees it coming may block (islanders); the player counters with a fresh press in the window
    const d = f.target >= 0 ? fighters[f.target] : null;
    if (d && d.on && d.side === 'npc' && f.side === 'player' && canAct(d) && d.fightback && rng.next() < (d.blockP >= 0 ? d.blockP : pv('npc_block'))) { setState(d, ST.block, f.timing[0] + f.timing[1] + 0.15); }
  }
  // the player's keys
  F.press = (f, key) => {
    if (!f.on) return;
    if (key === 'block') { f.blockPressT = F.simT; if (canAct(f) || f.state === ST.windup && f.t < 0.08) { f.move = MOVE.none; setState(f, ST.block, 0); } return; }
    if (key === 'dodgeL' || key === 'dodgeR' || key === 'dodgeB') {
      if (!canAct(f) && f.state !== ST.windup) return;
      const s = key === 'dodgeL' ? -1 : key === 'dodgeR' ? 1 : 0, fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
      // left of facing (sin, cos) is (cos, -sin)... right-handed with +y up: right = (-cos, sin)
      if (s) { f.dodgeX = -fz * s; f.dodgeZ = fx * s; } else { f.dodgeX = -fx; f.dodgeZ = -fz; }
      f.move = MOVE.none; setState(f, ST.dodge, pv('dodge_s')); f.stats.dodges++; return;
    }
    const mv = key === 'light' ? MOVE.jab : key === 'heavy' ? (f.queued++ % 2 ? MOVE.hook : MOVE.cross) : key === 'shove' ? MOVE.shove : 0;
    if (!mv) return;
    if (canAct(f)) startMove(f, mv);
  };
  function lockTarget(f) {
    // the nearest opponent in front within the lock range (anyone fighting on the other side)
    let best = -1, bd = pv('lock_range'); const cone = Math.cos(pv('lock_cone') * D2R), fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    for (const g of fighters) { if (!g.on || g === f || g.side === f.side || g.state === ST.done) continue; const dx = g.x - f.x, dz = g.z - f.z, d = Math.hypot(dx, dz); if (d > bd || d < 1e-6) continue; if ((dx * fx + dz * fz) / d < cone && d > 1.2) continue; bd = d; best = g.i; }
    return best;
  }
  const P = { x: 0, y: 0, z: 0 };
  function resolve(a) {
    const d = a.target >= 0 ? fighters[a.target] : null; a.hitDone = true;
    if (!d || !d.on || d.state === ST.done) { emit(EV.miss, a.i, -1, a.move); return; }
    if (d.state === ST.falling || d.state === ST.floor || d.state === ST.getup) { emit(EV.miss, a.i, d.i, a.move); return; }   // nobody hits a person on the ground
    fistAt(a, P);
    const reachOk = a.move === MOVE.counter ? Math.hypot(d.x - a.x, d.z - a.z) < 1.4 : capsuleDist(d, P) < pv('fist_r') + pv('body_r');
    if (!reachOk) { emit(EV.miss, a.i, d.i, a.move); return; }
    conflict.aggroNow = true;
    const heavy = isHeavy(a.move), front = Math.cos(wrap(Math.atan2(a.x - d.x, a.z - d.z) - d.yaw)) > Math.cos(70 * D2R);
    if (a.move === MOVE.shove) {
      // a shove goes through a block: pushes back, staggers lightly
      emit(EV.hit, a.i, d.i, a.move, false); d.balance -= 0.15; d.move = MOVE.none; setState(d, ST.stagger, pv('stagger_light_s')); d.hitstop = pv('hitstop_light') / 60; a.hitstop = d.hitstop; d.pushX = Math.sin(a.yaw); d.pushZ = Math.cos(a.yaw);
      return;
    }
    if (d.state === ST.block && front && a.move !== MOVE.counter) {
      d.balance -= (heavy ? pv('poise_heavy') : pv('poise_light')) * a.power * pv('block_chip'); d.stats.blocks++;
      emit(EV.block, a.i, d.i, a.move, heavy); a.hitstop = d.hitstop = pv('hitstop_light') / 60; return;
    }
    // landed
    d.balance -= (heavy ? pv('poise_heavy') : pv('poise_light')) * a.power; d.stamina = Math.max(0, d.stamina - pv('stamina_hit'));
    a.stats.hits++; a.landed++; d.hits++;
    const hs = (heavy ? pv('hitstop_heavy') : pv('hitstop_light')) / 60; a.hitstop = hs; d.hitstop = hs;
    const e = emit(EV.hit, a.i, d.i, a.move, heavy); if (e) e.x = d.x, e.z = d.z;
    if (a.side === 'player' && d.side === 'npc') {
      if (!conflict.assaultReported) { conflict.assaultReported = true; a.aggressor = !d.aggressor; emit(EV.assault, a.i, d.i, a.move, heavy); }
      if (d.state !== ST.windup && d.fightback === false && d.knockdowns === 0 && d.state !== ST.yield) { /* will yield after the reaction */ }
    }
    d.move = MOVE.none; d.pushX = Math.sin(a.yaw); d.pushZ = Math.cos(a.yaw);
    if (d.balance <= 0) knockDown(d, d.pushX, d.pushZ);
    else setState(d, ST.stagger, heavy ? pv('stagger_heavy_s') : pv('stagger_light_s'));
  }
  function knockDown(d, dx, dz) {
    d.move = MOVE.none; d.knockdowns++; d.prone = false; setState(d, ST.falling, pv('knockdown_s')); d.fallX = dx; d.fallZ = dz;
    emit(EV.knockdown, d.i, -1, 0, true);
    if (d.side === 'npc' && conflict.assaultReported && !conflict.injuryReported) { conflict.injuryReported = true; const e = emit(EV.assault, d.target, d.i, 0, true); if (e) e.n = 1; }
  }
  F.knockDown = (f, dx, dz) => knockDown(f, dx, dz);
  function npcThink(f, dt) {
    const d = f.target >= 0 ? fighters[f.target] : null;
    f.mx = 0; f.mz = 0;
    if (!d || !d.on) return;
    const dx = d.x - f.x, dz = d.z - f.z, dist = Math.hypot(dx, dz) || 1e-6, ux = dx / dist, uz = dz / dist;
    f.face = Math.atan2(dx, dz);
    if (f.state === ST.yield || f.state === ST.flee) return;
    if (!f.fightback) return;
    if (f.state === ST.guard || f.state === ST.block) {
      const want = pv('engage_dist');
      if (dist > want + 0.08) { const k = Math.min(1, (dist - want) / 1.5 + 0.3); f.mx = ux * k; f.mz = uz * k; }
      else if (dist < want - 0.2) { f.mx = -ux * 0.5; f.mz = -uz * 0.5; }
      else { f.mx = -uz * f.strafe * 0.25; f.mz = ux * f.strafe * 0.25; if (rng.next() < dt * 0.3) f.strafe = -f.strafe; }
      if (f.state === ST.block && f.t > 0.6) setState(f, ST.guard);
      f.aiT -= dt * (0.5 + f.stamina * 0.5);
      const downD = d.state === ST.falling || d.state === ST.floor || d.state === ST.getup;
      if (f.aiT <= 0 && !downD && dist < want + 0.45 && conflict.separatedT < 0) {
        f.aiT = (f.gap || pv('npc_attack_gap')) * (0.5 + rng.next());
        startMove(f, rng.next() < 0.55 ? MOVE.jab : MOVE.cross);
      }
    }
  }
  F.step = (dt) => {
    F.nEvents = 0; F.simT += dt; conflict.t += dt;
    for (const f of fighters) {
      if (!f.on) continue;
      if (f.side === 'player' && f.state !== ST.held) { const t = lockTarget(f); if (t >= 0) f.target = t; }
      if (f.hitstop > 0) { f.hitstop -= dt; continue; }
      f.t += dt;
      f.balance = Math.min(1, f.balance + pv('balance_regen') * dt * (f.state === ST.guard || f.state === ST.block ? 1 : 0.3));
      f.stamina = Math.min(1, f.stamina + pv('stamina_regen') * dt);
      switch (f.state) {
        case ST.windup:
          // the player's counter: a fresh block press while an islander telegraphs at them
          if (f.telegraph && f.target >= 0) { const d = fighters[f.target]; if (d.on && d.side === 'player' && d.blockPressT > F.simT - f.t - 1e-6 && d.blockPressT >= F.simT - pv('counter_window') && (d.state === ST.block || d.state === ST.guard)) {
            d.stats.counters++; emit(EV.counter, d.i, f.i, MOVE.counter, true); f.move = MOVE.none; setState(f, ST.stagger, pv('stagger_heavy_s')); d.target = f.i; d.timing = moveTiming(MOVE.counter); d.move = MOVE.counter; d.hitDone = false; d.telegraph = false; setState(d, ST.windup, d.timing[0]); d.blockPressT = -9; break; } }
          if (f.t >= f.dur) setState(f, ST.active, f.timing[1]);
          break;
        case ST.active: if (!f.hitDone) resolve(f); if (f.t >= f.dur && f.state === ST.active) setState(f, ST.recover, f.timing[2]); break;
        case ST.recover: if (f.t >= f.dur) { f.move = MOVE.none; setState(f, f.side === 'player' && f.blockHeld ? ST.block : ST.guard); } break;
        case ST.block: if (f.side === 'player' && !f.blockHeld && f.t > 0.12) setState(f, ST.guard); break;
        case ST.dodge: if (f.t >= f.dur) setState(f, ST.guard); break;
        case ST.stagger:
          if (f.t >= f.dur) {
            if (f.side === 'npc' && f.gaveUp) { setState(f, ST.flee); emit(EV.flee, f.i); }   // hit after giving up: runs
            else if (f.side === 'npc' && !f.fightback && f.knockdowns === 0) { f.gaveUp = true; setState(f, ST.yield, 1.6); emit(EV.yield, f.i); }
            else { setState(f, ST.guard); if (f.side === 'npc' && f.fightback && f.hits === 1 && f.landed === 0) emit(EV.fightback, f.i); }
          }
          break;
        case ST.falling: if (f.t >= f.dur) setState(f, ST.floor, f.floorDur || pv('floor_s')); break;
        case ST.floor: if (f.t >= f.dur) { setState(f, ST.getup, pv('getup_s')); f.floorDur = 0; } break;
        case ST.getup:
          if (f.t >= f.dur) {
            f.balance = 1; f.prone = false; emit(EV.getup, f.i);
            if (f.side === 'npc' && f.target >= 0 && (f.gaveUp || f.knockdowns >= pv('giveup_knockdowns') || f.stamina < pv('flee_stamina') || !f.fightback)) { f.gaveUp = true; setState(f, ST.yield, 1.6); emit(EV.yield, f.i); }
            else setState(f, f.side === 'npc' && f.target < 0 ? ST.done : ST.guard);
          }
          break;
        case ST.yield: if (f.t >= f.dur) { setState(f, ST.flee); emit(EV.flee, f.i); } break;
        case ST.separated: if (f.t >= f.dur) { const calm = f.side === 'npc' && rng.next() < pv('calm_prob'); if (calm) { f.gaveUp = true; setState(f, ST.yield, 1.2); emit(EV.yield, f.i); } else { setState(f, ST.guard); emit(EV.resume, f.i); } } break;
        default: break;
      }
      if (f.side === 'npc') npcThink(f, dt);
    }
    // the bystanders: someone may step in; the chance spikes while blows are thrown
    if (conflict.t - conflict.sliceT >= pv('slice_s')) { conflict.sliceT = conflict.t; conflict.sliceAggro = conflict.aggroNow; conflict.aggroNow = false; }
    const fighting = F.active() > 0;
    if (conflict.will && conflict.firstAt < 0 && fighting) {
      const h = firstInterventionHazard(conflict.aggroNow || conflict.sliceAggro);
      if (rng.next() < 1 - Math.exp(-h * dt)) { conflict.firstAt = conflict.t; conflict.joined = 1; conflict.nextJoin = conflict.t + gap(); emit(EV.intervene, -1, -1, 0, false).n = 1; separate(); }
    } else if (conflict.firstAt >= 0 && conflict.joined < conflict.count && conflict.t >= conflict.nextJoin) {
      conflict.joined++; conflict.nextJoin = conflict.t + gap(); const e = emit(EV.intervene, -1, -1, 0, false); if (e) e.n = conflict.joined;
      if (rng.next() < pv('peacemaker_hurt')) { conflict.intervenerHurt++; const h = emit(EV.hurt, -1, -1); if (h) h.n = conflict.joined; }
    }
  };
  const gap = () => -Math.log(Math.max(1e-9, rng.next())) * pv('intervener_gap');
  function separate() {
    conflict.separatedT = conflict.t;
    if (rng.next() < pv('peacemaker_hurt')) { conflict.intervenerHurt++; const h = emit(EV.hurt, -1, -1); if (h) h.n = 1; }
    for (const f of fighters) {
      if (!f.on || f.state === ST.flee || f.state === ST.done || f.state === ST.yield) continue;
      if (f.state === ST.falling || f.state === ST.floor || f.state === ST.getup) continue;
      f.move = MOVE.none; setState(f, ST.separated, pv('separate_s')); emit(EV.separate, f.i);
    }
  }
  F.separate = separate;
  return F;
}

// ---- the police grapple: tackle, struggle on the ground, cuffs ----
export const GRAPPLE = { tackle: 0, struggle: 1, cuff: 2, done: 3 };
export function createGrapple({ seed = 1, player = false } = {}) {
  const rng = makeRng(seed * 40503 + 7);
  const g = { phase: GRAPPLE.tackle, t: 0, escape: 0, result: null, player, willEscape: !player && rng.next() < pv('escape_npc'), presses: 0 };
  g.step = (dt, presses = 0) => {
    if (g.result) return g.result;
    g.t += dt;
    if (g.phase === GRAPPLE.tackle && g.t >= pv('tackle_s')) { g.phase = GRAPPLE.struggle; g.t = 0; }
    else if (g.phase === GRAPPLE.struggle) {
      if (g.player) { g.presses += presses; g.escape = Math.max(0, g.escape + presses * pv('escape_press') - pv('escape_decay') * dt); if (g.escape >= 1) { g.result = 'escaped'; g.phase = GRAPPLE.done; return g.result; } }
      else g.escape = g.willEscape ? Math.min(1, g.t / pv('struggle_s')) : Math.min(0.6, g.t / pv('struggle_s') * 0.6);
      if (g.t >= pv('struggle_s')) { if (g.willEscape) { g.result = 'escaped'; g.phase = GRAPPLE.done; return g.result; } g.phase = GRAPPLE.cuff; g.t = 0; }
    } else if (g.phase === GRAPPLE.cuff && g.t >= pv('cuff_s')) { g.result = 'cuffed'; g.phase = GRAPPLE.done; }
    return g.result;
  };
  return g;
}

// ---- a fall (a car, a shove off balance): below the stagger severity only a stagger; else down, lying for longer
// the harder the hit, and up again ----
export const carSeverity = (speed) => Math.max(0, Math.min(1, speed / pv('car_fall_speed')));
export function fallPlan(severity) {
  const s = Math.max(0, Math.min(1, severity));
  if (s < pv('fall_stagger_sev')) return { stagger: true, fall: 0, floor: 0, getup: 0 };
  return { stagger: false, fall: pv('knockdown_s'), floor: pv('floor_s') * (0.6 + 1.6 * s), getup: pv('getup_s') };
}
