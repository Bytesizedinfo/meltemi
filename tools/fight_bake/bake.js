// Bake the fight clips: Quaternius UAL (CC0) clips retargeted onto the Rocketbox Biped of Lena (f07, women) and Nico
// (m08, men) with retargetKit (js/render/overlays.js), knees and elbows turned into their hinge plane, every bone
// clamped to the joint limits registered there, exported as GLB (bones + clips + per-clip meta in the root's extras).
// Driven by bake.py here (which explains how to run it); ?ual=<folder under the repo root> holds ual1.glb and ual2.glb.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { loadCharacter } from '../../js/render/characters.js';
import { limitOf, clampQ, swingTwist, retargetKit } from '../../js/render/overlays.js';
const { createRetargeter, fixHinges } = retargetKit(THREE);
const diag = document.getElementById('diag');
// name: [source, [clips in sequence], fps, keep fingers, [from, to] seconds of the sequence (optional)]
export const CLIPS = {
  f_guard_in: ['ual1', ['Punch_Enter'], 30, true],
  f_jab: ['ual1', ['Punch_Jab'], 30, true],
  f_cross: ['ual1', ['Punch_Cross'], 30, true],
  f_hook: ['ual2', ['Melee_Hook', 'Melee_Hook_Rec'], 30, true],
  f_hit_head: ['ual1', ['Hit_Head'], 30, true],
  f_hit_chest: ['ual1', ['Hit_Chest'], 30, true],
  f_stagger: ['ual2', ['Idle_Shield_Break'], 30, false],
  f_knockdown: ['ual2', ['Hit_Knockback'], 30, false],
  f_getup: ['ual2', ['LayToIdle'], 30, false],
  f_push: ['ual1', ['Push_Loop'], 20, false, [0, 1.6]],
  f_tackle: ['ual2', ['Shield_Dash_RM'], 30, false],
  f_kneel: ['ual1', ['Fixing_Kneeling'], 15, false],
};

const gl = new GLTFLoader();
const UAL = new URL('../../' + (new URLSearchParams(location.search).get('ual') || '.dev/ual').replace(/\/?$/, '/'), location.href);
const [u1, u2] = await Promise.all([gl.loadAsync(new URL('ual1.glb', UAL).href), gl.loadAsync(new URL('ual2.glb', UAL).href)]);
const SRC = { ual1: u1, ual2: u2 };
const clipOf = (g, n) => g.animations.find((a) => a.name === n);
const out = {}, report = {}, NOCLAMP = new URLSearchParams(location.search).has('noclamp'), maxes = {};
for (const [sex, id] of [['f', 'f07'], ['m', 'm08']]) {
  const ch = await loadCharacter(id);
  ch.model.updateMatrixWorld(true);
  let mesh = null; ch.model.traverse((o) => { if (!mesh && o.isSkinnedMesh) mesh = o; });
  const bones = []; ch.model.traverse((o) => { if (/^Bip0[12]/.test(o.name)) bones.push(o); }); const byName = new Map(bones.map((b) => [b.name, b]));
  const rest = new Map(bones.map((b) => [b, { q: b.quaternion.clone(), p: b.position.clone() }]));
  const restore = () => { for (const [b, r] of rest) { b.quaternion.copy(r.q); b.position.copy(r.p); } ch.model.updateMatrixWorld(true); };
  const rts = {};
  const rtFor = (s) => { if (!rts[s]) { restore(); rts[s] = createRetargeter(SRC[s].scene, clipOf(SRC[s], 'A_TPose'), s, ch.model); } return rts[s]; };
  const pelvis = byName.get('Bip01_Pelvis'), root = byName.get('Bip01');
  const clips = [], meta = {}, rep = {};
  for (const [name, [src, seq, fps, fingers, range]] of Object.entries(CLIPS)) {
    const rt = rtFor(src), srcClips = seq.map((n) => clipOf(SRC[src], n));
    const total = srcClips.reduce((s, c) => s + c.duration, 0), t0 = range ? range[0] : 0, t1 = range ? Math.min(total, range[1]) : total, dur = t1 - t0;
    const n = Math.max(2, Math.round(dur * fps) + 1), times = new Float32Array(n);
    const keep = rt.order.filter((b) => b === root || (b.name !== 'Bip01_Footsteps' && rt.inv(b.name) && (fingers || !/Finger/.test(b.name))));
    const qv = new Map(keep.map((b) => [b, new Float32Array(n * 4)])), pv = new Float32Array(n * 3);
    let clamped = 0, worst = { bone: '', swing: 0, twist: 0, over: 0 };
    const pel = [], hands = []; const hl = byName.get('Bip01_L_Hand'), hr = byName.get('Bip01_R_Hand');
    for (let i = 0; i < n; i++) {
      let t = t0 + Math.min(dur, i / fps), k = 0; while (k < srcClips.length - 1 && t > srcClips[k].duration) { t -= srcClips[k].duration; k++; }
      times[i] = Math.min(dur, i / fps);
      rt.poseAt(srcClips[k], t); fixHinges(byName);
      for (const b of keep) {
        const lim = limitOf(b.name);
        if (lim) { const st = swingTwist(b.quaternion, rest.get(b).q); const over = Math.max(st.swing - lim.swing, st.twist - lim.twist); if (over > worst.over) worst = { bone: b.name, swing: +st.swing.toFixed(1), twist: +st.twist.toFixed(1), over: +over.toFixed(1), t: +times[i].toFixed(2) }; const mx = maxes[b.name.replace(/_[LR]_/, '_X_')] || (maxes[b.name.replace(/_[LR]_/, '_X_')] = { swing: 0, twist: 0, sClip: '', tClip: '' }); if (st.swing > mx.swing) { mx.swing = +st.swing.toFixed(1); mx.sClip = name + '@' + times[i].toFixed(2); } if (st.twist > mx.twist) { mx.twist = +st.twist.toFixed(1); mx.tClip = name + '@' + times[i].toFixed(2); } if (!NOCLAMP && clampQ(b.quaternion, rest.get(b).q, lim)) clamped++; }
        b.quaternion.toArray(qv.get(b), i * 4);
      }
      root.position.toArray(pv, i * 3);
      ch.model.updateMatrixWorld(true); const w = pelvis.getWorldPosition(new THREE.Vector3()); pel.push([w.x, w.y, w.z]); const a = hl.getWorldPosition(new THREE.Vector3()), c2 = hr.getWorldPosition(new THREE.Vector3()); hands.push(a.z > c2.z ? [a.z, a.y, 'L'] : [c2.z, c2.y, 'R']);
    }
    const tracks = keep.map((b) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, qv.get(b)));
    tracks.push(new THREE.VectorKeyframeTrack('Bip01.position', times, pv));
    clips.push(new THREE.AnimationClip(name, dur, tracks));
    const r3 = (a) => a.map((v) => +v.toFixed(3));
    meta[name] = { duration: +dur.toFixed(3), fps, source: `${src === 'ual1' ? 'Quaternius UAL1 Standard' : 'Quaternius UAL2 Standard'}: ${seq.join(' + ')}`, pelvis0: r3([pel[0][0], pel[0][2]]), pelvis1: r3([pel[n - 1][0], pel[n - 1][2]]), pelvisY0: +pel[0][1].toFixed(3), pelvisY1: +pel[n - 1][1].toFixed(3), minPelvisY: +Math.min(...pel.map((p) => p[1])).toFixed(3) };
    { let bi = 0; for (let i = 0; i < n; i++) if (hands[i][0] > hands[bi][0]) bi = i; Object.assign(meta[name], { contact: +times[bi].toFixed(3), reach: +hands[bi][0].toFixed(3), reachY: +hands[bi][1].toFixed(3), hand: hands[bi][2] }); }
    rep[name] = { frames: n, tracks: tracks.length, clamped, worst };
  }
  restore();
  // the rig: the avatar's Bip01 hierarchy at rest under a node with the avatar's own frame
  const holder = new THREE.Group(); holder.name = 'fight_rig'; holder.userData.clips = meta; holder.userData.rig = id;
  const frame = new THREE.Group(); frame.name = 'frame'; root.parent.updateMatrixWorld(true);
  const m = new THREE.Matrix4().copy(ch.model.matrixWorld).invert().multiply(root.parent.matrixWorld); m.decompose(frame.position, frame.quaternion, frame.scale);
  const strip = (o) => { const c = new THREE.Bone(); c.name = o.name; c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale); for (const k of o.children) if (/^Bip0[12]/.test(k.name)) c.add(strip(k)); return c; };
  frame.add(strip(root)); holder.add(frame);
  const glb = await new GLTFExporter().parseAsync(holder, { binary: true, animations: clips, onlyVisible: false });
  let s = ''; const u8 = new Uint8Array(glb); for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  out[sex] = btoa(s); report[sex] = rep;
  // the alignment check: a few child-direction axes of the rest (local +x along each bone?)
  report[sex + '_axes'] = ['Bip01_L_UpperArm', 'Bip01_L_Forearm', 'Bip01_L_Thigh', 'Bip01_L_Calf', 'Bip01_Spine1'].map((n) => { const b = byName.get(n), c = b.children.find((k) => /^Bip0/.test(k.name)); return [n, c ? c.position.toArray().map((v) => +v.toFixed(2)) : null]; });
}
report.maxes = maxes; window.__out = NOCLAMP ? null : out; window.__report = report;
diag.textContent = 'RENDER ok baked';
