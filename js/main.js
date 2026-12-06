// Boot. URL hooks:
//   ?test=all|<regex>   run the simulation tests in the page (add &norender to skip 3D)
//   ?debug              keep the status panel visible
//   ?auto               the scripted driver laps the test loop
//   ?scale=0.75         fixed render scale
const q = new URLSearchParams(location.search);
const diag = document.getElementById('diag');
const say = (s, replaceLast = false) => { progress(s); if (replaceLast) diag.textContent = diag.textContent.replace(/(^|\n)RENDER ok[^\n]*\n?$/, '$1') + s + '\n'; else diag.textContent += s + '\n'; };
if (q.has('test') || q.has('debug')) diag.hidden = false;

// The loading screen: the title, the step in hand and a bar. Each row is a status line of the start-up, where the bar
// stands when that step ends and how many seconds the step took on the reference laptop (measured 2026-12-06: about
// 34 s in all, the islanders 8 s and the shaders 15 s). The bar moves by a transform, so it keeps moving while the
// page is busy. Not shown to the tools (?debug, ?test, ?view), whose screenshots must not catch it fading.
const load = document.getElementById('load');
const LOAD = [['', 0.09, 3], ['Building the traffic', 0.19, 3.3], ['Calling the police', 0.2, 0.5], ['Loading Lena and Nico', 0.26, 2], ['Loading the islanders', 0.5, 7.8], ['Placing the cast', 0.55, 1.9], ['Preparing shaders', 0.98, 15]];
function progress(s) {
  if (!load || !load.isConnected) return;
  const fill = document.getElementById('ld-fill');
  if (s.startsWith('ERROR')) { load.remove(); return; }
  if (s.startsWith('RENDER ok')) { fill.style.transition = 'transform .3s linear'; fill.style.transform = 'scaleX(1)'; load.classList.add('done'); setTimeout(() => load.remove(), 900); return; }
  const st = LOAD.find((r) => (r[0] ? s.startsWith(r[0]) : !s)); if (!st) return;
  if (s) document.getElementById('ld-step').textContent = s;
  fill.style.transition = `transform ${st[2]}s linear`; fill.style.transform = `scaleX(${st[1]})`;
}
if (q.has('test') || q.has('debug') || q.has('view')) load.remove(); else requestAnimationFrame(() => requestAnimationFrame(() => progress('')));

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
