// Boot. URL hooks:
//   ?test=all|<regex>   run the simulation tests in the page (add &norender to skip 3D)
//   ?debug              keep the status panel visible
//   ?auto               the scripted driver laps the test loop
//   ?scale=0.75         fixed render scale
const q = new URLSearchParams(location.search);
const diag = document.getElementById('diag');
const say = (s, replaceLast = false) => { if (replaceLast) diag.textContent = diag.textContent.replace(/(^|\n)RENDER ok[^\n]*\n?$/, '$1') + s + '\n'; else diag.textContent += s + '\n'; };
if (q.has('test') || q.has('debug')) diag.hidden = false;

async function boot() {
  const RAPIER = (await import('rapier')).default;
  await RAPIER.init();

  if (q.has('test')) {
    const { runAll, useRapier } = await import('./test/tests.js');
    useRapier(RAPIER);
    const t = q.get('test');
    await runAll(say, t && t !== 'all' ? new RegExp(t) : null);
    if (q.has('norender')) return;
  }

  const { startGame } = await import('./game/shell.js');
  const $ = (id) => document.getElementById(id);
  document.getElementById('hud').hidden = false;
  // awaited so that a system module that fails to load, or a failure while setting up, shows as ERROR here
  await startGame({ RAPIER, canvas: $('gl'), say, q, hud: { speed: $('h-speed'), gear: $('h-gear'), rpm: $('h-rpm'), road: $('h-road'), lead: $('h-lead'), clock: $('h-clock'), prompt: $('h-prompt'), keys: $('h-keys'), speedBox: $('h-speedbox'), map: $('h-map') } });
}

boot().catch((e) => { diag.hidden = false; say('ERROR ' + ((e && e.stack) || e)); });
