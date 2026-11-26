// Character loading: Rocketbox avatars converted to GLB (tools/fbx2glb.py), textures as WebP (tools/textures.py).
// Avatars are authored in centimetres with a 3ds Max Biped skeleton ("Bip01_*"); clips bind by bone name,
// so every avatar can play every clip of its sex without retargeting.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const BASE = new URL('../../assets/characters/', import.meta.url).href;
const gltf = new GLTFLoader(), texLoader = new THREE.TextureLoader();
const cache = new Map();

// Each avatar: file, texture prefix, animation set, and its walk/run speeds come from the clips themselves.
export const AVATARS = {
  f07: { file: 'f07.glb', tex: 'f007', anims: 'anim_f.glb' },
  m08: { file: 'm08.glb', tex: 'm014', anims: 'anim_m.glb' },
};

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

function materialsFor(prefix, renderer) {
  const key = 'mats:' + prefix;
  if (cache.has(key)) return cache.get(key);
  const skin = new THREE.MeshPhysicalMaterial({
    map: tex(prefix + '_head_color', true), normalMap: tex(prefix + '_head_normal', false),
    roughness: 0.52, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.9, 0.55, 0.45),
  });
  const body = new THREE.MeshStandardMaterial({ map: tex(prefix + '_body_color', true), normalMap: tex(prefix + '_body_normal', false), roughness: 0.78 });
  const hair = new THREE.MeshStandardMaterial({ map: tex(prefix + '_opacity_color', true), roughness: 0.6, alphaTest: 0.45, side: THREE.DoubleSide, alphaToCoverage: true });
  const out = { body, head: skin, opacity: hair };
  cache.set(key, out);
  return out;
}

async function loadGLB(file) {
  if (!cache.has(file)) cache.set(file, gltf.loadAsync(BASE + file));
  return cache.get(file);
}

// Returns { root, mixer, actions, play(name, fade), update(dt), speeds }.
// root is in metres, facing +Z, feet at y = 0.
export async function loadCharacter(id) {
  const a = AVATARS[id];
  const [g, anim] = await Promise.all([loadGLB(a.file), loadGLB(a.anims)]);
  const mats = materialsFor(a.tex);
  const model = cloneSkinned(g.scene);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const pick = (m) => (/_head$/.test(m.name) ? mats.head : /_opacity$/.test(m.name) ? mats.opacity : mats.body);
    o.material = Array.isArray(o.material) ? o.material.map(pick) : pick(o.material);
  });
  const root = new THREE.Group();
  model.scale.setScalar(0.01);
  root.add(model);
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
