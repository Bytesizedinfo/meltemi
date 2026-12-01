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

### P3 additions (26 avatars, 2 extra clip sets)

Same source, licence and conversion as above (`python -I tools/fbx2glb.py avatar <fbx> assets/characters/<id>.glb --atlas`, then `python -I tools/atlas.py <texture dir> <tex prefix> assets/characters/tex`; JSON twins for hosts that do not serve `.glb` with `tools/glb2json.py`). FBX and `_color`/`_normal` TGAs come from `Assets/Avatars/<group>/<folder>/Export/` and `.../Textures/` in the Rocketbox repository (MIT) and were kept in `.dev/rb/` (gitignored). Police and security were converted with `--drop="pistol|machinegun|shotgun|helmet"` (no weapons in this game; the converter removes those materials and the vertices only they used), and the fourth atlas cell (1,1) now holds the equipment or hat texture. Each avatar ships its own `<prefix>_atlas.webp` and `<prefix>_atlas_nor.webp`.

| Path | Source folder | Group | Use (age band) |
|---|---|---|---|
| `f01.glb` + `tex/f001_atlas*` | `Adults/Female_Adult_01` | Adults | townsperson (young) |
| `f03.glb` + `tex/f003_atlas*` | `Adults/Female_Adult_03` | Adults | townsperson (young) |
| `f04.glb` + `tex/f004_atlas*` | `Adults/Female_Adult_04` | Adults | townsperson (adult) |
| `f05.glb` + `tex/f005_atlas*` | `Adults/Female_Adult_05` | Adults | townsperson (middle) |
| `f11.glb` + `tex/f011_atlas*` | `Adults/Female_Adult_11` | Adults | townsperson (adult) |
| `f13.glb` + `tex/f019_atlas*` | `Adults/Female_Adult_13` | Adults | townsperson (middle) |
| `f14.glb` + `tex/f017_atlas*` | `Adults/Female_Adult_14` | Adults | townsperson (older) |
| `m04.glb` + `tex/m006_atlas*` | `Adults/Male_Adult_04` | Adults | townsperson (young) |
| `m05.glb` + `tex/m009_atlas*` | `Adults/Male_Adult_05` | Adults | townsperson (older) |
| `m07.glb` + `tex/m013_atlas*` | `Adults/Male_Adult_07` | Adults | townsperson (adult) |
| `m09.glb` + `tex/m017_atlas*` | `Adults/Male_Adult_09` | Adults | townsperson (young) |
| `m11.glb` + `tex/m001_atlas*` | `Adults/Male_Adult_11` | Adults | townsperson (middle; no hair cards) |
| `m13.glb` + `tex/m010_atlas*` | `Adults/Male_Adult_13` | Adults | townsperson (older; no hair cards) |
| `m16.glb` + `tex/m019_atlas*` | `Adults/Male_Adult_16` | Adults | townsperson (young; no hair cards) |
| `fc01.glb` + `tex/cf001_atlas*` | `Children/Female_Child_01` | Children | child |
| `fc02.glb` + `tex/cf011_atlas*` | `Children/Female_Child_02` | Children | child (wears a headscarf) |
| `mc01.glb` + `tex/cm001_atlas*` | `Children/Male_Child_01` | Children | child |
| `mc02.glb` + `tex/cm012_atlas*` | `Children/Male_Child_02` | Children | child |
| `pm01.glb` + `tex/m220_atlas*` | `Professions/Police_Male_01` | Professions | police (cap, tunic) |
| `pm03.glb` + `tex/m172_atlas*` | `Professions/Police_Male_03` | Professions | police (cap, jacket) |
| `pm04.glb` + `tex/m173_atlas*` | `Professions/Police_Male_04` | Professions | police (beret, polo) |
| `pm05.glb` + `tex/m169_atlas*` | `Professions/Police_Male_05` | Professions | police (cap, short-sleeved shirt) |
| `sf01.glb` + `tex/f170_atlas*` | `Professions/Security_Female_01` | Professions | police (female; cap, jacket) |
| `sm01.glb` + `tex/m171_atlas*` | `Professions/Security_Male_01` | Professions | police (cap, tie) |
| `chf01.glb` + `tex/f110_atlas*` | `Professions/Chef_Female_01` | Professions | worker (chef); its head map is `f110_head_color_a.tga` |
| `bm06.glb` + `tex/m025_atlas*` | `Professions/Business_Male_06` | Professions | worker (waiter or shopkeeper) |

`Police_Female_01` (tactical gear; the helmet is baked into the body mesh, so dropping the helmet material left a visor) and `Police_Male_07` (plain-clothes vest) were converted and tried, then left out; `Police_Male_02` (tactical) and `Police_Male_06` (vest over jeans) were not converted. Rocketbox has only one other female uniformed avatar (`Security_Female_01`), so the table has one female officer, not three.

**Police recolour.** `python -I tools/recolor_police.py` reads the six police and security atlases above and writes `tex/<prefix>_atlas_it.webp` and `tex/<prefix>_atlas_nor_it.webp` (prefixes `m220 m172 m173 m169 f170 m171`; the `AVATARS` entries have `variant: 'it'`). It retones every non-skin pixel of the body, equipment and cap areas to dark navy, keeping the cloth folds, and fills the rectangles that held patches, flags, crests, badges, rank marks, name tags and lettering (POLICE, SECURITY) with the colour of the cloth around them, flattening the same rectangles in the normal map. The unmodified `<prefix>_atlas.webp` files stay as the source for the script and for the before screenshot (`docs/check-screens/police-orig-p3.png` against `police-after-p3.png`); they carry the original insignia, so delete them from a release build once the recolour is final.

**Extra clips.** `anim_f_extra.glb` and `anim_m_extra.glb` (about 1.8 and 1.9 MB), built with `python -I tools/fbx2glb.py anims <out.glb> name=<fbx> ... --keep=sit_down,stand_up --simplify=0.002` from `Assets/Animations/all_animations_max_motextr_<xy|xyz|static>/` (folder in the last column). `--simplify` drops keyframes that interpolation reproduces within 0.002 rad (about 0.1 degree; 9.7 MB down to 1.9 MB). `loadCharacter` loads them the first time one of these clips is requested.

| Clip | Female source (`f_`) | Male source (`m_`) | Folder | Root travel |
|---|---|---|---|---|
| `sit_down` | `sit_down_chair_01` | `sit_down_chair_01` | xyz | kept (about 0.55 m over the clip) |
| `sit_idle` | `sit_chair_idle_neutral_01` | `sit_chair_idle_neutral_01` | static | none |
| `stand_up` | `sit_stand_up_chair_01` | `sit_stand_up_chair_01` | xyz | kept |
| `phone` | `cell_phone_talk_01` (xyz) | `cell_phone_talk_01` (static) | xyz / static | none |
| `look_around`, `look_around_2` | `idle_look_around_01`, `_02` | same | static | none |
| `cheer` | `cheer_01` | `cheer_01` | static | none |
| `wave` | `wave_01` | `wave_01` | static | none |
| `take_picture` | `take_picture` | `take_picture` | static | none |
| `umbrella_idle` | `umbrella_idle_01` | `umbrella_idle_01` | static | none |
| `crouch` | `crouch_idle` | `crouch_idle` | static | none |
| `knock` | `knock_door` | `knock_door` | static | none |
| `drunk_walk` | `walk_drunk` (0.90 m/s) | `walk_drunk` (0.82 m/s) | xy | removed, speed recorded |
| `walk_slow` | `walk_slow_01` (0.89 m/s) | `walk_slow_01` (0.82 m/s) | xy | removed, speed recorded |

Not in Rocketbox: an umbrella walk (only `umbrella_idle_01/02`, `umbrella_listen_01`, `umbrella_talk_01` exist). Child avatars use the same Biped under the name `Bip02`; `loadCharacter` renames the tracks and scales the root translation by 0.77 (an estimate from the bounding boxes, 143 cm over 187 cm).

Walk and run speeds are measured from each clip's root travel; the clips play in place and the game moves the character at that speed.

**Fight clips (P4).** Rocketbox has no fight, fall, get-up, kneel or cuff clips, so these come from Quaternius's Universal Animation Library, Standard (free) tiers of v1 and v2, CC0 1.0 (licence text in each zip: "CC0 1.0 Universal (CC0 1.0) Public Domain Dedication", https://creativecommons.org/publicdomain/zero/1.0/), downloaded from OpenGameArt: https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip (v1, 14.5 MB, page https://opengameart.org/content/universal-animation-library) and https://opengameart.org/sites/default/files/universal_animation_library_2standard.zip (v2, 10.3 MB, page https://opengameart.org/content/universal-animation-library-2); author Quaternius (https://quaternius.com/packs/universalanimationlibrary.html). Only the clips below were used, from the Godot/Unreal GLBs in the zips (not in the repository). They were retargeted onto the Biped skeleton of Lena (`f07`, women) and Nico (`m08`, men) in headless Edge with `tools/fight_bake/` (`python -I tools/fight_bake/bake.py` after putting the two zips in `.dev/ual/`; its header says how; the retargeting is `retargetKit` in `js/render/overlays.js`), knees and elbows turned into their hinge plane, every bone clamped to the joint limits registered there, and saved as bones plus clips; per-clip meta (duration, contact time and reach of the punches, hip positions at start and end) is in the root node's extras. Re-running the bake reproduces the committed files byte for byte. `.gltf.json` twins of both files (`tools/glb2json.py`) serve hosts that load characters with `charFormat: 'json'`. No Mixamo or commercial clips.

| File | Clips (source clip) | Size |
|---|---|---|
| `assets/characters/anim_f_fight.glb`, `assets/characters/anim_m_fight.glb` (and their `.gltf.json` twins) | `f_guard_in` (v1 Punch_Enter), `f_jab` (v1 Punch_Jab), `f_cross` (v1 Punch_Cross), `f_hook` (v2 Melee_Hook + Melee_Hook_Rec), `f_hit_head` (v1 Hit_Head), `f_hit_chest` (v1 Hit_Chest), `f_stagger` (v2 Idle_Shield_Break), `f_knockdown` (v2 Hit_Knockback), `f_getup` (v2 LayToIdle), `f_push` (v1 Push_Loop, first 1.6 s), `f_tackle` (v2 Shield_Dash_RM), `f_kneel` (v1 Fixing_Kneeling) | about 0.55 MB each |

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

## Fonts (HUD)

Barlow and Barlow Condensed by Jeremy Tribby, SIL Open Font License 1.1 (https://openfontlicense.org/). Fetched as woff2 from Google Fonts' static host; used as data only.

| Path | What | Licence | Fetched from |
|---|---|---|---|
| `assets/fonts/Barlow-400.woff2` | Barlow 400, latin subset | OFL-1.1 | https://fonts.gstatic.com/s/barlow/v13/7cHpv4kjgoGqM7E_DMs5.woff2 |
| `assets/fonts/Barlow-500.woff2` | Barlow 500, latin subset | OFL-1.1 | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3_-gs51os.woff2 |
| `assets/fonts/Barlow-600.woff2` | Barlow 600, latin subset | OFL-1.1 | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E30-8s51os.woff2 |
| `assets/fonts/BarlowCondensed-500.woff2` | Barlow Condensed 500, latin subset | OFL-1.1 | https://fonts.gstatic.com/s/barlowcondensed/v13/HTxwL3I-JCGChYJ8VI-L6OO_au7B4-Lwz3bWuQ.woff2 |
| `assets/fonts/BarlowCondensed-600.woff2` | Barlow Condensed 600, latin subset | OFL-1.1 | https://fonts.gstatic.com/s/barlowcondensed/v13/HTxwL3I-JCGChYJ8VI-L6OO_au7B4873z3bWuQ.woff2 |
| `assets/fonts/BarlowCondensed-700.woff2` | Barlow Condensed 700, latin subset | OFL-1.1 | https://fonts.gstatic.com/s/barlowcondensed/v13/HTxwL3I-JCGChYJ8VI-L6OO_au7B46r2z3bWuQ.woff2 |
