// The live sound: one AudioContext and the island's sound graph (js/game/sound/graph.js), made on the first key press
// or click (browsers start sound only after a gesture) or at once with start() (?sounddemo; a browser may then hold it
// suspended until the first gesture, which resumes it). The voices are driven by js/game/systems/audio.js.
//   const audio = createAudio(); audio.start(); audio.G (the graph or null), audio.t (seconds on the audio clock),
//   audio.running (playing; until then the system drives the graph dry), audio.state, audio.toggleMute() -> muted,
//   audio.setMute(on), audio.muted, audio.setVolume(v 0..1), audio.volume, audio.pause(on) (the game paused)
// Muted, at volume 0, paused, or with the page hidden, the context is suspended: nothing is rendered and nothing is paid.
import { buildGraph, RATE } from './sound/graph.js';

const Q = new URLSearchParams(globalThis.location ? location.search : ''), HOLD = Q.has('soundhold');
// the context runs at RATE (graph.js); ?soundrate=48000 and ?soundlat=playback|interactive try another sample rate
// and a latency hint (measurements)
const OPTS = { sampleRate: Q.has('soundrate') ? +Q.get('soundrate') : RATE }; if (Q.has('soundlat')) OPTS.latencyHint = Q.get('soundlat');

export function createAudio() {
  let ac = null, G = null, muted = false, running = false, timer = 0, vol = 1, paused = false;   // running: kept by statechange (the getter is a binding call)
  // The audio thread stands still while nothing can be heard: muted (M), the page hidden, or ?soundhold (the graph is
  // built and the rules run: measurements). A running context renders every voice that sounds, and on a laptop that
  // load slows the game's own thread (docs/perf/README.md). The mute's fade (0.4 s) plays out first.
  const rest = () => HOLD || muted || vol <= 0 || paused || !!(globalThis.document && document.hidden);
  const settle = () => {
    if (!ac) return; clearTimeout(timer);
    if (!rest()) { if (ac.state === 'suspended') ac.resume(); }
    else if (ac.state === 'running') timer = setTimeout(() => { if (rest() && ac.state === 'running') ac.suspend(); }, (muted || vol <= 0) && !HOLD ? 400 : 0);
  };
  const start = () => {
    if (ac) { settle(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    try { ac = new AC(OPTS); } catch (e) { ac = new AC(); }   // a browser that refuses the rate plays at its own
    G = buildGraph(ac); if (muted) G.setMute(0, true); if (vol !== 1) G.setVolume(0, vol);
    running = ac.state === 'running'; ac.onstatechange = () => { running = ac.state === 'running'; };
    settle();
  };
  addEventListener('keydown', start); addEventListener('pointerdown', start);
  if (globalThis.document) document.addEventListener('visibilitychange', settle);
  return {
    start,
    get G() { return G; },
    get t() { return ac ? ac.currentTime : 0; },
    get running() { return running; },
    get state() { return ac ? ac.state : 'none'; },
    toggleMute() { muted = !muted; if (G) { G.setMute(ac.currentTime, muted); settle(); } return muted; },
    setMute(on) { if (!!on !== muted) this.toggleMute(); },
    get muted() { return muted; },
    setVolume(v) { vol = Math.max(0, Math.min(1, v)); if (G) { G.setVolume(ac.currentTime, vol); settle(); } },
    get volume() { return vol; },
    pause(on) { if (!!on === paused) return; paused = !!on; settle(); },
  };
}
