// Vehicle dynamics on top of a rigid body supplied by the physics adapter (js/phys/vehicle_body.js).
// Pure module: no three.js, no Rapier. The adapter provides:
//   body.state()          -> { p, q, v, w }  centre-of-mass position, orientation, linear and angular velocity (world)
//   body.castDown(o, d, L) -> { dist, normal, surface } | null   ray from o along unit d, up to L metres
//   body.applyImpulse(J), body.applyAngularImpulse(H)   world frame, about the centre of mass
// Body frame: x forward, y up, z right. Positive steer turns right.
// Per world step (60 Hz): one suspension ray per wheel, then 4 substeps of tyre, wheel-spin and drivetrain at 240 Hz
// against a locally predicted body velocity; the summed impulse is applied once.
import { v3, add, sub, scale, dot, cross, norm, len, rot, rotInv, quatAxisAngle, clamp, interp } from '../vmath.js';
import { combined, relax, lowSpeedDamping, lateralPeakMu, surfaceGrip } from './tyre.js';
import { SURFACES } from './specs.js';
import { pv } from '../params.js';

const G = 9.80665, RHO = 1.225, SUB = 4;

export class Vehicle {
  constructor(spec, body) {
    this.spec = spec; this.body = body;
    const s = spec, R = s.wheelR, hcg = s.cgHeight;
    // static load per wheel and the suspension mount heights that put the car at its ride height
    const mF = s.mass * (s.b / s.wheelbase) / 2, mR = s.mass * (s.a / s.wheelbase) / 2;
    const mk = (front, side) => {
      const m = front ? mF : mR, f = front ? s.susp.freqF : s.susp.freqR, k = m * (2 * Math.PI * f) ** 2, c = 2 * s.susp.zeta * Math.sqrt(k * m);
      const x0 = m * G / k, centreY = R - hcg;
      return { front, side, k, c, mount: v3(front ? s.a : -s.b, centreY + (s.susp.restLen - x0), side * s.track / 2),
        driven: (s.drive === 'front' && front) || (s.drive === 'rear' && !front) || s.drive === 'all',
        omega: 0, angle: 0, slip: { kappa: 0, tanAlpha: 0 }, x: x0, xPrev: x0, Fz: m * G, contact: false, steer: 0, absOn: false, surface: 'asphalt',
        fx: 0, fy: 0 };
    };
    this.wheels = [mk(true, -1), mk(true, 1), mk(false, -1), mk(false, 1)];
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    this.steerAngle = 0; this.gear = 1; this.shiftTimer = 0; this.rpm = s.engine.idle; this.revTimer = 0; this.speed = 0; this.vf = 0;
  }

  // effective road-wheel lock at speed v: keeps the front tyres near the grip limit for keyboard steering
  maxSteer(v) {
    const s = this.spec, mu = SURFACES[this.wheels[0].surface].mu() * surfaceGrip(this.wheels[0].surface) * (s.tyreGrip ? s.tyreGrip[1] : 1), aMax = mu * G * pv('steer_assist_grip');
    return clamp(Math.atan(s.wheelbase * aMax / Math.max(v * v, 1e-3)), pv('steer_min_deg') * Math.PI / 180, s.steerLock);
  }

  step(dt) {
    const s = this.spec, body = this.body, st = body.state(), q = st.q;
    const up = rot(q, v3(0, 1, 0)), fwdB = rot(q, v3(1, 0, 0)), right = rot(q, v3(0, 0, 1));
    this.vf = dot(st.v, fwdB); this.speed = len(st.v);
    const inp = this.input;

    // --- gear selection (automatic; reverse when braking at a standstill) ---
    if (this.gear > 0 && this.vf < 0.5 && inp.brake > 0.1 && inp.throttle < 0.05 && !inp.handbrake && inp.allowReverse !== false) { this.revTimer += dt; if (this.revTimer > 0.3) { this.gear = -1; this.revTimer = 0; } }
    else if (this.gear < 0 && this.vf > -0.5 && inp.throttle > 0.1 && inp.brake < 0.05) { this.revTimer += dt; if (this.revTimer > 0.3) { this.gear = 1; this.revTimer = 0; } }
    else this.revTimer = 0;
    const throttle = this.gear < 0 ? inp.brake : inp.throttle;
    let brake = this.gear < 0 ? inp.throttle : inp.brake;
    // hill-hold: with no pedal pressed and the car nearly stopped, the brakes hold it (so it does not roll away)
    if (inp.throttle < 0.02 && inp.brake < 0.02 && Math.abs(this.vf) < pv('hill_hold_speed')) brake = Math.max(brake, pv('hill_hold_brake'));

    // --- steering: rate-limited, speed-sensitive, Ackermann ---
    const target = clamp(inp.steer, -1, 1) * this.maxSteer(Math.abs(this.vf));
    const rate = pv('steer_rate') * (0.5 + 0.5 * Math.max(0, 1 - Math.abs(this.vf) / 30));
    this.steerAngle += clamp(target - this.steerAngle, -rate * dt, rate * dt);
    const d = this.steerAngle;
    if (Math.abs(d) > 1e-4) {
      const Rt = s.wheelbase / Math.tan(Math.abs(d)), inner = Math.atan(s.wheelbase / (Rt - s.track / 2)), outer = Math.atan(s.wheelbase / (Rt + s.track / 2)), sg = Math.sign(d);
      this.wheels[0].steer = sg * (sg > 0 ? outer : inner); this.wheels[1].steer = sg * (sg > 0 ? inner : outer);
    } else this.wheels[0].steer = this.wheels[1].steer = 0;

    // --- suspension: one ray per wheel ---
    const down = scale(up, -1);
    for (const w of this.wheels) {
      const o = add(st.p, rot(q, w.mount)), L = s.susp.restLen + s.wheelR, hit = body.castDown(o, down, L);
      w.xPrev = w.x;
      if (hit) {
        w.contact = true; w.normal = hit.normal; w.surface = hit.surface || 'asphalt';
        w.x = Math.min(L - hit.dist, s.susp.travel + 0.08);
        w.cp = add(o, scale(down, hit.dist));
        const xd = w.wasContact ? (w.x - w.xPrev) / dt : 0;     // no damping spike on the first frame of contact
        w.wasContact = true;
        let F = w.k * w.x + w.c * xd;
        if (w.x > s.susp.travel) F += w.k * 20 * (w.x - s.susp.travel);                 // bump stop
        w.Fs = Math.max(0, F); w.Fz = w.Fs * Math.max(0, dot(hit.normal, up));
      } else { w.contact = false; w.wasContact = false; w.x = 0; w.Fs = 0; w.Fz = 0; }
    }

    // --- drivetrain constants for this step ---
    const ratio = this.gear < 0 ? s.reverse : s.ratios[this.gear - 1], driven = this.wheels.filter(w => w.driven);
    if (this.shiftTimer > 0) this.shiftTimer -= dt;

    // --- substeps ---
    const h = dt / SUB, m = s.mass, I = s.inertia;
    const Iw = (vb) => { const l = rotInv(q, vb); return rot(q, v3(l.x / I.roll, l.y / I.yaw, l.z / I.pitch)); };  // world inverse-inertia times vector
    let vp = { ...st.v }, wp = { ...st.w }, J = v3(), H = v3();
    for (let k = 0; k < SUB; k++) {
      // engine
      const avgW = driven.reduce((a, w) => a + w.omega, 0) / driven.length, wheelRpm = Math.abs(avgW * ratio) * 30 / Math.PI;
      let Te = 0, coupled = this.shiftTimer <= 0;
      if (coupled) {
        const launch = s.engine.idle + throttle * (2400 - s.engine.idle);
        this.rpm = Math.max(wheelRpm, throttle > 0.02 ? launch : s.engine.idle);
        const slipping = wheelRpm < this.rpm - 50;
        if (this.rpm >= s.engine.redline) Te = 0;
        else if (throttle > 0.02) Te = interp(s.engine.torque, this.rpm) * throttle;
        else Te = slipping ? 0 : -s.engine.drag * (this.rpm / s.engine.redline);            // engine braking
        this.engineCoupledInertia = slipping ? 0 : s.engine.inertia * ratio * ratio / driven.length;
      } else { this.engineCoupledInertia = 0; this.rpm += (s.engine.idle - this.rpm) * Math.min(1, h * 4); }
      const Tdrive = Te * ratio * s.eff / driven.length * (this.gear < 0 ? -1 : 1);

      // every wheel sees the same predicted body state (order-independent); the sums update it afterwards
      let dJ = v3(), dH = v3();
      for (const w of this.wheels) {
        if (!w.contact) { w.omega *= 0.999; w.fx = w.fy = 0; continue; }
        const r = sub(w.cp, st.p), vc = add(vp, cross(wp, r));
        const sa = w.steer ? quatAxisAngle(up, -w.steer) : null;
        let f = sa ? rot(sa, fwdB) : fwdB; f = norm(sub(f, scale(w.normal, dot(f, w.normal))));
        const lat = norm(cross(f, w.normal));
        const vx = dot(vc, f), vy = dot(vc, lat), R = s.wheelR, mu = SURFACES[w.surface].mu() * surfaceGrip(w.surface);   // the weather's wet grip (tyre.js GRIP)
        relax(w.slip, w.omega * R, vx, vy, h);
        let { fx, fy } = combined(w.slip.kappa, Math.atan(w.slip.tanAlpha), w.Fz, mu, s.tyreGrip ? s.tyreGrip[0] : 1, s.tyreGrip ? s.tyreGrip[1] : 1);
        const cd = lowSpeedDamping(w.Fz, mu, Math.hypot(vx, vy));
        fy += -cd * vy;
        // rolling resistance, smooth through zero
        const rr = -SURFACES[w.surface].crr() * w.Fz * Math.tanh(vx / 0.3);
        // wheel spin: drive torque first, then the tyre reaction and the low-speed damping, implicit in the damping
        // so it is stable at any strength; the reaction may bring the contact-patch slip to zero but not reverse it
        const Ieff = s.wheelI + (w.driven ? this.engineCoupledInertia || 0 : 0);
        let om = w.omega + h * (w.driven ? Tdrive : 0) / Ieff;
        const slip0 = om * R - vx;
        om = (Ieff * om + h * (-fx * R + cd * R * vx)) / (Ieff + h * cd * R * R);
        if (slip0 !== 0 && Math.sign(om * R - vx) !== Math.sign(slip0)) om = vx / R;
        let Tb = brake * s.brakeMax * (w.front ? s.brakeFront : 1 - s.brakeFront) / 2 + (!w.front ? inp.handbrake * s.handbrakeMax : 0);
        if (s.abs && brake > 0 && !inp.handbrake && Math.abs(vx) > 2) {                       // ABS: release above the target slip
          if (w.slip.kappa < -s.absSlip) w.absOn = true; else if (w.slip.kappa > -s.absSlip * 0.6) w.absOn = false;
          if (w.absOn) Tb *= 0.25;
        } else w.absOn = false;
        const dw = Tb * h / Ieff;
        if (Math.abs(om) <= dw) om = 0; else om -= Math.sign(om) * dw;
        w.omega = om; w.angle += om * h;
        fx += -cd * (vx - om * R);
        w.fx = fx; w.fy = fy;
        // force on the body at the contact point
        const F = add(add(scale(f, fx + rr), scale(lat, fy)), scale(w.normal, w.Fs));
        const tq = cross(r, F);
        dJ = add(dJ, scale(F, h)); dH = add(dH, scale(tq, h));
      }
      J = add(J, dJ); H = add(H, dH);
      vp = add(vp, add(scale(dJ, 1 / m), v3(0, -G * h, 0))); wp = add(wp, Iw(dH));
    }
    // aerodynamic drag at the centre of mass
    const sp = len(st.v); if (sp > 0.1) J = add(J, scale(st.v, -0.5 * RHO * s.aero.cd * s.aero.area * sp * dt));
    body.applyImpulse(J); body.applyAngularImpulse(H);

    // --- automatic upshift / downshift ---
    if (this.gear > 0 && this.shiftTimer <= 0) {
      const upRpm = s.engine.redline * (0.55 + 0.37 * throttle), dn = 1300 + 1200 * throttle;
      if (this.rpm > upRpm && this.gear < s.ratios.length && this.vf > 1) { this.gear++; this.shiftTimer = s.shiftTime; }
      else if (this.gear > 1) { const lower = Math.abs(this.vf / s.wheelR) * s.ratios[this.gear - 2] * 30 / Math.PI; if (this.rpm < dn && lower < s.engine.redline * 0.85) { this.gear--; this.shiftTimer = s.shiftTime * 0.6; } }
    }
  }

  // forward speed in km/h for the HUD
  kmh() { return this.vf * 3.6; }
}

export { lateralPeakMu };
