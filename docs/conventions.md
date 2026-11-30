# Conventions for anyone (or any agent) changing this repo

Read this before touching code. The plan and the research are in `docs/` (`research-report.md`, `research-report-2.md` when present); `README.md` has how to run and test.

## Ground rules

- **Original work only.** No real brands, logos, official crests, real people, or content from existing games. Assets must be CC0 or MIT (or CC-BY with the credit logged) and listed in `ASSETS.md`. No Mixamo files.
- **Tone.** No gore, no guns. Violence is fist fights and chases. Romance is PG-13 and fades to black.
- **No build step.** Plain ES modules, three.js r186 and Rapier 0.21 from `vendor/` through the import map in `index.html`.
- **Do not commit, push, or change git config.** Leave your work in the working tree; the coordinator reviews, commits and pushes.
- **Stay in your files.** Your brief lists the files you own. Do not edit others; if you need a change elsewhere, say so in your report with the exact change.
- **Do not run downloaded native executables.** Asset conversion runs in headless Edge (`tools/fbx2glb.py`).

## Every number has a source

- Simulation numbers live in the registry (`js/sim/params.js`): `register(sources, params)` next to the model that uses them, read with `pv('id')`.
  - `S(value, unit, sourceId, note)` sourced: taken or computed directly from the cited source.
  - `C(value, unit, sourceId, note, [lo, hi])` calibrated: ours, inside a stated range; start the note with `ESTIMATE:` when nothing measures it.
  - `K(...)` physical constant.
- Every source needs a URL. Every sourced or calibrated parameter must be listed in some test's `covers`. The tests `registry_sources`, `registry_calibrated_in_range` and `registry_coverage` enforce this.
- Use the research reports for numbers; cite the underlying source (not the report). If a number is missing, register it as a labelled estimate with a range; do not invent a citation.

## Code layout

- `js/sim/` is pure (no DOM, no three.js, no Rapier imports): it must run under Node. Randomness comes from `makeRng(seed)` in `js/sim/rng.js`; simulations are deterministic for a seed.
- `js/phys/` adapts Rapier; `js/render/` draws; `js/game/` is the loop, input and systems; `js/ui/` is DOM panels; `data/` is authored or baked data; `tools/` are scripts.
- Game systems live in `js/game/systems/<name>.js` and export `create(ctx)` (see `js/game/systems/README.md` once the shell exists). A system adds itself with one line in the systems list.
- World frame: metres, +x east, -z north, y up, sea level y = 0. Cars: +x forward, +z right. Characters face +z; yaw turns about y.
- Style: match the files around you (compact, commented at the top of each module with what it does and its API). Comments say why, not what.

## Rendering rules that keep the frame rate

- Layers: 0 is reflected in the sea, 1 characters and plants, 2 details and ground surfaces. The main camera sees all three.
- Many things means one instanced or merged mesh, not many meshes. Budget for the whole game: under 300 draw calls, GPU and main thread each under 33 ms at the 95th percentile at 1080p with render scale 0.75, simulation under 6 ms.
- Materials used later than start-up need a stand-in mesh at start so `renderer.compileAsync` builds them (see `town.warmed()`), or the GPU stalls for a second or more mid-game.
- Do not add or remove lights at run time (it recompiles every material): create them at start with intensity 0.
- Heavy per-chunk work goes in a module worker (pattern: `js/render/town_worker.js`). No allocation in per-frame or per-wheel paths.
- Physics groups (`js/phys/buildings.js`, `js/game/foot.js`): buildings 0x0002, characters 0x0004; rays that look for the ground use `GROUND_ONLY`.

## Tests and checks

- `node js/test/node.mjs [regex]`: add tests for what you build in a `js/test/tests_<area>.js` file exporting an array, registered in `js/test/tests.js`. A test is `{ name, tag: 'S' | 'V' | 'F', covers: [...], run() }` returning `{ pass, info }`: S asserts a sourced real-world behaviour, V an analytic answer, F function or consistency.
- `python -I tools/serve.py 8951 .` serves the game; `python -I tools/pw.py "<query>" out.png 1600 900 120 --gpu --wait=12000` takes a screenshot on the real GPU (look at it); `python -I tools/play.py` is the scripted keyboard check; `python -I tools/soak.py "auto&debug&scale=0.75&cap=30" 120 1920 1080 --page=index.html` measures performance.
- Review images that go into the repo (`docs/check-screens/`, `docs/look/`) are WebP at quality about 82 (a 1600 x 900 PNG is about 1.2 MB, the WebP about 0.1 MB); throwaway images stay in `.dev/`.
- Baked data (`data/town.js` and later bakes) must be re-baked when their inputs change; a stale bake fails a test.
- Finish with all tests passing and report honestly: what you built, what you verified and how, what is not done, and any numbers you had to estimate.
