// Light after dark. Builds the lamp map (js/render/lampmap.js) from every light source on the island: the street lamps
// (js/render/lamps.js), the quay and deck lanterns the set dressing stands (ctx.dressing.lights) and every shop,
// restaurant and bar opening (js/render/facades.js shopLights), each with its intensity from js/sim/world/lighting.js
// (EN 13201 classes for the lanterns, EN 12464-1 interiors for the openings). Each frame it sets the lamps' output
// (darkness and Campania's late-night dimming), the share of each kind of opening open (their hours; the town's lit
// shopfronts follow the same shares) and the lamp glints on the sea (the lanterns nearest the camera by the shore).
// ?nolampmap leaves the lamp map and the glints out (lamps.js then keeps its three nearest point lights): the A/B switch.
// ?lampall (preview) also adds the lamp term at start to every lit material already in the scene that lacks it and
// hides any other module's additive pool decals, to show what applyLampLight calls in a new module would give (every
// module there is today carries its calls). Debug: window.__game.lampTermOff = true | 'glints' | 'term' switches the
// term off while the page runs (in-page A/B timing); window.__game.lampU is the term's shared uniforms.
// Publishes: ctx.lampMap (null under ?nolampmap). Reads: ctx.lamps, ctx.buildings, ctx.isl, ctx.dressing
// (systems/dressing.js), ctx.town, ctx.env, ctx.clock, ctx.camera, ctx.scene.
import * as THREE from 'three';
import { createLampMap, applyLampLight, isLampHooked, LAMPMAP_ON, LAMP_U } from '../../render/lampmap.js';
import { shopLights } from '../../render/facades.js';
import { kelvin } from '../../render/lamps.js';
import { lampLevel } from '../../sim/world/lamps.js';
import { lampIntensity, fieldWidth, openingIntensity, openShare } from '../../sim/world/lighting.js';
import { pv } from '../../sim/params.js';

const GLINTS = 16;

export function create(ctx) {
  const { isl, town, env, camera } = ctx, open = [0, 0, 0], dark = (d) => (d > 0.12 ? Math.min(1, (d - 0.12) / 0.25) : 0);
  let tick = 0;
  const shopsFrame = () => { const d = dark(env.night); for (let k = 0; k < 3; k++) open[k] = openShare(k + 2, ctx.clock, ctx.calendar); town.setShops(open); for (let k = 0; k < 3; k++) open[k] *= d; };
  if (!LAMPMAP_ON) { ctx.lampMap = null; return { frame() { if (tick++ % 10 === 0) shopsFrame(); } }; }

  // ---- the sources ----
  const t0 = performance.now(), P = pv('lux_p'), ratio = pv('lamp_spacing_ratio') * 1.05, cache = new Map(), src = [];
  const intensity = (lux, h, W, off) => { const k = lux + '|' + h + '|' + W + '|' + off; if (!cache.has(k)) cache.set(k, lampIntensity(lux, h, h * ratio, W, off)); return cache.get(k); };
  const lamps = (ctx.lamps && ctx.lamps.list) || [];
  for (const l of lamps) {
    const r = isl.road(l.fx, l.fz), W = r ? fieldWidth(r.road.width, !!r.road.lane) : fieldWidth(4.4, true);
    src.push({ x: l.hx, y: l.hy - 0.15, z: l.hz, h: l.hy - 0.15 - l.y, I: intensity(l.lux, l.h, W, l.wall ? 0.6 : 0), kind: l.wall ? 1 : 0, frac: 0, nx: 0, nz: 0, glint: isl.coastDist(l.x, l.z) < 40 });
  }
  // the set dressing's quay, promenade and deck lanterns (it draws the fittings; their light is ours)
  const dl = (ctx.dressing && ctx.dressing.lights) || [];
  for (const l of dl) {
    if (!(l.h > 0) || !(l.lux > 0) || src.some((s) => s.kind === 0 && Math.hypot(s.x - l.x, s.z - l.z) < 1.5)) continue;
    const W = l.kind === 'deck' ? pv('deck_field_w') : pv('prom_field_w');
    src.push({ x: l.x, y: l.y + l.h, z: l.z, h: l.h, I: intensity(l.lux, l.h, W, 0), kind: 0, frac: 0, nx: 0, nz: 0, glint: true });
  }
  const nLanterns = src.length;
  for (const o of shopLights(ctx.buildings)) src.push({ x: o.x, y: o.y, z: o.z, I: openingIntensity(o.kind, o.area), kind: o.kind, frac: o.frac, nx: o.nx, nz: o.nz });
  const foot = new Float32Array(ctx.buildings.length * 5); ctx.buildings.forEach((b, i) => foot.set([b.x, b.z, b.yaw, b.w, b.d], i * 5));
  const map = createLampMap(ctx.renderer, src, foot);
  ctx.lampMap = map;
  const col = new THREE.Color().setRGB(...kelvin(pv('lamp_cct')), THREE.SRGBColorSpace), k = pv('night_k');
  LAMP_U.uLampCol.value.set(col.r * k, col.g * k, col.b * k); LAMP_U.uShopCol.value.set(col.r * k, col.g * k, col.b * k);
  const glints = src.filter((s) => s.glint), gd = new Float64Array(GLINTS), gs = new Array(GLINTS).fill(null);
  env.setGlintColour(col.r * k, col.g * k, col.b * k);
  console.log(`lamp map: ${nLanterns} lanterns, ${src.length - nLanterns} shop openings, ${glints.length} by the sea (${Math.round(performance.now() - t0)} ms)`);

  // ---- ?lampall: preview of the hooks still to come in other packages' files ----
  const preview = ctx.q.has('lampall'), extraPools = [];
  if (preview) {
    let n = 0;
    ctx.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.isMeshStandardMaterial && !isLampHooked(m)) { applyLampLight(m); n++; }
      const m = o.material; if (m && m.isMeshBasicMaterial && m.blending === THREE.AdditiveBlending && m.map && m.polygonOffsetFactor === -6 && o.layers.mask === 4 && o !== (ctx.lamps && ctx.lamps.poolMesh)) extraPools.push(o);
    });
    console.log(`lampall: hooked ${n} more materials, ${extraPools.length} other pool meshes hidden`);
  }
  // lampTermOff (debug, for in-page A/B timing while the page runs on): 1 or true the lamp term and the glints off,
  // 'glints' only the glints, 'term' only the lamp term
  let termOff = false; const OFF3 = [0, 0, 0];
  ctx.expose({ lampU: LAMP_U, get lampMap() { return map; }, get lampTermOff() { return termOff; }, set lampTermOff(v) { termOff = v === true || v === 1 ? 'all' : v || false; if (termOff === 'all' || termOff === 'glints') for (let i = 0; i < GLINTS; i++) env.setGlint(i, 0, 0, 0, 0); } });
  // until the set dressing's paving takes the lamp term (js/render/dressing.js, applyLampLight on its quay, pave and
  // conc materials), the street lamps keep drawing their pools on it; then the pools give way to the lamp map
  // (checked on the first frame: window.__game, where the dressing exposes its batches, is set after every system's create)
  let pavesChecked = false;
  const checkPaving = () => {
    const dv = typeof window !== 'undefined' && window.__game && window.__game.dressingView, pave = dv && dv.batches && dv.batches.pave && dv.batches.pave.bm.material;
    if (ctx.lamps && ctx.lamps.keepPools) ctx.lamps.keepPools(!!pave && !isLampHooked(pave));
    pavesChecked = true;
  };

  return {
    frame() {
      if (!pavesChecked) checkPaving();
      if (termOff === 'all') { tick++; map.update(camera, 0, OFF3); return; }
      if (tick++ % 10 === 0) {
        shopsFrame();
        // glints: the sixteen lanterns by the shore nearest the camera (kept sorted by insertion: no allocation)
        const level = dark(env.night) * lampLevel(ctx.clock), cx = camera.position.x, cz = camera.position.z; let n = 0;
        for (const s of glints) {
          const d = (s.x - cx) ** 2 + (s.z - cz) ** 2; if (d > 300 * 300 || (n === GLINTS && d >= gd[n - 1])) continue;
          let j = n < GLINTS ? n++ : n - 1; while (j > 0 && gd[j - 1] > d) { gd[j] = gd[j - 1]; gs[j] = gs[j - 1]; j--; } gd[j] = d; gs[j] = s;
        }
        if (termOff !== 'glints') for (let i = 0; i < GLINTS; i++) { const s = i < n ? gs[i] : null; env.setGlint(i, s ? s.x : 0, s ? s.y : 0, s ? s.z : 0, s ? s.I * level : 0); }
      }
      for (const o of extraPools) o.visible = false;
      if (termOff === 'term') map.update(camera, 0, OFF3); else map.update(camera, dark(env.night) * lampLevel(ctx.clock), open);
    },
    stats: () => map.stats(),
  };
}
