// Boot. URL hooks:
//   ?test=all|<regex>   run the simulation tests in the page (add &norender to skip 3D)
//   ?debug              keep the diag panel visible
//   ?scene=<name>       stage a named scene (added per phase)
const q = new URLSearchParams(location.search);
const diag = document.getElementById('diag');
const say = (s) => { diag.textContent += s + '\n'; };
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

  const THREE = await import('three');
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.setClearColor(0x0b1216);
  renderer.render(new THREE.Scene(), new THREE.PerspectiveCamera());
  say(`RENDER ok | three r${THREE.REVISION} | rapier ${RAPIER.version()} | the game starts here in phase P2`);
}

boot().catch((e) => { diag.hidden = false; say('ERROR ' + ((e && e.stack) || e)); });
