// Character loading: Rocketbox avatars converted to GLB (tools/fbx2glb.py avatar --atlas) with one 2x2 texture
// atlas each (tools/atlas.py), so every character is a single draw call (plus one for its shadow).
// Avatars are authored in centimetres with a 3ds Max Biped skeleton ("Bip01_*"); clips bind by bone name,
// so every avatar plays every clip of its sex without retargeting.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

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

// id -> glb file, atlas prefix, sex (selects the animation set), rough age band for casting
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
};
export const ANIMS = { f: 'anim_f', m: 'anim_m' };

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

function materialFor(prefix) {
  const key = 'mat:' + prefix;
  if (!cache.has(key)) {
    // Double-sided so hair cards show from behind; shadows use back faces only, which stops the body
    // shadowing itself in fine stripes (shadow acne).
    cache.set(key, new THREE.MeshStandardMaterial({
      map: tex(prefix + '_atlas', true), normalMap: tex(prefix + '_atlas_nor', false),
      roughness: 0.7, alphaTest: 0.45, side: THREE.DoubleSide, shadowSide: THREE.BackSide,
    }));
  }
  return cache.get(key);
}

function loadGLB(name) {
  const file = name + EXT;
  if (!cache.has(file)) cache.set(file, EXT === '.glb' ? gltf.loadAsync(BASE + file) : loadEmbeddedGltf(BASE + file));
  return cache.get(file);
}

// Returns { root, model, mixer, actions, speeds, play(name, fade), update(dt) }.
// root is in metres, facing +Z, feet at y = 0.
export async function loadCharacter(id) {
  const a = AVATARS[id];
  const [g, anim] = await Promise.all([loadGLB(id), loadGLB(ANIMS[a.sex])]);
  const mat = materialFor(a.tex);
  const model = cloneSkinned(g.scene);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    o.material = mat;
  });
  const root = new THREE.Group();
  model.scale.setScalar(0.01);
  root.add(model);
  root.userData.avatar = id;
  const mixer = new THREE.AnimationMixer(model);
  const actions = {}, speeds = {};
  let meta = {};
  anim.scene.traverse((o) => { if (o.userData && o.userData.clips) meta = o.userData.clips; });
  for (const clip of anim.animations) {
    actions[clip.name] = mixer.clipAction(clip);
    speeds[clip.name] = (meta[clip.name] && meta[clip.name].speed ? meta[clip.name].speed : 0) / 100; // cm/s to m/s
  }
  let current = null;
  const play = (name, fade = 0.3) => {
    const next = actions[name]; if (!next || next === current) return;
    next.reset().setEffectiveWeight(1).play();
    if (current) current.crossFadeTo(next, fade, false);
    current = next;
  };
  return { root, model, mixer, actions, speeds, play, update: (dt) => mixer.update(dt) };
}
