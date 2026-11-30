// Social-force steering (Helbing & Molnar 1995, "Social force model for pedestrian dynamics", Phys. Rev. E 51,
// 4282): each person accelerates toward a desired velocity with relaxation time tau, is pushed away from other people
// by an elliptical potential that looks about two seconds ahead along the other's motion, is weighted down for what is
// behind them, and is pushed away from walls and obstacles. Pure module; nothing here allocates per call.
//   const sf = makeSteer()           reads the registry once
//   sf.ped(ax, az, ex, ez, bx, bz, bvx, bvz, out)   adds to out.fx, out.fz the push on a (facing ex, ez) from b
//   sf.wall(d, nx, nz, out, k)       adds the push of a wall at distance d (centre to surface) with outward normal n
//                                    (k scales it: people press against a wall to let a car by)
//   sf.tau, sf.vmax, sf.radius
//   rectDist(px, pz, cx, cz, cos, sin, hw, hd, out)  signed distance from a point to an oriented rectangle (as the town
//                                    stores buildings: local u = dx cos - dz sin, v = dx sin + dz cos) and its normal
import { register, S, C, pv } from '../params.js';

register({
  helbing1995: { t: 'Helbing & Molnar (1995), Social force model for pedestrian dynamics, Physical Review E 51, 4282-4286 (simulation parameters in the text)', u: 'https://arxiv.org/abs/cond-mat/9805244' },
}, {
  sfm_tau: S(0.5, 's', 'helbing1995', 'relaxation time toward the desired velocity'),
  sfm_vmax: S(1.3, '', 'helbing1995', 'speeds limited to this multiple of the desired speed'),
  sfm_V0: S(2.1, 'm2/s2', 'helbing1995', 'strength of the repulsion between pedestrians'),
  sfm_sigma: S(0.3, 'm', 'helbing1995', 'range of the repulsion between pedestrians'),
  sfm_dt: S(2, 's', 'helbing1995', 'step time of the elliptical potential: the other is avoided where they will be about this long ahead'),
  sfm_U0: S(10, 'm2/s2', 'helbing1995', 'strength of the repulsion of walls and borders'),
  sfm_R: S(0.2, 'm', 'helbing1995', 'range of the repulsion of walls and borders'),
  sfm_fov: S(200, 'deg', 'helbing1995', 'effective angle of sight (head movements included)'),
  sfm_c: S(0.5, '', 'helbing1995', 'weight of influences outside the angle of sight'),
  ped_radius: C(0.25, 'm', 'helbing1995', 'ESTIMATE: body radius for contacts (half a shoulder width); the 1995 model has no body size', [0.2, 0.3]),
  pass_right: C(0.3, '', 'helbing1995', 'ESTIMATE: sideways share, to the right, added to the push from someone coming the other way, so that two people meeting head-on do not stall (not in the 1995 model; lanes form from it)', [0, 0.6]),
});

export function makeSteer() {
  const V0 = pv('sfm_V0'), sig = pv('sfm_sigma'), DT = pv('sfm_dt'), U0 = pv('sfm_U0'), R = pv('sfm_R');
  const cphi = Math.cos((pv('sfm_fov') / 2) * Math.PI / 180), c = pv('sfm_c'), bias = pv('pass_right');
  return {
    tau: pv('sfm_tau'), vmax: pv('sfm_vmax'), radius: pv('ped_radius'),
    ped(ax, az, ex, ez, bx, bz, bvx, bvz, out) {
      const rx = ax - bx, rz = az - bz, r = Math.sqrt(rx * rx + rz * rz);
      if (r > 6 || r < 1e-6) return;
      const vb = Math.sqrt(bvx * bvx + bvz * bvz), s = vb * DT;
      let ux = 0, uz = 0; if (vb > 1e-3) { ux = bvx / vb; uz = bvz / vb; }
      const qx = rx - s * ux, qz = rz - s * uz, r2 = Math.sqrt(qx * qx + qz * qz) || 1e-6;
      const sum = r + r2, b = Math.max(0.05, 0.5 * Math.sqrt(Math.max(1e-6, sum * sum - s * s)));
      // -dV/db * grad b, with V = V0 exp(-b / sigma) and grad b = (r + r2) / (4 b) (r^ + r2^)
      const k = (V0 / sig) * Math.exp(-b / sig) * sum / (4 * b);
      let fx = k * (rx / r + qx / r2), fz = k * (rz / r + qz / r2);
      // angle of sight: full weight when b is within it (the push points away from b, so b lies along -f)
      const fl = Math.sqrt(fx * fx + fz * fz);
      if (fl < 1e-9) return;
      if (-(ex * fx + ez * fz) < fl * cphi) { fx *= c; fz *= c; }
      // someone coming the other way, ahead: also step to one's right (right of facing (ex, ez) is (-ez, ex))
      if (bias > 0 && ex * ux + ez * uz < -0.3 && -(rx * ex + rz * ez) > 0) { const m = bias * Math.sqrt(fx * fx + fz * fz); fx += -ez * m; fz += ex * m; }
      out.fx += fx; out.fz += fz;
    },
    wall(d, nx, nz, out, k = 1) {
      if (d > 2) return;
      const f = k * (U0 / R) * Math.exp(-Math.max(d, 0.02) / R); out.fx += nx * f; out.fz += nz * f;
    },
  };
}

export function rectDist(px, pz, cx, cz, cs, sn, hw, hd, out) {
  const dx = px - cx, dz = pz - cz, u = dx * cs - dz * sn, v = dx * sn + dz * cs;
  const qu = Math.abs(u) - hw, qv = Math.abs(v) - hd;
  let nu, nv, d;
  if (qu > 0 || qv > 0) { const cu = Math.max(qu, 0), cv = Math.max(qv, 0); d = Math.sqrt(cu * cu + cv * cv); nu = (u < 0 ? -cu : cu) / (d || 1); nv = (v < 0 ? -cv : cv) / (d || 1); }
  else if (qu > qv) { d = qu; nu = u < 0 ? -1 : 1; nv = 0; } else { d = qv; nu = 0; nv = v < 0 ? -1 : 1; }
  out.d = d; out.nx = nu * cs + nv * sn; out.nz = -nu * sn + nv * cs;
  return d;
}
