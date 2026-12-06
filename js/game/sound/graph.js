// The island's sound graph, synthesised in WebAudio (no recordings: original and licence-clean). Built once, on an
// AudioContext (the game, js/game/audio.js) or an OfflineAudioContext (tools/audiocheck.html renders each voice
// through this same code). Every node is made here, once; events (bell strokes, the horn, footsteps) reuse their
// voices' nodes through gain automation. One shared noise buffer (two seconds, seeded) feeds every noisy voice.
//   const G = buildGraph(ac, { limiter = true })
//   buses: vehicles, ambience and events go through the outside filter (G.setIndoor(t, on): low-passed and quieter
//   indoors), footsteps and the driven car do not; a master mute (G.setMute(t, m)) that also carries the volume (G.setVolume(t, v)) and a limiter on the master.
//   G.gate(t), ten times a second: voices that have fallen silent leave the graph and cost nothing (spatial below).
//   Voices (each ends in a spatial output sp: sp.place(t, gain, pan, tc) with gain from mix.js gainOf):
//     G.driven.update(t, car | null, gain)      the car being driven: engine, hiss, tyre squeal, wind
//     G.veh[N_VEH] .set(t, kind, gain, pan, firingHz, speed, cents)   cars, scooters and boats passing
//     G.siren[N_SIREN] .start(t), .feed(t) (keeps the two tones scheduled ahead), .stop(t), .shift(t, cents)
//     G.bell[N_BELL] .strike(t, amp)            the five partials of mix.js bellPartials, each decaying at its rate
//     G.horn.blast(t, seconds)                  the ferry's whistle
//     G.sea.set(t, gain, period, hs), G.wind.set(t, gain, speed, gust), G.rain.set(t, gain),
//     G.cicadas.set(t, gain, pan), G.murmur.set(t, gain, pan, people), G.steps.step(t, soft)
// NORM: each voice's trim, set by tools/audiocheck.html?calib so that every voice placed at gain 1 plays at the same
// A-weighted fast maximum (-12 dBFS): then the voices' loudness relative to each other is the levels' (mix.js).
import { pv } from '../../sim/params.js';
import { bellPartials, sirenFreq } from '../../sim/audio/mix.js';

export const N_VEH = 6, N_SIREN = 2, N_BELL = 2;
// The context's sample rate: 32 kHz carries sound to 16 kHz and renders a third less than 48 kHz. Measured on the
// reference laptop (docs/perf/README.md): every voice that sounds costs the audio thread about 1.3 % of a core at
// 48 kHz, and that thread's load slows the game's own. The offline check renders at the same rate.
export const RATE = 32000;
export const NORM = { driven: 6.89, car: 1.46, scooter: 1.45, boat: 2.75, siren: 0.331, bell: 0.977, horn: 1.2, sea: 1.78, wind: 1.28, rain: 0.351, cicadas: 2.02, murmur: 1.84, steps: 2.21 };

export function buildGraph(ac, opts = {}) {
  const sr = ac.sampleRate, NB = 7, nb = ac.createBuffer(1, sr * NB, sr), nd = nb.getChannelData(0);
  let seed = 0x9e3779b9; for (let i = 0; i < nd.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; nd[i] = seed / 2147483648 - 1; }
  let off = 0;
  const noise = () => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; off = (off + 0.618034) % 1; s.start(0, off * NB); return s; };
  const gain = (v) => { const g = ac.createGain(); g.gain.value = v; return g; };
  // one value a render quantum (k-rate) for every filter, oscillator and panner parameter: with a moving a-rate parameter
  // (an automation that never ends, or a signal connected to it) a biquad works its coefficients out for every sample,
  // a panner its two gains, an oscillator its pitch; nothing here moves faster than a quantum (2.7 ms)
  const kr = (...ps) => { for (const q of ps) try { q.automationRate = 'k-rate'; } catch (e) { /* a browser that fixes the rate */ } };
  const filt = (type, f, Q) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; if (Q !== undefined) b.Q.value = Q; kr(b.frequency, b.detune, b.Q, b.gain); return b; };
  const osc = (type, f) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; kr(o.frequency, o.detune); o.start(); return o; };
  const lfo = (f, depth, param) => { const o = osc('sine', f), g = gain(depth); o.connect(g).connect(param); return g; };
  // dry: the context is not playing yet (no gesture): nothing is scheduled (events would pile up at time 0)
  let dry = false;
  const T = (param, v, t, tc) => { if (!dry) param.setTargetAtTime(v, t, tc); };
  const V = (param, v, t) => { if (!dry) param.setValueAtTime(v, t); };

  // ---- master: mute, limiter; the outside's filter and level (indoors) ----
  const mute = gain(1), master = gain(1); let vol = 1, muteOn = false;   // the mute gain carries the volume (settings) too
  if (opts.limiter === false) master.connect(mute).connect(ac.destination);
  else { const lim = ac.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = 0.003; lim.release.value = 0.25; master.connect(mute).connect(lim).connect(ac.destination); }
  // outdoors the three buses go straight to the master; indoors through the low-pass (joined only then)
  const OPEN = 0.45 * sr, outside = filt('lowpass', OPEN, 0.5), outG = gain(1), pre = gain(1); outG.connect(master);
  const vehicles = gain(1), ambience = gain(1), events = gain(1), near = gain(1);
  vehicles.connect(pre); ambience.connect(pre); events.connect(pre); pre.connect(outG); near.connect(master);
  let filtered = false, bypassAt = 0;

  // a voice's way out: distance gain and stereo pan; parameters are only touched when they move. A voice is joined to
  // its bus only while it sounds: a silent voice left in the graph is still rendered (its oscillators and filters run
  // on the audio thread, and on a laptop that slows the game's own thread). place() with a gain joins it at once, an
  // event voice (ev: bell, horn, footsteps) is joined by hold(t), until its sound has rung out; gate(t), called ten
  // times a second, takes out a voice that has been silent for GATE seconds.
  const all = [], GATE = 3;
  function spatial(bus, norm, ev = false) {
    const g = gain(0), p = ac.createStereoPanner(), n = gain(norm); kr(p.pan); n.connect(g).connect(p);
    const sp = { in: n, g, p, ev, lg: 0, lp: 0, on: false, quiet: 0, until: 0,
      open() { if (!sp.on) { p.connect(bus); sp.on = true; } sp.quiet = 0; },
      hold(t) { if (t > sp.until) sp.until = t; sp.open(); },
      place(t, gv, pan, tc = 0.06) {
        if (gv > 0 && !ev) sp.open();
        if (Math.abs(gv - sp.lg) > 0.03 * Math.max(gv, sp.lg) + 1e-6) { T(g.gain, gv, t, tc); sp.lg = gv; }
        if (Math.abs(pan - sp.lp) > 0.02) { T(p.pan, pan, t, tc); sp.lp = pan; }
      } };
    all.push(sp); return sp;
  }
  function gate(t) {
    if (filtered && bypassAt && t > bypassAt) { pre.disconnect(); outside.disconnect(); pre.connect(outG); filtered = false; bypassAt = 0; }
    for (let i = 0; i < all.length; i++) {
      const sp = all[i]; if (!sp.on) continue;
      if (sp.ev ? t < sp.until : sp.lg > 1e-5) { sp.quiet = 0; continue; }
      if (!sp.quiet) sp.quiet = t; else if (t - sp.quiet > GATE) { sp.p.disconnect(); sp.on = false; sp.quiet = 0; }
    }
  }

  // ---- the driven car (as before this package): firing frequency rpm / 60 x 2, throttle opens the filter ----
  function driven() {
    const sp = spatial(vehicles, NORM.driven);
    const o1 = osc('sawtooth', 30), o2 = osc('square', 15), shaper = ac.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) curve[i] = Math.tanh(2.2 * (i / 511.5 - 1)); shaper.curve = curve;
    const eng = filt('lowpass', 400, 2.5), engGain = gain(0), g1 = gain(0.6), g2 = gain(0.35);
    o1.connect(g1).connect(shaper); o2.connect(g2).connect(shaper); shaper.connect(eng).connect(engGain).connect(sp.in);
    const hiss = noise(), hissF = filt('bandpass', 270, 1.2), hissG = gain(0); hiss.connect(hissF).connect(hissG).connect(sp.in);
    const sq = noise(), sqF = filt('bandpass', 1050, 9), sqG = gain(0); sq.connect(sqF).connect(sqG).connect(sp.in);
    const wn = noise(), wF = filt('lowpass', 400), wG = gain(0); wn.connect(wF).connect(wG).connect(sp.in);
    // the engine's pitch drives both oscillators and the hiss through one constant source (one call a change)
    o1.frequency.value = 0; o2.frequency.value = 0; hissF.frequency.value = 0;
    const fc = ac.createConstantSource(), half = gain(0.5), three = gain(3); fc.offset.value = 30; fc.start(); fc.connect(o1.frequency); fc.connect(half).connect(o2.frequency); fc.connect(three).connect(hissF.frequency);
    let on = false; const last = new Float64Array(8).fill(-1);
    const U = (k, param, v, t, tc, eps) => { if (Math.abs(v - last[k]) > eps) { T(param, v, t, tc); last[k] = v; } };
    return { sp,
      update(t, car, gv) {
        if (!car) { if (on) { T(engGain.gain, 0, t, 0.2); T(hissG.gain, 0, t, 0.2); T(sqG.gain, 0, t, 0.1); T(wG.gain, 0, t, 0.3); sp.place(t, 0, 0, 0.3); last.fill(-1); on = false; } return; }
        on = true; sp.place(t, gv, 0, 0.1);
        const rpm = Math.max(car.spec.engine.idle * 0.9, car.rpm), f = (rpm / 60) * 2, thr = car.input.throttle || 0, v = Math.abs(car.vf);
        U(0, fc.offset, f, t, 0.05, 0.3);
        U(1, eng.frequency, 260 + thr * 2200 + rpm * 0.25, t, 0.05, 15);
        U(2, engGain.gain, 0.10 + thr * 0.16 + (rpm / car.spec.engine.redline) * 0.06, t, 0.05, 0.004);
        U(3, hissG.gain, 0.015 + thr * 0.05, t, 0.05, 0.002);
        let slip = 0; const W = car.wheels || []; for (let i = 0; i < W.length; i++) { const w = W[i]; if (w.contact) slip = Math.max(slip, Math.abs(Math.atan(w.slip.tanAlpha)) / 0.1, Math.abs(w.slip.kappa) / 0.15); }
        const s = v > 2 ? Math.min(1, Math.max(0, slip - 0.85) * 1.6) : 0;
        U(4, sqG.gain, s * 0.22, t, 0.04, 0.004); U(5, sqF.frequency, 950 + 250 * s, t, 0.04, 5);
        U(6, wF.frequency, 200 + v * 25, t, 0.2, 10); U(7, wG.gain, Math.min(0.35, (v / 30) ** 2 * 0.3), t, 0.2, 0.004);
      } };
  }

  // ---- a vehicle passing: engine (firing frequency, a saw and its half) and tyre noise; a scooter buzzes (square),
  // a boat thumps low with water at the hull; Doppler as detune ----
  function vehicle() {
    const sp = spatial(vehicles, NORM.car);
    const e1 = osc('sawtooth', 70), e2 = osc('square', 35), eg2 = gain(0.5), elp = filt('lowpass', 700, 1.2), eng = gain(0.5);
    e1.connect(elp); e2.connect(eg2).connect(elp); elp.connect(eng).connect(sp.in);
    const tn = noise(), tbp = filt('bandpass', pv('snd_tyre_f'), 0.8), tyre = gain(0.5); tn.connect(tbp).connect(tyre).connect(sp.in);
    // one constant source for the firing frequency (the saw and its half), one for the Doppler shift (all three)
    e1.frequency.value = 0; e2.frequency.value = 0;
    const fc = ac.createConstantSource(), half = gain(0.5), dc = ac.createConstantSource(); fc.offset.value = 70; dc.offset.value = 0; fc.start(); dc.start();
    fc.connect(e1.frequency); fc.connect(half).connect(e2.frequency); dc.connect(e1.detune); dc.connect(e2.detune); dc.connect(tbp.detune);
    return { sp, id: -1, kind: '', lf: 0, lc: 0, ls: -1,
      set(t, kind, gv, pan, f, speed, cents) {
        if (kind !== this.kind) { this.kind = kind; sp.in.gain.value = NORM[kind]; e1.type = kind === 'scooter' ? 'square' : 'sawtooth'; tbp.frequency.value = kind === 'boat' ? 450 : pv('snd_tyre_f'); }
        sp.place(t, gv, pan);
        if (Math.abs(f - this.lf) > 0.5) { T(fc.offset, f, t, 0.1); this.lf = f; }
        if (Math.abs(cents - this.lc) > 3) { T(dc.offset, cents, t, 0.04); this.lc = cents; }
        if (Math.abs(speed - this.ls) > 0.5) {
          // tyre (or hull) noise takes over from the engine with speed; the engine's filter opens with it
          const kmh = speed * 3.6, share = kind === 'scooter' ? Math.min(0.35, kmh / 120) : kind === 'boat' ? Math.min(0.4, kmh / 30) : Math.min(0.8, 0.1 + kmh / 70);
          T(tyre.gain, share, t, 0.15); T(eng.gain, 1 - share, t, 0.15); T(elp.frequency, (kind === 'scooter' ? 900 : kind === 'boat' ? 260 : 380) + kmh * 12, t, 0.15); this.ls = speed;
        }
      } };
  }

  // ---- a siren: the two tones scheduled ahead on the oscillator (sirenFreq), a square through a horn's low-pass ----
  function siren() {
    const sp = spatial(events, NORM.siren), o = osc('square', pv('snd_siren_hi')), lp = filt('lowpass', 2400, 0.7);
    o.connect(lp).connect(sp.in);
    return { sp, id: -1, on: false, k: 0, t0: 0, until: 0, lc: 0,
      start(t) { if (!dry) o.frequency.cancelScheduledValues(t); this.on = true; this.t0 = t; this.k = 0; this.until = t; this.feed(t); },
      feed(now) { const d = pv('snd_siren_tone'); while (this.until < now + 0.6) { V(o.frequency, sirenFreq(this.k * d + 1e-6), this.until); this.k++; this.until = this.t0 + this.k * d; } },
      stop(t) { this.on = false; this.id = -1; sp.place(t, 0, sp.lp, 0.15); },
      shift(t, cents) { if (Math.abs(cents - this.lc) > 3) { T(o.detune, cents, t, 0.04); this.lc = cents; } } };
  }

  // ---- a bell: hum, prime, tierce, quint and nominal, struck (a fast rise) and decaying each at its own rate ----
  function bell() {
    const sp = spatial(events, NORM.bell, true), F = [], tau = [], A = [], n = bellPartials(F, tau, A), g = [];
    for (let i = 0; i < n; i++) { const o = osc('sine', F[i]), gi = gain(0); o.connect(gi).connect(sp.in); g.push(gi); }
    const tail = 4 * Math.max(...tau);   // the hum has rung down 35 dB by then
    return { sp, n, strike(t, amp = 1) { sp.hold(t + tail); for (let i = 0; i < n; i++) { T(g[i].gain, A[i] * amp * 0.3, t, 0.002); T(g[i].gain, 0, t + 0.02, tau[i]); } } };
  }

  // ---- the ferry's whistle: two saws a few cents apart at the fundamental, low-passed ----
  function horn() {
    const sp = spatial(events, NORM.horn, true), f = pv('snd_horn_f'), o1 = osc('sawtooth', f), o2 = osc('sawtooth', f * 1.004), lp = filt('lowpass', f * 3.5, 1), env = gain(0);
    o1.connect(lp); o2.connect(lp); lp.connect(env).connect(sp.in);
    return { sp, blast(t, dur) { sp.hold(t + dur + 2); T(env.gain, 0.35, t, 0.08); T(env.gain, 0, t + dur, 0.25); } };
  }

  // ---- the sea: a low roar swelling at the waves' period and a wash of higher noise on each ----
  function sea() {
    const sp = spatial(ambience, NORM.sea), n1 = noise(), lp = filt('lowpass', 450, 0.6), body = gain(0.55), n2 = noise(), bp = filt('bandpass', 1600, 0.5), wash = gain(0.2);
    n1.connect(lp).connect(body).connect(sp.in); n2.connect(bp).connect(wash).connect(sp.in);
    const sw = osc('sine', 1 / 6), d1 = gain(0.35), d2 = gain(0.18); sw.connect(d1).connect(body.gain); sw.connect(d2).connect(wash.gain);
    let lper = 0, lhs = -1;
    return { sp, set(t, gv, period, hs) {
      sp.place(t, gv, 0, 0.5);
      if (Math.abs(period - lper) > 0.2) { T(sw.frequency, 1 / Math.max(2, period), t, 1); lper = period; }
      if (Math.abs(hs - lhs) > 0.05) { T(lp.frequency, 300 + 220 * Math.min(hs, 4), t, 1); lhs = hs; }
    } };
  }

  // ---- wind: band-passed noise rising in pitch with speed, its level and pitch moved by two slow gust cycles ----
  function wind() {
    const sp = spatial(ambience, NORM.wind), n = noise(), bp = filt('bandpass', 400, 0.8), g = gain(0.6);
    n.connect(bp).connect(g).connect(sp.in);
    const d1 = lfo(0.13, 0.25, g.gain), d2 = lfo(0.071, 0.15, g.gain); lfo(0.13, 300, bp.detune);
    let lu = -1, lgr = -1;
    return { sp, set(t, gv, U, gust) {
      sp.place(t, gv, 0, 0.6);
      if (Math.abs(U - lu) > 0.3) { T(bp.frequency, 250 + 40 * Math.min(U, 30), t, 1); lu = U; }
      const gr = Math.min(1, Math.max(0, (gust - U) / Math.max(U, 1))); if (Math.abs(gr - lgr) > 0.05) { T(d1.gain, 0.15 + 0.35 * gr, t, 1); T(d2.gain, 0.1 + 0.2 * gr, t, 1); lgr = gr; }
    } };
  }

  // ---- rain: high hiss of the drops and a low drumming on roofs and awnings ----
  function rain() {
    const sp = spatial(ambience, NORM.rain), n = noise(), hp = filt('highpass', 1200, 0.5), pk = filt('peaking', 5000, 0.7), g = gain(0.7);
    pk.gain.value = 6; n.connect(hp).connect(pk).connect(g).connect(sp.in);
    const n2 = noise(), lp = filt('lowpass', 350, 0.7), g2 = gain(0.35); n2.connect(lp).connect(g2).connect(sp.in);
    // patter: near drops, short bursts where a slow random signal peaks (a threshold on low-passed noise)
    const pn = noise(), plp = filt('lowpass', 60, 0.7), pk2 = gain(20), psh = ac.createWaveShaper(), pc = new Float32Array(512);
    for (let i = 0; i < 512; i++) pc[i] = Math.max(0, (Math.abs(i / 255.5 - 1) - 0.55) / 0.45) ** 2; psh.curve = pc;
    const dn = noise(), dhp = filt('highpass', 2500, 0.7), drops = gain(0); pn.connect(plp).connect(pk2).connect(psh).connect(drops.gain); dn.connect(dhp).connect(drops).connect(sp.in);
    return { sp, set(t, gv) { sp.place(t, gv, 0, 0.8); } };
  }

  // ---- cicadas: noise in a narrow band at the species' peak, pulsed into echemes (a sine at the echeme rate
  // shaped to a pulse of the echeme's length) over a steady chorus further off ----
  function cicadasV() {
    const sp = spatial(ambience, NORM.cicadas), f = pv('snd_cicada_f'), n = noise(), b1 = filt('bandpass', f, 5), b2 = filt('bandpass', f, 5), am = gain(0.2);
    n.connect(b1).connect(b2).connect(am).connect(sp.in);
    const l = osc('sine', pv('snd_cicada_rate')), sh = ac.createWaveShaper(), th = Math.cos(Math.PI * pv('snd_cicada_echeme') * pv('snd_cicada_rate')), c = new Float32Array(512);
    for (let i = 0; i < 512; i++) c[i] = 0.5 + 0.5 * Math.tanh((i / 255.5 - 1 - th) * 14); sh.curve = c;
    const dep = gain(0.8); l.connect(sh).connect(dep).connect(am.gain);
    const tone = osc('sine', f), tg = gain(0.04); tone.connect(tg).connect(am);   // the song's tonal peak
    return { sp, set(t, gv, pan) { sp.place(t, gv, pan, 1.5); } };
  }

  // ---- the crowd's murmur: two voices (a man's and a woman's fundamental) gliding, through vowel formants,
  // chopped at syllable rates; a babble of noise grows with the crowd ----
  function murmur() {
    const sp = spatial(ambience, NORM.murmur), tm = osc('sawtooth', pv('snd_voice_m')), tf = osc('sawtooth', pv('snd_voice_f'));
    lfo(0.37, 0.12 * pv('snd_voice_m'), tm.frequency); lfo(0.29, 0.12 * pv('snd_voice_f'), tf.frequency);
    const src = gain(0.5), syl = gain(0.5); tm.connect(src); tf.connect(src);
    const fm = [[550, 2.5, 1], [1500, 3, 0.6], [2600, 4, 0.35]];
    for (const [fr, Q, a] of fm) { const b = filt('bandpass', fr, Q), ga = gain(a); src.connect(b).connect(ga).connect(syl); }
    lfo(4.1, 0.3, syl.gain); lfo(2.9, 0.2, syl.gain); syl.connect(sp.in);
    const bab = noise(), bb = filt('bandpass', 900, 0.8), bg = gain(0.1); bab.connect(bb).connect(bg).connect(sp.in);
    let ln = -1;
    return { sp, set(t, gv, pan, people) { sp.place(t, gv, pan, 0.5); if (Math.abs(people - ln) >= 1) { T(bg.gain, Math.min(0.6, 0.1 + people * 0.02), t, 0.5); ln = people; } } };
  }

  // ---- footsteps: a click of band-passed noise and a low thump, enveloped per step ----
  function stepsV() {
    const sp = spatial(near, NORM.steps, true), n = noise(), bp = filt('bandpass', 1800, 1.1), env = gain(0), th = osc('sine', 85), env2 = gain(0);
    n.connect(bp).connect(env).connect(sp.in); th.connect(env2).connect(sp.in);
    return { sp, step(t, soft) { sp.hold(t + 0.6); V(bp.frequency, soft ? 700 : 1800, t); T(env.gain, soft ? 0.6 : 1, t, 0.002); T(env.gain, 0, t + 0.01, soft ? 0.05 : 0.03); T(env2.gain, 0.6, t, 0.003); T(env2.gain, 0, t + 0.015, 0.04); } };
  }

  const G = {
    ac, master, outside, outG,
    driven: driven(), veh: [], siren: [], bell: [], horn: horn(), sea: sea(), wind: wind(), rain: rain(), cicadas: cicadasV(), murmur: murmur(), steps: stepsV(),
    indoor: false,
    setIndoor(t, on) {
      if (on === G.indoor) return; G.indoor = on; bypassAt = on ? 0 : t + 1.5;   // back outdoors the filter opens, then leaves the path (gate)
      if (on && !filtered) { pre.disconnect(); pre.connect(outside); outside.connect(outG); filtered = true; }
      T(outside.frequency, on ? pv('snd_indoor_lp') : OPEN, t, 0.25); T(outG.gain, on ? 10 ** (pv('snd_indoor_db') / 20) : 1, t, 0.25);
    },
    // mute (M) and the settings' volume on the one master gain; scheduled even while the graph runs dry (the context
    // suspended: muted, hidden, paused), so the level is right when it resumes (T would drop an unmute made then)
    setMute(t, m) { muteOn = m; mute.gain.setTargetAtTime(muteOn ? 0 : vol, t, 0.1); },
    setVolume(t, v) { vol = v; mute.gain.setTargetAtTime(muteOn ? 0 : vol, t, 0.1); },
    setDry(d) { dry = d; },
    gate,   // gate(t): silent voices leave the graph (see spatial)
    voicesOn: () => { let k = 0; for (const sp of all) if (sp.on) k++; return k; },
  };
  for (let i = 0; i < N_VEH; i++) G.veh.push(vehicle());
  for (let i = 0; i < N_SIREN; i++) G.siren.push(siren());
  for (let i = 0; i < N_BELL; i++) G.bell.push(bell());
  return G;
}
