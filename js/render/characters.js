// Character loading: Rocketbox avatars converted to GLB (tools/fbx2glb.py avatar --atlas) with one 2x2 texture
// atlas each (tools/atlas.py), so every character is a single draw call (plus one for its shadow).
// Avatars are authored in centimetres with a 3ds Max Biped skeleton ("Bip01_*"); clips bind by bone name,
// so every avatar plays every clip of its sex without retargeting.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { applyLampLight } from './lampmap.js';   // street lamps and shopfronts light the characters after dark

// Optional host settings, set before this module loads:
//   globalThis.MELTEMI_ASSETS = { charBase: 'assets/characters/', charFormat: 'json' }
// charFormat 'json' loads <name>.gltf.json files (tools/glb2json.py) for hosts that do not serve .glb; their binary
// buffer is decoded here rather than fetched as a data: URL, which some content-security policies block.
const CFG = globalThis.MELTEMI_ASSETS || {};
const BASE = new URL(CFG.charBase || '../../assets/characters/', CFG.charBase ? document.baseURI : import.meta.url).href;
const EXT = CFG.charFormat === 'json' ? '.gltf.json' : '.glb';
const gltf = new GLTFLoader(), texLoader = new THREE.TextureLoader();
const cache = new Map();

// JSON glTF with an embedded base64 buffer -> GLB bytes in memory -> GLTFLoader.parse (no data: fetch)
async function loadEmbeddedGltf(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const doc = await res.json(), b = doc.buffers && doc.buffers[0];
  let bin = null;
  if (b && typeof b.uri === 'string' && b.uri.startsWith('data:')) {
    const s = atob(b.uri.slice(b.uri.indexOf(',') + 1)); bin = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
    delete b.uri;
  }
  const json = new TextEncoder().encode(JSON.stringify(doc)), jpad = (4 - (json.length % 4)) % 4, bpad = bin ? (4 - (bin.length % 4)) % 4 : 0;
  const total = 20 + json.length + jpad + (bin ? 8 + bin.length + bpad : 0), out = new ArrayBuffer(total), dv = new DataView(out), u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, json.length + jpad, true); dv.setUint32(16, 0x4e4f534a, true); u8.set(json, 20); u8.fill(0x20, 20 + json.length, 20 + json.length + jpad);
  if (bin) { const o = 20 + json.length + jpad; dv.setUint32(o, bin.length + bpad, true); dv.setUint32(o + 4, 0x004e4942, true); u8.set(bin, o + 8); }
  return gltf.parseAsync(out, BASE);
}

// id -> glb file, atlas prefix, sex (selects the animation set), age band for casting ('child' | 'young' | 'adult' | 'middle' | 'older'),
// optional note: 'police' | 'worker' (with job). `variant: 'it'` selects <tex>_atlas_it.webp and <tex>_atlas_nor_it.webp, the recoloured police atlas.
export const AVATARS = {
  f07: { tex: 'f007', sex: 'f', age: 'adult', note: 'Lena (lead)' },
  m08: { tex: 'm014', sex: 'm', age: 'adult', note: 'Nico (lead)' },
  f02: { tex: 'f002', sex: 'f', age: 'adult' },
  f09: { tex: 'f009', sex: 'f', age: 'middle' },
  f15: { tex: 'f018', sex: 'f', age: 'adult' },
  f17: { tex: 'f006', sex: 'f', age: 'young' },
  m01: { tex: 'm002', sex: 'm', age: 'young' },
  m03: { tex: 'm004', sex: 'm', age: 'older' },
  m14: { tex: 'm012', sex: 'm', age: 'older' },
  m20: { tex: 'm027', sex: 'm', age: 'adult' },
  // P3 townspeople (Rocketbox Adults)
  f01: { tex: 'f001', sex: 'f', age: 'young' },
  f03: { tex: 'f003', sex: 'f', age: 'young' },
  f04: { tex: 'f004', sex: 'f', age: 'adult' },
  f05: { tex: 'f005', sex: 'f', age: 'middle' },
  f11: { tex: 'f011', sex: 'f', age: 'adult' },
  f13: { tex: 'f019', sex: 'f', age: 'middle' },
  f14: { tex: 'f017', sex: 'f', age: 'older' },
  m04: { tex: 'm006', sex: 'm', age: 'young' },
  m05: { tex: 'm009', sex: 'm', age: 'older' },
  m07: { tex: 'm013', sex: 'm', age: 'adult' },
  m09: { tex: 'm017', sex: 'm', age: 'young' },
  m11: { tex: 'm001', sex: 'm', age: 'middle' },
  m13: { tex: 'm010', sex: 'm', age: 'older' },
  m16: { tex: 'm019', sex: 'm', age: 'young' },
  // children
  fc01: { tex: 'cf001', sex: 'f', age: 'child' },
  fc02: { tex: 'cf011', sex: 'f', age: 'child' },
  mc01: { tex: 'cm001', sex: 'm', age: 'child' },
  mc02: { tex: 'cm012', sex: 'm', age: 'child' },
  // police (Professions; atlas recoloured to a plain navy uniform, tools/recolor_police.py; weapons and helmets removed)
  pm01: { tex: 'm220', sex: 'm', age: 'adult', note: 'police', variant: 'it' },
  pm03: { tex: 'm172', sex: 'm', age: 'adult', note: 'police', variant: 'it' },
  pm04: { tex: 'm173', sex: 'm', age: 'young', note: 'police', variant: 'it' },
  pm05: { tex: 'm169', sex: 'm', age: 'middle', note: 'police', variant: 'it' },
  sf01: { tex: 'f170', sex: 'f', age: 'adult', note: 'police', variant: 'it' },
  sm01: { tex: 'm171', sex: 'm', age: 'middle', note: 'police', variant: 'it' },
  // workers
  chf01: { tex: 'f110', sex: 'f', age: 'adult', note: 'worker', job: 'chef' },
  bm06: { tex: 'm025', sex: 'm', age: 'adult', note: 'worker', job: 'waiter' },
};
export const ANIMS = { f: 'anim_f', m: 'anim_m' };
// Clips beyond the core five (idle, walk, run, talk/listen) live in a second file per sex that loads on first use,
// so callers that only walk and talk never download it (tools/fbx2glb.py anims ... --keep=sit_down,stand_up).
const CHILD_SCALE = 0.77;   // ESTIMATE: child avatar height 143 cm over adult 187 cm (Rocketbox FBX bounding boxes)
export const ANIMS_EXTRA = { f: 'anim_f_extra', m: 'anim_m_extra' };
export const EXTRA_CLIPS = ['sit_down', 'sit_idle', 'stand_up', 'phone', 'look_around', 'look_around_2', 'cheer', 'wave', 'take_picture',
  'umbrella_idle', 'crouch', 'knock', 'drunk_walk', 'walk_slow'];   // no umbrella_walk exists in Rocketbox

function tex(name, srgb) {
  const key = 'tex:' + name;
  if (!cache.has(key)) {
    const t = texLoader.load(BASE + 'tex/' + name + '.webp');
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    cache.set(key, t);
  }
  return cache.get(key);
}

function materialFor(a) {
  const atlas = a.tex + '_atlas' + (a.variant ? '_' + a.variant : '');
  const key = 'mat:' + atlas;
  if (!cache.has(key)) {
    // Double-sided so hair cards show from behind; shadows use back faces only, which stops the body
    // shadowing itself in fine stripes (shadow acne).
    cache.set(key, applyLampLight(new THREE.MeshStandardMaterial({
      map: tex(atlas, true), normalMap: tex(a.tex + '_atlas_nor' + (a.variant ? '_' + a.variant : ''), false),
      roughness: 0.7, alphaTest: 0.45, side: THREE.DoubleSide, shadowSide: THREE.BackSide,
    })));
  }
  return cache.get(key);
}

function loadGLB(name) {
  const file = name + EXT;
  // a failed load leaves the cache so a retry fetches the file again
  if (!cache.has(file)) cache.set(file, (EXT === '.glb' ? gltf.loadAsync(BASE + file) : loadEmbeddedGltf(BASE + file)).catch((e) => { cache.delete(file); throw e; }));
  return cache.get(file);
}

// A clip file loaded whole and cached (the fight clips anim_f_fight and anim_m_fight, played by js/render/overlays.js)
export const loadClipFile = (name) => loadGLB(name);

// Atlas cells (tools/atlas.py): body and clothes (0,0), head (1,0), hair and lashes (0,1). A triangle's cell comes
// from its texture coordinates, so the parts of an avatar can be separated without any extra data.
export const PART = { body: 0, head: 1, hair: 2 };
function cellOf(u, v) { return u >= 0.5 ? PART.head : v < 0.5 ? PART.hair : PART.body; }
function filterParts(geo, keep) {
  const uv = geo.attributes.uv, idx = geo.index.array, out = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const u = (uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3, v = (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3;
    if (keep.includes(cellOf(u, v))) out.push(a, b, c);
  }
  const g = geo.clone(); g.setIndex(out); return g;
}
const firstSkinned = (root) => { let m = null; root.traverse((o) => { if (!m && o.isSkinnedMesh) m = o; }); return m; };

// Returns { root, model, mixer, actions, speeds, info, play(name, fade), update(dt), loadExtras() }.
// root is in metres, facing +Z, feet at y = 0.
// Optional look = { body: avatar id whose clothes to wear, hair: avatar id whose hair to wear }. The extra parts are
// bound to this avatar's own skeleton, so one animation drives every part. Costs one draw call per extra avatar used.
// Optional opts = { extras: true } loads the extra clips (EXTRA_CLIPS) up front. Otherwise they load the first time
// play() asks for one, or when loadExtras() is awaited; play() of a clip that is still loading starts it once it arrives.
// speeds[name] is the clip's root speed in m/s (walk, run, drunk_walk, walk_slow); info[name] = { speed, duration, travel }
// (travel is the root displacement in cm over the clip, left in for sit_down and stand_up so the body ends on the seat).
export async function loadCharacter(id, look = {}, opts = {}) {
  const a = AVATARS[id];
  const bodyId = look.body && look.body !== id ? look.body : null, hairId = look.hair && look.hair !== id ? look.hair : null;
  const [g, anim, gb, gh] = await Promise.all([loadGLB(id), loadGLB(ANIMS[a.sex]), bodyId ? loadGLB(bodyId) : null, hairId ? loadGLB(hairId) : null]);
  const mat = materialFor(a);
  const model = cloneSkinned(g.scene);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    o.material = mat;
  });
  if (bodyId || hairId) {
    const own = firstSkinned(model), bones = new Map();
    model.traverse((o) => { if (o.isBone) bones.set(o.name, o); });
    const keep = [PART.head]; if (!bodyId) keep.push(PART.body); if (!hairId) keep.push(PART.hair);
    own.geometry = filterParts(own.geometry, keep);
    const graft = (gl, partId, avatarId) => {
      const src = firstSkinned(gl.scene), missing = [];
      const list = src.skeleton.bones.map((b) => { const t = bones.get(b.name); if (!t) missing.push(b.name); return t || bones.get('Bip01_Spine2') || own.skeleton.bones[0]; });
      if (missing.length) console.warn(`look ${avatarId} on ${id}: ${missing.length} bones missing (${missing.slice(0, 4).join(', ')})`);
      const m = new THREE.SkinnedMesh(filterParts(src.geometry, [partId]), materialFor(AVATARS[avatarId]));
      m.bind(new THREE.Skeleton(list, src.skeleton.boneInverses.map((x) => x.clone())), src.bindMatrix.clone());
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.name = `${avatarId}_${partId === PART.body ? 'body' : 'hair'}`;
      own.parent.add(m);
    };
    if (bodyId) graft(gb, PART.body, bodyId);
    if (hairId) graft(gh, PART.hair, hairId);
  }
  const root = new THREE.Group();
  model.scale.setScalar(0.01);
  root.add(model);
  root.userData.avatar = id;
  const mixer = new THREE.AnimationMixer(model);
  const actions = {}, speeds = {}, info = {};
  // Child avatars carry the same Biped under the name Bip02 and are about 0.77 of adult height: clips are renamed and
  // the root's translation scaled so the pelvis stays at the right height and the feet keep up with the speed.
  const kid = a.age === 'child', k = kid ? CHILD_SCALE : 1;
  const retarget = (clip) => !kid ? clip : new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.map((t) => {
    const n = t.name.replace(/^Bip01/, 'Bip02'), c = t.clone(); c.name = n;
    if (/^Bip02\.position$/.test(n)) for (let i = 0; i < c.values.length; i++) c.values[i] *= CHILD_SCALE;
    return c;
  }));
  const addClips = (g) => {
    let meta = {};
    g.scene.traverse((o) => { if (o.userData && o.userData.clips) meta = o.userData.clips; });
    for (const clip of g.animations) {
      if (actions[clip.name]) continue;
      const m = meta[clip.name] || {};
      actions[clip.name] = mixer.clipAction(retarget(clip));
      speeds[clip.name] = k * (m.speed || 0) / 100; // cm/s to m/s
      info[clip.name] = { speed: speeds[clip.name], duration: m.duration || clip.duration, travel: (m.travel || [0, 0, 0]).map((v) => v * k) };
    }
  };
  addClips(anim);
  let current = null, wanted = null, extrasP = null;
  const loadExtras = () => extrasP || (extrasP = loadGLB(ANIMS_EXTRA[a.sex]).then((g) => {
    addClips(g);
    if (wanted && actions[wanted.name]) { const w = wanted; wanted = null; play(w.name, w.fade); }
    return actions;
  }));
  const play = (name, fade = 0.3) => {
    const next = actions[name];
    if (!next) { if (EXTRA_CLIPS.includes(name)) { wanted = { name, fade }; loadExtras().catch((e) => console.warn('extra clips failed', e)); } return; }
    wanted = null;
    if (next === current) return;
    next.reset().setEffectiveWeight(1).play();
    if (current) current.crossFadeTo(next, fade, false);
    current = next;
  };
  if (opts.extras) await loadExtras();
  return { root, model, mixer, actions, speeds, info, play, loadExtras, update: (dt) => mixer.update(dt) };
}

// setBody(look, avatarId | null) -> Promise<look>: another avatar's clothes on an existing look, in place (the same look
// object, root, mixer and actions, so nothing else notices). The donor's body part (clothes, arms, hands, legs) is bound
// to this look's own bones, as loadCharacter's look.body does: one extra draw call (and its shadow); the look's own mesh
// keeps its head and hair. null puts the look's own clothes back (no extra draw call). The donor's file loads on first use
// (then cached); the part it replaces is disposed. The new part's material is lit by the lamp map like every
// character's, takes the look's own emissive colour object (the interiors' room fill on a lead indoors) and emissive map
// state, its layers and its shadow flags. A later call supersedes one still loading. The first time a donor is worn its
// two 2048 atlases are uploaded on the next frame (250-520 ms on the laptop's Iris Xe; the shop's fade covers it).
const dressed = new WeakMap();
export async function setBody(look, avatarId) {
  const id = look.root.userData.avatar;
  let st = dressed.get(look);
  if (!st) {
    const own = firstSkinned(look.model), bones = new Map();
    look.model.traverse((o) => { if (o.isBone) bones.set(o.name, o); });
    st = { own, bones, full: own.geometry, head: null, graft: null, body: null, hair: false, token: 0 };
    look.model.traverse((o) => { if (o.isSkinnedMesh && o.name.endsWith('_body')) { st.graft = o; st.body = o.name.slice(0, -5); } if (o.isSkinnedMesh && o.name.endsWith('_hair')) st.hair = true; });
    if (st.graft) st.full = firstSkinned((await loadGLB(id)).scene).geometry;   // loaded with a body: the whole mesh is the cached file's
    dressed.set(look, st);
  }
  const want = avatarId && avatarId !== id && AVATARS[avatarId] ? avatarId : null;
  if (want === st.body) return look;
  const token = ++st.token, gb = want ? await loadGLB(want) : null;
  if (token !== st.token) return look;
  if (st.graft) { st.graft.removeFromParent(); st.graft.geometry.dispose(); st.graft.material.dispose(); st.graft.skeleton.dispose(); st.graft = null; }
  st.body = want;
  if (!want) { st.own.geometry = st.full; return look; }
  if (!st.head) st.head = filterParts(st.full, st.hair ? [PART.head] : [PART.head, PART.hair]);
  st.own.geometry = st.head;
  const src = firstSkinned(gb.scene), a = AVATARS[want], ownMat = st.own.material, missing = [];
  const list = src.skeleton.bones.map((b) => { const t = st.bones.get(b.name); if (!t) missing.push(b.name); return t || st.bones.get('Bip01_Spine2') || st.own.skeleton.bones[0]; });
  if (missing.length) console.warn(`setBody ${want} on ${id}: ${missing.length} bones missing (${missing.slice(0, 4).join(', ')})`);
  const atlas = a.tex + '_atlas' + (a.variant ? '_' + a.variant : '');
  const mat = applyLampLight(new THREE.MeshStandardMaterial({
    map: tex(atlas, true), normalMap: tex(a.tex + '_atlas_nor' + (a.variant ? '_' + a.variant : ''), false),
    roughness: 0.7, alphaTest: 0.45, side: THREE.DoubleSide, shadowSide: THREE.BackSide,
  }));
  if (ownMat.emissive) mat.emissive = ownMat.emissive;   // the same Color: a room's fill on the head lights the clothes too
  if (ownMat.emissiveMap) mat.emissiveMap = mat.map;
  const m = new THREE.SkinnedMesh(filterParts(src.geometry, [PART.body]), mat);
  m.bind(new THREE.Skeleton(list, src.skeleton.boneInverses.map((x) => x.clone())), src.bindMatrix.clone());
  m.castShadow = st.own.castShadow; m.receiveShadow = st.own.receiveShadow; m.frustumCulled = false; m.layers.mask = st.own.layers.mask;
  m.name = `${want}_body`;
  st.own.parent.add(m); st.graft = m;
  return look;
}

// ---- the leads' looks (P6): hair dye and a hat's press, in the look's own material ----
// lookMaterial(look) -> the material of the look's own mesh, replaced once (on the first call) by a copy that can dye
// the hair and press it under a hat: the same atlas, the lamp light like every character's, the look's own emissive
// colour object and emissive map (the interiors' room fill), so the shell's compileAsync builds it when called at
// start. No extra draw call; the uniforms below are all that changes later.
// setHair(look, colour | null, keep = []) -> Promise<look>: dyes the hair: the hair cell of the atlas (cards) and the
//   hair painted on the scalp (texels of the head cell nearer the hair's colour than the skin's; in the hair cell all but
//   texels plainly the skin's colour, as where a nape's cards fade into the neck), except the UV
//   rectangles in keep ([u0, v0, u1, v1]: brows, lashes, eyes). colour: sRGB hex ('#c9a46a'), the colour the dyed hair
//   averages to; each texel keeps its light and shade (its luminance over the hair's mean). null: the lead's own. The
//   mask is built once per look from the atlas (512 x 512, a few milliseconds) when the atlas has loaded.
// setPress(look, press | null): a hat's press: vertices of the look's own mesh above the hat's band plane (and up to
//   press.soft metres below it, blended) that stand outside the ellipsoid press.c, press.r are moved toward its centre
//   onto press.s of it, before skinning; everything in the head frame (press.toHead: geometry space to the head frame,
//   press.fromHead back). The hair pressed in lies under the hat's crown (or inside the scalp, hidden).
const looked = new WeakMap();
export function lookMaterial(look) {
  let L = looked.get(look); if (L) return L.mat;
  const own = firstSkinned(look.model), old = own.material, a = AVATARS[look.root.userData.avatar];
  const U = {
    uDye: { value: new THREE.Vector4(0, 0, 0, 0) }, uDyeBase: { value: 0.05 }, uDyeMask: { value: new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat) },
    uPress: { value: new THREE.Vector4(0, 0.01, 0.985, 0) }, uPressC: { value: new THREE.Vector3() }, uPressR: { value: new THREE.Vector3(1, 1, 1) },
    uBand: { value: new THREE.Vector4(0, 1, 0, 0) }, uToHead: { value: new THREE.Matrix4() }, uFromHead: { value: new THREE.Matrix4() },
  };
  U.uDyeMask.value.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: old.map, normalMap: old.normalMap, roughness: old.roughness, alphaTest: old.alphaTest, side: old.side, shadowSide: old.shadowSide });
  if (old.emissive) mat.emissive = old.emissive;   // the same Color: the interiors' fill reaches it
  if (old.emissiveMap) mat.emissiveMap = old.emissiveMap;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform vec4 uPress, uBand; uniform vec3 uPressC, uPressR; uniform mat4 uToHead, uFromHead;\nvoid main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      if (uPress.x > 0.5) {
        vec3 hp = (uToHead * vec4(transformed, 1.0)).xyz; float pw = smoothstep(-uPress.y, 0.0, dot(uBand.xyz, hp) - uBand.w);
        vec3 pe = (hp - uPressC) / uPressR; float ps = length(pe);
        if (pw > 0.0 && ps > uPress.z) { hp = uPressC + (hp - uPressC) * mix(1.0, uPress.z / ps, pw); transformed = (uFromHead * vec4(hp, 1.0)).xyz; }
      }`);
    const dyed = (c, uv) => `{ float dw = texture2D(uDyeMask, ${uv}).r; float dl = dot(${c}.rgb, vec3(0.2126, 0.7152, 0.0722)); ${c}.rgb = mix(${c}.rgb, uDye.rgb * (0.3 + 0.7 * clamp(dl / uDyeBase, 0.0, 1.6)), dw); }`;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec4 uDye; uniform float uDyeBase; uniform sampler2D uDyeMask;\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>\n if (uDye.a > 0.5) ${dyed('diffuseColor', 'vMapUv')}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_EMISSIVEMAP
      if (uDye.a > 0.5) { vec4 dec = texture2D(emissiveMap, vEmissiveMapUv); ${dyed('dec', 'vEmissiveMapUv')} totalEmissiveRadiance = emissive * dec.rgb; }
      #endif`);
  };
  mat.customProgramCacheKey = () => 'lead-look';
  applyLampLight(mat);
  look.model.traverse((o) => { if (o.isMesh && o.material === old) o.material = mat; });
  L = { mat, U, own, a, mask: null }; looked.set(look, L);
  return mat;
}

const _c = new THREE.Color();
export function setHair(look, colour, keep = []) {
  lookMaterial(look);
  const L = looked.get(look), U = L.U;
  L.want = colour || null;
  if (!colour) { U.uDye.value.w = 0; return Promise.resolve(look); }
  _c.set(colour); U.uDye.value.set(_c.r, _c.g, _c.b, 0);   // linear (THREE.Color converts sRGB hex); on once the mask is in
  if (!L.mask) L.mask = hairMask(L, keep);
  return L.mask.then(() => { if (L.want === colour) U.uDye.value.w = 1; return look; });
}
async function hairMask(L, keep) {
  const map = L.mat.map;
  for (let k = 0; k < 600 && !(map.image && map.image.complete && map.image.naturalWidth); k++) await new Promise((r) => setTimeout(r, 50));
  const N = 512, cv = new OffscreenCanvas(N, N), c2 = cv.getContext('2d', { willReadFrequently: true });
  c2.drawImage(map.image, 0, 0, N, N);
  const d = c2.getImageData(0, 0, N, N).data, out = new Uint8Array(N * N);
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const kept = (u, v) => keep.some((r) => u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3]);
  // the hair's mean (the hair cell's opaque texels) and the skin's (the cheeks and nose, middle of the face)
  let hr = 0, hg = 0, hb = 0, hn = 0, sr = 0, sg = 0, sb = 0, sn = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = 1 - (y + 0.5) / N, i = 4 * (y * N + x);
    if (u < 0.5 && v < 0.5 && d[i + 3] > 128 && !kept(u, v)) { hr += lin(d[i]); hg += lin(d[i + 1]); hb += lin(d[i + 2]); hn++; }
    if (u > 0.72 && u < 0.78 && v > 0.79 && v < 0.83) { sr += lin(d[i]); sg += lin(d[i + 1]); sb += lin(d[i + 2]); sn++; }
  }
  hr /= hn || 1; hg /= hn || 1; hb /= hn || 1; sr /= sn || 1; sg /= sn || 1; sb /= sn || 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = 1 - (y + 0.5) / N, i = 4 * (y * N + x), row = N - 1 - y;   // DataTexture rows from the bottom
    let w = 0;
    const card = u < 0.5 && v < 0.5;   // the hair cell's cards: hair unless a texel is plainly skin (a nape's fade)
    if (!kept(u, v) && (card || (u >= 0.5 && v >= 0.5))) {
      const r = lin(d[i]), g = lin(d[i + 1]), b = lin(d[i + 2]);
      const dh = Math.hypot(r - hr, g - hg, b - hb), ds = Math.hypot(r - sr, g - sg, b - sb);
      w = Math.min(1, Math.max(0, (ds - dh) / (ds + dh + 1e-6) * 2.5 + (card ? 0.9 : 0.5)));
    }
    out[row * N + x] = Math.round(w * 255);
  }
  const t = new THREE.DataTexture(out, N, N, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  L.U.uDyeMask.value = t; L.U.uDyeBase.value = Math.max(0.005, 0.2126 * hr + 0.7152 * hg + 0.0722 * hb);
  L.hairMean = [hr, hg, hb]; L.skinMean = [sr, sg, sb];
}

export function setPress(look, press) {
  lookMaterial(look);
  const U = looked.get(look).U;
  if (!press) { U.uPress.value.x = 0; return; }
  U.uPress.value.set(1, press.soft, press.s, 0); U.uPressC.value.copy(press.c); U.uPressR.value.copy(press.r);
  U.uBand.value.set(press.n.x, press.n.y, press.n.z, press.d); U.uToHead.value.copy(press.toHead); U.uFromHead.value.copy(press.fromHead);
}
// the look's own skinned mesh (the accessories' head frame is built from its bind pose)
export const ownMesh = (look) => firstSkinned(look.model);
