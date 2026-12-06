// The live sound: one AudioContext and the island's sound graph (js/game/sound/graph.js), made on the first key press
// or click (browsers start sound only after a gesture) or at once with start() (?sounddemo; a browser may then hold it
// suspended until the first gesture, which resumes it). The voices are driven by js/game/systems/audio.js.
//   const audio = createAudio(); audio.start(); audio.G (the graph or null), audio.t (seconds on the audio clock),
//   audio.running (playing; until then the system drives the graph dry), audio.state, audio.toggleMute() -> muted
import { buildGraph } from './sound/graph.js';

export function createAudio() {
  let ac = null, G = null, muted = false, running = false;   // running: kept by statechange (the getter is a binding call)
  const start = () => {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    ac = new AC(); G = buildGraph(ac); if (muted) G.setMute(0, true);
    running = ac.state === 'running'; ac.onstatechange = () => { running = ac.state === 'running'; };
  };
  addEventListener('keydown', start); addEventListener('pointerdown', start);
  return {
    start,
    get G() { return G; },
    get t() { return ac ? ac.currentTime : 0; },
    get running() { return running; },
    get state() { return ac ? ac.state : 'none'; },
    toggleMute() { muted = !muted; if (G) G.setMute(ac.currentTime, muted); return muted; },
  };
}
