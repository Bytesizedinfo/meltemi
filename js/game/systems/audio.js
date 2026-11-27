// Sound: the engine, tyres and wind of the car the played lead drives, silent on foot (js/game/audio.js: it starts on
// the first key press or click); M mutes.
// Reads: ctx.lead() (systems/leads.js).
import { createAudio } from '../audio.js';

export function create(ctx) {
  const audio = createAudio();
  ctx.onKey('KeyM', () => audio.toggleMute());
  return {
    frame() { const C = ctx.lead().car; audio.update(C ? C.sim : null); },
  };
}
