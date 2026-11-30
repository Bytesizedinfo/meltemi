// Crossing the street mid-block the way Athenians do (Yannis, Papadimitriou & Theofilatos 2013; research report,
// "Pedestrians step out on a 3.3-second gap and walk in groups"): a binary logit on the gap the next vehicle leaves,
// the time already waited, whether that vehicle is a car and whether illegally parked cars block the view. Pure module.
//   crossProb(gap, wait, isCar, illegalParking)  probability of stepping out into a gap of `gap` seconds
//   gapOf(px, pz, v)   seconds until vehicle v (x, z, dx, dz unit heading, speed, length, width) reaches the line the
//                      pedestrian at (px, pz) crosses on; Infinity if it is moving away, stopped or will pass wide of it
//   createCrossing()   per-pedestrian decision state: one draw per gap offered, not one per frame
//     c.reset(); c.decide(dt, gap, isCar, illegalParking, draw) -> true when the pedestrian steps out
//       (draw: a function returning a uniform 0..1, called once for each new gap offered)
import { register, S, C, pv } from '../params.js';

register({
  yannis2013: { t: 'Yannis, Papadimitriou & Theofilatos (2013), Pedestrian gap acceptance for mid-block street crossing, Transportation Planning and Technology 36(5): 243 crossings on Solonos Street, Athens', u: 'https://www.nrso.ntua.gr/geyannis/wp-content/uploads/geyannis-pj78m.pdf' },
}, {
  athens_logit: S([-3.194, -0.25, 2.161, -1.078, -0.969], '', 'yannis2013', 'U = b0 + b1 wait(s) + b2 gap(s) + b3 (vehicle is a car) + b4 (illegal parking); P(cross) = 1 / (1 + e^-U)'),
  athens_gap: S([3.29, 1.76], 's', 'yannis2013', 'accepted gap: mean and SD (range 0.50-11.11 s)'),
  athens_wait: S(6.2, 's', 'yannis2013', 'mean wait before crossing (SD 6.1 s, max 37.3 s)'),
  athens_gap45: S(90, '%', 'yannis2013', 'more than this share accept a 4.5 s gap when no cars are parked illegally'),
  cross_new_gap: C(0.6, 's', 'yannis2013', 'ESTIMATE: a gap counts as newly offered (a fresh decision) when it lengthens by this much, i.e. the vehicle that set it has passed or turned off', [0.3, 1.5]),
});

export function crossProb(gap, wait = 0, isCar = 1, illegalParking = 0) {
  const b = pv('athens_logit'), U = b[0] + b[1] * wait + b[2] * gap + b[3] * (isCar ? 1 : 0) + b[4] * (illegalParking ? 1 : 0);
  return 1 / (1 + Math.exp(-U));
}

// time for a vehicle to reach the pedestrian's crossing line, measured to its front bumper
export function gapOf(px, pz, v) {
  const rx = px - v.x, rz = pz - v.z, along = rx * v.dx + rz * v.dz, lat = Math.abs(rx * -v.dz + rz * v.dx);
  if (along < -v.length / 2 || v.speed < 0.3) return Infinity;           // already past, or standing
  if (lat > v.width / 2 + 6) return Infinity;                              // on another street or far to one side
  return Math.max(0, along - v.length / 2) / v.speed;
}

export function createCrossing() {
  let wait = 0, lastGap = Infinity, accepted = false, decided = false;
  return {
    get wait() { return wait; },
    reset() { wait = 0; lastGap = Infinity; accepted = false; decided = false; },
    decide(dt, gap, isCar, illegalParking, draw) {
      wait += dt;
      if (gap === Infinity || gap > 12) return true;                       // nothing coming: cross
      // a new gap is offered when the vehicle that set the last one has gone (the gap jumps up): decide once for it
      if (!decided || gap > lastGap + pv('cross_new_gap')) { decided = true; accepted = draw() < crossProb(gap, wait, isCar, illegalParking); }
      lastGap = gap;
      return accepted;
    },
  };
}
