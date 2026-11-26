// Engine, tyre and wind sound for the car being driven, synthesised with WebAudio (no recordings: the research found
// CC0 engine recordings but none of these cars). The engine's fundamental is its firing frequency: a four-stroke
// four-cylinder fires twice per revolution, f = rpm / 60 x 2 (30 Hz at idle, 200 Hz at 6,000 rpm); the throttle opens
// the filter and raises the level. Tyres squeal with slip; wind and road noise grow with speed.
//   const audio = createAudio(); audio.update(car | null, dt)   (starts on the first key press or click)
export function createAudio() {
  let ctx = null, nodes = null, muted = false;
  const start = () => {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    const master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
    // a second of white noise, looped, feeds the hiss, squeal and wind
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s; };
    // engine: two detuned saws (fundamental and half), soft-clipped, low-passed by the throttle
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square';
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(2.2 * x); } shaper.curve = curve;
    const eng = ctx.createBiquadFilter(); eng.type = 'lowpass'; eng.Q.value = 2.5;
    const engGain = ctx.createGain(); engGain.gain.value = 0;
    const g1 = ctx.createGain(), g2 = ctx.createGain(); g1.gain.value = 0.6; g2.gain.value = 0.35;
    o1.connect(g1).connect(shaper); o2.connect(g2).connect(shaper); shaper.connect(eng).connect(engGain).connect(master); o1.start(); o2.start();
    // intake and exhaust hiss around the third harmonic
    const hiss = noise(), hissF = ctx.createBiquadFilter(); hissF.type = 'bandpass'; hissF.Q.value = 1.2; const hissG = ctx.createGain(); hissG.gain.value = 0; hiss.connect(hissF).connect(hissG).connect(master);
    // tyre squeal: narrow band near 1 kHz
    const sq = noise(), sqF = ctx.createBiquadFilter(); sqF.type = 'bandpass'; sqF.frequency.value = 1050; sqF.Q.value = 9; const sqG = ctx.createGain(); sqG.gain.value = 0; sq.connect(sqF).connect(sqG).connect(master);
    // wind and road roar: low-passed noise
    const wind = noise(), wF = ctx.createBiquadFilter(); wF.type = 'lowpass'; wF.frequency.value = 400; const wG = ctx.createGain(); wG.gain.value = 0; wind.connect(wF).connect(wG).connect(master);
    nodes = { master, o1, o2, eng, engGain, hissF, hissG, sqG, sqF, wF, wG };
  };
  addEventListener('keydown', start); addEventListener('pointerdown', start);
  const set = (param, v, tc = 0.05) => param.setTargetAtTime(v, ctx.currentTime, tc);
  return {
    toggleMute() { muted = !muted; if (nodes) set(nodes.master.gain, muted ? 0 : 0.6, 0.1); return muted; },
    // car: the Vehicle being driven, or null on foot
    update(car) {
      if (!nodes || !ctx || ctx.state !== 'running') return;
      if (!car) { set(nodes.engGain.gain, 0, 0.2); set(nodes.hissG.gain, 0, 0.2); set(nodes.sqG.gain, 0, 0.1); set(nodes.wG.gain, 0, 0.3); return; }
      const rpm = Math.max(car.spec.engine.idle * 0.9, car.rpm), f = (rpm / 60) * 2, thr = car.input.throttle || 0, v = Math.abs(car.vf);
      set(nodes.o1.frequency, f); set(nodes.o2.frequency, f / 2);
      set(nodes.eng.frequency, 260 + thr * 2200 + rpm * 0.25);
      set(nodes.engGain.gain, 0.10 + thr * 0.16 + (rpm / car.spec.engine.redline) * 0.06);
      set(nodes.hissF.frequency, f * 3); set(nodes.hissG.gain, 0.015 + thr * 0.05);
      // squeal from the largest slip among the wheels on the ground (slip angle in rad, longitudinal slip ratio)
      let slip = 0; for (const w of car.wheels) if (w.contact) slip = Math.max(slip, Math.abs(Math.atan(w.slip.tanAlpha)) / 0.1, Math.abs(w.slip.kappa) / 0.15);
      const sq = v > 2 ? Math.min(1, Math.max(0, slip - 0.85) * 1.6) : 0;
      set(nodes.sqG.gain, sq * 0.22, 0.04); set(nodes.sqF.frequency, 950 + 250 * sq);
      set(nodes.wF.frequency, 200 + v * 25); set(nodes.wG.gain, Math.min(0.35, (v / 30) ** 2 * 0.3), 0.2);
    },
  };
}
