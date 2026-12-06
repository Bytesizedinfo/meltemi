// Junction outline tests: the paved shape where streets meet (js/sim/world/junctions.js) against the island's roads,
// the surface lookups, the traffic's turn paths and the baked dressing.
import { pv } from '../sim/params.js';
import { buildIsland } from '../sim/world/island.js';
import { ISLAND } from '../../data/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { junctionOutline, junctionArms, inJunction, nearJunction, outlineProblem } from '../sim/world/junctions.js';
import { buildLanes } from '../sim/traffic/lanes.js';
import { supermini, jimny } from '../sim/vehicle/specs.js';
import { DRESSING } from '../../data/dressing.js';

let ISL = null, G = null;
const island = () => ISL || (ISL = buildIsland(ISLAND));
const lanes = () => G || (G = buildLanes(island(), { buildings: unpackTown(TOWN) }));
const polyOf = (J) => { const F = J.outline, out = []; for (let i = 0; i < F.length; i += 2) out.push([F[i], F[i + 1]]); return out; };
const phi = (J, x, z) => Math.atan2(-(z - J.z), x - J.x);
const wrap = (a) => { while (a <= -Math.PI) a += 2 * Math.PI; while (a > Math.PI) a -= 2 * Math.PI; return a; };
// signed area seen from above (x right, -z up): positive is counter-clockwise
const area = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * -q[1] - q[0] * -p[1]; } return a / 2; };
const cross = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
const selfCrossing = (P) => { const n = P.length; for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (cross(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return true; } return false; };
// distance from (x, z) to J's outline (0 inside)
const outside = (J, x, z) => { if (inJunction(null, J, x, z)) return 0; const F = J.outline, n = F.length; let best = Infinity;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ax = F[j], az = F[j + 1], dx = F[i] - ax, dz = F[i + 1] - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return best; };
// the drawn ribbon's edge vertices (as js/render/world.js side(i, +-hw))
const ribbon = (r) => { const P = r.pts, n = P.length, hw = r.width / 2, A = [], B = [];
  for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz) || 1, p = P[i]; A.push([p.x - (tz / L) * hw, p.z + (tx / L) * hw]); B.push([p.x + (tz / L) * hw, p.z - (tx / L) * hw]); }
  return { A, B }; };

export const TESTS_JUNCTIONS = [
  {
    name: 'junction_outlines_valid', tag: 'F', covers: ['kerb_r_main', 'kerb_r_lane'],
    run() {
      // every junction gives a polygon: numbers, at least 3 points, counter-clockwise, not self-crossing, star-shaped
      // from the centre, inside the disc; or it is counted as a fallback (the disc). Rounded corners never exceed the
      // registered kerb radius, and where the arms leave room they reach it
      const isl = island(), bad = [], fallbacks = [], kinds = {}, corners = { main: [], lane: [] };
      isl.junctions.forEach((J, i) => {
        kinds[J.kind] = (kinds[J.kind] || 0) + 1;
        if (J.fallback) { fallbacks.push(i); return; }
        const P = polyOf(J), why = !P.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) ? 'NaN' : P.length < 3 ? 'points' : area(P) <= 0 ? 'clockwise' : selfCrossing(P) ? 'self-crossing' : outlineProblem(J, P);
        if (why) bad.push([i, why]);
        const info = { corners: [] }; junctionOutline(isl, J, info); for (const c of info.corners) corners[c.lane ? 'lane' : 'main'].push(c);
      });
      const all = [...corners.main, ...corners.lane], over = all.filter((c) => c.rad > c.want + 1e-9).length;
      const full = (L, id) => L.filter((c) => Math.abs(c.rad - pv(id)) < 1e-6).length, mean = (L) => +(L.reduce((a, c) => a + c.rad, 0) / Math.max(1, L.length)).toFixed(2);
      const pass = bad.length === 0 && over === 0 && full(corners.main, 'kerb_r_main') > 0 && full(corners.lane, 'kerb_r_lane') > 0 && fallbacks.length <= 2;
      return { pass, info: { junctions: isl.junctions.length, kinds, fallbacks, bad: bad.slice(0, 8), corners: { main: corners.main.length, mainAtFullRadius: full(corners.main, 'kerb_r_main'), mainMeanRadius: mean(corners.main), lane: corners.lane.length, laneAtFullRadius: full(corners.lane, 'kerb_r_lane'), laneMeanRadius: mean(corners.lane), overRegistered: over } } };
    },
  },
  {
    name: 'junction_arms_and_no_bulge', tag: 'F',
    run() {
      // each member road's drawn carriageway inside the disc lies inside the outline; on a through road's far side the
      // outline keeps within 0.3 m of the road's edge (the old disc's bulge is gone), and every junction with a
      // through road paves less than its disc
      const isl = island(), byId = new Map(isl.roads.map((r) => [r.id, r]));
      let samples = 0, missed = 0, worstMiss = 0, farVerts = 0, worstFar = 0, through = 0, smaller = 0; const missAt = [];
      isl.junctions.forEach((J, ji) => {
        if (J.fallback) return;
        for (const id of J.members) { const r = byId.get(id), { A, B } = ribbon(r);
          for (let i = 0; i < A.length - 1; i++) {
            if (Math.hypot(r.pts[i].x - J.x, r.pts[i].z - J.z) > J.r + 6) continue;
            for (let u = 0; u <= 1.0001; u += 0.125) for (let v = 0.01; v <= 0.991; v += 0.07) {
              const ax = A[i][0] + (A[i + 1][0] - A[i][0]) * u, az = A[i][1] + (A[i + 1][1] - A[i][1]) * u, bx = B[i][0] + (B[i + 1][0] - B[i][0]) * u, bz = B[i][1] + (B[i + 1][1] - B[i][1]) * u;
              const x = ax + (bx - ax) * v, z = az + (bz - az) * v; if (Math.hypot(x - J.x, z - J.z) > J.r - 0.03) continue;
              samples++; const o = outside(J, x, z); if (o > 0.02) { missed++; worstMiss = Math.max(worstMiss, o); if (missAt.length < 6) missAt.push([ji, id, +o.toFixed(3)]); }
            } } }
        const arms = junctionArms(isl, J); let hasThrough = false;
        for (let k = 0; k < arms.length; k++) { const a = arms[k], b = arms[(k + 1) % arms.length]; if (a.road !== b.road) continue; hasThrough = true;
          const p0 = phi(J, a.ccw.exit[0], a.ccw.exit[1]), span = wrap(phi(J, b.cw.exit[0], b.cw.exit[1]) - p0), hw = a.road.width / 2;
          for (const p of polyOf(J)) { const d = wrap(phi(J, p[0], p[1]) - p0); if (d <= 1e-6 || d >= span - 1e-6) continue; farVerts++;
            const pr = isl.road(p[0], p[1]); let dc = Infinity; const P = a.road.pts;
            for (let q = 0; q < P.length - 1; q++) { const s = P[q], e = P[q + 1], dx = e.x - s.x, dz = e.z - s.z, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p[0] - s.x) * dx + (p[1] - s.z) * dz) / L2)); dc = Math.min(dc, Math.hypot(p[0] - s.x - dx * t, p[1] - s.z - dz * t)); }
            if (pr) worstFar = Math.max(worstFar, dc - hw); } }
        if (hasThrough) { through++; if (Math.abs(area(polyOf(J))) < Math.PI * J.r * J.r) smaller++; }
      });
      const pass = samples > 5000 && missed === 0 && through > 50 && worstFar <= 0.3 && smaller === through;
      return { pass, info: { carriagewaySamples: samples, outsideOutline: missed, worstMiss: +worstMiss.toFixed(3), missAt, junctionsWithThroughRoad: through, smallerThanDisc: smaller, farSideVertices: farVerts, worstFarSideBeyondEdge: +worstFar.toFixed(3) } };
    },
  },
  {
    name: 'junction_paved_agrees', tag: 'F',
    run() {
      // isl.paved (the lookup under a tyre, the terrain's colouring and the footsteps) agrees with the outline: a 0.5 m
      // grid over every disc and a ring just outside it
      const isl = island(); let n = 0, disagree = 0, inside = 0; const at = [];
      for (const J of isl.junctions) for (let x = J.x - J.r - 1; x <= J.x + J.r + 1; x += 0.5) for (let z = J.z - J.r - 1; z <= J.z + J.r + 1; z += 0.5) {
        if (Math.hypot(x - J.x, z - J.z) > J.r + 1) continue; n++;
        // any junction whose disc and outline hold the point (two discs overlap where lanes leave a street close together)
        let want = null; for (const K of isl.junctions) if (Math.hypot(x - K.x, z - K.z) < K.r && inJunction(isl, K, x, z)) { want = K.surface; break; }
        const got = isl.paved(x, z); if (want) inside++;
        if (got !== want) { disagree++; if (at.length < 5) at.push([+x.toFixed(1), +z.toFixed(1), want, got]); }
      }
      return { pass: n > 20000 && disagree === 0 && inside > n * 0.3, info: { samples: n, insideOutline: inside, disagree, at } };
    },
  },
  {
    name: 'junction_turn_paths_on_pavement', tag: 'F',
    run() {
      // every traffic turn path across a junction keeps the car's body on the pavement: half a car's width (the widest
      // of the island's cars) to each side of the path lies inside the outline or on a carriageway. Paths that do not
      // are listed with how far the body's edge leaves the pavement (the corner arcs are limited to the disc, the turn
      // paths start at its rim: right turns cut the inner corner a little). The path's centre always stays paved. Turns onto a connector (a lane's dead end carried
      // over open ground to the street, js/sim/traffic/lanes.js) are counted apart: the island never paved those
      const isl = island(), g = lanes(), half = Math.max(supermini().body.width, jimny().body.width) / 2;
      const jAt = new Map(isl.junctions.map((J) => [J.x + ',' + J.z, J]));
      let turns = 0, short = 0, worst = 0, worstC = 0, connector = 0; const list = [];
      for (const N of g.nodes) {
        if (N.kind !== 'junction') continue; const J = jAt.get(N.x + ',' + N.z); if (!J) continue;
        for (const t of N.turns) {
          if (t.move === 'U') continue; if (!J.members.includes(t.in.road.id) || !J.members.includes(t.out.road.id)) { connector++; continue; } turns++; let w = 0, wc = 0;
          for (let i = 0; i < t.n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(t.n - 1, i + 1), dx = t.x[b] - t.x[a], dz = t.z[b] - t.z[a], L = Math.hypot(dx, dz) || 1;
            for (const sd of [-1, 0, 1]) { const x = t.x[i] - (dz / L) * half * sd, z = t.z[i] + (dx / L) * half * sd, r = isl.road(x, z), ex = r ? Math.max(0, r.excess) : Infinity;
              if (ex === 0) continue; const o = Math.min(ex, outside(J, x, z)); if (sd) w = Math.max(w, o); else wc = Math.max(wc, o); }
          }
          if (w > 0.02) { short++; list.push([isl.junctions.indexOf(J), t.move, +w.toFixed(2)]); } worst = Math.max(worst, w); worstC = Math.max(worstC, wc);
        }
      }
      list.sort((a, b) => b[2] - a[2]);
      const pass = turns > 300 && worstC <= 0.02 && worst <= 0.5;
      return { pass, info: { halfCarWidth: half, turns, connectorTurns: connector, centreOffPavement: +worstC.toFixed(3), bodyOffPavement: short, worstMetres: +worst.toFixed(2), byMove: list.reduce((o, l) => ((o[l[1]] = (o[l[1]] || 0) + 1), o), {}), over25cm: list.filter((l) => l[2] > 0.25).length, worst: list.slice(0, 10) } };
    },
  },
  {
    name: 'junction_dressing_clear', tag: 'F',
    run() {
      // the baked furniture, pots, trees and bollards keep off the junction outlines (with their own radius), so
      // nothing stands in a carriageway or a corner arc
      const isl = island(), R = { table: 0.75, chair: 0.25, umbrella: 0.1, bench: 0.3, pot: 0.15, potbig: 0.19, tree: 0.2, bollard: 0.17, bollard30: 0.2 }, on = [];
      for (const it of DRESSING.items) { if (it.t === 'lantern') continue; for (const J of isl.junctions) if (Math.hypot(it.x - J.x, it.z - J.z) < J.r + 1 && nearJunction(J, it.x, it.z, R[it.t] || 0)) on.push([it.t, it.x, it.z]); }
      return { pass: on.length === 0 && DRESSING.items.length > 100, info: { items: DRESSING.items.length, onOutline: on.slice(0, 6) } };
    },
  },
  {
    name: 'junction_bends_round', tag: 'F',
    run() {
      // where two roads meet end to end the outer corner is a round join, not a point: off the rim no vertex of a
      // bend's outline turns by more than an arc step and a bit (a mitred 64 degree bend turned 116 degrees at its tip),
      // and nothing off the rim lies further out than the mitre of the inner corner allows
      const isl = island(), turnAt = (P, i) => { const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length]; return Math.abs(wrap(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]))); };
      let bends = 0, worst = 0; const at = [];
      for (const J of isl.junctions) { if (J.kind !== 'bend' || J.fallback) continue; bends++; const P = polyOf(J), rim = (p) => Math.hypot(p[0] - J.x, p[1] - J.z) > J.r - 0.05;
        P.forEach((p, i) => { if (rim(p)) return; const t = turnAt(P, i); if (t > worst) { worst = t; } if (t > 0.3) at.push([+p[0].toFixed(1), +p[1].toFixed(1), +((t * 180) / Math.PI).toFixed(0)]); }); }
      return { pass: bends >= 2 && at.length === 0, info: { bends, worstTurnDeg: +((worst * 180) / Math.PI).toFixed(1), sharp: at.slice(0, 6) } };
    },
  },
];
