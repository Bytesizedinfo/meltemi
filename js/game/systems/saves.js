// Saving the game: at start it loads the saved game into every system listed above this one (keep it last in
// index.js), then saves every 20 s and when the page is hidden. Scripted runs and chosen starts (?auto, ?at, ?foot,
// ?time) and ?fresh start a new game and never save.
// The save (js/game/save.js, version 1) is one object: the clock (kept here, since the shell owns it) and the keys each
// system's save() returns, merged in list order; every system's load(data) gets the whole object. See README.md.
// Publishes: ctx.saves { fresh() }: a new game (the save dropped, nothing written on the way out, the page again).
// Reads: ctx.player() and ctx.streamAt() to build the world around the restored player.
import { save as saveGame, load as loadGame, clearSave } from '../save.js';

export function create(ctx) {
  const { q } = ctx;
  const restorable = !ctx.auto && !q.get('at') && !q.has('foot') && !q.has('fresh') && !q.has('time') && !q.has('view');
  let warned = false, off = false;
  ctx.saves = { fresh() { off = true; clearSave(); location.reload(); } };
  const snapshot = () => {
    const state = { clock: ctx.clock };
    for (const s of ctx.systems) if (s.save) {
      const part = s.save();
      if (!warned) for (const k in part) if (k in state) { console.warn(`save: system ${s.name} writes "${k}", which is already taken`); warned = true; }
      Object.assign(state, part);
    }
    return state;
  };
  const saved = restorable ? loadGame() : null;
  if (saved) {
    ctx.clock = saved.clock;
    for (const s of ctx.systems) if (s.load) s.load(saved);
    const p = ctx.player(); ctx.streamAt(p.x, p.z);
  }
  const write = () => { if (!off) saveGame(snapshot()); };
  if (restorable) { setInterval(write, 20000); addEventListener('pagehide', write); document.addEventListener('visibilitychange', () => { if (document.hidden) write(); }); }
  return {};
}
