// Shopfronts on the shops near the camera (js/render/shopfronts.js): name boards, goods in the windows, roller shutters
// down while a shop is shut (js/sim/economy/shops.js shopOpen, as the chip and the counter), the open ones' glass lit
// after dark as the facades' lit arches are. Built a building at a time in main-thread slices under SLICE_MS as the
// camera nears a chunk; the atlases (names, goods) are drawn once, a few frames after start, when the display font has
// loaded. Each frame the shops within SF_R + 12 m (the list, refilled every 5 m) get their fade: their chunk's
// detailed facades' (the town's uDet, the cross-fade's dither), the last SF_FADE m of SF_R, 0 off the view's frustum.
// One draw call, one program, 10 triangles a shop shown. ?noshopfronts leaves it out.
// Publishes: nothing on ctx; window.__game.shopfronts { stats(), state(id) -> { open, shut, fade } | null }.
// Reads: ctx.shops (list), ctx.buildings, ctx.town (boxes: the chunks' fades), ctx.renderer, ctx.scene, ctx.camera,
//   ctx.env (night), ctx.clock, ctx.calendar.
import * as THREE from 'three';
import { kelvin } from '../../render/lamps.js';
import { applyLampLight } from '../../render/lampmap.js';
import { SF_R, SF_FADE, NAME_FONT, nameAtlas, frontsOf, createShutters, createShopfrontMesh, drawNames, drawGoods, texBytes } from '../../render/shopfronts.js';
import { CHUNK } from '../../sim/world/town.js';

const CAP = 256, LIST_R = SF_R + 12, REFILL_M = 5, SLICE_MS = 1.5, BUILD_R = SF_R + 50, CELL = 32;

export function create(ctx) {
  if (ctx.q.has('noshopfronts') || !ctx.shops || !ctx.town) return {};
  const shops = ctx.shops.list(), byId = new Map(shops.map((s) => [s.id, s])), atlas = nameAtlas(shops), cal = ctx.calendar;
  const sf = createShopfrontMesh(THREE, { cap: CAP, kelvin, applyLampLight, atlas });
  ctx.scene.add(sf.mesh);   // in the scene from the start: the shell's compileAsync builds its program with the rest

  // buildings with shops, by the chunk whose detailed facades they belong to
  const chunks = new Map();
  for (const b of ctx.buildings) {
    if (!b.shops) continue;
    const k = b.chunk[0] + ',' + b.chunk[1]; let c = chunks.get(k);
    if (!c) chunks.set(k, c = { i: b.chunk[0], j: b.chunk[1], bs: [], next: 0, queued: false, done: false });
    c.bs.push(b);
  }
  const grid = new Map(), gkey = (gx, gz) => (gx + 4096) * 8192 + (gz + 4096);
  const queue = [], list = new Array(CAP).fill(null), shut = createShutters(shops.length), fades = new Float32Array(CAP);
  const tmp = [], byShop = new Map(), cand = [];
  let nList = 0, built = 0, buildMs = 0, lastX = Infinity, lastZ = Infinity, dirty = true, atlasStep = 0, fontOk = false, fit = null, shown = 0, last = 0;
  const T0 = performance.now();
  if (typeof document !== 'undefined' && document.fonts && document.fonts.load) document.fonts.load(NAME_FONT).then(() => { fontOk = true; }, () => { fontOk = true; });
  else fontOk = true;

  // the town's chunk fades: town.chunkFade if it has one, else the box material's own uniforms (uDet: i, j, fade)
  const boxMat = ctx.town.boxes && ctx.town.boxes.children[0] ? ctx.town.boxes.children[0].material : null;
  let detU = null;
  const chunkFade = (i, j) => {
    if (ctx.town.chunkFade) return ctx.town.chunkFade(i, j);
    if (!detU) { const p = boxMat && ctx.renderer.properties.get(boxMat); if (p && p.uniforms && p.uniforms.uDet) detU = p.uniforms; else return 0; }
    const d = detU.uDet.value, n = detU.uDetN.value;
    for (let k = 0; k < n; k++) if (d[k].x === i && d[k].y === j) return d[k].z;
    return 0;
  };

  const frustum = new THREE.Frustum(), proj = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 2.8);
  const byDist = (a, b) => a.d2 - b.d2;

  function enqueue(x, z) {   // the chunks within BUILD_R of (x, z) not yet built, nearest first
    for (const c of chunks.values()) {
      if (c.queued || c.done) continue;
      const dx = Math.max(c.i * CHUNK - x, 0, x - (c.i + 1) * CHUNK), dz = Math.max(c.j * CHUNK - z, 0, z - (c.j + 1) * CHUNK);
      if (Math.hypot(dx, dz) < BUILD_R) { c.queued = true; c.d = Math.hypot(dx, dz); queue.push(c); }
    }
    queue.sort((a, b) => a.d - b.d);
  }
  function slice() {   // build buildings' fronts until SLICE_MS has passed
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < SLICE_MS) {
      const c = queue[0], b = c.bs[c.next++];
      tmp.length = 0; frontsOf(b, byId, atlas, tmp);
      for (const r of tmp) {
        if (byShop.has(r.id)) continue;
        byShop.set(r.id, r); built++;
        const k = gkey(Math.floor(r.cx / CELL), Math.floor(r.cz / CELL)); let g = grid.get(k); if (!g) grid.set(k, g = []); g.push(r);
      }
      if (c.next >= c.bs.length) { c.done = true; queue.shift(); dirty = true; }
    }
    buildMs += performance.now() - t0;
  }
  function refill(x, z) {   // the built fronts within LIST_R of (x, z), nearest first past CAP
    cand.length = 0;
    const r = Math.ceil(LIST_R / CELL), gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const g = grid.get(gkey(gx + a, gz + b)); if (!g) continue;
      for (const f of g) { const dx = f.cx - x, dz = f.cz - z; f.d2 = dx * dx + dz * dz; if (f.d2 < LIST_R * LIST_R) cand.push(f); }
    }
    if (cand.length > CAP) cand.sort(byDist);
    nList = Math.min(CAP, cand.length);
    for (let k = 0; k < nList; k++) { list[k] = cand[k]; sf.write(k, cand[k]); }
    lastX = x; lastZ = z; dirty = false;
    return true;
  }

  const api = {
    stats: () => ({ shopfronts: built, shopfrontsListed: nList, shopfrontsShown: shown, shopfrontTris: shown * 10, shopfrontBuildMs: +buildMs.toFixed(1), shopfrontTexBytes: texBytes(atlas), shopfrontText: fit, shopfrontAtlasMs: last }),
    state(id) { for (let k = 0; k < nList; k++) if (list[k].id === id) return { open: shut.S[list[k].i] === 0, shut: shut.S[list[k].i], fade: fades[k] }; return null; },
  };
  ctx.expose({ shopfronts: api });

  return {
    frame(dt) {
      const cam = ctx.camera, x = cam.position.x, z = cam.position.z;
      // the atlases: after a few frames and once the font is in (or after ~10 s without it), one canvas a frame
      if (atlasStep < 3 && ctx.frames > 3 && (fontOk || performance.now() - T0 > 10000)) {
        const t0 = performance.now();
        if (atlasStep === 0) { api._names = document.createElement('canvas'); fit = drawNames(api._names, atlas); }
        else if (atlasStep === 1) { api._goods = document.createElement('canvas'); drawGoods(api._goods); }
        else { sf.textures(api._names, api._goods); api._names = api._goods = null; }
        atlasStep++; last = +(performance.now() - t0).toFixed(1);
      }
      if ((ctx.frames & 7) === 0) enqueue(x, z);
      if (queue.length) slice();
      sf.night(ctx.env ? ctx.env.night : 0);
      if (atlasStep < 3) { sf.count(0); return; }
      const moved = (x - lastX) ** 2 + (z - lastZ) ** 2 > REFILL_M * REFILL_M, statics = (dirty || moved) && refill(x, z);
      shut.update(list, nList, cal, ctx.clock, dt);
      cam.updateMatrixWorld(); proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(proj);
      const px = cam.position.x, py = cam.position.y, pz = cam.position.z; shown = 0;
      for (let k = 0; k < nList; k++) {
        const f = list[k], d = Math.hypot(f.cx - px, f.cy - py, f.cz - pz);
        let fade = Math.min(1, Math.max(0, (SF_R - d) / SF_FADE));
        if (fade > 0) { sphere.center.set(f.cx, f.cy, f.cz); if (!frustum.intersectsSphere(sphere)) fade = 0; }
        if (fade > 0) fade = Math.min(fade, chunkFade(f.ci, f.cj));
        fades[k] = fade; if (fade > 0) shown++;
        sf.dyn(k, fade, shut.S[f.i]);
      }
      sf.count(nList, statics);
    },
    stats: api.stats,
  };
}
