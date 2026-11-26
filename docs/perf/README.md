# Performance measurements

Laptop: Intel Iris Xe (i5-1135G7, 4 cores, 16 GB shared memory), Windows 11, headless Edge on the real GPU (ANGLE Direct3D 11) with the frame-rate cap and vsync off (`tools/soak.py`). Frame time is the interval between animation frames; GPU time comes from `EXT_disjoint_timer_query_webgl2`; CPU time is the JavaScript frame cost (it includes time spent waiting on the graphics driver). Draw calls count every pass: shadow map, depth pre-pass, water reflection and main.

## P1 stress test, 2026-11-26

`check.html?view=stress&scale=0.75` at 1920x1080 (1428x735 drawing buffer): 25 moving cars, 40 walking Rocketbox characters, real CC0 materials, shadows, water reflection. Five-minute soak, percentiles over the last 900 frames at each minute (`stress-1080p-s075.json`).

| Minute | Frame p50 | Frame p95 | Frame p99 | GPU p50 | CPU p50 | Sim p50 / p95 | Draw calls |
|---|---|---|---|---|---|---|---|
| 1 | 25.9 ms | 40.6 ms | 55.3 ms | 21.6 ms | 24.3 ms | 2.5 / 5.2 ms | 147 |
| 2 | 25.5 | 36.5 | 44.3 | 21.0 | 24.0 | 2.0 / 3.8 | 140 |
| 3 | 25.5 | 38.4 | 50.1 | 21.3 | 24.0 | 2.4 / 4.8 | 144 |
| 4 | 23.7 | 36.6 | 47.3 | 18.8 | 22.3 | 2.4 / 4.1 | 151 |
| 5 | 24.2 | 37.4 | 54.5 | 20.3 | 22.1 | 1.7 / 3.4 | 145 |

Gates from the plan:

| Gate | Result |
|---|---|
| 95 % of frames within 33 ms at 1080p, render scale 0.75 or higher | **Missed**: 36.5 to 40.6 ms. Median about 24 ms (41 fps). |
| 300 draw calls or fewer | Met: about 145 |
| Simulation within 6 ms | Met: median about 2 ms, 95th percentile 3.4 to 5.2 ms |

No slowdown over the five minutes (no thermal collapse).

Part of the 95th-percentile tail is scheduling jitter in headless Edge with the frame cap off: long frames often arrive paired with a 4 ms frame. A headed run on the desktop will show how much is real. The rest is CPU-bound draw submission (about 12 ms of the main pass) and the water reflection pass.

## What changed the numbers most

| Change | Effect |
|---|---|
| Car fleet as instanced meshes (body, wheels, details, lights) | Harbour draw calls 350 to under 250 |
| Sky and sea drawn after other opaque objects; depth pre-pass for the merged town meshes | Old-town lane GPU 33 ms to 19 ms |
| World matrices updated once per frame, not once per render call | Stress frame p50 41 ms to 28 ms |
| Off-view characters removed from the scene; their skeleton not walked by the renderer | Scene traversal cost about a third |
| Separate materials for instanced meshes; lights on the pre-pass layer; reflection target rendered like the screen | Shader re-selection 15 % of CPU to about 1 % |

## P2a driving core, 2026-11-26

`index.html?auto&scale=0.75` at 1920x1080 (1440x810 buffer): grey-box island (terrain in three levels of detail, roads, sea), one car with the full handling model driven by the scripted driver round the 3.4 km test loop, physics ground streamed around the car. Two-minute soak (`drive-1080p-s075.json`):

| Minute | Frame p50 | Frame p95 | Frame p99 | GPU p50 | Sim p50 / p95 | Draw calls |
|---|---|---|---|---|---|---|
| 1 | 7.9 ms | 15.5 ms | 19.7 ms | 5.2 ms | 0.3 / 2.2 ms | 118 |
| 2 | 7.2 | 15.9 | 24.9 | 5.6 | 0.0 / 2.5 | 90 |

Moving terrain-chunk building into a worker (`js/render/chunk_worker.js`) took the 99th percentile from 30 to 130 ms down to 20 to 25 ms; the physics reuses the worker's height grids. This is the cheap grey-box world, so these numbers are a floor: buildings, vegetation and water arrive in P2b.

## Next levers (for P2)

- Dynamic resolution driven by the GPU timer.
- Water reflection at quarter resolution, or only when the sea fills enough of the view.
- Distant characters as cheaper impostors, so only nearby ones are fully animated.
- Fewer, larger merged chunks once the town comes from the generator.
