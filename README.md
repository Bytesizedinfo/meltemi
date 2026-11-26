# Meltemi (working title)

An original open-world crime game set on a small fictional Mediterranean island, running in the browser with three.js. Two playable leads, driving, a living town, police, a story with a romance. Behaviour is grounded in cited real-world data: every number lives in `js/sim/params.js` with its source, and `SOURCES.md` is generated from it.

Status: character and materials check (phase P1). `mockup/index.html` is the approved look target; `check.html` is the same harbour slice with real CC0 materials, the Rocketbox cast, leaf-card vegetation, an instanced car fleet, a close-up dialogue view and a stress test (25 cars, 40 people) with a live frame-time readout. Measurement switches: `?view=harbour|drive|lane|night|close|stress`, `&scale=0.75` (render scale), `&norefl`, `&noshadow`, `&noleaves`, `&noprepass`, `&nochars`.

## Run

No build step. Serve the folder and open it:

```
python -I tools/serve.py 8951 .
```

Then open http://127.0.0.1:8951/ (add `?debug` to see the status panel).

## Test

```
node js/test/node.mjs [regex]                          # simulation tests under Node
python -I tools/pw.py "test=all&norender" out.png      # the same tests in headless Edge
python -I tools/pw.py "debug" out.png 1920 1080 120 --gpu --wait=6000   # screenshot on the real GPU
node tools/sources.mjs > SOURCES.md                    # regenerate the sources table
python -I tools/soak.py "view=stress&scale=0.75" 300 1920 1080 --out=docs/perf/x.json   # 5-minute frame-time soak, frame cap off
```

Asset tools: `tools/fbx2glb.py` (FBX characters and clips to GLB, in headless Edge), `tools/atlas.py` (one texture atlas per character), `tools/fetch_polyhaven.py` (CC0 materials to WebP), `tools/textures.py` (resize and convert textures).

## Layout

```
js/sim/     pure simulation (runs under Node): parameters, randomness, world, vehicles, traffic, people, police, social, economy, missions
js/phys/    Rapier adapter          js/render/  drawing          js/game/  player, camera, input, save, audio
js/ui/      HUD, minimap, dialogue  js/test/    tests            data/     island layout, vehicle specs, missions, dialogue
tools/      server, screenshots, generators                      vendor/   three.js r186, Rapier 0.21.0
mockup/     look mockup and screenshots                          docs/     research report, story bible
```

Third-party files and licences are listed in `ASSETS.md`.
