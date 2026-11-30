// Look-parity views: ?view=harbour|coast|lane|night frames the game like the four views of the approved look mockup
// (mockup/index.html; its coast view is called "drive"), so that tools/look.py can put the two side by side. The mockup's
// coordinates are its own; each view here is the place on the island that matches the mockup's composition:
//   harbour  19:42  Lena on the promenade at the bay's head, where the facades stand nearest the quay; the camera 3 m up
//                   near the road edge behind her, looking east-north-east along Via Marina with the low sun behind:
//                   the lit harbour front and the parking bays on the right, the quay and moored boats on the left
//   coast    16:10  Lena driving east along the cliff-top stretch of Via Marina, sea below on the left (chase camera;
//                   a scripted driver keeps the car on the road at its 30 km/h limit)
//   lane     12:26  Nico climbing the stepped passage on the north-east flank of Terra Alta (the old town), the camera
//                   behind him looking up the steps between the houses: pots on the treads, laundry across, bougainvillea
//   night    23:05  Lena on the old jetty in the pool of its first lantern, the camera behind her looking back over the
//                   boats to the promenade's lamp pools and the harbour front
// The mockup's sides are mirrored where the island's harbour faces north instead of south (the sea is on the right in
// the harbour view and on the left on the coast road), so that the sun stands where the mockup has it.
// Under ?view the clock stands still at the view's hour, the mouse does not turn the view, the camera holds the
// framing, and window.__game.viewReady turns true once the ground, buildings and plants round the view have streamed
// in (tools/look.py waits for it). ?cam=x,y,z,tx,ty,tz puts the camera at a fixed point instead (debug and aerial shots).
// Publishes: nothing on ctx; window.__game.view, viewReady. Reads: ctx.leads, ctx.cars, ctx.cam (systems/leads.js,
// vehicles.js, camera.js), ctx.dressing.surfaceAt (systems/dressing.js), ctx.land, ctx.town, ctx.flora (shell).
import { lanePath, Driver } from '../../sim/driver.js';

// lead: who is played; at, face: where the lead stands and the point it faces; cam, tgt: the camera and the point it
// looks at (x, height above the ground under the camera, z); drive: the coast's road piece and start (metres along it);
// steps: the stepped passage starting nearest this point, up (how far up the lead stands), back (camera distance behind),
// dir (1 looking up, -1 down), tilt; fov in degrees, as the mockup's views. ?viewat=x,z,fx,fz moves the lead (tuning).
const VIEWS = {
  harbour: { time: '19:42', lead: 0, at: [217.4, -775.26], face: [233, -771], cam: [208.61, 3.0, -773.75], tgt: [249.5, 1.6, -765.8], fov: 55 },
  coast: { time: '16:10', lead: 0, drive: { road: 'via_marina', from: [-640, -880], to: [103, -847], startS: 70 }, fov: 62 },
  lane: { time: '12:26', lead: 1, steps: [848.04, -498.12], up: 0.42, back: 5.0, dir: 1, tilt: 0.6, fov: 58 },
  night: { time: '23:05', lead: 0, at: [239.21, -792.77], face: [235, -776], cam: [241.39, 1.72, -799.11], tgt: [224.5, 3.6, -767.4], fov: 55 },
};

export function create(ctx) {
  const { q, camera, isl } = ctx;
  const camQ = q.get('cam') ? q.get('cam').split(',').map(Number) : null, name = q.get('view'), V = VIEWS[name] || null;
  let ready = false, placed = false, calm = 0, driver = null, lastLand = -1, placedAt = 0;
  ctx.expose({ get viewReady() { return ready; }, get view() { return name; } });
  if (!V && !camQ) return {};
  // ?viewat=x,z,fx,fz moves the lead of an on-foot view (with ?cam, for trying framings)
  if (V && q.get('viewat')) { const w = q.get('viewat').split(',').map(Number); V.at = [w[0], w[1]]; V.face = [w[2], w[3]]; V.steps = null; }
  if (V) { const [h, m] = V.time.split(':').map(Number); ctx.clock = h * 60 + m; ctx.timeScale = 0; camera.fov = V.fov; camera.updateProjectionMatrix(); }
  const ground = (x, z) => { const s = ctx.dressing && ctx.dressing.surfaceAt(x, z); return s !== null && s !== undefined ? s : isl.height(x, z); };
  const cam = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };

  function place() {
    const L = ctx.leads[V.lead], other = ctx.leads[1 - V.lead], [hh, mm] = V.time.split(':').map(Number);
    ctx.clock = hh * 60 + mm; ctx.timeScale = 0;   // again: a saved game loaded after this system's start would have reset them
    ctx.active = V.lead;
    if (V.drive) {
      // Lena at the wheel of her car on the coast road, already rolling at the limit
      const path = lanePath(isl, [{ road: V.drive.road, from: V.drive.from, to: V.drive.to }], false), P = path.pts, k = P.findIndex((p) => p.s >= V.drive.startS), a = P[k], b = P[k + 3];
      const c = ctx.cars[0], yaw = Math.atan2(-(b.z - a.z), b.x - a.x), v = Math.min(a.vmax, 8.3);
      c.body.rb.setTranslation({ x: a.x, y: isl.height(a.x, a.z) + c.spec.cgHeight + 0.05, z: a.z }, true); c.body.rb.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
      c.body.rb.setLinvel({ x: Math.cos(yaw) * v, y: 0, z: -Math.sin(yaw) * v }, true); c.body.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      for (const w of c.sim.wheels) { w.omega = v / c.spec.wheelR; w.slip.kappa = w.slip.tanAlpha = 0; } c.sim.gear = 2;
      ctx.snapCar(c); driver = new Driver(path); driver.i = k;
      if (L.car !== c) { L.car = c; L.walker.setEnabled(false); L.look.root.visible = false; }
    } else {
      let x, z, fx, fz;
      if (V.steps) {
        // the stepped passage starting nearest the given point: the lead a few treads up, the camera below and behind
        const st = ctx.dressing && ctx.dressing.paths.filter((p) => p.kind === 'steps').reduce((a, p) => (!a || Math.hypot(p.pts[0].x - V.steps[0], p.pts[0].z - V.steps[1]) < Math.hypot(a.pts[0].x - V.steps[0], a.pts[0].z - V.steps[1]) ? p : a), null);
        // dir 1: the camera below the lead looking up the steps; -1: above, looking down them (the lead walking down)
        const P = st ? st.pts : [{ x: V.steps[0], y: ground(V.steps[0], V.steps[1]), z: V.steps[1] }, { x: V.steps[0] - 20, y: ground(V.steps[0] - 20, V.steps[1] + 15), z: V.steps[1] + 15 }], n = P.length, i = Math.round((n - 1) * V.up), d = V.dir || 1, dx = (P[n - 1].x - P[0].x) * d, dz = (P[n - 1].z - P[0].z) * d, dl = Math.hypot(dx, dz);
        x = P[i].x; z = P[i].z; fx = dx / dl; fz = dz / dl;
        let j = i; while (j > 0 && j < n - 1 && Math.hypot(P[j].x - x, P[j].z - z) < V.back) j -= d;
        const far = d > 0 ? P[n - 1] : P[0];
        Object.assign(cam, { x: P[j].x - fx * 0.3, y: P[j].y + 1.72, z: P[j].z - fz * 0.3, tx: x + fx * 30, ty: P[i].y + 1.2 + (far.y - P[i].y) * (V.tilt ?? 0.75), tz: z + fz * 30 });
      } else {
        [x, z] = V.at; const dx = V.face[0] - x, dz = V.face[1] - z, dl = Math.hypot(dx, dz); fx = dx / dl; fz = dz / dl;
        const gy = ground(V.cam[0], V.cam[2]); Object.assign(cam, { x: V.cam[0], y: gy + V.cam[1], z: V.cam[2], tx: V.tgt[0], ty: gy + V.tgt[1], tz: V.tgt[2] });
      }
      const y = ground(x, z), yaw = Math.atan2(fx, fz);
      if (L.car) L.car = null;
      L.walker.place(x, y, z, yaw); L.walker.setEnabled(true); L.look.root.visible = true; L.prev = L.walker.feet(); L.cur = { ...L.prev };
      ctx.cam.yaw = yaw; ctx.cam.init = false;
      if (V.car) { const c = ctx.cars[0], [cx, cz, deg] = V.car, h = (deg * Math.PI) / 180, cyaw = Math.atan2(Math.cos(h), Math.sin(h));
        c.body.rb.setTranslation({ x: cx, y: isl.height(cx, cz) + c.spec.cgHeight + 0.05, z: cz }, true); c.body.rb.setRotation({ x: 0, y: Math.sin(cyaw / 2), z: 0, w: Math.cos(cyaw / 2) }, true);
        c.body.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); c.body.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); ctx.snapCar(c); }
    }
    // the other lead waits out of the frame
    if (!other.car) { const ox = cam.x - (cam.tx - cam.x) * 0.6, oz = cam.z - (cam.tz - cam.z) * 0.6; other.walker.place(ox, ground(ox, oz), oz, 0); other.prev = other.walker.feet(); other.cur = { ...other.prev }; }
    if (ctx.streamAt) ctx.streamAt(V.drive ? ctx.cars[0].cur.p.x : x0(), V.drive ? ctx.cars[0].cur.p.z : z0());
    placed = true; placedAt = ctx.frames;
  }
  const x0 = () => ctx.lead().cur.x, z0 = () => ctx.lead().cur.z;

  return {
    step() {
      if (V && !placed) place();
      // the coast view's scripted driver (after vehicles.js has set the inputs, before the handling model runs)
      if (driver) { const c = ctx.cars[0], p = c.cur.p, qq = c.cur.q, hx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), hz = 2 * (qq.x * qq.z - qq.w * qq.y), hl = Math.hypot(hx, hz) || 1, v = c.body.rb.linvel();
        c.sim.input = driver.control({ x: p.x, z: p.z, hx: hx / hl, hz: hz / hl, v: Math.hypot(v.x, v.z), wheelbase: c.spec.wheelbase, maxSteer: c.sim.maxSteer(Math.abs(c.sim.vf)) }); }
    },
    frame() {
      ctx.cam.look = false;
      if (camQ) { camera.position.set(camQ[0], camQ[1], camQ[2]); camera.lookAt(camQ[3], camQ[4], camQ[5]); }
      else if (V && placed && !V.drive) { camera.position.set(cam.x, cam.y, cam.z); camera.lookAt(cam.tx, cam.ty, cam.tz); }
      // ready once the town and plants have nothing out at their workers and the ground's queue has stopped changing for
      // a second and a half (the ground keeps re-asking for detail on chunks that are all sea, so it never empties)
      if (placed && !ready && ctx.frames % 5 === 0) {
        const lp = ctx.land.pending(), busy = lp !== lastLand || ctx.town.stats().pending > 0 || (ctx.flora && ctx.flora.pending && ctx.flora.pending() > 0);
        lastLand = lp; calm = busy ? 0 : calm + 5; if (calm >= 45 && ctx.frames > 150) ready = true;
        // on the coast road the car keeps moving into new ground: there, ten seconds of driving with the town and
        // plants caught up is enough
        if (V && V.drive && ctx.frames - placedAt > 600 && ctx.town.stats().pending === 0 && !(ctx.flora && ctx.flora.pending && ctx.flora.pending() > 0)) ready = true;
      }
    },
  };
}
