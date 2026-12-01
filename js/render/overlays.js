// Fight animation on the Rocketbox characters: clip layers and procedural overlays put on the skeleton after its own
// mixer has posed it, kept inside joint limits and on the ground.
// The route (decided on screenshots of one character, docs/check-screens/fight-route-p4.webp): the punches, guard, hit
// reactions, knock-down, get-up from lying, shove, shoulder charge and kneeling are Quaternius Universal Animation
// Library clips (v1 and v2 Standard, CC0) retargeted at bake time onto the Biped skeleton by world-space rotation
// deltas from each rig's rest pose with a per-bone swing alignment (retargetKit below), then clamped to the joint
// limits and saved as assets/characters/anim_f_fight.glb and anim_m_fight.glb. What those clips lack is procedural
// here: block, hands behind the back (cuffs), hands up, pulling apart, the forward (face-down) fall and lying prone,
// the struggle, the dodge lean and the flinch of a hit.
// Pure module: no three.js import (it works on whatever the caller passes: bones with .quaternion and .position, the
// clips' tracks), so the Node tests run it. Nothing here allocates per frame: scratch objects are made on first use
// from the caller's own classes.
//   const bank = createClipBank(gltf)            the fight clips of one sex (gltf: the loaded anim_<sex>_fight.glb);
//                                                bank.meta[name] = { duration, pelvis0, pelvis1 } (metres, root space)
//   const rig = rigOf(look, bank)                a character's bones by name, with the rest pose of its sex
//   applyClip(rig, name, t, w, mask)             blend the clip's pose at t seconds over the bones with weight w;
//                                                mask 'all' | 'upper' (spine up: punch while stepping) | 'arms'
//   applyPose(rig, name, w, side)                a procedural pose: 'block' | 'cuffed' | 'handsUp' | 'separate' | 'brace' | 'prone'
//   lean(rig, ax, az, angle)                     bend the spine toward a character-space direction (dodge, a wind-up)
//   flinch(rig, dx, dz, k), crumple(rig, w)      the head snapping from a blow; knees and hips folding in a fall
//   wriggle(rig, t, w)                           the struggle on the ground
//   clampRig(rig)                                every bone back inside its joint limits (call last)
//   lift(rig, heightAt)                          metres to raise the root so no part of a lying body is under ground
//   JOINTS, swingTwist(q, rest), limitOf(name), clampQ(q, rest, lim), limitReport(rig)   the limits (degrees from the
//                                                rest pose) and the checks the tests and the bake use
//   retargetKit(THREE) -> { mapFor, createRetargeter, fixHinges }   the bake's retargeting (not used in play)
import { register, S, C, pv } from '../sim/params.js';

register({
  cdc_rom: { t: 'Soucie et al. (2011), Range of motion measurements: reference values and a database for comparison studies, Haemophilia 17: 500-507; CDC Normal Joint Range of Motion Study, ages 20-44, passive goniometry (table of reference values)', u: 'https://archive.cdc.gov/www_cdc_gov/ncbddd/jointrom/index.html' },
}, {
  rom_elbow_flex: S(150.0, 'deg', 'cdc_rom', 'elbow flexion, women 20-44 (men 144.6): the swing limit of the forearm'),
  rom_forearm_turn: S(172.6, 'deg', 'cdc_rom', 'supination 90.6 + pronation 82.0, women 20-44: the twist limit of the forearm from any rest'),
  rom_shoulder_flex: S(172.0, 'deg', 'cdc_rom', 'shoulder flexion, women 20-44 (men 168.8): the swing limit of the upper arm'),
  rom_hip_flex: S(133.8, 'deg', 'cdc_rom', 'hip flexion, women 20-44 (men 130.4): the swing limit of the thigh'),
  rom_knee_flex: S(141.9, 'deg', 'cdc_rom', 'knee flexion, women 20-44 (men 137.7): the swing limit of the calf'),
  rom_ankle_arc: S(75.9, 'deg', 'cdc_rom', 'ankle plantar flexion 62.1 + dorsiflexion 13.8, women 20-44: the swing limit of the foot from any rest'),
  rom_spine_seg: C(50, 'deg', 'cdc_rom', 'ESTIMATE: swing of each of the three Biped spine bones from rest (the reference values do not cover the spine; the retargeted rests differ by up to about 15 degrees)', [35, 60]),
  rom_neck: C(60, 'deg', 'cdc_rom', 'ESTIMATE: swing and twist of the neck and of the head bones each (not in the reference values)', [45, 80]),
  rom_clavicle: C(50, 'deg', 'cdc_rom', 'ESTIMATE: swing of the clavicle (shrug and reach; not in the reference values)', [30, 60]),
  rom_shoulder_twist: C(100, 'deg', 'cdc_rom', 'ESTIMATE: twist of the upper arm from rest (not in the reference values)', [70, 110]),
  rom_wrist: C(85, 'deg', 'cdc_rom', 'ESTIMATE: swing and twist of the hand bone, which carries part of the turn of the forearm in the Biped (not in the reference values)', [70, 100]),
  rom_twist_soft: C(45, 'deg', 'cdc_rom', 'ESTIMATE: twist of spine, hip and ankle bones and the clavicle (not in the reference values)', [30, 60]),
  rom_knee_twist: C(55, 'deg', 'cdc_rom', 'ESTIMATE: twist of the bent knee (kneeling; not in the reference values)', [30, 60]),
  rom_digit: C(110, 'deg', 'cdc_rom', 'ESTIMATE: swing of a finger or toe joint, twist a quarter of it (not in the reference values)', [80, 120]),
});

// limits per Biped bone: [swing, twist] in degrees from the rest pose, about the bone's own axis (local +x in 3ds Max)
const LIM = {
  Spine: ['rom_spine_seg', 'rom_twist_soft'], Spine1: ['rom_spine_seg', 'rom_twist_soft'], Spine2: ['rom_spine_seg', 'rom_twist_soft'],
  Neck: ['rom_neck', 'rom_neck'], Head: ['rom_neck', 'rom_neck'],
  Clavicle: ['rom_clavicle', 'rom_twist_soft'], UpperArm: ['rom_shoulder_flex', 'rom_shoulder_twist'], Forearm: ['rom_elbow_flex', 'rom_forearm_turn'], Hand: ['rom_wrist', 'rom_wrist'],
  Thigh: ['rom_hip_flex', 'rom_twist_soft'], Calf: ['rom_knee_flex', 'rom_knee_twist'], Foot: ['rom_ankle_arc', 'rom_twist_soft'], Toe: ['rom_digit', 0.25],
  Finger: ['rom_digit', 0.25],
};
const val = (v, ref) => (typeof v === 'string' ? pv(v) : v < 1 ? v * ref : v);   // a fraction is of the swing limit
// the limit of a bone by name (null: unlimited, e.g. Bip01 and the pelvis carry the whole body)
export function limitOf(name) {
  const m = /^Bip0[12]_(?:[LR]_)?([A-Za-z]+?)(\d*)$/.exec(name); if (!m) return null;
  const key = /^Finger/.test(m[1]) ? 'Finger' : m[1] === 'Spine' ? (m[2] === '' ? 'Spine' : 'Spine' + m[2]) : m[1];
  const l = LIM[key]; if (!l) return null; const sw = val(l[0]); return { swing: sw, twist: val(l[1], sw) };
}
export const JOINTS = Object.keys(LIM);

// ---- quaternion helpers on plain { x, y, z, w } ----
const qmul = (a, b, o) => { const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z; o.x = x; o.y = y; o.z = z; o.w = w; return o; };
const qinv = (a, o) => { o.x = -a.x; o.y = -a.y; o.z = -a.z; o.w = a.w; return o; };
const qnorm = (o) => { const l = Math.hypot(o.x, o.y, o.z, o.w) || 1; o.x /= l; o.y /= l; o.z /= l; o.w /= l; return o; };
function qslerp(a, b, t, o) {   // o = slerp(a, b, t) (o may be a)
  let cs = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w, bx = b.x, by = b.y, bz = b.z, bw = b.w;
  if (cs < 0) { cs = -cs; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let k0 = 1 - t, k1 = t;
  if (cs < 0.9995) { const th = Math.acos(cs), s = Math.sin(th); k0 = Math.sin((1 - t) * th) / s; k1 = Math.sin(t * th) / s; }
  o.x = a.x * k0 + bx * k1; o.y = a.y * k0 + by * k1; o.z = a.z * k0 + bz * k1; o.w = a.w * k0 + bw * k1; return qnorm(o);
}
const qaxis = (ax, ay, az, ang, o) => { const s = Math.sin(ang / 2); o.x = ax * s; o.y = ay * s; o.z = az * s; o.w = Math.cos(ang / 2); return o; };
// rotation taking unit vector u onto unit vector v
function qfromTo(ux, uy, uz, vx, vy, vz, o) {
  const d = ux * vx + uy * vy + uz * vz;
  if (d < -0.999999) { let ax = 0, ay = -uz, az = uy; if (Math.hypot(ay, az) < 1e-6) { ax = uz; ay = 0; az = -ux; } const l = Math.hypot(ax, ay, az); return qaxis(ax / l, ay / l, az / l, Math.PI, o); }
  o.x = uy * vz - uz * vy; o.y = uz * vx - ux * vz; o.z = ux * vy - uy * vx; o.w = 1 + d; return qnorm(o);
}
const R = { x: 0, y: 0, z: 0, w: 1 }, T = { x: 0, y: 0, z: 0, w: 1 }, SW = { x: 0, y: 0, z: 0, w: 1 }, TW = { x: 0, y: 0, z: 0, w: 1 }, Q1 = { x: 0, y: 0, z: 0, w: 1 }, Q2 = { x: 0, y: 0, z: 0, w: 1 };
// swing and twist (degrees) of local rotation q relative to rest: rel = rest^-1 q = swing * twist, twist about local +x
const ST = { swing: 0, twist: 0 };
export function swingTwist(q, rest, out = ST) {
  qmul(qinv(rest, R), q, T); if (T.w < 0) { T.x = -T.x; T.y = -T.y; T.z = -T.z; T.w = -T.w; }
  const tl = Math.hypot(T.x, T.w) || 1; TW.x = T.x / tl; TW.y = 0; TW.z = 0; TW.w = T.w / tl;
  qmul(T, qinv(TW, Q1), SW);
  out.twist = 2 * Math.atan2(Math.abs(TW.x), TW.w) * 180 / Math.PI;
  out.swing = 2 * Math.acos(Math.min(1, Math.abs(SW.w))) * 180 / Math.PI;
  return out;
}
// q (local) clamped in place to the limits, relative to rest; returns true if it had to move
export function clampQ(q, rest, lim) {
  if (!lim) return false;
  swingTwist(q, rest);
  if (ST.swing <= lim.swing + 1e-3 && ST.twist <= lim.twist + 1e-3) return false;
  // T = rest^-1 q (w >= 0), TW its twist, SW its swing (from swingTwist): scale each angle down to its limit
  if (ST.swing > lim.swing) { Q2.x = 0; Q2.y = 0; Q2.z = 0; Q2.w = 1; qslerp(Q2, SW, lim.swing / ST.swing, SW); }
  if (ST.twist > lim.twist) { Q2.x = 0; Q2.y = 0; Q2.z = 0; Q2.w = 1; qslerp(Q2, TW, lim.twist / ST.twist, TW); }
  qnorm(qmul(rest, qmul(SW, TW, Q1), q));
  return true;
}

// ---- the clip bank of one sex: interpolants made once, shared by every character of that sex ----
const BIP = /^Bip0[12]/;
export function createClipBank(gltf) {
  let meta = {}; const rest = {};
  gltf.scene.traverse((o) => { if (o.userData && o.userData.clips) meta = o.userData.clips; if (BIP.test(o.name)) rest[o.name] = { x: o.quaternion.x, y: o.quaternion.y, z: o.quaternion.z, w: o.quaternion.w }; });
  const clips = {};
  for (const clip of gltf.animations) {
    clips[clip.name] = { name: clip.name, duration: clip.duration, tracks: clip.tracks.map((t) => { const dot = t.name.lastIndexOf('.'); return { bone: t.name.slice(0, dot), pos: t.name.slice(dot + 1) === 'position', interp: t.createInterpolant() }; }) };
  }
  return { meta, rest, clips };
}

// ---- a character's rig: its bones by name, which bone each clip track drives, the limited bones with their rests ----
const UPPER = /Spine1|Spine2|Neck|Head|Clavicle|UpperArm|Forearm|Hand|Finger/, ARMS = /Clavicle|UpperArm|Forearm|Hand|Finger/;
const rigs = new WeakMap();
export function rigOf(look, bank) {
  const had = rigs.get(look.model); if (had && had.bank === bank) return had;
  const bones = {}; look.model.traverse((o) => { if (BIP.test(o.name)) bones[o.name] = o; });
  const map = {}; for (const [n, c] of Object.entries(bank.clips)) map[n] = c.tracks.map((t) => bones[t.bone] || null);
  const limited = []; for (const [n, b] of Object.entries(bones)) { const lim = limitOf(n), r = bank.rest[n]; if (lim && r) limited.push([b, r, lim]); }
  const V = look.root.position.constructor, Q = look.root.quaternion.constructor;
  const rig = { look, bank, bones, map, limited, root: look.root, v1: new V(), v2: new V(), q1: new Q(), q2: new Q(), q3: new Q(),
    upper: Object.fromEntries(Object.keys(bones).map((n) => [n, UPPER.test(n)])), arms: Object.fromEntries(Object.keys(bones).map((n) => [n, ARMS.test(n)])) };
  rigs.set(look.model, rig);
  return rig;
}

// blend a clip's pose at time t (clamped to the clip) onto the bones with weight w
export function applyClip(rig, name, t, w, mask = 'all') {
  const c = rig.bank.clips[name]; if (!c || w <= 0) return;
  const tt = Math.max(0, Math.min(c.duration, t)), list = rig.map[name], sel = mask === 'upper' ? rig.upper : mask === 'arms' ? rig.arms : null;
  for (let i = 0; i < c.tracks.length; i++) {
    const b = list[i]; if (!b) continue;
    const tr = c.tracks[i];
    if (tr.pos) { if (sel) continue; const v = tr.interp.evaluate(tt), p = b.position; p.set(p.x + (v[0] - p.x) * w, p.y + (v[1] - p.y) * w, p.z + (v[2] - p.z) * w); continue; }
    if (sel && !sel[b.name]) continue;
    const v = tr.interp.evaluate(tt), q = b.quaternion;
    Q1.x = q.x; Q1.y = q.y; Q1.z = q.z; Q1.w = q.w; Q2.x = v[0]; Q2.y = v[1]; Q2.z = v[2]; Q2.w = v[3];
    if (w >= 1) q.set(Q2.x, Q2.y, Q2.z, Q2.w); else { qslerp(Q1, Q2, w, Q1); q.set(Q1.x, Q1.y, Q1.z, Q1.w); }
  }
}

// rotate a bone by a world-space rotation r, keeping its parent where it is: local' = Pw^-1 r Pw local
const WQ = { x: 0, y: 0, z: 0, w: 1 }, PQ = { x: 0, y: 0, z: 0, w: 1 }, LQ = { x: 0, y: 0, z: 0, w: 1 }, RQ = { x: 0, y: 0, z: 0, w: 1 }, IQ = { x: 0, y: 0, z: 0, w: 1 };
function preRotate(rig, b, r) {
  b.parent.getWorldQuaternion(rig.q1); PQ.x = rig.q1.x; PQ.y = rig.q1.y; PQ.z = rig.q1.z; PQ.w = rig.q1.w;
  LQ.x = b.quaternion.x; LQ.y = b.quaternion.y; LQ.z = b.quaternion.z; LQ.w = b.quaternion.w;
  qmul(r, PQ, WQ); qmul(qinv(PQ, IQ), WQ, WQ); qmul(WQ, LQ, LQ);
  b.quaternion.set(LQ.x, LQ.y, LQ.z, LQ.w);
}
// character space (the root's frame: +z forward, +x the character's left, +y up) to world
const CD = { x: 0, y: 0, z: 0 };
function charDir(rig, x, y, z) {
  rig.root.getWorldQuaternion(rig.q2); const q = rig.q2;
  const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
  CD.x = ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y; CD.y = iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z; CD.z = iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x;
  const l = Math.hypot(CD.x, CD.y, CD.z) || 1; CD.x /= l; CD.y /= l; CD.z /= l; return CD;
}
// turn a bone so that its child lies along a character-space direction, by weight w
function aim(rig, name, child, x, y, z, w) {
  const b = rig.bones[name], c = rig.bones[child]; if (!b || !c || w <= 0) return;
  b.getWorldPosition(rig.v1); c.getWorldPosition(rig.v2);
  let ux = rig.v2.x - rig.v1.x, uy = rig.v2.y - rig.v1.y, uz = rig.v2.z - rig.v1.z; const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  const d = charDir(rig, x, y, z);
  qfromTo(ux, uy, uz, d.x, d.y, d.z, RQ); if (w < 1) { Q2.x = 0; Q2.y = 0; Q2.z = 0; Q2.w = 1; qslerp(Q2, RQ, w, RQ); }
  preRotate(rig, b, RQ);
}
// procedural poses: [bone, its child, character-space direction of the bone] for the left side; the right mirrors x
const POSES = {
  block: [['UpperArm', 'Forearm', 0.3, -0.45, 0.85], ['Forearm', 'Hand', -0.3, 0.92, 0.25], ['Hand', 'Finger2', -0.1, 0.95, 0.3]],
  cuffed: [['UpperArm', 'Forearm', 0.22, -0.88, -0.42], ['Forearm', 'Hand', -0.92, 0.05, -0.38], ['Hand', 'Finger2', -0.95, -0.1, -0.1]],
  handsUp: [['UpperArm', 'Forearm', 0.65, 0.55, 0.3], ['Forearm', 'Hand', 0.12, 0.98, 0.15], ['Hand', 'Finger2', 0.05, 0.98, 0.2]],
  separate: [['UpperArm', 'Forearm', 0.3, -0.15, 0.94], ['Forearm', 'Hand', 0.08, 0.2, 0.97], ['Hand', 'Finger2', 0, 0.85, 0.5]],
  brace: [['UpperArm', 'Forearm', 0.3, -0.25, 0.92], ['Forearm', 'Hand', 0.1, -0.35, 0.93]],
  // lying face down: the arms flat beside the head (in the pitched body's frame +y runs toward the head, -z up)
  prone: [['UpperArm', 'Forearm', 0.75, 0.6, 0.12], ['Forearm', 'Hand', -0.2, 0.97, 0.1], ['Hand', 'Finger2', -0.1, 0.95, 0.15]],
};
export const POSE_NAMES = Object.keys(POSES);
// side: 0 both arms, 1 the left only, -1 the right only
export function applyPose(rig, name, w, side = 0) {
  const P = POSES[name]; if (!P || w <= 0) return;
  for (let k = 0; k < 2; k++) {
    const s = k === 0 ? 'L' : 'R', m = k === 0 ? 1 : -1; if ((side > 0 && k === 1) || (side < 0 && k === 0)) continue;
    for (let i = 0; i < P.length; i++) { const p = P[i]; aim(rig, BONE[s][p[0]], BONE[s][p[1]], p[2] * m, p[3], p[4], w); }
  }
}
const BONE = { L: {}, R: {} };
for (const s of ['L', 'R']) for (const n of ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Finger2', 'Thigh', 'Calf', 'Foot']) BONE[s][n] = `Bip01_${s}_${n}`;
// bend the spine toward a character-space horizontal direction (ax, az) by an angle in radians, spread over three bones
const SPINE = ['Bip01_Spine1', 'Bip01_Spine2', 'Bip01_Neck'];
export function lean(rig, ax, az, angle) {
  if (Math.abs(angle) < 1e-4) return;
  const l = Math.hypot(ax, az) || 1, d = charDir(rig, az / l, 0, -ax / l);   // the axis: up x direction
  qaxis(d.x, d.y, d.z, angle / 3, Q2);
  for (let i = 0; i < 3; i++) { const b = rig.bones[SPINE[i]]; if (b) preRotate(rig, b, Q2); }
}
function turn(rig, n, x, y, z, a) { const b = rig.bones[n]; if (!b || Math.abs(a) < 1e-5) return; const d = charDir(rig, x, y, z); qaxis(d.x, d.y, d.z, a, Q2); preRotate(rig, b, Q2); }
// the struggle on the ground: the trunk rolls, the legs kick, the arms pull
export function wriggle(rig, t, w) {
  if (w <= 0) return;
  turn(rig, 'Bip01_Spine1', 0, 1, 0, 0.22 * w * Math.sin(t * 8.3));
  turn(rig, 'Bip01_Spine2', 0, 1, 0, 0.18 * w * Math.sin(t * 8.3 + 0.6));
  turn(rig, 'Bip01_L_Thigh', 1, 0, 0, 0.35 * w * Math.sin(t * 6.1));
  turn(rig, 'Bip01_R_Thigh', 1, 0, 0, 0.35 * w * Math.sin(t * 6.1 + Math.PI));
  turn(rig, 'Bip01_L_Calf', 1, 0, 0, -0.5 * w * Math.max(0, Math.sin(t * 6.1)));
  turn(rig, 'Bip01_R_Calf', 1, 0, 0, -0.5 * w * Math.max(0, Math.sin(t * 6.1 + Math.PI)));
  turn(rig, 'Bip01_L_UpperArm', 0, 0, 1, 0.25 * w * Math.sin(t * 7.2));
  turn(rig, 'Bip01_R_UpperArm', 0, 0, 1, -0.25 * w * Math.sin(t * 7.2 + 1));
}
// a quick flinch of the head and chest away from a blow (dx, dz: the blow's direction in character space), k 0..1
export function flinch(rig, dx, dz, k) {
  if (k <= 0) return;
  const l = Math.hypot(dx, dz) || 1, ax = dz / l, az = -dx / l;
  turn(rig, 'Bip01_Neck', ax, 0, az, 0.35 * k); turn(rig, 'Bip01_Head', ax, 0, az, 0.25 * k); turn(rig, 'Bip01_Spine2', ax, 0, az, 0.12 * k);
}
// the legs folded under for a forward fall (bent knees and hips), weight w
export function crumple(rig, w) {
  if (w <= 0) return;
  turn(rig, 'Bip01_L_Thigh', 1, 0, 0, -0.55 * w); turn(rig, 'Bip01_R_Thigh', 1, 0, 0, -0.45 * w);
  turn(rig, 'Bip01_L_Calf', 1, 0, 0, 0.9 * w); turn(rig, 'Bip01_R_Calf', 1, 0, 0, 0.75 * w);
}
// every limited bone back inside its limits; returns how many had to move
const CQ = { x: 0, y: 0, z: 0, w: 1 };
export function clampRig(rig) {
  let n = 0;
  for (let i = 0; i < rig.limited.length; i++) {
    const [b, rest, lim] = rig.limited[i], q = b.quaternion; CQ.x = q.x; CQ.y = q.y; CQ.z = q.z; CQ.w = q.w;
    if (clampQ(CQ, rest, lim)) { q.set(CQ.x, CQ.y, CQ.z, CQ.w); n++; }
  }
  return n;
}
// how far the root must rise so that head, trunk, hips, hands and feet are not under the ground (lying on a slope)
// (clearances small: the clips and poses are made for flat ground, so this only answers a slope under the body)
const PARTS = [['Bip01_Head', 0.04], ['Bip01_Pelvis', 0.04], ['Bip01_Spine2', 0.04], ['Bip01_L_Hand', 0], ['Bip01_R_Hand', 0], ['Bip01_L_Foot', 0.02], ['Bip01_R_Foot', 0.02]];
export function lift(rig, heightAt) {
  rig.root.updateMatrixWorld(true);
  let need = 0;
  for (let i = 0; i < PARTS.length; i++) { const b = rig.bones[PARTS[i][0]]; if (!b) continue; b.getWorldPosition(rig.v1); const g = heightAt(rig.v1.x, rig.v1.z) + PARTS[i][1] - rig.v1.y; if (g > need) need = g; }
  return Math.min(0.6, need);
}
// the worst excess over any limit in degrees, and where (tests)
export function limitReport(rig) {
  let worst = 0, at = '';
  for (const [b, rest, lim] of rig.limited) { const st = swingTwist(b.quaternion, rest); const o = Math.max(st.swing - lim.swing, st.twist - lim.twist); if (o > worst) { worst = o; at = b.name; } }
  return { worst, at };
}

// ---- the retargeting used to bake the fight clips (run in a page with three.js: retargetKit(THREE)) ----
// World-space rotation deltas from each rig's rest pose (the source's A_TPose clip, the Biped's bind pose), a per-bone
// swing alignment so the two rests match, the hips' travel scaled by hip height, then knees and elbows turned into
// their hinge plane. Bake: for each clip and frame, rt.poseAt(clip, t); fixHinges(byName); clamp every bone
// (clampQ, limitOf); store the Biped bones' local rotations and Bip01's position.
export function retargetKit(THREE) {

  const san = (n) => THREE.PropertyBinding.sanitizeNodeName(n);
  // Biped finger names: Finger1, Finger11, Finger12 (index); Finger0, Finger01, Finger02 (thumb)
  function fingerMap(src, side, srcSide) {
    const out = {};
    const sets = src === 'ual2'
      ? [['thumb', '0'], ['index', '1'], ['middle', '2'], ['ring', '3'], ['pinky', '4']]
      : [['thumb', '0'], ['f_index', '1'], ['f_middle', '2'], ['f_ring', '3'], ['f_pinky', '4']];
    for (const [n, d] of sets) for (let k = 1; k <= 3; k++) {
      const s = src === 'ual2' ? `${n}_0${k}_${srcSide}` : `DEF-${n}.0${k}.${srcSide.toUpperCase()}`;
      out[s] = `Bip01_${side}_Finger${d}${k === 1 ? '' : String(k - 1)}`;
    }
    return out;
  }
  function mapFor(src) {
    if (src === 'ual2') return {
      pelvis: 'Bip01_Pelvis', spine_01: 'Bip01_Spine', spine_02: 'Bip01_Spine1', spine_03: 'Bip01_Spine2', neck_01: 'Bip01_Neck', Head: 'Bip01_Head',
      clavicle_l: 'Bip01_L_Clavicle', upperarm_l: 'Bip01_L_UpperArm', lowerarm_l: 'Bip01_L_Forearm', hand_l: 'Bip01_L_Hand',
      clavicle_r: 'Bip01_R_Clavicle', upperarm_r: 'Bip01_R_UpperArm', lowerarm_r: 'Bip01_R_Forearm', hand_r: 'Bip01_R_Hand',
      thigh_l: 'Bip01_L_Thigh', calf_l: 'Bip01_L_Calf', foot_l: 'Bip01_L_Foot', ball_l: 'Bip01_L_Toe0',
      thigh_r: 'Bip01_R_Thigh', calf_r: 'Bip01_R_Calf', foot_r: 'Bip01_R_Foot', ball_r: 'Bip01_R_Toe0',
      ...fingerMap('ual2', 'L', 'l'), ...fingerMap('ual2', 'R', 'r'),
    };
    return {
      'DEF-hips': 'Bip01_Pelvis', 'DEF-spine.001': 'Bip01_Spine', 'DEF-spine.002': 'Bip01_Spine1', 'DEF-spine.003': 'Bip01_Spine2', 'DEF-neck': 'Bip01_Neck', 'DEF-head': 'Bip01_Head',
      'DEF-shoulder.L': 'Bip01_L_Clavicle', 'DEF-upper_arm.L': 'Bip01_L_UpperArm', 'DEF-forearm.L': 'Bip01_L_Forearm', 'DEF-hand.L': 'Bip01_L_Hand',
      'DEF-shoulder.R': 'Bip01_R_Clavicle', 'DEF-upper_arm.R': 'Bip01_R_UpperArm', 'DEF-forearm.R': 'Bip01_R_Forearm', 'DEF-hand.R': 'Bip01_R_Hand',
      'DEF-thigh.L': 'Bip01_L_Thigh', 'DEF-shin.L': 'Bip01_L_Calf', 'DEF-foot.L': 'Bip01_L_Foot', 'DEF-toe.L': 'Bip01_L_Toe0',
      'DEF-thigh.R': 'Bip01_R_Thigh', 'DEF-shin.R': 'Bip01_R_Calf', 'DEF-foot.R': 'Bip01_R_Foot', 'DEF-toe.R': 'Bip01_R_Toe0',
      ...fingerMap('ual1', 'L', 'l'), ...fingerMap('ual1', 'R', 'r'),
    };
  }
  // the child whose direction aligns each target bone's rest with the source's (torso: none, the rests are both upright)
  const DIR = {};
  for (const s of ['L', 'R']) {
    Object.assign(DIR, { [`Bip01_${s}_Clavicle`]: `Bip01_${s}_UpperArm`, [`Bip01_${s}_UpperArm`]: `Bip01_${s}_Forearm`, [`Bip01_${s}_Forearm`]: `Bip01_${s}_Hand`, [`Bip01_${s}_Hand`]: `Bip01_${s}_Finger2`,
      [`Bip01_${s}_Thigh`]: `Bip01_${s}_Calf`, [`Bip01_${s}_Calf`]: `Bip01_${s}_Foot`, [`Bip01_${s}_Foot`]: `Bip01_${s}_Toe0` });
    for (let d = 0; d < 5; d++) { DIR[`Bip01_${s}_Finger${d}`] = `Bip01_${s}_Finger${d}1`; DIR[`Bip01_${s}_Finger${d}1`] = `Bip01_${s}_Finger${d}2`; }
  }

  function createRetargeter(srcScene, restClip, src, dstModel) {
    const MAP = mapFor(src), inv = {};
    for (const [s, d] of Object.entries(MAP)) inv[d] = s;
    const sb = new Map(); srcScene.traverse((o) => { if (o.isBone || o.type === 'Bone' || o.isObject3D) sb.set(o.name, o); });
    const srcBone = (n) => sb.get(san(n)) || sb.get(n);
    let dmesh = null; dstModel.traverse((o) => { if (!dmesh && o.isSkinnedMesh) dmesh = o; });
    const bones = []; dstModel.traverse((o) => { if (/^Bip0[12]/.test(o.name)) bones.push(o); }); const byName = new Map(bones.map((b) => [b.name, b]));
    const smixer = new THREE.AnimationMixer(srcScene);
    // facing: both rigs must have their left on the same side
    const pose = (clip, t) => { smixer.stopAllAction(); const a = smixer.clipAction(clip); a.reset(); a.play(); a.time = Math.min(t, clip.duration); smixer.update(0); srcScene.updateMatrixWorld(true); };
    pose(restClip, 0);
    const wp = (o) => o.getWorldPosition(new THREE.Vector3()), wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
    dstModel.updateMatrixWorld(true);   // the default node pose (as loaded: the bind pose in the model frame)
    const sideOf = (o) => wp(o).x;
    const srcL = srcBone(Object.keys(MAP).find((k) => MAP[k] === 'Bip01_L_UpperArm')), dstL = byName.get('Bip01_L_UpperArm');
    if (Math.sign(sideOf(srcL)) !== Math.sign(sideOf(dstL))) { srcScene.rotation.y += Math.PI; srcScene.updateMatrixWorld(true); }
    const Qs0 = {}, Ps0 = {}; for (const s of Object.keys(MAP)) { const o = srcBone(s); if (!o) { console.warn('missing src bone', s); continue; } Qs0[s] = wq(o); Ps0[s] = wp(o); }
    const Qt0 = new Map(), Pt0 = new Map(), restLocal = new Map(), restPos = new Map();
    for (const b of bones) { Qt0.set(b, wq(b)); Pt0.set(b, wp(b)); restLocal.set(b, b.quaternion.clone()); restPos.set(b, b.position.clone()); }
    const A = new Map();
    for (const b of bones) {
      const s = inv[b.name], dc = DIR[b.name] && byName.get(DIR[b.name]), sc = dc && inv[dc.name];
      if (!s || !dc || !sc || !Ps0[s] || !Ps0[sc]) { A.set(b, new THREE.Quaternion()); continue; }
      const dt = Pt0.get(dc).clone().sub(Pt0.get(b)).normalize(), ds = Ps0[sc].clone().sub(Ps0[s]).normalize();
      A.set(b, new THREE.Quaternion().setFromUnitVectors(dt, ds));
    }
    // finger tips take their parent's alignment
    for (const b of bones) { const m = /^(Bip01_[LR]_Finger\d)2$/.exec(b.name) || /^(Bip01_[LR]_Finger\d)(\d)2$/.exec(b.name); if (m && byName.get(b.name.slice(0, -1) + '1')) A.set(b, A.get(byName.get(b.name.slice(0, -1) + '1')).clone()); }
    const root = byName.get('Bip01'), pelvis = byName.get('Bip01_Pelvis'), sPel = Object.keys(MAP).find((k) => MAP[k] === 'Bip01_Pelvis');
    const k = Pt0.get(pelvis).y / Ps0[sPel].y;
    // parent-first order
    const order = []; const visit = (o) => { if (byName.get(o.name) === o) order.push(o); for (const c of o.children) visit(c); }; visit(root);
    const W = new Map(), D = new THREE.Quaternion(), q = new THREE.Quaternion(), pq = new THREE.Quaternion();

    function solve() {   // with the source posed: set the target's bones (local), return nothing
      for (const b of order) {
        const s = b === root ? sPel : inv[b.name];
        let want;
        if (s && Qs0[s]) { D.copy(wq(srcBone(s))).multiply(q.copy(Qs0[s]).invert()); want = D.clone().multiply(b === root ? Qt0.get(b) : A.get(b).clone().multiply(Qt0.get(b))); }
        const parentW = W.get(b.parent) || wq(b.parent);
        if (!want) want = parentW.clone().multiply(restLocal.get(b));
        b.quaternion.copy(pq.copy(parentW).invert().multiply(want));
        W.set(b, want);
      }
      // root position: the pelvis follows the source's pelvis, scaled by the hip heights
      root.position.copy(restPos.get(root)); dstModel.updateMatrixWorld(true);
      const P = Pt0.get(pelvis).clone().add(wp(srcBone(sPel)).sub(Ps0[sPel]).multiplyScalar(k));
      const off = P.sub(wp(pelvis));
      const m = new THREE.Matrix4().copy(root.parent.matrixWorld).invert(); m.setPosition(0, 0, 0);
      root.position.add(off.applyMatrix4(m)); dstModel.updateMatrixWorld(true);
      W.clear();
    }
    return {
      // pose the target at time t of clip (for previews)
      poseAt(clip, t) { pose(clip, t); solve(); },
      // bake a clip into Biped tracks at fps
      bake(clip, name, fps = 30) {
        const n = Math.max(2, Math.round(clip.duration * fps) + 1), times = new Float32Array(n);
        const qv = new Map(order.map((b) => [b, new Float32Array(n * 4)])), pvv = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const t = Math.min(clip.duration, i / fps); times[i] = t; pose(clip, t); solve();
          for (const b of order) b.quaternion.toArray(qv.get(b), i * 4);
          root.position.toArray(pvv, i * 3);
        }
        const tracks = [];
        for (const b of order) if (b === root || inv[b.name]) tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, qv.get(b)));
        tracks.push(new THREE.VectorKeyframeTrack(root.name + '.position', times, pvv));
        return new THREE.AnimationClip(name, clip.duration, tracks);
      },
      order, byName, inv: (n) => inv[n],
    };
  }
  // knees and elbows hinge one way: if the retargeted limb bends out of the parent's flexion plane (the source rig puts
  // the twist elsewhere), turn the parent about its own axis so the bend lies in the plane; the child keeps its world
  // rotation, so every joint stays where it was
  const RX = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
  function fixHinges(byName) {
    for (const s of ['L', 'R']) for (const [p, c] of [['UpperArm', 'Forearm'], ['Thigh', 'Calf']]) {
      const P = byName.get(`Bip01_${s}_${p}`), Cb = byName.get(`Bip01_${s}_${c}`), q = Cb.quaternion;
      const x = 1 - 2 * (q.y * q.y + q.z * q.z), y = 2 * (q.x * q.y + q.w * q.z), z = 2 * (q.x * q.z - q.w * q.y), ang = Math.acos(Math.max(-1, Math.min(1, x)));
      if (ang < 0.09) continue;
      const ny = -z, nz = y, alpha = Math.atan2(nz, ny); let d = Math.PI / 2 + alpha; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      d *= Math.min(1, (ang - 0.09) / 0.26);
      P.quaternion.multiply(RX(d)); Cb.quaternion.premultiply(RX(-d));
    }
  }
  return { mapFor, createRetargeter, fixHinges };
}
