// Officers on foot: a small pool of Rocketbox police avatars (the generic recoloured uniform atlas, variant 'it') that
// the police system shows where a crew is out of its car or a foot patrol is near. Each slot is one skinned character
// (one draw, and one for its shadow); at most four exist, so at most four are drawn.
//   const pool = await createOfficers(scene, ids)   ids: avatar ids (js/render/characters.js AVATARS, note 'police')
//   pool.slots[i]: { look, id, sex, show(on), place(x, y, z, yaw), clip(speed, walk, run), update(dt), shown,
//                    view(camera, frustum) }
//   pool.warm(on)   all slots in the scene far below the island (the shell compiles their shaders before the first
//                   frame); afterwards a slot is in the scene graph only while shown (three.js walks the matrices of
//                   hidden objects, about 100 bones each)
//   slot.view(camera, frustum) once a frame: drawn only when in the view (a skinned character is never culled by
//   three.js), its shadow only within SHADOW_R of the camera, its animation every frame within ANIM_R, every third beyond
//   const glow = createBeaconGlow(scene)   one blue point light (made at start, dark until used: lights are never added
//                   later) and one additive halo for the flashing car nearest the camera after dark:
//                   glow.set(position | null, flash 0..1, darkness 0..1)
import * as THREE from 'three';
import { loadCharacter, AVATARS } from './characters.js';

const SHADOW_R = 20, ANIM_R = 30;
const SPH = new THREE.Sphere();
export async function createOfficers(scene, ids) {
  const looks = await Promise.all(ids.map((id) => loadCharacter(id).catch((e) => { console.warn('officer', id, e); return null; })));
  const slots = [];
  looks.forEach((look, i) => {
    if (!look) return;
    look.root.traverse((o) => o.layers.set(1));
    const meshes = []; look.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    let cur = '', shadow = true, skip = 0, acc = 0, near = true;
    const S = {
      look, id: ids[i], sex: AVATARS[ids[i]].sex, shown: false,
      show(on) { if (S.shown !== on) { S.shown = on; if (on) scene.add(look.root); else scene.remove(look.root); } },
      view(camera, frustum) {
        const p = look.root.position, d2 = p.distanceToSquared(camera.position);
        SPH.center.set(p.x, p.y + 0.9, p.z); SPH.radius = 1.2;
        look.root.visible = d2 < 9 || frustum.intersectsSphere(SPH);
        const sh = d2 < SHADOW_R * SHADOW_R; if (sh !== shadow) { shadow = sh; for (const m of meshes) m.castShadow = sh; }
        near = d2 < ANIM_R * ANIM_R;
      },
      place(x, y, z, yaw) { look.root.position.set(x, y, z); look.root.rotation.y = yaw; },
      // the clip by speed (m/s), played at the rate that matches it, as the leads do
      clip(sp, walk, run) {
        const c = sp < 0.15 ? 'idle' : sp < (walk + run) / 2 ? 'walk' : 'run';
        if (c !== cur) { look.play(c, 0.25); cur = c; }
        const a = look.actions[c]; if (a && look.speeds[c] > 0) a.timeScale = Math.max(0.5, Math.min(1.6, sp / look.speeds[c]));
      },
      update(dt) { if (!look.root.visible) { acc += dt; return; } acc += dt; if (!near && ++skip % 3) return; look.update(acc); acc = 0; },
    };
    slots.push(S);
  });
  return {
    slots,
    warm(on) { for (const S of slots) { if (on) { scene.add(S.look.root); S.place(0, -500, 0, 0); } else if (!S.shown) scene.remove(S.look.root); } },
  };
}

export function createBeaconGlow(scene, withLight = true) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x4d7dff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  sprite.scale.set(5, 5, 1); sprite.layers.set(2); sprite.position.set(0, -500, 0); scene.add(sprite);
  const light = withLight ? new THREE.PointLight(0x3366ff, 0, 45, 1.6) : null; if (light) { light.position.set(0, -500, 0); scene.add(light); }
  return {
    light, sprite,
    set(p, flash, dark) {
      if (!p || dark <= 0.05) { sprite.material.opacity = 0; sprite.visible = false; if (light) light.intensity = 0; return; }
      sprite.visible = true; sprite.position.copy(p); sprite.material.opacity = (0.15 + 0.85 * flash) * dark;
      if (light) { light.position.set(p.x, p.y + 0.4, p.z); light.intensity = 160 * flash * dark; }
    },
  };
}
