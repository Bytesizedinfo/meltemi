# Assets

Every third-party file in this repository, with its licence and where it came from. Only CC0 or permissively licensed files that may be redistributed in a public repository are allowed. No real vehicle brands. No Mixamo files.

## Code libraries (vendored, unmodified)

| Path | What | Version | Licence | Source |
|---|---|---|---|---|
| `vendor/three/` | three.js core and a subset of its addons | r186 (0.186.0) | MIT | https://www.npmjs.com/package/three/v/0.186.0 |
| `vendor/rapier/rapier.mjs` | Rapier 3D physics, compat build (wasm inlined) | 0.21.0 | Apache-2.0 | https://www.npmjs.com/package/@dimforge/rapier3d-compat/v/0.21.0 |

## Characters and animation

Microsoft Rocketbox avatar library, MIT licence (copyright and licence text in `assets/characters/LICENSE-Rocketbox.txt`, which must ship with these files). Source: https://github.com/microsoft/Microsoft-Rocketbox (archived, last change 2022-10-02). Converted from FBX with `tools/fbx2glb.py avatar --atlas` (three.js FBX reader in headless Edge): vertices welded, vertex colours dropped, body, head and hair textures packed into one 2x2 atlas per avatar (`tools/atlas.py`, 1024 px cells, WebP) so each character is one draw call.

| Path | Source folder (`Assets/Avatars/Adults/`) | Use |
|---|---|---|
| `f07.glb` + `tex/f007_atlas*` | `Female_Adult_07` | Lena (lead) |
| `m08.glb` + `tex/m014_atlas*` | `Male_Adult_08` | Nico (lead) |
| `f02.glb` + `tex/f002_atlas*` | `Female_Adult_02` | townsperson |
| `f09.glb` + `tex/f009_atlas*` | `Female_Adult_09` | townsperson |
| `f15.glb` + `tex/f018_atlas*` | `Female_Adult_15` | townsperson |
| `f17.glb` + `tex/f006_atlas*` | `Female_Adult_17` | townsperson |
| `m01.glb` + `tex/m002_atlas*` | `Male_Adult_01` | townsperson |
| `m03.glb` + `tex/m004_atlas*` | `Male_Adult_03` | townsperson (older) |
| `m14.glb` + `tex/m012_atlas*` | `Male_Adult_14` | townsperson (older; no hair cards) |
| `m20.glb` + `tex/m027_atlas*` | `Male_Adult_20` | townsperson (no hair cards) |
| `assets/characters/anim_f.glb` | `Assets/Animations/.../f_idle_neutral_01`, `f_walk_neutral`, `f_run_neutral`, `f_gestic_talk_neutral_01` | female clips: idle, walk (1.29 m/s), run (3.16 m/s), talk |
| `assets/characters/anim_m.glb` | `Assets/Animations/.../m_idle_neutral_01`, `m_walk_neutral`, `m_run_neutral`, `m_gestic_listen_neutral_01` | male clips: idle, walk (1.40 m/s), run (3.07 m/s), listen |

Walk and run speeds are measured from each clip's root travel; the clips play in place and the game moves the character at that speed.

## Materials

Poly Haven texture sets, CC0 (https://polyhaven.com/license), 1K, downloaded with `tools/fetch_polyhaven.py` and converted to WebP: `<id>_diff` (colour), `<id>_nor` (OpenGL normal), `<id>_arm` (ambient occlusion, roughness, metalness). The full list with names and links is in `assets/materials/SOURCES.txt`.

| Id | Use |
|---|---|
| `white_stucco` | building walls, tinted per building |
| `volcanic_rock_tiles` | harbour promenade paving (basalt) |
| `cobblestone_pavement` | old-town lanes and steps |
| `asphalt_02` | roads |
| `seaworn_sandstone_brick` | quay walls and breakwater |
| `sandstone_blocks_08` | kerbs, cornices, sills |
| `concrete_floor_worn_001` | jetty deck |
| `wood_shutter` | shutters and doors |
| `rocky_terrain_02`, `dry_ground_rocks`, `coast_sand_01` | hillside, scrub ground, beach |
| `pine_bark` | tree trunks |

## Models, audio

None yet. Vehicles are built in code (no CC0 realistic unbranded vehicle exists; see `docs/research-report.md`).
