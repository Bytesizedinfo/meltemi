// The crowd on screen, in two tiers that share one look (research report 2: InstancedMesh cannot skin; skinned near,
// instanced beyond):
//   near: a pool of full skinned Rocketbox characters (js/render/characters.js), one per avatar in the cast, loaded at
//         start and never created or disposed in play; the nearest people get them, with cross-faded clips, and the
//         nearest few cast shadows. One draw call each (plus one for a shadow).
//   mid/far: everybody else in ONE BatchedMesh (one draw call with WEBGL_multi_draw, one more for its shadow): each
//         avatar's own mesh, skinned in the vertex shader from bone matrices baked at load (walk, run, idle, talk,
//         look around, phone, sit and seated talk/phone, stagger) into a float texture, the frame per person in a small
//         per-instance texture. Both tiers sample the same texture atlas (every avatar's 2x2 atlas scaled into one
//         4x4 sheet, colour and normals), so a person swapping tiers keeps their avatar, colours and pose.
//   Beyond lodFar (20 m) the batched tier draws a reduced copy of each avatar: its vertices clustered on a 7 cm grid,
//   about 1,000 triangles instead of 8,000.
//   Chosen by measurement on this laptop (Iris Xe): a skinned character costs a draw call (two with its shadow) plus
//   its mixer and bone upload on the CPU every frame, so 64 of them would need 64-128 draws against the crowd's share
//   of 40; the batched tier draws everyone else in two calls. Toggling the crowd's drawing in one session at the
//   evening harbour (64 people, 5-9 skinned) cost about +2.3 ms GPU p50 and 11-15 draw calls (crowd stats crowdDraws).
//   const crowd = await createCrowd(scene, { renderer, cast: ['f01', ...], nearSlots, nearIn, lodFar, shadowNear, say })
//     nearSlots skinned characters at most, taken by people within nearIn m of the camera; lodFar as above; the
//     nearest shadowNear skinned characters cast shadows
//   crowd.cast                         [{ id, sex, age }] (the sim's avatars, in the same order)
//   crowd.update(people, camera, alpha, dt)   people: the sim's pool (js/sim/peds/peds.js)
//   crowd.warmUp(on)                   true at start: every near character shows (far below the island) so the
//                                      shaders compile with the rest; false from the third frame
//   crowd.stats()                      crowdDraws, crowdNear, crowdMid, crowdMultiDraw, crowdBoneTexels
import * as THREE from 'three';
import { loadCharacter, AVATARS } from './characters.js';
import { applyLampLight } from './lampmap.js';   // street lamps and shopfronts light the people after dark
import { ANIM, ANIM_NAMES } from '../sim/peds/peds.js';

const CFG = globalThis.MELTEMI_ASSETS || {};
const TEXBASE = new URL((CFG.charBase || '../../assets/characters/') + 'tex/', CFG.charBase ? document.baseURI : import.meta.url).href;
// baked poses: [name, base clip, upper-body clip or null, frames per second, seconds (null: the whole clip, looped;
// a number: that much of it, played forwards then backwards so it loops without a jump)]
const POSES = [
  ['idle', 'idle', null, 8, 6], ['walk', 'walk', null, 30, null], ['run', 'run', null, 30, null], ['talk', 'talk', null, 8, 6],
  ['look', 'look_around', null, 8, 4.4], ['phone', 'phone', null, 8, 6], ['sit', 'sit_idle', null, 8, 6], ['sit_talk', 'sit_idle', 'talk', 8, 6],
  ['sit_phone', 'sit_idle', 'phone', 8, 6], ['stagger', 'drunk_walk', null, 30, null],
];
const POSE_OF = { idle: 'idle', walk: 'walk', run: 'run', talk: 'talk', look: 'look', phone: 'phone', sit: 'sit', sit_talk: 'sit_talk', sit_phone: 'sit_phone', sit_down: 'sit', stand_up: 'idle', stagger: 'stagger' };
const UPPER = /(Spine1|Spine2|Spine3|Neck|Head|Clavicle|UpperArm|Forearm|Hand|Finger|Ponytail)/;
const SIT_DOWN = 3.5, STAND_UP = 3.0;   // the sim's durations (js/sim/peds/peds.js)
const BW = 4096;                        // bone texture width (texels)
const LOD_CELL = 0.07;                 // the reduced copy (7 cm grid), drawn for people further than lodFar from the camera

const VS_PARS = `
uniform highp sampler2D uBones; uniform highp sampler2D uAnim;
attribute vec4 aSkinI; attribute vec4 aSkinW;
mat4 crowdBone(int base, float b) {
  int i = base + int(b) * 3; int W = textureSize(uBones, 0).x;
  vec4 r0 = texelFetch(uBones, ivec2(i % W, i / W), 0); i++;
  vec4 r1 = texelFetch(uBones, ivec2(i % W, i / W), 0); i++;
  vec4 r2 = texelFetch(uBones, ivec2(i % W, i / W), 0);
  return mat4(vec4(r0.x, r1.x, r2.x, 0.0), vec4(r0.y, r1.y, r2.y, 0.0), vec4(r0.z, r1.z, r2.z, 0.0), vec4(r0.w, r1.w, r2.w, 1.0));
}
`;
const VS_SKIN = `
  int cIdx = int(getIndirectIndex(gl_DrawID)), cAW = textureSize(uAnim, 0).x;
  int cBase = int(texelFetch(uAnim, ivec2(cIdx % cAW, cIdx / cAW), 0).x + 0.5);
  mat4 cSkin = crowdBone(cBase, aSkinI.x) * aSkinW.x + crowdBone(cBase, aSkinI.y) * aSkinW.y + crowdBone(cBase, aSkinI.z) * aSkinW.z + crowdBone(cBase, aSkinI.w) * aSkinW.w;
`;
function skinShader(uniforms) {
  return (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VS_PARS)
      .replace('#include <batching_vertex>', '#include <batching_vertex>' + VS_SKIN)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = mat3(cSkin) * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = (cSkin * vec4(transformed, 1.0)).xyz;');
  };
}
function clustered(g, cell) {
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, SI = g.attributes.aSkinI, SW = g.attributes.aSkinW, n = P.count;
  const map = new Map(), rep = new Int32Array(n), first = [], acc = [];
  for (let i = 0; i < n; i++) {
    const u = U.getX(i), v = U.getY(i), part = (u % 0.25 >= 0.125 ? 1 : 0) + (v % 0.25 < 0.125 ? 2 : 0);   // the atlas cell in the sheet
    const key = Math.floor(P.getX(i) / cell) + ',' + Math.floor(P.getY(i) / cell) + ',' + Math.floor(P.getZ(i) / cell) + ',' + part + ',' + Math.floor(u * 4) + ',' + Math.floor(v * 4);
    let r = map.get(key); if (r === undefined) { r = first.length; map.set(key, r); first.push(i); acc.push([0, 0, 0, 0, 0, 0, 0]); }
    rep[i] = r; const a = acc[r]; a[0] += P.getX(i); a[1] += P.getY(i); a[2] += P.getZ(i); a[3] += N.getX(i); a[4] += N.getY(i); a[5] += N.getZ(i); a[6]++;
  }
  const m = first.length, pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), uv = new Float32Array(m * 2), si = new Float32Array(m * 4), sw = new Float32Array(m * 4);
  for (let r = 0; r < m; r++) {
    const a = acc[r], i = first[r], nl = Math.hypot(a[3], a[4], a[5]) || 1;
    pos[r * 3] = a[0] / a[6]; pos[r * 3 + 1] = a[1] / a[6]; pos[r * 3 + 2] = a[2] / a[6]; nor[r * 3] = a[3] / nl; nor[r * 3 + 1] = a[4] / nl; nor[r * 3 + 2] = a[5] / nl;
    uv[r * 2] = U.getX(i); uv[r * 2 + 1] = U.getY(i); for (let k = 0; k < 4; k++) { si[r * 4 + k] = SI.getComponent(i, k); sw[r * 4 + k] = SW.getComponent(i, k); }
  }
  const I = g.index.array, out = [];
  for (let t = 0; t < I.length; t += 3) { const a = rep[I[t]], b = rep[I[t + 1]], c = rep[I[t + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); }
  const h = new THREE.BufferGeometry();
  h.setAttribute('position', new THREE.BufferAttribute(pos, 3)); h.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); h.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  h.setAttribute('aSkinI', new THREE.BufferAttribute(si, 4)); h.setAttribute('aSkinW', new THREE.BufferAttribute(sw, 4)); h.setIndex(out);
  return h;
}
const firstSkinned = (root) => { let m = null; root.traverse((o) => { if (!m && o.isSkinnedMesh) m = o; }); return m; };
// an atlas, decoded and scaled to S x S off the main thread. (Drawing a freshly loaded <img> decodes it on the main
// thread: the cast's 52 atlases of 2048 px held the loading screen for 2.3 to 3.3 s.)
const loadImage = async (url, S) => { const r = await fetch(url); if (!r.ok) throw new Error('image ' + url + ' (' + r.status + ')'); return createImageBitmap(await r.blob(), { resizeWidth: S, resizeHeight: S, resizeQuality: 'high' }); };
// a load that fails (a busy server refusing the connection) is tried again twice, after 0.4 s and 1.2 s
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function retried(load, tries = 3) { let err = null; for (let i = 0; i < tries; i++) { try { return await load(); } catch (e) { err = e; if (i + 1 < tries) await sleep(400 * (2 * i + 1)); } } throw err; }

// nearIn: metres from the camera at which a person gets a skinned character (out again 6 m further: hysteresis)
// Loading is resilient: every file is retried (retried()); an avatar whose model, clips or colour atlas still fail is
// left out of the cast with a warning, a missing normal atlas falls back to flat normals, and if no avatar loads at
// all the function returns null (the crowd system then runs without a crowd) rather than stopping the game.
export async function createCrowd(scene, { renderer, cast: wanted, nearSlots = 10, nearIn = 17, lodFar = 20, shadowNear = 4, say = () => {} }) {
  const NEAR_IN = nearIn, NEAR_OUT = nearIn + 6;
  say('Loading the islanders…', true);
  // one atlas sheet for the whole cast: colour at 1024 and normals at 512 per avatar
  const COLS = 4, maxT = renderer.capabilities.maxTextureSize, SC = Math.min(1024, Math.floor(maxT / COLS)), SN = SC / 2;
  // (a second try only reaches the network once characters.js stops caching a failed load; until then it fails fast)
  const loaded = await Promise.all(wanted.map(async (id) => {
    const A = AVATARS[id], sfx = A.variant ? '_' + A.variant : '';
    try {
      const [c, ci, ni] = await Promise.all([
        retried(() => loadCharacter(id, {}, { extras: true }), 2),
        retried(() => loadImage(TEXBASE + A.tex + '_atlas' + sfx + '.webp', SC)),
        retried(() => loadImage(TEXBASE + A.tex + '_atlas_nor' + sfx + '.webp', SN)).catch((e) => { console.warn('crowd: flat normals for', id, '(' + e.message + ')'); return null; }),
      ]);
      return { id, c, ci, ni };
    } catch (e) { console.warn('crowd: avatar', id, 'left out of the cast:', e && e.message ? e.message : e); return null; }
  }));
  const ok = loaded.filter(Boolean);
  if (!ok.length) { console.warn('crowd: no avatar could be loaded; the streets stay empty'); return null; }
  const ids = ok.map((o) => o.id), chars = ok.map((o) => o.c);
  const cast = ids.map((id) => ({ id, sex: AVATARS[id].sex, age: AVATARS[id].age }));
  // ---- the atlas sheet ----
  const N = ids.length, ROWS = Math.ceil(N / COLS);
  const sheet = (S) => { const c = document.createElement('canvas'); c.width = COLS * S; c.height = ROWS * S; return c; };
  const colC = sheet(SC), norC = sheet(SN), cg = colC.getContext('2d'), ng = norC.getContext('2d');
  ng.fillStyle = 'rgb(128,128,255)'; ng.fillRect(0, 0, norC.width, norC.height);
  cg.imageSmoothingQuality = ng.imageSmoothingQuality = 'high';
  ok.forEach(({ ci, ni }, a) => {
    const col = a % COLS, row = Math.floor(a / COLS);
    cg.drawImage(ci, col * SC, row * SC, SC, SC); ci.close(); if (ni) { ng.drawImage(ni, col * SN, row * SN, SN, SN); ni.close(); }   // flat (128,128,255) where it failed
  });
  const colT = new THREE.CanvasTexture(colC); colT.colorSpace = THREE.SRGBColorSpace; colT.anisotropy = 4;
  const norT = new THREE.CanvasTexture(norC); norT.anisotropy = 4;
  const remapUV = (uv, a) => {
    const col = a % COLS, row = Math.floor(a / COLS), out = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) { const u = Math.min(1, Math.max(0, uv.getX(i))), v = Math.min(1, Math.max(0, uv.getY(i))); out[i * 2] = (col + u) / COLS; out[i * 2 + 1] = 1 - (row + 1 - v) / ROWS; }
    return new THREE.BufferAttribute(out, 2);
  };
  const look = { map: colT, normalMap: norT, roughness: 0.7, alphaTest: 0.45, side: THREE.DoubleSide, shadowSide: THREE.BackSide };

  // ---- bake every pose of every avatar into bone matrices (root space, metres) ----
  const counts = chars.map((c) => firstSkinned(c.model).skeleton.bones.length);
  const poseFrames = (c, P) => { const ac0 = c.actions[P[1] === 'talk' && !c.actions.talk ? 'listen' : P[1]]; const d = ac0 ? ac0.getClip().duration : 1; return P[4] ? Math.max(2, Math.round(Math.min(P[4], d) * P[3])) : Math.max(2, Math.round(d * P[3])); };
  const base = [], poseInfo = [];   // base[a][p] texel offset of frame 0; poseInfo[a][p] = { n, fps, dur, pingpong }
  let texels = 0;
  chars.forEach((c, a) => { base.push([]); poseInfo.push([]); POSES.forEach((P) => { const n = poseFrames(c, P); base[a].push(texels); poseInfo[a].push({ n, fps: P[3], pingpong: !!P[4] }); texels += n * counts[a] * 3; }); });
  const BH = Math.ceil(texels / BW), bones = new Float32Array(BW * BH * 4);
  const pelvis = [];   // per avatar: root-space xz of the hips in the sit pose, at the end of sit_down, at the start of stand_up
  const M = new THREE.Matrix4(), T = new THREE.Matrix4(), meshInv = new THREE.Matrix4(), pv = new THREE.Vector3();
  const geoms = [];
  chars.forEach((c, a) => {
    const mesh = firstSkinned(c.model), sk = mesh.skeleton, nb = sk.bones.length, mixer = c.mixer;
    c.root.position.set(0, 0, 0); c.root.rotation.set(0, 0, 0); c.root.updateMatrixWorld(true);
    meshInv.copy(mesh.matrixWorld).invert();
    const hip = sk.bones.find((b) => /^Bip0[12]$/.test(b.name)) || sk.bones[0];
    const act = (name) => c.actions[name === 'talk' && !c.actions.talk ? 'listen' : name];
    const upperOf = new Map();
    const upperAction = (name) => { if (!upperOf.has(name)) { const src = act(name).getClip(), clip = new THREE.AnimationClip(src.name + '_upper', src.duration, src.tracks.filter((t) => UPPER.test(t.name))); upperOf.set(name, mixer.clipAction(clip)); } return upperOf.get(name); };
    c.upperAction = upperAction;
    const sample = (actions, t) => { for (const [ac] of actions) ac.time = Math.min(t, ac.getClip().duration - 1e-4); mixer.update(0); c.root.updateMatrixWorld(true); };
    const hipXZ = () => { hip.getWorldPosition(pv); return [pv.x, pv.z]; };
    POSES.forEach((P, pi) => {
      mixer.stopAllAction();
      const actions = [[act(P[1]), 1]]; if (P[2]) actions.push([upperAction(P[2]), 9]);
      for (const [ac, w] of actions) { ac.reset(); ac.setEffectiveWeight(w); ac.play(); }
      const { n, fps } = poseInfo[a][pi]; let o = base[a][pi] * 4, hs = [0, 0];
      for (let f = 0; f < n; f++) {
        sample(actions, f / fps);
        for (let b = 0; b < nb; b++) {
          M.multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]).multiply(mesh.bindMatrix).multiply(meshInv);
          const e = M.elements;
          bones[o++] = e[0]; bones[o++] = e[4]; bones[o++] = e[8]; bones[o++] = e[12];
          bones[o++] = e[1]; bones[o++] = e[5]; bones[o++] = e[9]; bones[o++] = e[13];
          bones[o++] = e[2]; bones[o++] = e[6]; bones[o++] = e[10]; bones[o++] = e[14];
        }
        if (P[0] === 'sit') { const h = hipXZ(); hs[0] += h[0] / n; hs[1] += h[1] / n; }
      }
      if (P[0] === 'sit') pelvis[a] = { sit: hs };
    });
    // where the hips end up at the end of sitting down and start out when standing up (the clips move the root)
    for (const [name, key, t] of [['sit_down', 'down', 1], ['stand_up', 'up', 0]]) {
      mixer.stopAllAction(); const ac = c.actions[name]; ac.reset(); ac.setEffectiveWeight(1); ac.play(); sample([[ac, 1]], t ? ac.getClip().duration : 0); pelvis[a][key] = hipXZ();
    }
    mixer.stopAllAction();
    // the batched copy of this avatar: root-space positions and normals, atlas-sheet uvs, skin weights as floats
    const g0 = mesh.geometry, g = new THREE.BufferGeometry(), np = g0.attributes.position.count;
    const pos = new Float32Array(np * 3), nor = new Float32Array(np * 3), si = new Float32Array(np * 4), sw = new Float32Array(np * 4), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < np; i++) {
      pv.fromBufferAttribute(g0.attributes.position, i).applyMatrix4(mesh.matrixWorld); pos.set([pv.x, pv.y, pv.z], i * 3);
      pv.fromBufferAttribute(g0.attributes.normal, i).applyMatrix3(nm).normalize(); nor.set([pv.x, pv.y, pv.z], i * 3);
      for (let k = 0; k < 4; k++) { si[i * 4 + k] = g0.attributes.skinIndex.getComponent(i, k); sw[i * 4 + k] = g0.attributes.skinWeight.getComponent(i, k); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', remapUV(g0.attributes.uv, a));
    g.setAttribute('aSkinI', new THREE.BufferAttribute(si, 4)); g.setAttribute('aSkinW', new THREE.BufferAttribute(sw, 4)); g.setIndex(g0.index.clone());
    geoms.push(g);
  });
  const boneTex = new THREE.DataTexture(bones, BW, BH, THREE.RGBAFormat, THREE.FloatType); boneTex.needsUpdate = true;
  const CAPI = 128, animData = new Float32Array(CAPI * 4), animTex = new THREE.DataTexture(animData, CAPI, 1, THREE.RGBAFormat, THREE.FloatType); animTex.needsUpdate = true;
  const uniforms = { uBones: { value: boneTex }, uAnim: { value: animTex } };

  // ---- the batched tier: one instance per person slot, made once ----
  const lods = geoms.map((g) => clustered(g, LOD_CELL));
  const all = [...geoms, ...lods], nv = all.reduce((s, g) => s + g.attributes.position.count, 0), ni = all.reduce((s, g) => s + g.index.count, 0);
  const midMat = new THREE.MeshStandardMaterial(look); midMat.onBeforeCompile = skinShader(uniforms); midMat.customProgramCacheKey = () => 'crowd-batched'; applyLampLight(midMat);
  const depthMat = new THREE.MeshDepthMaterial(); depthMat.onBeforeCompile = skinShader(uniforms); depthMat.customProgramCacheKey = () => 'crowd-batched-depth';
  const batch = new THREE.BatchedMesh(CAPI, nv, ni, midMat);
  batch.customDepthMaterial = depthMat; batch.castShadow = true; batch.receiveShadow = true; batch.sortObjects = false; batch.frustumCulled = false; batch.layers.set(1);
  const geomId = geoms.map((g) => batch.addGeometry(g)), lodId = lods.map((g) => batch.addGeometry(g));
  const inst = []; for (let i = 0; i < CAPI; i++) { inst.push(batch.addInstance(geomId[0])); batch.setVisibleAt(inst[i], false); }
  scene.add(batch);
  const instGeom = new Int16Array(CAPI).fill(geomId[0]);

  // ---- the skinned tier: the loaded characters, on the shared atlas sheet ----
  // characters not in use wait outside the scene, so its matrix updates skip their bones
  const nearMat = applyLampLight(new THREE.MeshStandardMaterial(look)), parked = new THREE.Group();
  const near = chars.map((c, a) => {
    const mesh = firstSkinned(c.model); mesh.geometry = mesh.geometry.clone(); mesh.geometry.setAttribute('uv', remapUV(mesh.geometry.attributes.uv, a));
    c.model.traverse((o) => { if (o.isMesh) { o.material = nearMat; o.castShadow = true; o.receiveShadow = true; } });
    c.root.traverse((o) => o.layers.set(1)); c.root.visible = false; parked.add(c.root);
    return { c, a, mesh, person: -1, pose: -1, acts: [], d: 0 };
  });
  // the shaders and textures get built while loading, not in play
  renderer.initTexture(colT); renderer.initTexture(norT); renderer.initTexture(boneTex); renderer.initTexture(animTex);

  // ---- per person: the clip they show and how far into it (both tiers read it) ----
  const phase = new Float64Array(CAPI), lastAnim = new Int16Array(CAPI).fill(-1), nearOf = new Int16Array(CAPI).fill(-1), dist = new Float64Array(CAPI);
  const poseIdx = ANIM_NAMES.map((nm) => POSES.findIndex((P) => P[0] === POSE_OF[nm]));
  const clipOf = (sex, anim) => { switch (anim) { case ANIM.walk: return 'walk'; case ANIM.run: return 'run'; case ANIM.talk: return sex === 'f' ? 'talk' : 'listen'; case ANIM.look: return 'look_around'; case ANIM.phone: return 'phone'; case ANIM.sit: case ANIM.sit_talk: case ANIM.sit_phone: return 'sit_idle'; case ANIM.sit_down: return 'sit_down'; case ANIM.stand_up: return 'stand_up'; case ANIM.stagger: return 'drunk_walk'; default: return 'idle'; } };
  const upperOfAnim = (anim) => (anim === ANIM.sit_talk ? 'talk' : anim === ANIM.sit_phone ? 'phone' : null);
  const isSit = (anim) => anim === ANIM.sit || anim === ANIM.sit_talk || anim === ANIM.sit_phone || anim === ANIM.sit_down || anim === ANIM.stand_up;
  const rateOf = (p, a, anim) => {
    const c = chars[a];
    if (anim === ANIM.walk || anim === ANIM.run || anim === ANIM.stagger) { const nm = clipOf(cast[a].sex, anim), sp = c.speeds[nm]; return sp > 0 ? Math.max(0.5, Math.min(1.7, p.speed / sp)) : 1; }
    if (anim === ANIM.sit_down) return c.info.sit_down.duration / SIT_DOWN;
    if (anim === ANIM.stand_up) return c.info.stand_up.duration / STAND_UP;
    return 1;
  };
  // the root (feet) of a person: their interpolated position, or the anchor that puts the hips on the seat
  const R = { x: 0, y: 0, z: 0, yaw: 0 };
  function rootOf(p, a, alpha) {
    let dy = p.yaw - p.pyaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    R.yaw = p.pyaw + dy * alpha; R.y = p.py + (p.y - p.py) * alpha;
    if (isSit(p.anim)) {
      const h = p.anim === ANIM.sit_down ? pelvis[a].down : p.anim === ANIM.stand_up ? pelvis[a].up : pelvis[a].sit, c = Math.cos(p.seatYaw), s = Math.sin(p.seatYaw);
      R.x = p.seatX - (h[0] * c + h[1] * s); R.z = p.seatZ - (-h[0] * s + h[1] * c); R.yaw = p.seatYaw; return R;
    }
    R.x = p.px + (p.x - p.px) * alpha; R.z = p.pz + (p.z - p.pz) * alpha; return R;
  }
  // near characters: fade to the pose the person shows now, at the same point in it
  function nearPose(nc, p, i) {
    const anim = p.anim, c = nc.c;
    if (nc.pose !== anim) {
      // a character just taken from the pool starts in the pose at full weight (a fade from nothing shows its bind pose)
      const fresh = nc.pose === -3; if (fresh) c.mixer.stopAllAction();
      for (const ac of nc.acts) ac.fadeOut(0.3);
      nc.acts.length = 0;
      const a0 = c.actions[clipOf(cast[nc.a].sex, anim)]; if (a0) { a0.reset(); a0.setEffectiveWeight(1); a0.time = phase[i] % a0.getClip().duration; if (!fresh) a0.fadeIn(0.3); a0.play(); nc.acts.push(a0); }
      const up = upperOfAnim(anim); if (up) { const a1 = c.upperAction(up); a1.reset(); a1.setEffectiveWeight(9); a1.time = phase[i] % a1.getClip().duration; if (!fresh) a1.fadeIn(0.3); a1.play(); nc.acts.push(a1); }
      if (anim === ANIM.sit_down || anim === ANIM.stand_up) for (const ac of nc.acts) { ac.setLoop(THREE.LoopOnce, 1); ac.clampWhenFinished = true; }
      nc.pose = anim;
    }
    const r = rateOf(p, nc.a, anim); for (const ac of nc.acts) ac.timeScale = r;
  }

  const mtx = new THREE.Matrix4(), cand = new Int16Array(CAPI);
  let nNear = 0, nMid = 0, nShadow = 0, warm = false, frameNo = 0;
  return {
    cast, batch, multiDraw: !!renderer.extensions.get('WEBGL_multi_draw'),
    warmUp(on) {
      warm = on;
      for (const nc of near) { nc.c.root.visible = on; if (on) { scene.add(nc.c.root); nc.c.root.position.set(0, -500, 0); nc.c.root.updateMatrixWorld(true); } else parked.add(nc.c.root); }
      if (on) { batch.setVisibleAt(inst[0], true); mtx.makeTranslation(0, -500, 0); batch.setMatrixAt(inst[0], mtx); }
    },
    update(people, camera, alpha, dt) {
      if (warm) return;
      frameNo++;
      const cx = camera.position.x, cz = camera.position.z;
      // 1. clocks of every person's clip, and the distances
      let nc0 = 0;
      for (let i = 0; i < people.length && i < CAPI; i++) {
        const p = people[i]; if (!p.active || p.held) { dist[i] = Infinity; if (nearOf[i] >= 0) { const nc = near[nearOf[i]]; nc.person = -1; nc.c.root.visible = false; parked.add(nc.c.root); nearOf[i] = -1; } lastAnim[i] = -1; continue; }
        if (lastAnim[i] !== p.anim) { phase[i] = p.anim === ANIM.walk || p.anim === ANIM.run || p.anim === ANIM.sit_down || p.anim === ANIM.stand_up ? (lastAnim[i] === ANIM.walk && p.anim === ANIM.run ? phase[i] : 0) : (i * 1.37) % 5; lastAnim[i] = p.anim; if (nearOf[i] >= 0 && near[nearOf[i]].pose !== -3) near[nearOf[i]].pose = -2; }
        phase[i] += dt * rateOf(p, p.av, p.anim);
        dist[i] = Math.hypot(p.x - cx, p.z - cz); cand[nc0++] = i;
      }
      // 2. the skinned tier: keep those still near, then fill free characters with the nearest people
      for (const nc of near) if (nc.person >= 0 && (dist[nc.person] > NEAR_OUT || !people[nc.person].active || people[nc.person].held)) { nearOf[nc.person] = -1; nc.person = -1; nc.c.root.visible = false; parked.add(nc.c.root); }
      let used = 0; for (const nc of near) if (nc.person >= 0) used++;
      if (used < nearSlots) {
        for (let k = 0; k < nc0 && used < nearSlots; k++) {
          // the nearest candidate not yet near (a partial selection: the cast is small)
          let bi = -1, bd = NEAR_IN; for (let m = 0; m < nc0; m++) { const i = cand[m]; if (i < 0 || nearOf[i] >= 0) continue; if (dist[i] < bd) { bd = dist[i]; bi = m; } }
          if (bi < 0) break;
          const i = cand[bi]; cand[bi] = -1; const nc = near[people[i].av];
          if (nc.person >= 0) continue;   // that avatar's character is busy: this person stays in the batched tier
          nc.person = i; nearOf[i] = nc.a; nc.pose = -3; nc.acts.length = 0; nc.c.root.visible = true; scene.add(nc.c.root); used++;
        }
      }
      // shadows: only the nearest few skinned characters cast them
      nNear = 0;
      for (const nc of near) {
        if (nc.person < 0) continue; nNear++;
        const p = people[nc.person], r = rootOf(p, nc.a, alpha);
        nearPose(nc, p, nc.person);
        nc.c.root.position.set(r.x, r.y, r.z); nc.c.root.rotation.y = r.yaw;
        nc.d = dist[nc.person];
        nc.c.update(dt);
      }
      nShadow = 0;
      for (const nc of near) { if (nc.person < 0) continue; let rank = 0; for (const o of near) if (o.person >= 0 && o.d < nc.d) rank++; nc.mesh.castShadow = rank < shadowNear; if (nc.mesh.castShadow) nShadow++; }
      // 3. the batched tier: everybody else
      nMid = 0;
      for (let i = 0; i < CAPI; i++) {
        const p = i < people.length ? people[i] : null;
        if (!p || !p.active || p.held || nearOf[i] >= 0) { batch.setVisibleAt(inst[i], false); continue; }
        const a = p.av, gid = dist[i] > lodFar ? lodId[a] : geomId[a]; if (instGeom[i] !== gid) { batch.setGeometryIdAt(inst[i], gid); instGeom[i] = gid; }
        const r = rootOf(p, a, alpha), c = Math.cos(r.yaw), s = Math.sin(r.yaw);
        mtx.set(c, 0, s, r.x, 0, 1, 0, r.y, -s, 0, c, r.z, 0, 0, 0, 1); batch.setMatrixAt(inst[i], mtx); batch.setVisibleAt(inst[i], true);
        const pi = poseIdx[p.anim], info = poseInfo[a][pi];
        let f; if (info.pingpong) { const D = (info.n - 1) / info.fps, t = phase[i] % (2 * D); f = Math.round((t > D ? 2 * D - t : t) * info.fps); } else f = Math.floor(phase[i] * info.fps) % info.n;
        animData[inst[i] * 4] = base[a][pi] + Math.min(info.n - 1, Math.max(0, f)) * counts[a] * 3;
        nMid++;
      }
      animTex.needsUpdate = true;
    },
    lodVerts: () => ({ full: geoms.map((g) => g.attributes.position.count), reduced: lods.map((g) => g.attributes.position.count), fullTris: geoms.map((g) => g.index.count / 3), reducedTris: lods.map((g) => g.index.count / 3) }),
    // draw calls: a skinned character is one, plus one if it casts a shadow; the batched tier one, plus one for its shadow
    stats: () => ({ crowdDraws: nNear + nShadow + (nMid ? 2 : 0), crowdNear: nNear, crowdMid: nMid, crowdMultiDraw: !!renderer.extensions.get('WEBGL_multi_draw'), crowdBoneTexels: texels }),
  };
}
