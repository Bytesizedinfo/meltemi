// Fist fights, grapples and falls in the game: js/sim/fight.js decides, js/render/overlays.js animates (retargeted CC0
// clips and procedural poses on the Rocketbox skeletons). The player on foot punches, blocks, counters, dodges and
// shoves; islanders fight back, give up or flee; bystanders gather (ctx.crowd.alarm), step in to separate and the
// assault is reported (ctx.police.crime); the police tackle and cuff through ctx.fight.grapple; people hit by cars fall
// and get up through ctx.fight.fall. ?nofight leaves it out; ?fight puts an islander squaring up in front of the
// player on foot (with ?foot); ?fightdemo lets the player's lead fight on its own too (screenshots and soaks);
// ?blackprobe counts frames whose 3D view comes out black (debug, see below).
// Keys on foot: J light punch, K heavy punch (or left and right click once the pointer is locked: the first click only
// locks it), Q (hold) block (a fresh Q as an islander winds up counters), Space dodge (with A or D held: to that side),
// F shove. Held by an officer: Space, F or J struggle.
// Publishes: ctx.fight { active() -> bool, grapple(officer, target) -> Promise<'cuffed' | 'escaped'>,
//   fall(character, dir { x, z }, severity 0..1), carSeverity(speed m/s) -> 0..1, release(character), stats(),
//   spawn(avatar, x, z, yaw, { still }) -> Promise (still: stands where put), start(opponent, { bystanders, fighter })
//   -> bool (a set piece's fight with a character it spawned; bystanders: its own count of people near; fighter: the
//   opponent's own values, js/sim/fight) }
//   A character is a lead (ctx.leads[i]), anyone else with { look: loadCharacter(), walker: createWalker() } (an
//   officer), or { crowd: id } for an islander of ctx.crowd (needs the crowd's hold and release, see below).
// Reads: ctx.lead(), ctx.leads (systems/leads.js), ctx.cam (systems/camera.js), ctx.crowd (near, alarm; hold and
//   release when present: an islander becomes a fighter, an intervener or a fallen person drawn here), ctx.police
//   (crime, optional), ctx.isl, ctx.scene, ctx.RAPIER, ctx.world.
import { loadCharacter, loadClipFile, AVATARS } from '../../render/characters.js';
import { createClipBank, rigOf, applyClip, applyPose, lean, wriggle, flinch, crumple, clampRig, lift } from '../../render/overlays.js';
import { createFight, createGrapple, fallPlan, carSeverity, ST, MOVE, EV, GRAPPLE } from '../../sim/fight.js';
import { createWalker } from '../foot.js';
import { pv } from '../../sim/params.js';

const SPAWN_CAST = ['m07', 'm20', 'm11', 'f04', 'm09', 'f11'];   // islanders for ?fight and for interveners without the crowd's hold
const FADE = 0.12, WALK = 1.3, RUN = 3.1;
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export async function create(ctx) {
  const { q, RAPIER, world, scene, isl, canvas } = ctx;
  if (q.has('nofight')) return {};
  const [gf, gm] = await Promise.all([loadClipFile('anim_f_fight'), loadClipFile('anim_m_fight')]);
  const banks = { f: createClipBank(gf), m: createClipBank(gm) };
  const ground = (x, z) => isl.height(x, z);
  // where to stand someone: the ground, or the set dressing's deck or steps above it (the promenade, the moles)
  const standY = (x, z) => { const h = isl.height(x, z), D = ctx.dressing, d = D && D.surfaceAt ? D.surfaceAt(x, z) : null; return d !== null && d !== undefined && Number.isFinite(d) && d > h ? d : h; };
  const crowdCanHold = () => !!(ctx.crowd && typeof ctx.crowd.hold === 'function' && typeof ctx.crowd.release === 'function');

  // ---- the mover: our own character controller, used for anyone a fight, fall or grapple moves (it replaces the
  // walk its owner computed this step) ----
  const mover = world.createCharacterController(0.02);
  mover.setUp({ x: 0, y: 1, z: 0 }); mover.setMaxSlopeClimbAngle((50 * Math.PI) / 180); mover.setMinSlopeSlideAngle((55 * Math.PI) / 180);
  mover.enableAutostep(0.36, 0.12, true); mover.enableSnapToGround(0.45);
  const mv = { x: 0, y: 0, z: 0 }, nt = { x: 0, y: 0, z: 0 };
  function move(W, vx, vz, dt) {
    const st = W.state;
    // standing on the ground: hold the body where it is without asking the controller (about 0.3 ms a call)
    if (st.grounded && Math.abs(vx) + Math.abs(vz) < 0.03) { W.body.setNextKinematicTranslation(W.body.translation()); return; } st.vy = st.grounded ? 0 : Math.max(-30, st.vy - 9.81 * dt);
    mv.x = vx * dt; mv.y = st.vy * dt; mv.z = vz * dt;
    mover.computeColliderMovement(W.col, mv);
    const m = mover.computedMovement(), t = W.body.translation();
    nt.x = t.x + m.x; nt.y = t.y + m.y; nt.z = t.z + m.z; W.body.setNextKinematicTranslation(nt);
    st.grounded = mover.computedGrounded(); if (st.grounded && st.vy < 0) st.vy = 0;
  }

  // ---- puppets: everyone this system animates ----
  const puppets = [];   // active ones
  const own = [];       // our own characters (islanders), kept once loaded: { look, walker, avatar, sex, busy }
  function makePuppet(kind, look, walker, sex) {
    return { kind, look, walker, sex, rig: rigOf(look, banks[sex]), f: null, mode: 'none', on: false, crowdId: -1, ownRec: null, lead: null,
      clip: null, t: 0, mask: 'all', prevClip: null, prevT: 0, prevMask: 'all', fade: 1, pose: null, poseW: 0, poseWant: null, leanX: 0, leanZ: 0, leanA: 0,
      fl: 0, flX: 0, flZ: 0, pitch: 0, pitchWant: 0, liftY: 0, crumpleW: 0, wriggleW: 0, timer: 0, phase: 0, plan: null, g: null, done: null, other: null,
      vx: 0, vz: 0, speed: 0, face: 0, hold: null, prev: { x: 0, y: 0, z: 0 }, cur: { x: 0, y: 0, z: 0 }, cuffed: false, hitHead: false, fallFwd: false, tx: 0, tz: 0, life: 0, interveneFor: null };
  }
  const byLook = new Map();   // look -> puppet (leads and outside characters keep theirs)
  function puppetOf(ch) {
    if (!ch) return null;
    if (ch.crowd !== undefined) return null;
    const look = ch.look || ch; if (!look || !look.model) return null;
    const mine = own.find((o) => o.look === look); if (mine) return mine.P;
    let P = byLook.get(look);
    if (!P) { const lead = ctx.leads.find((L) => L.look === look) || null, sex = (AVATARS[look.root.userData.avatar] || {}).sex || 'm'; P = makePuppet(lead ? 'lead' : 'ext', look, ch.walker || (lead && lead.walker), sex); P.lead = lead; byLook.set(look, P); }
    return P;
  }
  const feetOf = (P) => (P.lead ? P.lead.cur : P.cur);
  function activate(P) { if (!P.on) { P.on = true; puppets.push(P); P.fade = 1; P.clip = null; P.prevClip = null; P.fresh = true; if (P.walker && P.kind === 'ext') { const f = P.walker.feet(); P.prev.x = P.cur.x = f.x; P.prev.y = P.cur.y = f.y; P.prev.z = P.cur.z = f.z; } } }
  function deactivate(P) {
    if (P === player) {
      // released by someone else mid-fight: the fight is over for everyone in it
      F = null; player = null;
      for (const Q of puppets.slice()) if (Q !== P && Q.mode === 'fight') { if (Q.kind === 'own') { Q.leaveRun = !!Q.f && Q.f.state === ST.flee; Q.mode = 'leave'; Q.timer = 0; Q.f = null; } else deactivate(Q); }
    }
    P.on = false; const i = puppets.indexOf(P); if (i >= 0) puppets.splice(i, 1);
    P.f = null; P.mode = 'none'; P.pose = null; P.poseW = 0; P.pitch = 0; P.pitchWant = 0; P.liftY = 0; P.crumpleW = 0; P.wriggleW = 0; P.cuffed = false; P.g = null; P.clip = null; P.prevClip = null;
    const r = P.look.root; r.rotation.set(0, r.rotation.y, 0);
  }
  // our own islander, by avatar (loaded once, then reused)
  async function ownCharacter(avatar) {
    let rec = own.find((o) => o.avatar === avatar && !o.busy);
    if (!rec) {
      const look = await loadCharacter(avatar), sex = AVATARS[avatar].sex;
      look.root.traverse((o) => { o.layers.set(1); if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const walker = createWalker(RAPIER, world, { x: 0, y: -400, z: 0, sex }); walker.setEnabled(false);
      rec = { look, walker, avatar, sex, busy: false, P: null }; rec.P = makePuppet('own', look, walker, sex); rec.P.ownRec = rec; own.push(rec);
    }
    rec.busy = true; return rec;
  }
  function placeOwn(P, x, z, yaw, y0 = null) {
    const y = y0 !== null && Number.isFinite(y0) ? Math.max(y0, ground(x, z)) : standY(x, z); P.walker.place(x, y, z, yaw); P.walker.setEnabled(true); P.walker.state.yaw = yaw;
    P.prev.x = P.cur.x = x; P.prev.y = P.cur.y = y; P.prev.z = P.cur.z = z; P.face = yaw;
    P.look.root.position.set(x, y, z); P.look.root.rotation.set(0, yaw, 0);
    if (!P.look.root.parent) scene.add(P.look.root); P.look.root.visible = true; P.look.play('idle', 0);
  }
  function freeOwn(P) {
    // back to the crowd (as the islander they were) or simply gone
    if (P.crowdId >= 0 && crowdCanHold()) { const f = P.walker.feet(); ctx.crowd.release(P.crowdId, f.x, f.z, P.walker.state.yaw, P.mode === 'flee' ? 'flee' : 'walk'); }
    P.crowdId = -1; P.walker.setEnabled(false); P.walker.place(0, -400, 0); P.look.root.visible = false; if (P.look.root.parent) P.look.root.parent.remove(P.look.root);
    deactivate(P); if (P.ownRec) P.ownRec.busy = false;
  }
  // an islander of the crowd becomes one of ours (or, without the crowd's hold, a stand-in spawned at x, z)
  async function claim(id) {
    const h = ctx.crowd.hold(id); if (!h) return null;
    const avatar = AVATARS[h.av] ? h.av : SPAWN_CAST[0];
    const hx = h.x, hz = h.z, hy = h.y, hyaw = h.yaw;   // (the crowd's record is reused: copy it before waiting)
    const rec = await ownCharacter(avatar), P = rec.P; P.crowdId = id; placeOwn(P, hx, hz, hyaw, hy); activate(P); return P;
  }
  async function spawn(avatar, x, z, yaw = 0, opts = null) { const rec = await ownCharacter(avatar || SPAWN_CAST[Math.floor(Math.random() * SPAWN_CAST.length)]); placeOwn(rec.P, x, z, yaw); activate(rec.P); if (opts && opts.still) rec.P.mode = 'still'; return rec.P; }   // still: stands where put until released (an idle spawned character otherwise walks off)

  // ---- the fight ----
  let F = null, player = null, fightT = 0, endT = 0, seed = 1;
  const stats = { fights: 0, hits: 0, blocks: 0, counters: 0, knockdowns: 0, interventions: 0, interveners: 0, intervenerHurt: 0, assaults: 0, grapples: 0, cuffed: 0, escaped: 0, falls: 0 };
  function startFight(PP, opp, opts = null) {
    seed++;
    let present = pv('bystanders');
    const at = feetOf(PP);
    if (opts && opts.bystanders !== undefined) present = opts.bystanders;   // a set piece's own count (the breakwater: nobody out there)
    else if (ctx.crowd && ctx.crowd.near) { const n = ctx.crowd.near(at.x, at.z, 20, nearBuf); present = typeof n === 'number' ? n : nearBuf.length; }
    F = createFight({ seed: seed * 7 + (ctx.frames | 0), bystanders: present });
    player = PP; fightT = 0; endT = 0; stats.fights++;
    const L = PP.lead, f = F.add({ side: 'player', who: L ? L.name : null, x: at.x, z: at.z, yaw: PP.walker.state.yaw });
    PP.f = f; PP.mode = 'fight'; activate(PP);
    if (opp) addOpponent(opp);
    if (ctx.crowd && ctx.crowd.alarm) ctx.crowd.alarm(at.x, at.z, 25, 0.35, 'fight');
  }
  function addOpponent(P, fightback = null, fighter = null) {
    const f = F.add({ side: 'npc', x: P.cur.x, z: P.cur.z, yaw: P.walker.state.yaw, target: player.f.i, fightback, fighter });
    if (!f) return; P.f = f; P.mode = 'fight'; if (player.f.target < 0) player.f.target = f.i;
  }
  function endFight() {
    for (const P of puppets.slice()) if (P.f && P.mode === 'fight') { if (P.kind === 'own') { P.leaveRun = P.f.state === ST.flee; P.mode = 'leave'; P.timer = 0; P.f = null; } else deactivate(P); }
    F = null; player = null;
  }
  const nearBuf = [];
  // the player's lock-on: someone of the crowd in front, within reach (when the crowd can hand them over)
  let claiming = false;
  async function engageCrowd(PP) {
    if (claiming || !crowdCanHold() || !ctx.crowd.near) return null;
    const at = feetOf(PP), n0 = ctx.crowd.near(at.x, at.z, pv('lock_range'), nearBuf), n = typeof n0 === 'number' ? n0 : nearBuf.length;
    const yaw = PP.walker.state.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), cone = Math.cos(pv('lock_cone') * Math.PI / 180);
    let best = null, bd = Infinity;
    for (let i = 0; i < n; i++) { const o = nearBuf[i], dx = o.x - at.x, dz = o.z - at.z, d = Math.hypot(dx, dz); if (d < 0.2 || (dx * fx + dz * fz) / d < cone) continue; if (d < bd) { bd = d; best = o; } }
    if (!best) return null;
    claiming = true;
    try { const P = await claim(best.uid !== undefined ? best.uid : best.id); return P; } finally { claiming = false; }
  }

  // ---- input ----
  const keyq = [];   // presses since the last step
  // no fight keys in a conversation or on the phone (systems/dialogue.js), unless a fight is already on
  const talking = () => !!(ctx.dialogue && ctx.dialogue.busy && ctx.dialogue.busy());
  const press = (k) => { if (talking() && !(ctx.fight && ctx.fight.active())) return; if (keyq.length < 16) keyq.push(k); };
  const onFoot = () => { const L = ctx.lead(); return L && !L.car; };
  canvas.addEventListener('contextmenu', (e) => { if (onFoot()) e.preventDefault(); });
  // the mouse punches only while it looks around (pointer locked): the first click locks the pointer (systems/camera.js)
  canvas.addEventListener('mousedown', (e) => { if (!onFoot() || !ctx.cam.look) return; if (e.button === 0) press('light'); else if (e.button === 2) press('heavy'); });
  ctx.onKey('KeyJ', () => press('light')); ctx.onKey('KeyK', () => press('heavy')); ctx.onKey('KeyQ', () => press('block'));
  ctx.onKey('KeyF', () => press('shove')); ctx.onKey('Space', () => press(ctx.down('KeyA', 'ArrowLeft') ? 'dodgeL' : ctx.down('KeyD', 'ArrowRight') ? 'dodgeR' : 'dodgeB'));
  const demo = q.has('fightdemo'); let demoT = 0.8, demoN = 0;

  // ---- falls (cars) ----
  function fall(ch, dir, severity) {
    stats.falls++;
    if (ch && ch.crowd !== undefined) {
      if (!crowdCanHold()) return false;
      claim(ch.crowd).then((P) => { if (P) startFall(P, dir, severity); }).catch((e) => console.warn('fight: fall', e));
      return true;
    }
    const P = puppetOf(ch); if (!P) return false;
    if (P.lead && P.lead.car) return false;
    if (P.f && F) { const f = P.f; if (f.state !== ST.falling && f.state !== ST.floor && f.state !== ST.getup) { const plan = fallPlan(severity); if (plan.stagger) { f.move = MOVE.none; f.state = ST.stagger; f.t = 0; f.dur = pv('stagger_heavy_s'); } else { f.floorDur = plan.floor; F.knockDown(f, dir.x, dir.z); } } return true; }
    startFall(P, dir, severity); return true;
  }
  function startFall(P, dir, severity) {
    activate(P); const plan = fallPlan(severity); P.mode = 'fall'; P.plan = plan; P.timer = 0; P.phase = plan.stagger ? 0 : 1;
    const l = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / l, dz = dir.z / l, yaw = P.walker ? P.walker.state.yaw : P.look.root.rotation.y;
    // pushed from behind: forward onto the face; otherwise turned to fall backward along the push
    P.fallFwd = Math.sin(yaw) * dx + Math.cos(yaw) * dz > 0.35; P.face = P.fallFwd ? yaw : Math.atan2(-dx, -dz); P.tx = dx; P.tz = dz;
  }

  // ---- the grapple (police) ----
  function grapple(officer, target) {
    return new Promise((resolve) => {
      const go = (T) => {
        const O = puppetOf(officer);
        if (!O || !T || !O.walker || !T.walker) { resolve('escaped'); return; }
        stats.grapples++;
        if (T.f && F) { T.f.state = ST.held; T.f.t = 0; }
        activate(O); activate(T);
        const isPlayer = T.lead && T.lead === ctx.lead();
        const g = createGrapple({ seed: ++seed * 13, player: isPlayer });
        O.mode = 'grappleO'; T.mode = 'grappleT'; O.g = T.g = g; O.other = T; T.other = O; O.timer = T.timer = 0; T.done = resolve; T.cuffed = false;
        const o = O.walker.feet(), t = T.walker.feet(); let dx = t.x - o.x, dz = t.z - o.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        O.tx = dx; O.tz = dz; O.face = Math.atan2(dx, dz); T.face = O.face; T.fallFwd = true;   // the target goes down on the face, away from the officer
        // the officer lunges from 1 m behind where the target stands
        O.walker.place(t.x - dx * 1.0, Math.max(t.y, ground(t.x - dx * 1.0, t.z - dz * 1.0)), t.z - dz * 1.0, O.face);
      };
      if (target && target.crowd !== undefined) { if (!crowdCanHold()) { resolve('escaped'); return; } claim(target.crowd).then(go); }
      else go(puppetOf(target));
    });
  }
  function release(ch) {
    const P = ch && ch.crowd === undefined ? puppetOf(ch) : null; if (!P) return;
    if (P.kind === 'own') freeOwn(P); else deactivate(P);
  }

  // ---- per step ----
  const stepMs = new Float64Array(600); let stepN = 0; const simMs = new Float64Array(600); let simN = 0;
  let grappleKeys = 0;
  function fighterMove(P, f, dt) {
    // wanted velocity and facing for a fighter in its state
    let vx = 0, vz = 0, face = P.face;
    const tgt = f.target >= 0 ? F.fighters[f.target] : null;
    if (tgt && tgt.on) face = Math.atan2(tgt.x - f.x, tgt.z - f.z);
    switch (f.state) {
      case ST.guard: case ST.block:
        if (f.side === 'player') {
          if (!demo) { const fw = (ctx.down('KeyW', 'ArrowUp') ? 1 : 0) - (ctx.down('KeyS', 'ArrowDown') ? 1 : 0), sd = (ctx.down('KeyD', 'ArrowRight') ? 1 : 0) - (ctx.down('KeyA', 'ArrowLeft') ? 1 : 0), cy = ctx.cam.yaw, dx = Math.sin(cy), dz = Math.cos(cy);
            vx = (dx * fw - dz * sd) * WALK; vz = (dz * fw + dx * sd) * WALK; if (!tgt) face = Math.hypot(vx, vz) > 0.1 ? Math.atan2(vx, vz) : P.walker.state.yaw; }
          else if (tgt) { const d = Math.hypot(tgt.x - f.x, tgt.z - f.z); if (d > 0.95) { vx = Math.sin(face) * 0.9; vz = Math.cos(face) * 0.9; } else if (d < 0.7) { vx = -Math.sin(face) * 0.6; vz = -Math.cos(face) * 0.6; } }
        } else { vx = f.mx * WALK; vz = f.mz * WALK; face = f.face; }
        if (f.state === ST.block) { vx *= 0.5; vz *= 0.5; }
        break;
      case ST.windup: case ST.active: if (f.move !== MOVE.counter) { vx = Math.sin(face) * 0.35; vz = Math.cos(face) * 0.35; } break;
      case ST.dodge: { const k = Math.sin(Math.min(1, f.t / f.dur) * Math.PI) * 2.2; vx = f.dodgeX * k; vz = f.dodgeZ * k; break; }
      case ST.stagger: { const k = Math.max(0, 1 - f.t / f.dur) * 1.4; vx = (f.pushX || 0) * k; vz = (f.pushZ || 0) * k; face = P.face; break; }
      case ST.falling: { const k = Math.max(0, 1 - f.t / f.dur) * 0.5; vx = (f.fallX || 0) * k; vz = (f.fallZ || 0) * k; face = P.face; break; }
      case ST.floor: case ST.getup: face = P.face; break;
      case ST.separated: if (tgt) { const k = f.t < 0.8 ? 1.0 : 0; vx = -Math.sin(face) * k; vz = -Math.cos(face) * k; } break;
      case ST.yield: if (tgt) { vx = -Math.sin(face) * 0.6; vz = -Math.cos(face) * 0.6; } break;
      case ST.flee: { if (tgt) { const dx = f.x - tgt.x, dz = f.z - tgt.z, l = Math.hypot(dx, dz) || 1; vx = dx / l * RUN; vz = dz / l * RUN; face = Math.atan2(vx, vz); } break; }
      default: break;
    }
    P.face = face; P.vx = vx; P.vz = vz;
  }
  function turnTo(W, face, dt, rate = 12) { const d = wrap(face - W.state.yaw); W.state.yaw = wrap(W.state.yaw + Math.max(-rate * dt, Math.min(rate * dt, d))); }
  function stepFight(dt) {
    // the player's keys
    const PP = player, pf = PP.f;
    if (!pf) { endFight(); return; }
    while (keyq.length) { const k = keyq.shift(); if (pf.state !== ST.held) F.press(pf, k); }
    pf.blockHeld = ctx.down('KeyQ');
    if (demo) {
      demoT -= dt;
      const t = pf.target >= 0 ? F.fighters[pf.target] : null;
      if (t && t.state === ST.windup && t.telegraph && t.t < 0.05 && F.rng.next() < 0.5) F.press(pf, 'block');
      if (demoT <= 0 && t) { demoT = 0.5 + F.rng.next() * 0.9; F.press(pf, demoN++ % 3 === 2 ? 'heavy' : 'light'); }
    }
    for (const P of puppets) if (P.f && P.mode === 'fight') { const ft = P.walker.feet(); F.place(P.f, ft.x, ft.z, P.walker.state.yaw); }
    const ts = performance.now(); F.step(dt); simMs[simN++ % simMs.length] = performance.now() - ts;
    // what happened
    for (let i = 0; i < F.nEvents; i++) {
      const e = F.events[i], A = e.a >= 0 ? fpuppet(e.a) : null, B = e.b >= 0 ? fpuppet(e.b) : null;
      switch (e.type) {
        case EV.hit: stats.hits++; if (B) { B.fl = 1; B.flX = Math.sin(A ? A.walker.state.yaw : 0); B.flZ = Math.cos(A ? A.walker.state.yaw : 0); B.hitHead = e.move === MOVE.jab || e.move === MOVE.hook; } break;
        case EV.block: stats.blocks++; break;
        case EV.counter: stats.counters++; break;
        case EV.knockdown: stats.knockdowns++; if (ctx.crowd && ctx.crowd.alarm) ctx.crowd.alarm(e.x, e.z, 25, 0.5, 'fight'); break;
        case EV.assault: stats.assaults++;
          if (ctx.police && typeof ctx.police.crime === 'function') { try { ctx.police.crime({ kind: 'assault', x: e.x, z: e.z, severity: e.n ? 0.7 : e.heavy ? 0.5 : 0.4, injury: !!e.n, victim: B && B.crowdId >= 0 ? { crowd: B.crowdId } : null, by: PP.lead ? PP.lead.name : null, witnesses: F.conflict.present }); } catch (err) { console.warn('fight: police.crime', err); } }
          break;
        case EV.intervene: stats.interveners++; if (e.n === 1) stats.interventions++; recruitIntervener(e.n); break;
        case EV.hurt: stats.intervenerHurt++; { const I = puppets.find((p) => p.mode === 'intervene' && p.timer < 6 && !p.hurt); if (I) { I.hurt = true; I.fl = 1; I.flX = -Math.sin(I.walker.state.yaw); I.flZ = -Math.cos(I.walker.state.yaw); I.staggerT = 0.65; } } break;
        default: break;
      }
    }
    // moves
    for (const P of puppets) {
      if (!P.f || P.mode !== 'fight') continue;
      fighterMove(P, P.f, dt); turnTo(P.walker, P.face, dt);
      move(P.walker, P.vx, P.vz, dt); P.speed = Math.hypot(P.vx, P.vz);
      P.walker.state.speed = P.speed > 0.6 ? P.speed : 0;
    }
    // the end: nobody left fighting the player, or the player walked off
    fightT += dt;
    let engaged = 0;
    for (const P of puppets) {
      if (!P.f || P === PP || P.mode !== 'fight') continue;
      const f = P.f, d = Math.hypot(f.x - pf.x, f.z - pf.z);
      if (f.state === ST.flee && (f.t > 5 || d > 18)) { P.mode = 'leave'; P.timer = 0; P.leaveRun = true; P.f = null; continue; }
      if (d > 12 && f.state === ST.guard) { f.state = ST.done; P.mode = 'leave'; P.timer = 0; P.leaveRun = false; P.f = null; continue; }
      if (f.state !== ST.flee && f.state !== ST.done) engaged++;
    }
    if (!engaged && pf.state !== ST.falling && pf.state !== ST.floor && pf.state !== ST.getup) { endT += dt; if (endT > 1.5) endFight(); } else endT = 0;
  }
  const fpuppet = (i) => { for (const P of puppets) if (P.f && P.f.i === i && P.mode === 'fight') return P; return null; };
  // an intervener: the nearest onlooker steps in between the two (an islander of the crowd, or a stand-in)
  async function recruitIntervener(n) {
    if (!F || !player) return;
    const pf = player.f, opp = pf.target >= 0 ? F.fighters[pf.target] : null; if (!opp) return;
    const cx = (pf.x + opp.x) / 2, cz = (pf.z + opp.z) / 2;
    let P = null;
    if (crowdCanHold()) {
      const m0 = ctx.crowd.near(cx, cz, 25, nearBuf), m = typeof m0 === 'number' ? m0 : nearBuf.length; let best = null, bd = Infinity;
      for (let i = 0; i < m; i++) { const o = nearBuf[i], d = Math.hypot(o.x - cx, o.z - cz); if (d > 2 && d < bd) { bd = d; best = o; } }
      if (best) P = await claim(best.uid !== undefined ? best.uid : best.id);
    }
    if (!P) { const a = Math.atan2(ctx.camera.position.x - cx, ctx.camera.position.z - cz) + Math.PI + (n - 2) * 0.7; P = await spawn(SPAWN_CAST[(n + 1) % SPAWN_CAST.length], cx + Math.sin(a) * 7, cz + Math.cos(a) * 7, a + Math.PI); }
    if (!F) { freeOwn(P); return; }
    P.mode = 'intervene'; P.timer = 0; P.slot = n; P.hurt = false; P.staggerT = 0; P.interveneFor = F;
  }
  function stepIntervener(P, dt) {
    P.timer += dt;
    const live = F && P.interveneFor === F && player;
    let vx = 0, vz = 0;
    if (P.staggerT > 0) { P.staggerT -= dt; const k = P.staggerT; vx = Math.sin(P.walker.state.yaw) * -k; vz = Math.cos(P.walker.state.yaw) * -k; }
    else if (live && P.timer < pv('separate_s') + 6) {
      const pf = player.f, opp = pf.target >= 0 ? F.fighters[pf.target] : null;
      if (opp) {
        // odd interveners hold the islander back, even ones the player: each stands 0.7 m in front of the one they
        // hold, on the side toward the other, the later ones fanned out beside the first
        const holdsOpp = P.slot % 2 === 1, H = holdsOpp ? opp : pf, O2 = holdsOpp ? pf : opp;
        const dx = O2.x - H.x, dz = O2.z - H.z, l = Math.hypot(dx, dz) || 1, a = Math.atan2(dx / l, dz / l) + (Math.floor((P.slot - 1) / 2) % 2 ? 1 : -1) * Math.floor((P.slot + 1) / 4) * 0.75 * (P.slot > 2 ? 1 : 0);
        const tx = H.x + Math.sin(a) * 0.7, tz = H.z + Math.cos(a) * 0.7, d = Math.hypot(tx - P.cur.x, tz - P.cur.z);
        if (d > 0.25) { const s = Math.min(d > 3 ? RUN * 0.6 : WALK, d * 2); vx = (tx - P.cur.x) / d * s; vz = (tz - P.cur.z) / d * s; P.face = Math.atan2(vx, vz); }
        else P.face = Math.atan2(H.x - P.cur.x, H.z - P.cur.z);
        P.near = d < 0.6;
      }
    } else { P.mode = 'leave'; P.timer = 0; P.near = false; }
    turnTo(P.walker, P.face, dt, 8); move(P.walker, vx, vz, dt); P.speed = Math.hypot(vx, vz); P.walker.state.speed = P.speed;
  }
  function stepLeave(P, dt) {
    // walk (or run) away from the fight, then back to the crowd
    P.timer += dt; const run = P.leaveRun;
    if (P.timer < 0.05) { const pp = ctx.player(); const dx = P.cur.x - pp.x, dz = P.cur.z - pp.z; P.face = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.8; }
    const s = run ? RUN : WALK; turnTo(P.walker, P.face, dt, 6); move(P.walker, Math.sin(P.walker.state.yaw) * s, Math.cos(P.walker.state.yaw) * s, dt); P.speed = s; P.walker.state.speed = s;
    if (P.timer > (run ? 4 : 5)) freeOwn(P);
  }
  function stepFall(P, dt) {
    P.timer += dt; const pl = P.plan, W = P.walker;
    if (W) { turnTo(W, P.face, dt, 25); const push = P.phase === 1 ? Math.max(0, 1 - P.timer / pl.fall) * 0.8 : P.phase === 0 ? Math.max(0, 1 - P.timer / 0.65) * 0.9 : 0; move(W, P.tx * push, P.tz * push, dt); W.state.speed = 0; }
    if (P.phase === 0 && P.timer >= pv('stagger_heavy_s')) P.phase = 4;
    else if (P.phase === 1 && P.timer >= pl.fall) { P.phase = 2; P.timer = 0; }
    else if (P.phase === 2 && P.timer >= pl.floor) { P.phase = 3; P.timer = 0; }
    else if (P.phase === 3 && P.timer >= pl.getup) P.phase = 4;
    if (P.phase === 4) { if (P.kind === 'own') { P.mode = 'leave'; P.timer = 0; P.leaveRun = false; } else deactivate(P); }
  }
  function stepGrapple(O, dt) {
    const T = O.other, g = O.g;
    O.timer += dt; T.timer += dt;
    const res = g.step(dt, T.lead && T.lead === ctx.lead() ? grappleKeys : 0); grappleKeys = 0;
    // the officer: the lunge along the clip, then kneeling beside the target's waist
    const tf = T.walker.feet();
    if (g.phase === GRAPPLE.tackle) { const k = Math.min(1, O.timer / pv('tackle_s')); move(O.walker, O.tx * 1.4 * (1 - k), O.tz * 1.4 * (1 - k), dt); move(T.walker, O.tx * 0.9 * (1 - k), O.tz * 0.9 * (1 - k), dt); }
    else { const yaw = T.face, sx = Math.cos(yaw), sz = -Math.sin(yaw), wx = tf.x + Math.sin(yaw) * 0.5 + sx * 0.5, wz = tf.z + Math.cos(yaw) * 0.5 + sz * 0.5, o = O.walker.feet(); move(O.walker, (wx - o.x) * 3, (wz - o.z) * 3, dt); move(T.walker, 0, 0, dt); O.face = Math.atan2(tf.x + Math.sin(yaw) * 0.6 - o.x, tf.z + Math.cos(yaw) * 0.6 - o.z); }
    turnTo(O.walker, O.face, dt, 10); turnTo(T.walker, T.face, dt, 10); O.walker.state.speed = 0; T.walker.state.speed = 0;
    if (res) {
      if (F && player === T) { endFight(); activate(T); }   // the fight is over for someone the police took down
      if (res === 'cuffed') { stats.cuffed++; T.cuffed = true; T.mode = 'cuffed'; T.timer = 0; T.phase = 0; } else { stats.escaped++; T.mode = 'escape'; T.timer = 0; if (T.f) { T.f.state = ST.getup; T.f.t = 0; T.f.dur = pv('getup_s'); } }
      O.mode = 'stand'; O.timer = 0; O.g = null; T.g = null;
      const done = T.done; T.done = null; if (done) done(res);
    }
  }

  // ---- animation of one puppet (after its owner posed it) ----
  const L0 = { clip: null, t: 0, mask: 'all', pose: null, lean: 0, lx: 0, lz: 0 };
  function wantFighter(P, f, o) {
    const meta = banks[P.sex].meta, moving = P.speed > 0.6;
    o.pose = null; o.lean = 0; o.mask = moving ? 'upper' : 'all'; o.clip = 'f_guard_in'; o.t = 9;
    switch (f.state) {
      case ST.block: o.pose = 'block'; break;
      case ST.windup: case ST.active: case ST.recover: {
        const c = f.move === MOVE.jab ? 'f_jab' : f.move === MOVE.hook ? 'f_hook' : f.move === MOVE.shove ? 'f_push' : 'f_cross', m = meta[c];
        const ct = c === 'f_push' ? 0.3 : m.contact, end = c === 'f_push' ? 0.85 : m.duration, W = f.timing[0], A = f.timing[1], R = f.timing[2];
        if (f.state === ST.windup) { const u = Math.min(1, f.t / Math.max(1e-3, W)); o.t = ct * (f.telegraph ? u * u * u : u); if (f.telegraph) { o.lean = -0.25 * Math.sin(u * Math.PI); o.lx = 0; o.lz = 1; } }
        else if (f.state === ST.active) o.t = ct + 0.03 * Math.min(1, f.t / Math.max(1e-3, A));
        else o.t = ct + 0.03 + (end - ct - 0.03) * Math.min(1, f.t / Math.max(1e-3, R));
        o.clip = c; if (c === 'f_push') o.mask = 'all'; else if (c === 'f_hook') o.mask = 'upper';   // the hook's lunge would carry the body through the other
        break;
      }
      case ST.dodge: { const k = Math.sin(Math.min(1, f.t / f.dur) * Math.PI); const yaw = P.walker.state.yaw, c = Math.cos(yaw), s = Math.sin(yaw); o.lx = f.dodgeX * c - f.dodgeZ * s; o.lz = f.dodgeX * s + f.dodgeZ * c; o.lean = 0.5 * k; break; }
      case ST.stagger: { const heavy = f.dur > 0.5, c = heavy ? 'f_stagger' : P.hitHead ? 'f_hit_head' : 'f_hit_chest'; o.clip = c; o.t = meta[c].duration * Math.min(1, f.t / f.dur) * (heavy ? 0.8 : 1); o.mask = 'all'; break; }
      case ST.falling: o.clip = 'f_knockdown'; o.t = meta.f_knockdown.duration * Math.min(1, f.t / f.dur); o.mask = 'all'; break;
      case ST.floor: o.clip = 'f_knockdown'; o.t = 99; o.mask = 'all'; break;
      case ST.getup: o.clip = 'f_getup'; o.t = meta.f_getup.duration * Math.min(1, f.t / f.dur); o.mask = 'all'; break;
      case ST.held: o.clip = null; break;
      case ST.yield: o.clip = null; o.pose = 'handsUp'; break;
      case ST.flee: case ST.done: o.clip = null; break;
      default: break;
    }
  }
  function want(P, o) {
    o.clip = null; o.t = 0; o.mask = 'all'; o.pose = null; o.lean = 0;
    P.pitchWant = 0; P.crumpleW = 0; P.wriggleW = 0;
    const meta = banks[P.sex].meta;
    switch (P.mode) {
      case 'fight': if (P.f) wantFighter(P, P.f, o); break;
      case 'fall': {
        const pl = P.plan;
        if (P.phase === 0) { o.clip = 'f_stagger'; o.t = meta.f_stagger.duration * Math.min(1, P.timer / pv('stagger_heavy_s')) * 0.8; }
        else if (!P.fallFwd) { o.clip = P.phase === 3 ? 'f_getup' : 'f_knockdown'; o.t = P.phase === 1 ? meta.f_knockdown.duration * Math.min(1, P.timer / pl.fall) : P.phase === 2 ? 99 : meta.f_getup.duration * Math.min(1, P.timer / pl.getup); }
        else { const k = P.phase === 1 ? Math.min(1, P.timer / pl.fall) : P.phase === 2 ? 1 : 1 - Math.min(1, P.timer / pl.getup); P.pitchWant = (Math.PI / 2) * k * k; P.crumpleW = Math.sin(k * Math.PI) * 0.8; o.pose = P.phase === 2 || (P.phase === 1 && k > 0.85) ? 'prone' : 'brace'; }
        break;
      }
      case 'grappleT': {
        const g = P.g; if (!g) break;
        const k = g.phase === GRAPPLE.tackle ? Math.min(1, P.timer / pv('tackle_s')) : 1; P.pitchWant = (Math.PI / 2) * k * k; P.crumpleW = Math.sin(k * Math.PI) * 0.7;
        if (g.phase === GRAPPLE.tackle) o.pose = k > 0.85 ? 'prone' : 'brace'; else if (g.phase === GRAPPLE.struggle) { o.pose = 'prone'; P.wriggleW = 1; } else { o.pose = 'cuffed'; P.wriggleW = 0.2; }
        break;
      }
      case 'grappleO': {
        const g = P.g; if (!g) break;
        if (g.phase === GRAPPLE.tackle) { o.clip = 'f_tackle'; o.t = Math.min(0.55, P.timer * 0.8); } else { o.clip = 'f_kneel'; o.t = 0.9 + ((P.timer * 0.8) % 2.6); }
        break;
      }
      case 'cuffed': {
        // face down a moment, then up again with the hands behind the back; standing cuffed until released
        P.timer += 0; const t = P.timer, k = t < 1.4 ? 1 : 1 - Math.min(1, (t - 1.4) / pv('getup_s'));
        P.pitchWant = (Math.PI / 2) * k * k; P.crumpleW = Math.sin(k * Math.PI) * 0.6; o.pose = 'cuffed';
        break;
      }
      case 'escape': { const k = 1 - Math.min(1, P.timer / pv('getup_s')); P.pitchWant = (Math.PI / 2) * k * k; P.crumpleW = Math.sin(k * Math.PI) * 0.8; if (k <= 0) { if (P.f && F) P.mode = 'fight'; else if (P.kind === 'own') { P.mode = 'leave'; P.timer = 0; P.leaveRun = true; } else deactivate(P); } break; }
      case 'stand': if (P.timer < 0.6) { o.clip = 'f_kneel'; o.t = 4.6 + P.timer; } else if (P.kind === 'own') { P.mode = 'leave'; P.timer = 0; P.leaveRun = false; } else deactivate(P); break;
      case 'intervene': if (P.near && P.timer < pv('separate_s') + 6) { o.pose = 'separate'; o.lean = 0.12 + 0.05 * Math.sin(P.timer * 2.1); o.lx = 0; o.lz = 1; } break;
      default: break;
    }
  }
  function animate(P, dt, alpha) {
    const look = P.look, root = look.root;
    if (P.kind === 'own') {
      root.position.set(P.prev.x + (P.cur.x - P.prev.x) * alpha, P.prev.y + (P.cur.y - P.prev.y) * alpha, P.prev.z + (P.cur.z - P.prev.z) * alpha);
      root.rotation.set(0, P.walker.state.yaw, 0);
      const sp = P.walker.state.speed, clip = sp < 0.15 ? 'idle' : sp < 2.2 ? 'walk' : 'run'; look.play(clip, 0.25);
      const act = look.actions[clip]; if (act && look.speeds[clip] > 0) act.timeScale = Math.max(0.5, Math.min(1.6, sp / look.speeds[clip]));
      look.update(dt);
    } else if (P.kind === 'ext' && P.walker) {
      // someone else's character (an officer): its owner leaves it to us while we move it (the grapple)
      root.position.set(P.prev.x + (P.cur.x - P.prev.x) * alpha, P.prev.y + (P.cur.y - P.prev.y) * alpha, P.prev.z + (P.cur.z - P.prev.z) * alpha);
      root.rotation.set(0, P.walker.state.yaw, 0);
    }
    want(P, L0);
    // cross-fade between layers: the previous one held, the new one fading in over FADE seconds
    if (L0.clip !== P.clip) { P.prevClip = P.clip; P.prevT = P.t; P.prevMask = P.mask; P.clip = L0.clip; P.fade = 0; }
    P.t = L0.t; P.mask = L0.mask; P.fade = Math.min(1, P.fade + dt / FADE);
    const rig = P.rig;
    if (P.prevClip && P.fade < 1) applyClip(rig, P.prevClip, P.prevT, P.clip ? 1 : 1 - P.fade, P.prevMask);
    if (P.clip) applyClip(rig, P.clip, P.t, P.prevClip || P.fade < 1 ? P.fade : 1, P.mask);
    // procedural poses, eased
    if (L0.pose) { if (P.pose !== L0.pose) { P.pose = L0.pose; P.poseW = Math.min(P.poseW, 0.2); } P.poseW = Math.min(1, P.poseW + dt * 6); }
    else P.poseW = Math.max(0, P.poseW - dt * 6);
    if (P.pose && P.poseW > 0) applyPose(rig, P.pose, P.poseW);
    if (L0.lean) lean(rig, L0.lx, L0.lz, L0.lean);
    if (P.fl > 0) { const yaw = root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw); flinch(rig, P.flX * c - P.flZ * s, P.flX * s + P.flZ * c, P.fl); P.fl = Math.max(0, P.fl - dt * 5); }
    if (P.crumpleW > 0) crumple(rig, P.crumpleW);
    if (P.wriggleW > 0) wriggle(rig, ctx.simTime, P.wriggleW);
    clampRig(rig);
    // face down: the whole body turned about the feet, lifted by the body's depth; and nothing under the ground
    P.pitch += (P.pitchWant - P.pitch) * Math.min(1, dt * 14); if (!Number.isFinite(P.pitch)) P.pitch = 0;
    const lying = P.pitch > 0.05 || (P.clip === 'f_knockdown' && P.t > 0.3) || (P.clip === 'f_getup' && P.t < 0.9);
    if (P.pitch > 0.001) { const yaw = root.rotation.y; root.rotation.set(0, 0, 0); root.rotateY(yaw); root.rotateX(P.pitch); root.position.y += 0.14 * Math.sin(P.pitch); }
    const want2 = lying ? lift(rig, ground) : 0; P.liftY += (want2 - P.liftY) * Math.min(1, dt * 10); if (!Number.isFinite(P.liftY)) P.liftY = 0; root.position.y += P.liftY;
  }

  ctx.fight = {
    active: () => !!F,
    grapple, fall, release, spawn, carSeverity,
    // a set piece's fight with a character it spawned (systems/setpieces.js: the crewman at the ice hatch)
    start: (opp, opts) => { if (F || !opp) return false; const PP = puppetOf(ctx.lead()); if (!PP) return false; startFight(PP, null, opts); addOpponent(opp, true, opts && opts.fighter); return true; },
    stats: () => ({ ...stats, fighting: !!F, puppets: puppets.length }),
  };
  ctx.expose({ fight: { ...ctx.fight, get F() { return F; }, get puppets() { return puppets; }, start: (opp) => startFight(puppetOf(ctx.lead()), opp), engageCrowd: () => engageCrowd(puppetOf(ctx.lead())), press, get cam() { return ctx.cam; },
    // (review shots) someone steps in now, through the same recruiting as the model's interventions
    intervene: () => { if (!F) return false; F.conflict.joined++; if (F.conflict.firstAt < 0) { F.conflict.firstAt = F.conflict.t; F.separate(); } recruitIntervener(F.conflict.joined); return true; } } });

  // ?blackprobe (debug): after every render to the canvas, a 4 x 4 grid of pixels read back in the same task; a frame
  // whose samples are all near black is counted and logged with the fight and lying states and the camera
  // (window.__blackprobe { frames, black, log })
  if (q.has('blackprobe')) {
    const r = ctx.renderer, gl = r.getContext(), px = new Uint8Array(4), render = r.render.bind(r), cam = ctx.camera, dir = cam.position.clone();
    const BP = window.__blackprobe = { frames: 0, black: 0, darkest: 255, log: [] };
    r.render = (sc, c) => {
      render(sc, c);
      if (r.getRenderTarget() !== null || c !== cam) return;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight; let max = 0;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { gl.readPixels(Math.floor((i + 0.5) / 4 * W), Math.floor((j + 0.5) / 4 * H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); max = Math.max(max, px[0], px[1], px[2]); }
      BP.frames++; BP.darkest = Math.min(BP.darkest, max);
      if (max < 12) {
        BP.black++; cam.getWorldDirection(dir);
        const e = { frame: ctx.frames, t: +ctx.simTime.toFixed(2), max, cam: cam.position.toArray().map((v) => +v.toFixed(2)), dir: dir.toArray().map((v) => +v.toFixed(3)), nan: cam.matrixWorld.elements.some((v) => !Number.isFinite(v)),
          fighters: F ? F.fighters.filter((f) => f.on).map((f) => f.side + ':' + Object.keys(ST)[f.state]).join(' ') : null,
          puppets: puppets.map((P) => `${P.kind}:${P.mode}:${P.clip || '-'}@${P.t.toFixed(2)} pitch ${P.pitch.toFixed(2)} lift ${P.liftY.toFixed(2)} root ${P.look.root.position.toArray().map((v) => v.toFixed(2)).join(',')}`) };
        if (BP.log.length < 50) BP.log.push(e); console.warn('blackprobe', JSON.stringify(e));
      }
    };
  }

  // ?fight: an islander squares up in front of the player on foot
  let pendingSpawn = q.has('fight'), demoGap = 3;
  return {
    step(dt) {
      const t0 = performance.now();
      const L = ctx.lead();
      // ?fight&fightdemo: another islander squares up a few seconds after each fight (soaks)
      if (demo && q.has('fight') && !F && !pendingSpawn) { demoGap -= dt; if (demoGap <= 0) { demoGap = 3; pendingSpawn = true; } }
      if (pendingSpawn && L && !L.car && ctx.frames > 2) {
        pendingSpawn = false; const PP = puppetOf(L), y = L.walker.state.yaw, x = L.cur.x + Math.sin(y) * 2.2, z = L.cur.z + Math.cos(y) * 2.2;
        spawn(q.get('fight') && AVATARS[q.get('fight')] ? q.get('fight') : 'm07', x, z, y + Math.PI).then((P) => { if (!F) startFight(PP, null); addOpponent(P, true); });
      }
      // a punch with nobody fighting: lock on to an islander in front (they become the opponent)
      if (!F && keyq.length && L && !L.car) {
        const k = keyq[0];
        if ((k === 'light' || k === 'heavy' || k === 'shove') && crowdCanHold() && !(ctx.story && ctx.story.quiet && ctx.story.quiet())) {
          if (!claiming) { const PP = puppetOf(L); engageCrowd(PP).then((P) => { if (P && !F) { startFight(PP, null); addOpponent(P); } else if (!P) keyq.length = 0; }); }
        } else keyq.length = 0;
      }
      if (F && player) {
        if (player.lead && player.lead.car) endFight(); else stepFight(dt);
      } else if (keyq.length > 4) keyq.length = 0;
      // held by an officer: the struggle keys
      for (const P of puppets) if (P.mode === 'grappleT' && P.lead === L) { for (const k of keyq) if (k === 'dodgeB' || k === 'dodgeL' || k === 'dodgeR' || k === 'shove' || k === 'light') grappleKeys++; keyq.length = 0; }
      for (let i = puppets.length - 1; i >= 0; i--) {
        const P = puppets[i]; if (!P) continue;
        switch (P.mode) {
          case 'fall': stepFall(P, dt); break;
          case 'grappleO': stepGrapple(P, dt); break;
          case 'grappleT': break;
          case 'cuffed': P.timer += dt; if (P.walker) { move(P.walker, 0, 0, dt); P.walker.state.speed = 0; } break;
          case 'escape': P.timer += dt; if (P.walker) move(P.walker, 0, 0, dt); break;
          case 'stand': P.timer += dt; break;
          case 'intervene': stepIntervener(P, dt); break;
          case 'leave': stepLeave(P, dt); break;
          case 'none': if (P.kind === 'own' && P.on && !P.f) { P.mode = 'leave'; P.timer = 0; } break;
          default: break;
        }
      }
      stepMs[stepN++ % stepMs.length] = performance.now() - t0;
    },
    post() { for (const P of puppets) if (P.kind === 'own') { P.prev.x = P.cur.x; P.prev.y = P.cur.y; P.prev.z = P.cur.z; const f = P.walker.feet(); P.cur.x = f.x; P.cur.y = f.y; P.cur.z = f.z; } else if (P.lead) { P.cur.x = P.lead.cur.x; P.cur.y = P.lead.cur.y; P.cur.z = P.lead.cur.z; } else if (P.walker) { P.prev.x = P.cur.x; P.prev.y = P.cur.y; P.prev.z = P.cur.z; const f = P.walker.feet(); P.cur.x = f.x; P.cur.y = f.y; P.cur.z = f.z; if (P.fresh) { P.prev.x = f.x; P.prev.y = f.y; P.prev.z = f.z; P.fresh = false; } } },
    frame(dt, alpha) { for (let i = 0; i < puppets.length; i++) animate(puppets[i], dt, alpha); },
    stats() {
      const pc = (a, n) => { const s = Array.from(a.subarray(0, Math.min(n, a.length))).sort((x, y) => x - y); return (k) => (s.length ? +s[Math.min(s.length - 1, Math.floor(k * s.length))].toFixed(3) : null); }, p = pc(stepMs, stepN), q = pc(simMs, simN);
      // fightSimMs: the fight model alone (js/sim/fight.js) while a fight is on; fightStepMs: the whole step, with the
      // character controllers of everyone it moves
      return { fightActive: !!F, fightPuppets: puppets.length, fightOwn: own.filter((o) => o.busy).length, fightStepMs: { p50: p(0.5), p95: p(0.95) }, fightSimMs: { p50: q(0.5), p95: q(0.95) }, fightStats: { ...stats } };
    },
  };
}
