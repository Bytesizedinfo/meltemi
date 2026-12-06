"""What the island's sound costs the browser's audio thread, in real time. The offline check (tools/audiocheck.py)
cannot see this: an OfflineAudioContext renders about twice as cheaply as the live one, and a profile of the game's
own thread does not show the audio thread at all, although its load slows the game on a laptop.
An empty page (tools/audiocheck.html?only=none) builds the game's graph (js/game/sound/graph.js) on a live
AudioContext, sets a scene, and the processor time of the browser's renderer process is read before and after
20 seconds. Printed: the share of one core.
Scenes: none (no context), idle (the graph, nothing sounding), static (a usual harbour moment: sea, wind, the crowd's
murmur, four vehicles), churn (the same with every parameter moved 30 times a second, as the game does), and one
voice alone: sea, wind, murmur, veh4, rain, cicadas, siren2, bells.
A scene may carry @<sample rate> (static@48000), @playback (the latency hint) or @nolim (no limiter).
Serve the repo first (python -I tools/serve.py 8951 .). Windows only (reads process times through PowerShell).
Usage: python -I tools/audioload.py [scene ...]        default: idle static churn"""
import sys, time, subprocess, collections
from playwright.sync_api import sync_playwright

PS = r"""Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -match 'playwright' } | ForEach-Object { $t = 'browser'; if ($_.CommandLine -match '--type=([a-z\-]+)') { $t = $Matches[1] }; if ($_.CommandLine -match 'utility-sub-type=([A-Za-z\._]+)') { $t = $Matches[1] }; '{0}|{1}|{2}' -f $_.ProcessId, $t, (($_.KernelModeTime + $_.UserModeTime) / 1e7) }"""

def snap():   # processor seconds used so far by each of the browser's processes: { pid: (kind, seconds) }
    out = subprocess.run(["powershell", "-NoProfile", "-Command", PS], capture_output=True, text=True).stdout
    d = {}
    for line in out.splitlines():
        p = line.strip().split('|')
        if len(p) == 3: d[p[0]] = (p[1], float(p[2]))
    return d

JS = """
async (arg) => {
  const [mode, opt] = arg.split('@'); if (mode === 'none') return 'no context';
  const { buildGraph, RATE } = await import('/js/game/sound/graph.js');
  const ac = new AudioContext(opt === 'playback' ? { sampleRate: RATE, latencyHint: 'playback' } : { sampleRate: +opt || RATE });
  const G = buildGraph(ac, opt === 'nolim' ? { limiter: false } : {}); window.__ac = ac; window.__G = G;
  await new Promise((r) => setTimeout(r, 500));
  const set = (k) => { const t = ac.currentTime, w = 1 + 0.2 * Math.sin(k / 7);
    G.sea.set(t, 0.15 * w, 6, 0.6); G.wind.set(t, 0.08 * w, 4, 6); G.murmur.set(t, 0.06 * w, 0.2 * Math.sin(k / 9), 20);
    for (let v = 0; v < 4; v++) G.veh[v].set(t, v % 2 ? 'scooter' : 'car', 0.2 * w, Math.sin(k / 11 + v), 60 + v * 10 + 5 * Math.sin(k / 5), 10 + Math.sin(k / 13), 20 * Math.sin(k / 6)); };
  if (mode === 'static' || mode === 'churn') set(0);
  const t = ac.currentTime;
  if (mode === 'sea') G.sea.set(t, 0.15, 6, 0.6);
  if (mode === 'wind') G.wind.set(t, 0.08, 4, 6);
  if (mode === 'murmur') G.murmur.set(t, 0.06, 0.2, 20);
  if (mode === 'veh4') for (let v = 0; v < 4; v++) G.veh[v].set(t, v % 2 ? 'scooter' : 'car', 0.2, 0, 60 + v * 10, 10, 0);
  if (mode === 'rain') G.rain.set(t, 0.05);
  if (mode === 'cicadas') G.cicadas.set(t, 0.15, 0);
  if (mode === 'siren2') for (let v = 0; v < 2; v++) { G.siren[v].start(t); G.siren[v].feed(t); G.siren[v].sp.place(t, 0.5, 0); }
  if (mode === 'bells') { G.bell[0].strike(t + 0.1, 1); G.bell[1].strike(t + 0.1, 1); G.bell[0].sp.place(t, 0.3, 0); G.bell[1].sp.place(t, 0.3, 0); }
  if (mode === 'churn') { let k = 0; setInterval(() => { set(++k); if (k % 6 === 0) G.gate(ac.currentTime); }, 33); }
  return ac.state + ' at ' + ac.sampleRate + ' Hz, ' + G.voicesOn() + ' voices joined';
}
"""

flags = dict((a[2:].split('=', 1) + [''])[:2] for a in sys.argv[1:] if a.startswith('--'))
port = flags.get('port', '8951')
scenes = [a for a in sys.argv[1:] if not a.startswith('--')] or ['idle', 'static', 'churn']
with sync_playwright() as p:
    for scene in scenes:
        b = p.chromium.launch(channel="msedge", headless=True, args=["--mute-audio"])
        pg = b.new_page(); pg.goto("http://127.0.0.1:%s/tools/audiocheck.html?only=none" % port, wait_until="load")
        info = pg.evaluate(JS, scene); pg.wait_for_timeout(3000)
        a = snap(); t0 = time.time(); pg.wait_for_timeout(20000); z = snap(); wall = time.time() - t0
        by = collections.Counter()
        for pid, (kind, secs) in z.items():
            if pid in a: by[kind] += secs - a[pid][1]
        print("%-16s %-44s renderer %.2f s of %.0f s: %.1f %% of one core" % (scene, info, by.get('renderer', 0), wall, 100 * by.get('renderer', 0) / wall), flush=True)
        b.close()
