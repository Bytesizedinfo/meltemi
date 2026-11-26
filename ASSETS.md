# Assets

Every third-party file in this repository, with its licence and where it came from. Only CC0 or permissively licensed files that may be redistributed in a public repository are allowed. No real vehicle brands. No Mixamo files.

## Code libraries (vendored, unmodified)

| Path | What | Version | Licence | Source |
|---|---|---|---|---|
| `vendor/three/` | three.js core and a subset of its addons | r186 (0.186.0) | MIT | https://www.npmjs.com/package/three/v/0.186.0 |
| `vendor/rapier/rapier.mjs` | Rapier 3D physics, compat build (wasm inlined) | 0.21.0 | Apache-2.0 | https://www.npmjs.com/package/@dimforge/rapier3d-compat/v/0.21.0 |

## Characters and animation

Microsoft Rocketbox avatar library, MIT licence (copyright and licence text in `assets/characters/LICENSE-Rocketbox.txt`, which must ship with these files). Source: https://github.com/microsoft/Microsoft-Rocketbox (archived, last change 2022-10-02). Converted from FBX with `tools/fbx2glb.py` (three.js FBX reader in headless Edge): vertices welded, one draw group per material, vertex colours dropped, textures resized to 1024 px WebP with `tools/textures.py`.

| Path | Source file | Use |
|---|---|---|
| `assets/characters/f07.glb` + `tex/f007_*` | `Assets/Avatars/Adults/Female_Adult_07` | Lena (lead) |
| `assets/characters/m08.glb` + `tex/m014_*` | `Assets/Avatars/Adults/Male_Adult_08` | Nico (lead) |
| `assets/characters/anim_f.glb` | `Assets/Animations/.../f_idle_neutral_01`, `f_walk_neutral`, `f_run_neutral`, `f_gestic_talk_neutral_01` | female clips: idle, walk (1.29 m/s), run (3.16 m/s), talk |
| `assets/characters/anim_m.glb` | `Assets/Animations/.../m_idle_neutral_01`, `m_walk_neutral`, `m_run_neutral`, `m_gestic_listen_neutral_01` | male clips: idle, walk (1.40 m/s), run (3.07 m/s), listen |

Walk and run speeds are measured from each clip's root travel; the clips play in place and the game moves the character at that speed.

## Textures, models, audio

None yet. The look mockup in `mockup/` draws everything in code.
