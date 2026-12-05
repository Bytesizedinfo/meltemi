// Scenes in the world: plays any scene of data/dialogue through the runner (js/sim/dialogue.js) with the subtitle panel,
// the choice keys, a conversation camera and the stage directions. Face to face, the pov lead is held and the others
// stand round them at the distance their bond allows (R8: 0.94, 0.68 or 0.42 m) in a circle of at most conv_max; a walk
// scene plays as subtitles while the player walks. Stage directions (ACTS) are poses from js/render/overlays.js (arms,
// lean, head) on top of each character's clips; kiss and embrace are a short approach and a held pose, and a cutaway
// is a fade to black that ends the scene. Choices are shown in the runner's order (positions logged), timed choices
// with a bar; Enter skips a line (logged). T talks to the cast member in reach: their mission scene if one is waiting
// for this lead, otherwise a greeting by bond (nod, handshake, hand on the arm, cheek kisses, an embrace). Passers-by
// speak the ambient chatter of the hour and place when nothing else is said. ?scene=<id> plays a scene at once.
// Publishes: ctx.dialogue { play(id, opt) -> Promise<outcome>, active() -> scene id | null, skip(), busy() (face to
//   face or the phone: the lead is held, Tab and E wait) }
// Reads: ctx.story (systems/story.js), ctx.cast (systems/cast.js), ctx.ui (say, choices, skip, subtitleActive), ctx.leads,
//   ctx.lead(), ctx.cam (sets cam.shot: systems/camera.js), ctx.crowd.near (ambient speakers), ctx.fight, ctx.police,
//   ctx.phone (open), ctx.isl, ctx.camera, ctx.clock.
import * as THREE from 'three';
import { createRunner, eligibleAmbient, sceneOf } from '../../sim/dialogue.js';
import { loadClipFile, AVATARS } from '../../render/characters.js';
import { createClipBank, rigOf, applyPose, lean, flinch, clampRig } from '../../render/overlays.js';
import { pv } from '../../sim/params.js';
import { romancePair } from '../../sim/social/relations.js';
import { CAST, FEATURES } from '../../../data/dialogue/state.js';
import { AV } from './cast.js';

const LEAD_IX = { lena: 0, nico: 1 }, LEAD_ID = ['lena', 'nico'];
const COLOUR = { lena: '#3cc4b9', nico: '#ff9e7a', davide: '#8fb8ff', marisa: '#f0a0c8' };   // the leads and the love interests
// how long a stage direction holds the scene (s), and whether the pair close in for it (gap in m): presentation values
const ACT = { nod: [1.0], wave: [1.4], handshake: [1.4, 0.75], cheek_kiss: [1.6, 0.36], hand_on_arm: [1.4], hug: [2.2, 0.34], hold_hand: [2.4, 0.5],
  embrace: [2.8, 0.3], kiss: [2.8, 0.3], cutaway: [3.0], lift: [2.0], cross: [1.8], photo: [1.4], record: [1.6], call: [1.4], give: [1.2], pay: [1.2],
  sit: [0.6], stand: [0.6], laugh: [1.4], look_away: [1.6], walk_off: [2.4], silence: [1.8] };
const VOICE = new Set(['radio', 'announcer']);   // heard, not seen
// Rocketbox clips a cast member plays for an act (anim_*_extra; the leads pose with overlays.js instead, since their
// walkers drive their own clips)
const CLIP = { wave: 'wave', call: 'phone', photo: 'take_picture', record: 'take_picture' };
const ROMANCE_ACT = { hold_hand: 1, embrace: 1, kiss: 1 };

export async function create(ctx) {
  const { q, isl, camera } = ctx;
  if (q.has('nostory')) return {};
  const banks = {};
  Promise.all([loadClipFile('anim_f_fight'), loadClipFile('anim_m_fight')]).then(([f, m]) => { banks.f = createClipBank(f); banks.m = createClipBank(m); }).catch((e) => console.warn('dialogue: no pose clips', e));

  // ---- the fade to black and the talk prompt (DOM) ----
  const fade = document.createElement('div');
  fade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity 0.9s ease';
  const hudEl = document.getElementById('hud'); document.body.insertBefore(fade, hudEl || null);
  const prompt = document.createElement('div'); prompt.className = 'hud-prompt chip'; prompt.hidden = true;
  if (ctx.hud && ctx.hud.prompt && ctx.hud.prompt.parentElement) ctx.hud.prompt.after(prompt);

  // ---- actors: a lead or a cast member in the scene ----
  const sexOf = (who) => (LEAD_IX[who] !== undefined ? (who === 'lena' ? 'f' : 'm') : AV[who] ? AVATARS[AV[who][0]].sex : 'm');
  const lookOf = (a) => (a.lead ? a.lead.look : ctx.cast.look(a.who));
  function actor(who) {
    if (VOICE.has(who)) return null;
    const li = LEAD_IX[who];
    if (li !== undefined) return { who, lead: ctx.leads[li], sex: sexOf(who), x: 0, y: 0, z: 0, yaw: 0, act: null, speaking: false, ph: Math.random() * 6 };
    if (!AV[who]) return null;
    return { who, lead: null, sex: sexOf(who), x: 0, y: 0, z: 0, yaw: 0, act: null, speaking: false, ph: Math.random() * 6 };
  }
  // a spot to stand on: ground or a deck outside the buildings (systems/cast.js), and no car or parked vehicle on it
  const vbuf = [];
  function free(x, z) {
    if (ctx.cast.free && !ctx.cast.free(x, z)) return false;
    for (const c of ctx.cars) if ((c.cur.p.x - x) ** 2 + (c.cur.p.z - z) ** 2 < 7.8) return false;
    const T = ctx.traffic; if (T && typeof T.near === 'function') { const n = T.near(x, z, 3, vbuf); for (let i = 0; i < n; i++) { const v = vbuf[i]; const vx = v.x ?? (v.p && v.p.x), vz = v.z ?? (v.p && v.p.z); if ((vx - x) ** 2 + (vz - z) ** 2 < 7.8) return false; } }
    return true;
  }
  const ground = (x, z) => (ctx.cast.surface ? ctx.cast.surface(x, z) : isl.height(x, z));
  function placeActor(a) {
    if (a.lead) { const L = a.lead; if (L.car && ctx.lead() !== L) { L.car = null; L.walker.setEnabled(true); L.look.root.visible = true; } L.walker.place(a.x, a.y, a.z, a.yaw); L.prev = L.walker.feet(); L.cur = { ...L.prev }; }
    else ctx.cast.place(a.who, a.x, a.z, a.yaw, a.walking ? 'walk' : 'idle');
  }

  // ---- the scene being played ----
  let cur = null;   // { id, scene, run, resolve, walk, actors, byWho, pov, partner, phase, t, ev, ... }
  const busy = () => !!(cur && !cur.walk) || !!(ctx.phone && ctx.phone.isOpen && ctx.phone.isOpen());
  const C = new THREE.Vector3(), U = new THREE.Vector3(), N = new THREE.Vector3();

  function stage(c) {
    const s = c.scene, L = ctx.leads[LEAD_IX[s.pov]];
    const P = L.walker.feet(); let yaw = L.walker.state.yaw;
    // a lead pressed against a wall steps out a little first, so the circle and the camera have room
    if (ctx.cast.roomy && !ctx.cast.roomy(P.x, P.z)) for (let r = 0.6, done = false; r <= 4 && !done; r += 0.6) for (let k = 0; k < 12; k++) {
      const t = (k / 12) * Math.PI * 2, x = P.x + Math.sin(t) * r, z = P.z + Math.cos(t) * r;
      if (ctx.cast.roomy(x, z) && free(x, z) && Math.abs(ground(x, z) - P.y) < 0.5) { P.x = x; P.z = z; P.y = ground(x, z); done = true; break; }
    }
    const lines = {}; for (const n of Object.values(s.nodes)) if (n.who) lines[n.who] = (lines[n.who] || 0) + 1;
    const others = s.cast.filter((w) => w !== s.pov && !VOICE.has(w) && (LEAD_IX[w] !== undefined || AV[w]));
    others.sort((a, b) => (lines[b] || 0) - (lines[a] || 0));
    // an act has no target in the data: a romance act (hold hands, embrace, kiss) between the lead and their romance
    // counterpart makes that counterpart the partner, whoever talks most (m06_letter: Lena and Nico in Assunta's kitchen)
    const lover = others.find((w) => romancePair(s.pov, w) && Object.values(s.nodes).some((n) => ROMANCE_ACT[n.act] && (n.who === s.pov || n.who === w)));
    if (lover && others[0] !== lover) { others.splice(others.indexOf(lover), 1); others.unshift(lover); }
    const partner = others[0] || null, story = ctx.story;
    const d = partner ? (CAST[partner].full ? story.bond(story.tier(partner, s.pov)).distance : pv('dist_stranger')) : 1;
    // the partner in front of the lead, or the nearest direction round them with the partner's spot free and room for the
    // camera on one side of the line (three points out to 2.7 m)
    const camRoom = (t, sd) => { const cx = P.x + Math.sin(t) * d / 2, cz = P.z + Math.cos(t) * d / 2, nx = Math.cos(t) * sd, nz = -Math.sin(t) * sd; for (const k of [0.9, 1.8, 2.7]) if (!free(cx + nx * k, cz + nz * k)) return false; return true; };
    let a = yaw, best = -1;
    if (partner) for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const t = yaw + (k * Math.PI) / 4, px = P.x + Math.sin(t) * d, pz = P.z + Math.cos(t) * d;
      if (!free(px, pz) || Math.abs(ground(px, pz) - P.y) > 0.6) continue;
      const score = (camRoom(t, 1) || camRoom(t, -1) ? 2 : 0) + (k === 0 ? 0.5 : 0);
      if (score > best) { best = score; a = t; } if (score >= 2) break;
    }
    U.set(Math.sin(a), 0, Math.cos(a)); N.set(Math.cos(a), 0, -Math.sin(a));
    c.pov = actor(s.pov); Object.assign(c.pov, { x: P.x, y: P.y, z: P.z, yaw: a }); c.actors = [c.pov]; c.byWho = { [s.pov]: c.pov }; c.gap = d; c.gap0 = d;
    c.cx = P.x + U.x * d / 2; c.cz = P.z + U.z * d / 2; c.ux = U.x; c.uz = U.z;
    if (partner) { const p = actor(partner); Object.assign(p, { x: P.x + U.x * d, z: P.z + U.z * d, yaw: a + Math.PI }); p.y = ground(p.x, p.z); c.partner = p; c.actors.push(p); c.byWho[partner] = p; }
    // the camera's side of the line (kept for the whole scene): the free side, nearer where the camera is
    const sideFree = (sd) => free(c.cx + N.x * sd * 0.9, c.cz + N.z * sd * 0.9) && free(c.cx + N.x * sd * 1.8, c.cz + N.z * sd * 1.8) && free(c.cx + N.x * sd * 2.7, c.cz + N.z * sd * 2.7);
    const near1 = (camera.position.x - c.cx) * N.x + (camera.position.z - c.cz) * N.z >= 0 ? 1 : -1;
    c.side = sideFree(near1) ? near1 : sideFree(-near1) ? -near1 : near1;
    c.nx = N.x; c.nz = N.z;
    // the rest close the circle on the far side of the pair from the camera, so every face is in the shot (Dunbar: about
    // four talk together); more than that stand a step further back
    const rho = Math.max(0.85, d / 2 + 0.5), rest = others.slice(1), inRing = Math.min(rest.length, pv('conv_max') - 2), far = -c.side;
    rest.forEach((w, i) => {
      const o = actor(w); if (!o) return;
      const ring = i < inRing ? rho : rho + 1.4, m = i < inRing ? inRing : rest.length - inRing, j = i < inRing ? i : i - inRing;
      const along = (j - (m - 1) / 2) * (ring > rho ? 1.1 : 0.95);
      let x = c.cx + N.x * far * ring + U.x * along, z = c.cz + N.z * far * ring + U.z * along;
      // a wall behind the pair: at the ends of the line instead (beside one of them), still out of the camera's way
      if (!free(x, z)) { const e = (i % 2 ? -1 : 1) * (d / 2 + 0.75 + 0.6 * Math.floor(i / 2)); x = c.cx + U.x * e + N.x * far * 0.3; z = c.cz + U.z * e + N.z * far * 0.3; }
      if (!free(x, z) && ctx.cast.freeNear) { const f = ctx.cast.freeNear(x, z); x = f.x; z = f.z; }
      Object.assign(o, { x, z, y: ground(x, z), yaw: Math.atan2(c.cx - x, c.cz - z) }); c.actors.push(o); c.byWho[w] = o;
    });
    for (const o of c.actors) { o.hx = o.x; o.hz = o.z; placeActor(o); }
    ctx.active = LEAD_IX[s.pov]; ctx.cam.init = false;
  }
  function unstage(c) {
    for (const o of c.actors || []) { o.speaking = false; if (!o.lead) { ctx.cast.speak(o.who, false); ctx.cast.release(o.who); } }
    if (ctx.cam) { ctx.cam.shot = null; ctx.cam.init = false; const L = ctx.lead(); if (L && !L.car && !L.ride) ctx.cam.yaw = L.walker.state.yaw; }
  }

  // ---- play ----
  function play(id, opt = {}) {
    if (cur) return Promise.resolve('busy');
    const s = sceneOf(id); if (!s) return Promise.resolve('missing');
    return new Promise((resolve) => {
      const story = ctx.story;
      const run = opt.fake || createRunner(id, story.api, opt.resume ? { resume: opt.resume } : { seed: (ctx.frames * 2654435761) | 0 });
      cur = { id, scene: { ...s, id }, run, resolve, walk: !!s.walk || !!s.phone, phase: 'load', t: 0, ev: null, ref: opt.ref || null, choiceT: 0, wait: 0, loadT: 6, greet: !!opt.fake };
      if (!opt.resume && !opt.fake) story.beginScene(id);
      if (ctx.ui && ctx.ui.skip) ctx.ui.skip();
      for (const w of s.cast) if (AV[w] && !VOICE.has(w)) ctx.cast.ready(w);
    });
  }
  function finish(outcome) {
    const c = cur; if (!c) return;
    if (!c.greet) { const S = ctx.story.state; S.scene = null; if (outcome !== 'interrupted') ctx.story.endScene(c.id); else ctx.story.logEvent({ kind: 'interrupted', scene: c.id }); }
    if (ctx.ui && ctx.ui.skip) ctx.ui.skip();
    unstage(c); cur = null;
    if (fade.style.opacity !== '0') setTimeout(() => { fade.style.opacity = '0'; }, 400);
    c.resolve(outcome);
  }
  const interrupted = () => { const L = ctx.leads[LEAD_IX[cur.scene.pov]]; return (ctx.fight && ctx.fight.active && ctx.fight.active()) || (ctx.police && ctx.police.blocksSwitch && ctx.police.blocksSwitch()) || (!cur.walk && L && (L.car || L.ride) && ctx.lead() === L); };

  function startAct(name, who) {
    const spec = ACT[name]; if (!spec) return 0;
    const c = cur, a = who ? c.byWho && c.byWho[who] : null;
    const targets = a ? [a] : c.actors || [];
    if (name === 'cutaway') { fade.style.opacity = '1'; return spec[0]; }
    for (const o of targets) { o.act = { name, t: 0, dur: spec[0] }; if (!o.lead && CLIP[name]) ctx.cast.place(o.who, o.x, o.z, o.yaw, CLIP[name]); }
    // the pair close in for a handshake, kisses, an embrace; the other answers the gesture
    if (spec[1] !== undefined && c.partner && (a === c.pov || a === c.partner || !a)) { c.gapTo = spec[1]; for (const o of [c.pov, c.partner]) o.act = { name, t: 0, dur: spec[0] }; c.gapBack = !(name === 'kiss' || name === 'embrace'); }
    if (name === 'walk_off' && a && !a.lead) { a.walking = true; a.wx = Math.sin(a.yaw + Math.PI); a.wz = Math.cos(a.yaw + Math.PI); a.yaw += Math.PI; }
    return spec[0];
  }
  function sayLine(ev) {
    const c = cur, name = CAST[ev.who] ? CAST[ev.who].name : ev.who;
    ctx.ui.say(name, ev.line, COLOUR[ev.who]);
    for (const o of c.actors || []) { o.speaking = o.who === ev.who; if (!o.lead) ctx.cast.speak(o.who, o.speaking); }
    c.speaker = ev.who; c.shotCut = true;
  }

  // ---- the state machine, one fixed step at a time ----
  function stepScene(dt) {
    const c = cur;
    if (c.phase === 'load') {
      c.loadT -= dt;
      const need = c.scene.cast.filter((w) => AV[w] && !VOICE.has(w));
      if (need.every((w) => ctx.cast.ready(w)) || c.loadT <= 0) { if (!c.walk) stage(c); c.phase = 'next'; }
      return;
    }
    if (c.phase !== 'fadeout' && interrupted()) { finish('interrupted'); return; }
    if (!c.walk) for (const o of c.actors) if (o.lead && !o.lead.car) { o.lead.walker.place(o.x, o.y, o.z, o.yaw); }   // held in the conversation
    // the pair's gap eases toward what the act wants
    if (!c.walk && c.partner && c.gapTo !== undefined) {
      const k = Math.min(1, dt * 2.2); c.gap += (c.gapTo - c.gap) * k;
      const hx = c.gap / 2; c.pov.x = c.cx - c.ux * hx; c.pov.z = c.cz - c.uz * hx; c.partner.x = c.cx + c.ux * hx; c.partner.z = c.cz + c.uz * hx;
      const pa = c.partner.act; if (!c.partner.lead) ctx.cast.place(c.partner.who, c.partner.x, c.partner.z, c.partner.yaw, pa && CLIP[pa.name] ? CLIP[pa.name] : 'idle');
    }
    for (const o of c.actors || []) {
      if (!o.act) continue; o.act.t += dt;
      if (o.walking) { o.x += o.wx * 1.2 * dt; o.z += o.wz * 1.2 * dt; ctx.cast.place(o.who, o.x, o.z, o.yaw, 'walk'); }
      if (o.act.t >= o.act.dur) { if (o.act.name === 'walk_off' && !o.lead) ctx.cast.hide(o.who); else if (!o.lead && CLIP[o.act.name]) ctx.cast.place(o.who, o.x, o.z, o.yaw, 'idle'); o.act = null; o.walking = false; }
    }
    if (c.wait > 0) { c.wait -= dt; return; }
    switch (c.phase) {
      case 'next': {
        const ev = c.ev = c.run.current();
        if (!c.greet) ctx.story.state.scene = { ...c.run.save(), ref: c.ref };
        if (ev.kind === 'end') { if (ev.act) c.wait = startAct(ev.act); c.phase = 'end'; return; }
        if (c.gapBack && c.gapTo !== undefined) { c.gapTo = c.gap0; c.gapBack = false; }
        if (ev.kind === 'line') { sayLine(ev); c.t = ev.act ? startAct(ev.act, ev.who) : 0; c.phase = 'say'; return; }
        if (ev.kind === 'beat') { for (const o of c.actors || []) o.speaking = false; c.speaker = null; c.t = ev.act ? startAct(ev.act, null) : 0.8; c.phase = 'beat'; return; }
        if (ev.kind === 'choice') { if (ev.line) { sayLine(ev); c.t = ev.act ? startAct(ev.act, ev.who) : 0; c.phase = 'say-choice'; } else { if (ev.act) startAct(ev.act, ev.who); openChoice(ev); } return; }
        return;
      }
      case 'say': case 'say-choice':
        c.t -= dt;
        if (ctx.ui.subtitleActive || c.t > 0) return;
        if (c.phase === 'say-choice') { openChoice(c.ev); return; }
        c.run.advance(); c.phase = 'next'; return;
      case 'beat': c.t -= dt; if (c.t <= 0) { c.run.advance(); c.phase = 'next'; } return;
      case 'choose': c.choiceT += dt; return;   // the promise moves it on
      case 'end': finish(c.ev.outcome); return;
      default: return;
    }
  }
  function openChoice(ev) {
    const c = cur; c.phase = 'choose'; c.choiceT = 0; c.speaker = ctx.story && c.scene.pov; c.shotCut = true;
    for (const o of c.actors || []) { o.speaking = false; if (!o.lead) ctx.cast.speak(o.who, false); }
    const texts = ev.options.map((o) => o.text), to = ev.timeout;
    ctx.ui.choices(texts, to ? { timeout: to.s, fallback: to.fallback } : {}).then((pos) => {
      if (cur !== c || c.phase !== 'choose') return;
      const timedOut = !!to && pos === to.fallback && c.choiceT >= to.s - 0.1;
      if (pos < 0) pos = to ? to.fallback : 0;
      c.run.choose(pos, timedOut ? 'timeout' : 'key'); c.phase = 'next';
    });
  }

  // ---- the conversation camera: a two-shot from the camera's side of the line, over the shoulder for the speaker ----
  const shot = { p: new THREE.Vector3(), t: new THREE.Vector3(), f: new THREE.Vector3(), cut: true };
  function frameShot() {
    const c = cur; if (!c || c.walk || c.phase === 'load' || !c.pov) { if (ctx.cam && ctx.cam.shot === shot) ctx.cam.shot = null; return; }
    const sd = c.side, nx = c.nx * sd, nz = c.nz * sd, n = c.actors.length, sp = c.speaker && c.byWho[c.speaker];
    const two = !c.partner || !sp || (sp !== c.pov && sp !== c.partner) || c.phase === 'choose' || (c.pov.act && ACT[c.pov.act.name] && ACT[c.pov.act.name][1] !== undefined) || c.ev && c.ev.kind === 'beat';
    const gy = ground(c.cx, c.cz);
    // a medium two-shot (knees up, the faces in the upper third): 60 degrees of view at 1.8-2.0 m frames about 2.1 m of height
    if (two) { const back = 1.5 + 0.45 * Math.max(0, n - 2) + c.gap * 0.55; shot.p.set(c.cx + nx * back, gy + 1.58, c.cz + nz * back); shot.t.set(c.cx, gy + 1.4, c.cz); }
    else {
      const li = sp === c.pov ? c.partner : c.pov, dx = li.x - sp.x, dz = li.z - sp.z, l = Math.hypot(dx, dz) || 1;
      shot.p.set(li.x + (dx / l) * 0.8 + nx * 0.55, gy + 1.62, li.z + (dz / l) * 0.8 + nz * 0.55); shot.t.set(sp.x, gy + 1.5, sp.z);
      if (!free(shot.p.x, shot.p.z)) { shot.p.set(c.cx + nx * 1.9, gy + 1.5, c.cz + nz * 1.9); shot.t.set(c.cx, gy + 1.3, c.cz); }
    }
    const g = ground(shot.p.x, shot.p.z) + 0.5; if (shot.p.y < g) shot.p.y = g;
    shot.f.set(c.cx, gy, c.cz);
    if (c.shotCut) { shot.cut = true; c.shotCut = false; }
    ctx.cam.shot = shot;
  }

  // ---- stage directions and talking hands, posed after each character's own clips ----
  function rigFor(o) {
    const lk = lookOf(o), b = banks[o.sex]; if (!lk || !b || !lk.root.parent) return null;
    return rigOf(lk, b);
  }
  function poseActors(dt) {
    const c = cur; if (!c || !c.actors) return;
    for (const o of c.actors) {
      const rig = ((o.act && !(!o.lead && CLIP[o.act.name])) || (o.speaking && o.lead)) ? rigFor(o) : null; if (!rig) continue;   // a clip's act gets no pose on top
      o.ph += dt; let did = false;
      if (o.speaking && o.lead && !o.act) { applyPose(rig, 'separate', 0.16 + 0.12 * Math.sin(o.ph * 2.6), o.ph % 7 < 3.5 ? -1 : 1); did = true; }   // Italians talk with their hands
      if (o.act) {
        const A = o.act, k = Math.min(1, A.t / 0.35, (A.dur - A.t) / 0.35 + (A.name === 'kiss' || A.name === 'embrace' || A.name === 'hold_hand' ? 1 : 0)), w = Math.max(0, k);
        switch (A.name) {
          case 'nod': flinch(rig, 0, 1, 0.55 * Math.max(0, Math.sin((A.t / 0.5) * Math.PI))); break;
          case 'laugh': lean(rig, 0, -1, 0.1 * Math.abs(Math.sin(A.t * 7)) * w); flinch(rig, 0, -1, 0.25 * w); break;
          case 'look_away': flinch(rig, 1, 0, 0.9 * w); break;
          case 'handshake': applyPose(rig, 'separate', 0.75 * w, -1); break;
          case 'hand_on_arm': case 'give': case 'pay': applyPose(rig, 'separate', 0.8 * w, A.name === 'hand_on_arm' ? 1 : -1); break;
          case 'hold_hand': applyPose(rig, 'brace', 0.6 * w, o === c.pov ? -1 : 1); break;
          case 'cheek_kiss': lean(rig, 0, 1, 0.16 * w); flinch(rig, 1, 0, 0.3 * w * Math.sin(A.t * 3)); break;
          case 'hug': case 'embrace': applyPose(rig, 'separate', 0.8 * w); lean(rig, 0, 1, 0.1 * w); break;
          case 'kiss': applyPose(rig, 'separate', 0.45 * w); lean(rig, 0, 1, 0.17 * w); break;
          case 'lift': applyPose(rig, 'handsUp', 0.9 * w); break;
          case 'cross': applyPose(rig, 'handsUp', 0.42 * w, -1); break;
          case 'photo': case 'record': applyPose(rig, 'handsUp', 0.5 * w); break;
          case 'call': applyPose(rig, 'handsUp', 0.55 * w, -1); break;
          case 'wave': applyPose(rig, 'handsUp', 0.9 * w, -1); lean(rig, 1, 0, 0.05 * Math.sin(A.t * 9)); break;
          default: break;
        }
        did = true;
      }
      if (did) clampRig(rig);
    }
  }

  // ---- talking to someone ----
  const GREET = { stranger: 'nod', acquaintance: 'handshake', friend: 'hand_on_arm', close: 'cheek_kiss', partner: 'embrace' };
  function talk() {
    if (cur || busy() || resumeSaved() || (ctx.setpieces && ctx.setpieces.running())) return;
    const L = ctx.lead(); if (!L || L.car || L.ride) return;
    const who = ctx.cast.near(L.cur.x, L.cur.z, pv('talk_reach')); if (!who) return;
    const me = L.name.toLowerCase(), b = ctx.story.beatWith(who, me);
    if (b) { playBeat(b); return; }
    // a greeting by bond: no scene is waiting for this lead with them
    const S = ctx.story, t = S.tier(who, me), h = ctx.clock / 60, addr = S.address(who, me);
    const line = t === 'stranger' || t === 'acquaintance' ? `${h < 14 ? 'Buongiorno' : 'Buonasera'}, ${addr}.` : `${addr[0].toUpperCase() + addr.slice(1)}! ${h < 14 ? 'Buongiorno' : 'Buonasera'}.`;
    const evs = [{ kind: 'line', who, line, act: GREET[t], node: 'g' }, { kind: 'end', outcome: 'greet', act: null, node: 'z' }]; let i = 0;
    const fake = { current: () => evs[i], advance: () => { i++; }, choose: () => {}, save: () => null, skip: () => {} };
    const s = { id: 'greet', cast: [me, who], pov: me, nodes: {} };
    cur = null; playFake(s, fake).then(() => S.logEvent({ kind: 'greet', with: who, tier: t }));
  }
  function playFake(s, fake) {
    return new Promise((resolve) => { cur = { id: 'greet', scene: s, run: fake, resolve, walk: false, phase: 'load', t: 0, ev: null, ref: null, choiceT: 0, wait: 0, loadT: 0, greet: true }; });
  }
  function playBeat(b) {
    play(b.beat.scene, { ref: b.ref }).then((out) => { if (out === 'interrupted') ctx.story.retry(b.ref); else if (out !== 'busy' && out !== 'missing') ctx.story.complete(b.ref, out); });
  }
  ctx.onKey('KeyT', () => talk());
  const skip = () => { const c = cur; if (!c || (c.phase !== 'say' && c.phase !== 'say-choice')) return; c.run.skip(); if (ctx.ui.skip) ctx.ui.skip(); c.t = Math.min(c.t, 0.15); };
  ctx.onKey('Enter', skip); ctx.onKey('NumpadEnter', skip);

  // ---- scenes that start on arrival: the lead's own scenes and walks (no one else to talk to first) ----
  // a scene saved in the middle resumes first, before anything can start afresh (or its played nodes would apply
  // twice): true when it started one
  let autoT = 0, resumeChecked = false;
  function resumeSaved() {
    if (resumeChecked) return false;
    const S = ctx.story; if (!S) return false;
    resumeChecked = true; const sv = S.state.scene;
    if (!sv || !sv.id || !sceneOf(sv.id)) return false;
    play(sv.id, { resume: sv, ref: sv.ref }).then((out) => { if (sv.ref) { if (out === 'interrupted') S.retry(sv.ref); else S.complete(sv.ref, out); } });
    return true;
  }
  function autoStart(dt) {
    autoT -= dt; if (autoT > 0 || cur || busy()) return; autoT = 0.5;
    const S = ctx.story, L = ctx.lead(); if (!S || !L) return;
    if (ctx.frames <= 2 || resumeSaved()) return;
    if (L.car || L.ride) return;
    const me = LEAD_ID[ctx.active], list = S.pending();
    for (let i = 0; i < list.length; i++) {
      const p = list[i], b = p.beat; if (!b.scene || (ctx.setpieces && ctx.setpieces.holds(b))) continue; const s = sceneOf(b.scene); if (s.pov !== me) continue;
      let people = 0; for (const w of s.cast) if (w !== me && AV[w] && LEAD_IX[w] === undefined) people++;
      if (people && !s.walk) continue;   // someone to talk to: T
      const f = b.at || (s.where && s.where.feature), at = f && S.placeOf(f);
      if (at && Math.hypot(at.x - L.cur.x, at.z - L.cur.z) > pv('story_arrive')) continue;
      playBeat({ ref: p.ref, beat: b }); return;
    }
  }

  // ---- ambient chatter: a passer-by of the hour and place speaks it ----
  const zones = (isl.spec.zones || []).map((Z) => ({ ...Z, name: Z.name.replace(/ \(.*\)$/, '') }));
  const zoneAt = (x, z) => { let best = 'Rural', bd = 1; for (const Z of zones) { const d = Math.hypot(x - Z.x, z - Z.z) / Z.r; if (d < bd) { bd = d; best = Z.name; } } return isl.height(x, z) < 0 ? 'Sea' : best; };
  const feats = [], recent = {}, nearBuf = [], fwd = new THREE.Vector3(), ids = [], FEAT = Object.keys(FEATURES);
  let ambT = 8, ambRot = 0;
  function ambient(dt) {
    ambT -= dt; if (ambT > 0 || cur || busy() || !ctx.ui || ctx.ui.subtitleActive || q.has('view') || (ctx.interior && ctx.interior())) return;
    ambT = 1;
    const S = ctx.story, p = ctx.player(), R = pv('cast_radius'); feats.length = 0;
    for (let i = 0; i < FEAT.length; i++) { const F = FEATURES[FEAT[i]]; if (Math.hypot(F.x - p.x, F.z - p.z) < R) feats.push(FEAT[i]); }
    const now = ctx.simTime; eligibleAmbient(S.test, S.date(), ctx.clock / 60, zoneAt(p.x, p.z), feats, ids);
    let n = 0; for (let i = 0; i < ids.length; i++) if (!(recent[ids[i]] > now - pv('amb_repeat'))) ids[n++] = ids[i]; ids.length = n;
    if (!n) return;
    // passers-by in earshot and in view (the line comes from someone the player can see)
    let crowd = 0;
    if (ctx.crowd && ctx.crowd.near) {
      const m = ctx.crowd.near(p.x, p.z, pv('amb_radius'), nearBuf); camera.getWorldDirection(fwd);
      for (let i = 0; i < m; i++) { const o = nearBuf[i], dx = o.x - camera.position.x, dz = o.z - camera.position.z, d = Math.hypot(dx, dz) || 1; if ((dx * fwd.x + dz * fwd.z) / d > 0.55) crowd++; }
    }
    for (let k = 0; k < ids.length; k++) {
      const id = ids[(ambRot + k) % ids.length], s = sceneOf(id);
      let walkers = 0, unseen = false; for (const w of s.cast) { if (CAST[w].full) { if (!ctx.cast.onCam(w)) unseen = true; } else if (!VOICE.has(w)) walkers++; }
      if (unseen || walkers > crowd) continue;   // a named speaker (Tano at his bar) must be in view; the chorus are passers-by in view
      ambRot++; recent[id] = now; ambT = pv('amb_gap');
      const r = createRunner(id, { test: S.test, apply() {}, log() {} });
      for (let g = 0; g < 20; g++) { const e = r.current(); if (e.kind === 'end') break; if (e.kind === 'line') ctx.ui.say(CAST[e.who].name, e.line); r.advance(); }
      S.logEvent({ kind: 'ambient', scene: id });
      return;
    }
  }

  ctx.dialogue = { play, active: () => (cur ? cur.id : null), skip, busy };
  ctx.expose({ dialogue: ctx.dialogue, get dialogueState() { return cur && { id: cur.id, phase: cur.phase, node: cur.ev && cur.ev.node, kind: cur.ev && cur.ev.kind, options: cur.ev && cur.ev.options, speaker: cur.speaker, gap: cur.gap }; } });

  // ?scene=<id>: play it at once beside the played lead (screenshots)
  let demo = q.get('scene'), promptWho = undefined;
  return {
    step(dt) {
      if (demo && ctx.frames > 60 && ctx.story) { const id = demo; demo = null; const L = ctx.lead(); if (L.car && ctx.toggleCar) ctx.toggleCar(); setTimeout(() => play(id).then((o) => console.log('scene', id, '->', o)), 200); }
      if (cur) stepScene(dt); else { autoStart(dt); ambient(dt); }
    },
    frame(dt) { frameShot(); poseActors(dt); },
    hud() {
      const L = ctx.lead(); let who = null;
      if (!cur && !busy() && L && !L.car && !L.ride && !(ctx.setpieces && ctx.setpieces.running())) who = ctx.cast.near(L.cur.x, L.cur.z, pv('talk_reach'));
      if (who !== promptWho) { promptWho = who; prompt.innerHTML = who ? `<span class="key">T</span> Talk to ${CAST[who].name}` : ''; prompt.hidden = !who; }
    },
  };
}
