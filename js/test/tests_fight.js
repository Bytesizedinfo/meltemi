// Fight tests: timing windows and hit-stop against the second-hand measured figures (Game Developer) and the labelled
// estimates; hit volumes; a scripted duel with knock-downs and get-ups in the registered durations; bystanders who
// step in at the CCTV rates (Philpot et al. 2020; Lindegaard et al. 2022; Liebst et al. 2020); the grapple; falls; and
// the joint limits (CDC reference values) over every baked clip frame and every procedural overlay
// (js/sim/fight.js, js/render/overlays.js, assets/characters/anim_*_fight.glb).
import * as THREE from '../../vendor/three/build/three.module.js';
import { pv } from '../sim/params.js';
import { makeRng } from '../sim/rng.js';
import { createFight, createGrapple, fallPlan, carSeverity, moveTiming, fistAt, capsuleDist, pIntervene, bystanderPlan, intervenerMoments, baseHazard, firstInterventionHazard, realAggressionShare, ST, MOVE, EV, GRAPPLE } from '../sim/fight.js';
import { limitOf, swingTwist, createClipBank, rigOf, applyClip, applyPose, lean, wriggle, flinch, crumple, clampRig, limitReport, POSE_NAMES } from '../render/overlays.js';
import { near, within } from './util.js';

const FPS = 60;
// a duel: the player stands and punches on a script; the islander keeps his distance as the model asks
function runDuel({ seed = 1, who = 'Nico', script = 'mixed', seconds = 90, bystanders = 0 } = {}) {
  const F = createFight({ seed, bystanders });
  const p = F.add({ side: 'player', who, x: 0, z: 0, yaw: 0 }), n = F.add({ side: 'npc', x: 0, z: 0.9, yaw: Math.PI, target: p.i, fightback: true });
  p.target = n.i;
  const log = [], dt = 1 / FPS; let next = 0.5, k = 0, last = { p: p.state, n: n.state };
  for (let s = 0; s < seconds * FPS; s++) {
    const t = s * dt;
    if (t >= next && (p.state === ST.guard || p.state === ST.block) && n.state !== ST.yield && n.state !== ST.flee) { F.press(p, script === 'light' ? 'light' : k++ % 3 === 2 ? 'heavy' : 'light'); next = t + 0.55; }
    // the islander moves as the model wants; both face each other
    if (n.state === ST.guard || n.state === ST.block || n.state === ST.flee || n.state === ST.yield) { n.x += n.mx * 1.3 * dt; n.z += n.mz * 1.3 * dt; }
    p.yaw = Math.atan2(n.x - p.x, n.z - p.z); if (n.state !== ST.flee) n.yaw = Math.atan2(p.x - n.x, p.z - n.z);
    F.step(dt);
    for (const [key, f] of [['p', p], ['n', n]]) if (f.state !== last[key]) { log.push({ t, who: key, from: last[key], to: f.state }); last[key] = f.state; }
    for (let i = 0; i < F.nEvents; i++) log.push({ t, ev: F.events[i].type, a: F.events[i].a, b: F.events[i].b });
    if (n.state === ST.flee && n.t > 1) break;
  }
  return { F, p, n, log };
}
// time spent in each consecutive state run of one fighter (a fall includes the hit-stop of the blow that caused it)
function spans(log, who, state) { const out = []; let t0 = null; for (const e of log) { if (e.who !== who) continue; if (e.to === state) t0 = e.t; else if (e.from === state && t0 !== null) { out.push(e.t - t0); t0 = null; } } return out; }

// ---- the baked clips, read without three's loader (Node and the page) ----
async function bytes(rel) {
  const url = new URL(rel, import.meta.url);
  if (typeof process !== 'undefined' && process.versions && process.versions.node) { const fs = await import('node:fs'); return new Uint8Array(fs.readFileSync(url)); }
  const r = await fetch(url); return new Uint8Array(await r.arrayBuffer());
}
function parseGlb(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl))), bo = 20 + jl + 8, bin = u8.subarray(bo, bo + dv.getUint32(20 + jl, true));
  const acc = (i) => { const a = json.accessors[i], bv = json.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]; const off = (bv.byteOffset || 0) + (a.byteOffset || 0); return new Float32Array(bin.slice(off, off + a.count * n * 4).buffer); };
  return { json, acc };
}
const glbCache = {};
async function fightGlb(sex) { return glbCache[sex] || (glbCache[sex] = parseGlb(await bytes(`../../assets/characters/anim_${sex}_fight.glb`))); }
// a three.js copy of the rig and clips (enough for the overlays: bones by name, rests, interpolants)
function buildRig(g) {
  const { json, acc } = g, nodes = json.nodes.map((n) => { const o = /^Bip0/.test(n.name || '') ? new THREE.Bone() : new THREE.Group(); o.name = n.name || ''; if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); if (n.extras) o.userData = n.extras; return o; });
  json.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])));
  const scene = new THREE.Group(); for (const i of json.scenes[0].nodes) scene.add(nodes[i]);
  const animations = json.animations.map((a) => new THREE.AnimationClip(a.name, -1, a.channels.map((c) => {
    const s = a.samplers[c.sampler], name = json.nodes[c.target.node].name, times = acc(s.input), vals = acc(s.output);
    return c.target.path === 'rotation' ? new THREE.QuaternionKeyframeTrack(name + '.quaternion', times, vals) : new THREE.VectorKeyframeTrack(name + '.position', times, vals);
  })));
  const bank = createClipBank({ scene, animations });
  const root = new THREE.Group(), model = scene.clone(true); root.add(model); root.updateMatrixWorld(true);
  return { bank, look: { root, model } };
}
// the bend of a hinge (knee, elbow): the angle between the bone and its parent (both along local +x in the Biped) and the
// normal of the plane it bends in, in the parent's frame
function bendOf(q, out) {
  const x = 1 - 2 * (q.y * q.y + q.z * q.z), y = 2 * (q.x * q.y + q.w * q.z), z = 2 * (q.x * q.z - q.w * q.y);   // (1,0,0) rotated by q
  out.ang = Math.acos(Math.max(-1, Math.min(1, x))) * 180 / Math.PI; const l = Math.hypot(y, z) || 1; out.ny = -z / l; out.nz = y / l; return out;
}
// the flexion side of each hinge: the Rocketbox run clip's own deepest bend
async function hingeAxes() {
  const { json, acc } = parseGlb(await bytes('../../assets/characters/anim_f.glb')), out = {}, b = {};
  const run = json.animations.find((a) => a.name === 'run');
  for (const bone of ['Bip01_L_Calf', 'Bip01_L_Forearm', 'Bip01_R_Calf', 'Bip01_R_Forearm']) {
    const ch = run.channels.find((c) => json.nodes[c.target.node].name === bone && c.target.path === 'rotation'), v = acc(run.samplers[ch.sampler].output);
    let best = null; for (let i = 0; i < v.length; i += 4) { bendOf({ x: v[i], y: v[i + 1], z: v[i + 2], w: v[i + 3] }, b); if (!best || b.ang > best.ang) best = { ...b }; }
    out[bone] = best;
  }
  return out;
}
const ROM = ['rom_elbow_flex', 'rom_forearm_turn', 'rom_shoulder_flex', 'rom_hip_flex', 'rom_knee_flex', 'rom_ankle_arc', 'rom_spine_seg', 'rom_neck', 'rom_clavicle', 'rom_shoulder_twist', 'rom_wrist', 'rom_twist_soft', 'rom_knee_twist', 'rom_digit'];

export const TESTS_FIGHT = [
  {
    name: 'fight_timing_windows', tag: 'S',
    covers: ['counter_window', 'arkham_counter', 'hit_pause', 'hitstop_light', 'hitstop_heavy', 'jab_windup', 'jab_active', 'jab_recover', 'heavy_windup', 'heavy_active', 'heavy_recover', 'shove_windup', 'shove_recover', 'block_counter_s'],
    run() {
      const ark = pv('arkham_counter'), cw = pv('counter_window') * FPS;
      // the window sits inside the 40-50 frames reported for Arkham (45 the middle); hit-stop inside the notes' ranges and under the typical pause
      const okWin = within(cw, 40, 50) && near(ark, 45, 5), okStop = within(pv('hitstop_light'), 3, 6) && within(pv('hitstop_heavy'), 8, 10) && pv('hitstop_heavy') <= pv('hit_pause');
      const jab = moveTiming(MOVE.jab), heavy = moveTiming(MOVE.cross), tel = moveTiming(MOVE.cross, 1, true), shove = moveTiming(MOVE.shove), ctr = moveTiming(MOVE.counter);
      const okMoves = jab[0] < heavy[0] && jab[2] < heavy[2] && tel[0] === pv('counter_window') && shove[0] > jab[0] && near(ctr[0] + ctr[1] + ctr[2], pv('block_counter_s'), 1e-9);
      // the counter: an islander's telegraphed punch; a fresh block press inside the window counters; one before it only blocks
      const trial = (pressAt) => {
        const F = createFight({ seed: 5, bystanders: 0 }), p = F.add({ side: 'player', x: 0, z: 0, yaw: 0 }), n = F.add({ side: 'npc', x: 0, z: 0.85, yaw: Math.PI, target: p.i, fightback: true });
        p.target = n.i; n.aiT = 0.01; let countered = false, hitP = false, blocked = false;
        for (let s = 0; s < 120; s++) { const t = s / FPS; if (Math.abs(t - pressAt) < 0.5 / FPS) { F.press(p, 'block'); p.blockHeld = true; } F.step(1 / FPS); for (let i = 0; i < F.nEvents; i++) { const e = F.events[i]; if (e.type === EV.counter) countered = true; if (e.type === EV.hit && e.b === p.i) hitP = true; if (e.type === EV.block && e.b === p.i) blocked = true; } }
        return { countered, hitP, blocked };
      };
      const inWin = trial(0.4), early = trial(0), none = trial(99);
      const okCounter = inWin.countered && !inWin.hitP && !early.countered && early.blocked && none.hitP && !none.countered;
      return { pass: okWin && okStop && okMoves && okCounter, info: { counterFrames: +cw.toFixed(1), hitstop: [pv('hitstop_light'), pv('hitstop_heavy'), pv('hit_pause')], jab, heavy: heavy.map((v) => +v.toFixed(2)), telegraph: +tel[0].toFixed(2), inWin, early, none } };
    },
  },
  {
    name: 'fight_hit_volumes', tag: 'V', covers: ['reach_jab', 'reach_heavy', 'fist_r', 'body_r', 'dodge_shift', 'dodge_s', 'block_chip'],
    run() {
      // a jab lands iff the defender's axis is within reach + fist + body (analytic: the fist at head height inside the capsule)
      const P = { x: 0, y: 0, z: 0 }, a = { x: 0, z: 0, yaw: 0, move: MOVE.jab }, lim = pv('reach_jab') + pv('fist_r') + pv('body_r');
      const lands = (d, state = ST.guard, t = 0) => { const df = { x: 0, z: d, yaw: Math.PI, state, t, dur: pv('dodge_s'), dodgeX: 1, dodgeZ: 0 }; fistAt(a, P); return capsuleDist(df, P) < pv('fist_r') + pv('body_r'); };
      const okReach = lands(lim - 0.02) && !lands(lim + 0.02);
      // a slip at its peak moves the head out of a jab that would have landed; at its start it has not yet
      const okDodge = lands(0.8) && !lands(0.8, ST.dodge, pv('dodge_s') / 2) && lands(0.8, ST.dodge, 0);
      // a blocked heavy from the front costs only the chip; from behind it lands whole
      const blockTrial = (behind) => { const F = createFight({ seed: 2, bystanders: 0 }), p = F.add({ side: 'player', x: 0, z: 0, yaw: 0 }), n = F.add({ side: 'npc', x: 0, z: 0.8, yaw: behind ? 0 : Math.PI, target: p.i, fightback: true });
        p.target = n.i; n.aiT = 99; F.step(0); n.state = ST.block; n.dur = 9; F.press(p, 'heavy'); let loss = 0;
        for (let s = 0; s < 40; s++) { if (n.state !== ST.stagger && n.state !== ST.falling) n.state = ST.block; const b0 = n.balance; F.step(1 / FPS); for (let i = 0; i < F.nEvents; i++) if (F.events[i].type === EV.block || F.events[i].type === EV.hit) loss = b0 - n.balance; }
        return loss; };
      const front = blockTrial(false), back = blockTrial(true);
      const okBlock = near(front, pv('poise_heavy') * pv('block_chip'), 0.01) && near(back, pv('poise_heavy'), 0.01);
      return { pass: okReach && okDodge && okBlock, info: { reachLimit: +lim.toFixed(3), okReach, okDodge, chipFront: +front.toFixed(3), lossBehind: +back.toFixed(3) } };
    },
  },
  {
    name: 'fight_scripted_duel', tag: 'F',
    covers: ['knockdown_s', 'getup_s', 'floor_s', 'poise_light', 'poise_heavy', 'balance_regen', 'stamina_punch', 'stamina_hit', 'stamina_regen', 'giveup_knockdowns', 'flee_stamina', 'stagger_light_s', 'stagger_heavy_s', 'npc_attack_gap', 'npc_block', 'engage_dist', 'npc_fightback', 'lena_speed', 'lena_power', 'nico_speed', 'nico_power'],
    run() {
      const d = runDuel({ seed: 3, who: 'Nico' });
      const falls = spans(d.log, 'n', ST.falling), floors = spans(d.log, 'n', ST.floor), ups = spans(d.log, 'n', ST.getup), dt = 1.5 / FPS;
      const okDur = falls.length >= 1 && falls.every((s) => within(s, pv('knockdown_s') - dt, pv('knockdown_s') + pv('hitstop_heavy') / FPS + dt)) && floors.every((s) => near(s, pv('floor_s'), dt)) && ups.every((s) => near(s, pv('getup_s'), dt));
      const gaveUp = d.log.some((e) => e.ev === EV.yield && e.a === d.n.i) && d.n.state === ST.flee;
      const okGiveUp = gaveUp && (d.n.knockdowns >= pv('giveup_knockdowns') || d.n.stamina < pv('flee_stamina'));
      const npcHits = d.log.filter((e) => e.ev === EV.hit && e.a === d.n.i).length, npcPunches = d.n.stats.punches;
      // Lena starts her punches sooner, Nico hits harder; an islander who does not fight back gives up after the first blow
      const lena = moveTiming(MOVE.jab, pv('lena_speed')), nico = moveTiming(MOVE.jab, pv('nico_speed'));
      const okLeads = lena[0] < nico[0] && pv('nico_power') > pv('lena_power');
      const F2 = createFight({ seed: 9, bystanders: 0 }), p2 = F2.add({ side: 'player', x: 0, z: 0, yaw: 0 }), n2 = F2.add({ side: 'npc', x: 0, z: 0.8, yaw: Math.PI, target: p2.i, fightback: false }); p2.target = n2.i;
      F2.press(p2, 'light'); for (let s = 0; s < 3 * FPS; s++) F2.step(1 / FPS);
      const okMeek = n2.state === ST.yield || n2.state === ST.flee;
      // over many seeded islanders the share who fight back is the registered one
      const r = makeRng(1); let fb = 0; for (let i = 0; i < 2000; i++) { const F = createFight({ seed: i + 1, bystanders: 0 }); if (F.add({ side: 'npc' }).fightback) fb++; }
      const okShare = near(fb / 2000, pv('npc_fightback'), 0.035);
      return { pass: okDur && okGiveUp && npcPunches > 0 && okLeads && okMeek && okShare, info: { falls: falls.map((s) => +s.toFixed(3)), floors: floors.map((s) => +s.toFixed(3)), getups: ups.map((s) => +s.toFixed(3)), knockdowns: d.n.knockdowns, gaveUp, npcPunches, npcHits, playerHits: d.p.stats.hits, okLeads, okMeek, fightback: fb / 2000, r: !!r } };
    },
  },
  {
    name: 'fight_lock_on', tag: 'F', covers: ['lock_range', 'lock_cone'],
    run() {
      // the player locks on to the nearest opponent in front within reach: not one behind, not one beyond the range
      const F = createFight({ seed: 1, bystanders: 0 }), p = F.add({ side: 'player', x: 0, z: 0, yaw: 0 });
      const ahead = F.add({ side: 'npc', x: 0.4, z: 2.5 }), behind = F.add({ side: 'npc', x: 0, z: -1.5 }), far = F.add({ side: 'npc', x: 0, z: pv('lock_range') + 0.5 });
      const side = F.add({ side: 'npc', x: 3, z: 3 * Math.tan((90 - pv('lock_cone') - 5) * Math.PI / 180) });
      for (const f of [ahead, behind, far, side]) { f.fightback = false; f.aiT = 99; }
      F.step(1 / FPS); const first = p.target;
      F.remove(ahead); p.target = -1; F.step(1 / FPS); const second = p.target;
      return { pass: first === ahead.i && second === -1, info: { first, ahead: ahead.i, second } };
    },
  },
  {
    name: 'fight_bystander_rate', tag: 'S', covers: ['intervene_any', 'interveners_mean', 'interveners_sd', 'intervene_or', 'bystanders'],
    run() {
      const rng = makeRng(77), N = 6000, n = pv('bystanders'); let any = 0, sum = 0, sq = 0;
      for (let i = 0; i < N; i++) { const p = bystanderPlan(rng, n); if (p.will) any++; sum += p.count; sq += p.count * p.count; }
      const share = any / N, mean = sum / N, sd = Math.sqrt(sq / N - mean * mean);
      const orRatio = (pIntervene(n + 1) / (1 - pIntervene(n + 1))) / (pIntervene(n) / (1 - pIntervene(n)));
      const m = intervenerMoments();
      const pass = near(share, pv('intervene_any'), 0.012) && near(mean, pv('interveners_mean'), 0.15) && near(sd, pv('interveners_sd'), 0.3) && near(orRatio, pv('intervene_or'), 1e-9) && pIntervene(5) < pIntervene(16) && pIntervene(30) > pIntervene(16);
      return { pass, info: { share: +share.toFixed(4), meanInterveners: +mean.toFixed(3), sd: +sd.toFixed(3), oddsRatio: +orRatio.toFixed(4), p5: +pIntervene(5).toFixed(3), p30: +pIntervene(30).toFixed(3), nb: { r: +m.r.toFixed(3), q: +m.q.toFixed(3) } } };
    },
  },
  {
    name: 'fight_first_intervention', tag: 'S', covers: ['first_intervene_s', 'aggression_or', 'aggression_acts', 'slice_s', 'conflict_min'],
    run() {
      // real conflicts: aggression in a share of 5-s slices (1.85 acts in 3.3 min); the first intervention a mean 92 s in
      const rng = makeRng(31), a = realAggressionShare(), slice = pv('slice_s'), N = 20000; let sum = 0;
      for (let i = 0; i < N; i++) { let t = 0; for (;;) { const ag = rng.next() < a, h = firstInterventionHazard(ag), u = -Math.log(Math.max(1e-12, rng.next())) / h; if (u < slice) { t += u; break; } t += slice; } sum += t; }
      const mean = sum / N, ratio = firstInterventionHazard(true) / firstInterventionHazard(false);
      // a fight in the game: blows all the time, so someone steps in within seconds
      const F = createFight({ seed: 4, bystanders: 16 }); let firsts = [];
      for (let k = 0; k < 300; k++) { const G = createFight({ seed: 100 + k, bystanders: 16 }); if (!G.conflict.will) continue; const p = G.add({ side: 'player', x: 0, z: 0, yaw: 0 }), n = G.add({ side: 'npc', x: 0, z: 0.85, yaw: Math.PI, target: p.i, fightback: true }); p.target = n.i;
        for (let s = 0; s < 120 * 10; s++) { if (p.state === ST.guard) G.press(p, 'light'); G.step(0.1); if (G.conflict.firstAt >= 0) { firsts.push(G.conflict.firstAt); break; } } }
      const inGame = firsts.reduce((x, y) => x + y, 0) / firsts.length, expect = 1 / firstInterventionHazard(true);
      return { pass: near(mean, pv('first_intervene_s'), 0.06 * pv('first_intervene_s')) && near(ratio, pv('aggression_or'), 1e-9) && within(a, 0.02, 0.1) && near(inGame, expect, 0.25 * expect) && !!F, info: { meanFirst: +mean.toFixed(1), aggressionShare: +a.toFixed(4), baseHazardPerS: +baseHazard().toFixed(5), inGameMean: +inGame.toFixed(1), inGameExpected: +expect.toFixed(1), fights: firsts.length } };
    },
  },
  {
    name: 'fight_peacemakers', tag: 'S', covers: ['peacemaker_hurt', 'intervener_gap', 'separate_s', 'calm_prob'],
    run() {
      let joined = 0, hurt = 0, calmed = 0, separations = 0, gaps = [], n = 0;
      for (let k = 0; n < 700 && k < 3000; k++) {
        const F = createFight({ seed: 500 + k, bystanders: 16 }); if (!F.conflict.will || F.conflict.count < 1) continue; n++;
        const p = F.add({ side: 'player', x: 0, z: 0, yaw: 0 }), q = F.add({ side: 'npc', x: 0, z: 0.85, yaw: Math.PI, target: p.i, fightback: true }); p.target = q.i;
        let lastJoin = -1, sepAt = -1;
        for (let s = 0; s < 900; s++) {
          if (p.state === ST.guard && F.conflict.firstAt < 0) F.press(p, 'light');
          F.step(0.1);
          for (let i = 0; i < F.nEvents; i++) { const e = F.events[i]; if (e.type === EV.intervene) { if (lastJoin >= 0) gaps.push(F.conflict.t - lastJoin); lastJoin = F.conflict.t; } if (e.type === EV.separate && e.a === q.i) { separations++; sepAt = F.conflict.t; } if (e.type === EV.yield && e.a === q.i && sepAt >= 0 && F.conflict.t - sepAt < pv('separate_s') + 0.3) calmed++; }
          if (F.conflict.joined >= F.conflict.count && F.conflict.firstAt >= 0 && F.conflict.t - F.conflict.firstAt > pv('separate_s') + 1) break;
        }
        joined += F.conflict.joined; hurt += F.conflict.intervenerHurt;
      }
      const share = hurt / joined, gapMean = gaps.reduce((a, b) => a + b, 0) / gaps.length, calmShare = calmed / separations;
      return { pass: near(share, pv('peacemaker_hurt'), 0.012) && near(gapMean, pv('intervener_gap'), 0.6) && near(calmShare, pv('calm_prob'), 0.06), info: { conflicts: n, interveners: joined, hurtShare: +share.toFixed(4), gapMean: +gapMean.toFixed(2), calmShare: +calmShare.toFixed(3), separations } };
    },
  },
  {
    name: 'fight_grapple_resolves', tag: 'F', covers: ['tackle_s', 'struggle_s', 'cuff_s', 'escape_npc', 'escape_press', 'escape_decay'],
    run() {
      let cuffed = 0, escaped = 0, other = 0, tCuff = 0; const N = 3000, dt = 1 / FPS;
      for (let i = 0; i < N; i++) { const g = createGrapple({ seed: i + 1 }); let r = null, t = 0; while (!r && t < 30) { r = g.step(dt); t += dt; } if (r === 'cuffed') { cuffed++; tCuff = t; } else if (r === 'escaped') escaped++; else other++; }
      const total = pv('tackle_s') + pv('struggle_s') + pv('cuff_s');
      // a player who struggles hard (8 presses a second) gets free; one who does not is cuffed
      const mash = (rate) => { const g = createGrapple({ seed: 1, player: true }); let r = null, t = 0, acc = 0; while (!r && t < 30) { acc += rate * dt; const k = Math.floor(acc); acc -= k; r = g.step(dt, k); t += dt; } return r; };
      const pass = other === 0 && near(escaped / N, pv('escape_npc'), 0.02) && near(tCuff, total, 2 * dt) && mash(8) === 'escaped' && mash(0) === 'cuffed' && mash(2) === 'cuffed';
      return { pass, info: { cuffed, escaped, other, escapeShare: +(escaped / N).toFixed(3), cuffAfter: +tCuff.toFixed(2), expected: +total.toFixed(2), mash8: mash(8), mash2: mash(2), mash0: mash(0) } };
    },
  },
  {
    name: 'fight_falls', tag: 'F', covers: ['fall_stagger_sev', 'car_fall_speed'],
    run() {
      const a = fallPlan(pv('fall_stagger_sev') - 0.05), b = fallPlan(0.5), c = fallPlan(1);
      const pass = a.stagger && !b.stagger && b.fall === pv('knockdown_s') && b.getup === pv('getup_s') && c.floor > b.floor && carSeverity(pv('car_fall_speed')) === 1 && fallPlan(carSeverity(1)).stagger && !fallPlan(carSeverity(5)).stagger;
      // a fighter knocked over from outside the fight (a car) goes down and gets up in the registered times
      const F = createFight({ seed: 1, bystanders: 0 }), f = F.add({ side: 'npc', x: 0, z: 0 }); F.knockDown(f, 1, 0); const seen = [];
      for (let s = 0; s < 6 * FPS; s++) { F.step(1 / FPS); if (seen[seen.length - 1] !== f.state) seen.push(f.state); }
      const okSeq = seen.join(',') === [ST.falling, ST.floor, ST.getup, ST.done].join(',');
      return { pass: pass && okSeq, info: { light: a, medium: b, hard: c, sequence: seen.map((s) => Object.keys(ST)[s]) } };
    },
  },
  {
    name: 'fight_joint_limits', tag: 'S', covers: ROM,
    async run() {
      const axes = await hingeAxes(), out = {}; let worst = 0, worstAt = '', frames = 0, hingeBad = 0, hingeChecked = 0;
      for (const sex of ['f', 'm']) {
        const g = await fightGlb(sex), { json, acc } = g, rest = {};
        json.nodes.forEach((n) => { if (n.name) rest[n.name] = n.rotation || [0, 0, 0, 1]; });
        // every keyframe of every baked clip
        for (const a of json.animations) for (const c of a.channels) {
          if (c.target.path !== 'rotation') continue;
          const name = json.nodes[c.target.node].name, lim = limitOf(name); if (!lim) continue;
          const v = acc(a.samplers[c.sampler].output), r = { x: rest[name][0], y: rest[name][1], z: rest[name][2], w: rest[name][3] }, q = { x: 0, y: 0, z: 0, w: 1 }, ax = axes[name], bd = { ang: 0, ny: 0, nz: 0 };
          for (let i = 0; i < v.length; i += 4) {
            q.x = v[i]; q.y = v[i + 1]; q.z = v[i + 2]; q.w = v[i + 3]; frames++;
            const st = swingTwist(q, r), o = Math.max(st.swing - lim.swing, st.twist - lim.twist); if (o > worst) { worst = o; worstAt = `${sex} ${a.name} ${name}`; }
            // knees and elbows bend only to the side the Rocketbox run bends them (no hyperextension beyond 15 degrees)
            if (ax) { bendOf(q, bd); if (bd.ang > 15) { hingeChecked++; if (bd.ny * ax.ny + bd.nz * ax.nz < 0.3) hingeBad++; } }
          }
        }
        // the procedural overlays on top of the guard and of lying, then clamped
        const { bank, look } = buildRig(g), rig = rigOf(look, bank); let raw = 0, after = 0;
        const reset = (clip, t) => { for (const [n, q] of Object.entries(bank.rest)) if (rig.bones[n]) rig.bones[n].quaternion.set(q.x, q.y, q.z, q.w); applyClip(rig, clip, t, 1); look.root.updateMatrixWorld(true); };
        const cases = [...POSE_NAMES.map((p) => [p, (r) => applyPose(r, p, 1)]), ['lean', (r) => lean(r, 1, 0, 0.6)], ['leanBack', (r) => lean(r, 0, 1, -0.4)], ['flinch', (r) => flinch(r, 0, -1, 1)], ['crumple', (r) => crumple(r, 1)],
          ...[0.1, 0.4, 0.9, 1.7].map((t) => ['wriggle' + t, (r) => wriggle(r, t, 1)]), ['cuffedWriggle', (r) => { applyPose(r, 'cuffed', 1); wriggle(r, 0.3, 0.2); }]];
        for (const base of [['f_guard_in', 9], ['f_knockdown', 9], ['f_jab', 0.2]]) for (const [name, fn] of cases) {
          reset(base[0], base[1]); fn(rig); const r0 = limitReport(rig); raw = Math.max(raw, r0.worst); clampRig(rig); const r1 = limitReport(rig); after = Math.max(after, r1.worst);
          if (r1.worst > worst) { worst = r1.worst; worstAt = `${sex} overlay ${name} on ${base[0]} ${r1.at}`; }
        }
        out[sex] = { overlayRawExcess: +raw.toFixed(1), overlayAfterClamp: +after.toFixed(3) };
      }
      const pass = worst <= 0.5 && frames > 10000 && hingeChecked > 100 && hingeBad === 0;
      return { pass, info: { keyframes: frames, worstExcessDeg: +worst.toFixed(3), worstAt, hingeChecked, hingeBad, ...out } };
    },
  },
  {
    name: 'fight_clips_meta', tag: 'F', covers: [],
    async run() {
      const res = {}; let ok = true;
      for (const sex of ['f', 'm']) {
        const { json } = await fightGlb(sex), meta = json.nodes.find((n) => n.extras && n.extras.clips).extras.clips;
        const need = ['f_guard_in', 'f_jab', 'f_cross', 'f_hook', 'f_hit_head', 'f_hit_chest', 'f_stagger', 'f_knockdown', 'f_getup', 'f_push', 'f_tackle', 'f_kneel'];
        const missing = need.filter((n) => !meta[n] || !json.animations.find((a) => a.name === n));
        // the registered reach is inside what the baked punches reach; the knock-down ends where the get-up starts (no jump)
        const jab = meta.f_jab.reach, cross = meta.f_cross.reach, seam = Math.hypot(meta.f_knockdown.pelvis1[0] - meta.f_getup.pelvis0[0], meta.f_knockdown.pelvis1[1] - meta.f_getup.pelvis0[1]);
        const okR = within(jab, pv('reach_jab') - 0.1, pv('reach_jab') + 0.1) && within(cross, pv('reach_heavy') - 0.1, pv('reach_heavy') + 0.1) && within(meta.f_jab.reachY, 1.05, 1.68) && within(meta.f_cross.reachY, 1.05, 1.68);
        res[sex] = { missing, jab, cross, seam: +seam.toFixed(3), lying: meta.f_knockdown.pelvisY1 };
        ok = ok && !missing.length && okR && seam < 0.05 && meta.f_knockdown.pelvisY1 < 0.15;
      }
      return { pass: ok, info: res };
    },
  },
];
