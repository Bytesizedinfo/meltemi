# Meltemi (working title)

An original open-world crime game set on a small fictional Mediterranean island, running in the browser with three.js. Two playable leads, driving, a living town, police, a story with a romance. Behaviour is grounded in cited real-world data: every number lives in `js/sim/params.js` with its source, and `SOURCES.md` is generated from it.

Status: phase P2b, the first playable island. `index.html` is the game: Isola di Vessara, a 4.5 km² island fitted to Procida's terrain statistics, with 108 streets (main roads routed so no climb needs a deep cutting, lanes grown through the settlements), 2,966 buildings laid out to Procida's measured footprints and density, detailed facades near the camera, vegetation planted by land use, street lamps to the European lighting classes, sky, sun and sea by the clock, and two leads who walk, drive and swap. `mockup/index.html` is the approved look target and `check.html` the P1 character and materials check.

## Play

- **W A S D** or arrows: drive or walk (relative to the camera on foot); **Shift**: run; **Space**: handbrake
- **E**: get in or out of a car (Lena's supermini or Nico's 4x4); **Tab**: switch between Lena and Nico
- **R**: put the car back on the road; **M**: sound on or off (the sound starts on the first key press or click); **click**: look around with the mouse
- **Esc**: pause and settings (with the mouse captured, Esc frees it and pauses; a click back into the game resumes). **Graphics**: the presets Performance, Balanced and Quality and the switches behind them (sun shadows, the sea's reflection, the radius of detailed facades, plants, the render scale's bounds), with the frame time shown live. **Sound**: volume, mute, and Normal or Reduced difference between quiet and loud. **Controls**: every key. **Game**: a new game. Settings are kept between visits, apart from the saved game
- **P** (on foot): the phone. **A D** change tabs; **Jobs** starts or ends a taxi shift (in your own car, paid on the island's taxi tariff) or deliveries (on foot or by scooter); **Wallet** shows your money, what you owe in fines and the last payments
- **C** (on foot): put on or take off the hat and sunglasses you own. Hairdressers dye hair; opticians sell sunglasses; clothes shops and haberdashers sell caps, sun hats and bandanas. Sunglasses and hats make a witness's description of your face weaker
- **E** (on foot at a shopfront): the counter, when the shop is open. **W S** choose, **E** buy, **A** leave. Bars, restaurants, bakeries and food shops sell; clothes shops sell outfits, which you then own and can change into at any clothes shop that stocks them (what you wear is what witnesses describe to the police); shops keep their hours (lunch closure, Sundays, longer summer evenings)
- **E** (on foot at your home's door, or at a flat you rent or own): sleep until morning, rest until evening, or change into an outfit you own. The estate agent on Via Marina lets four flats by the week and sells them, and one small bar, at the island's real prices; a rented flat is a home while its week is paid.
- The game saves itself every 20 s and when the page is hidden; `?fresh` starts a new game.

Switches for testing and screenshots: `?debug` (status panel), `?time=21:30` and `?timescale=30` (clock), `?date=2026-04-03` (calendar date), `?weather=clear|cloudy|rain|storm` (forces the weather; `?norain` leaves the rain streaks out), `?at=x,z,heading` (start point), `?foot`, `?auto` (scripted driver laps the test loop), `?scale=0.75` (fixed render scale), `?preset=performance|balanced|quality` and `?set=facade:80,floor:0.75` (a graphics preset and single switches for a measurement, not stored; `?nosettings` leaves pause and settings out), `?cap=30` (frame cap for the soak), `?notown`, `?noflora`, `?norefl`, `?noaa`, `?notraffic` (no traffic; `?fleetshow` parks one of each vehicle kind in the nearest lane), `?nocrowd` (no islanders; `?crowdcap=64` people at most, `?crowdnear=10` and `?crowdnearr=17` skinned characters at most and the distance at which they take over, `?crowdlod=20` distance beyond which the batched crowd draws reduced meshes), `?nodress` (no harbour and lane dressing; `?dressoff=quay,pave,conc,props,boats,leaves,shadows` hides parts), `?view=harbour|coast|lane|night` (frames the game like the look mockup's four views at their hours, clock stopped, for `tools/look.py`), `?cam=x,y,z,tx,ty,tz` (camera fixed at a point), `?nolampmap` (street lamps as the three nearest real lights instead of the lamp map that lights walls, people and vehicles), `?nostory` (no story, cast, dialogue or phone; `?mission=m05` starts at a mission with the earlier ones played by a bot, `?storybot=warm|others|cold|cross|slow` picks its choices, `?scene=<id>` plays one dialogue scene, `?castdemo` stands four cast members in view, `?piecedemo=archive_unseen|lunch_break|carry|lane_chase|tail_ciro|cold_store|escape|tail_tonino|record|statue|lane_fight|search|delivery_drive|grove|to_cave|boat_chase|ferry_race|port_check|breakwater_fight|storm_roads|fire|gale|procession` starts one set piece at its checkpoint, `&plan=boat|scooter` picks the escape and `&plan=auto` lets a pilot steer the boat chase, `&noferry` leaves the car ferry out on mission 8's day), `?nointeriors` (story places' doors do not open into rooms), `?norides` (no rideable scooters or boats; `?ridegrip=0.5` scales the scooter's grip, a stand-in for wet roads), `?nopolice` (no police; `?policedemo=night|show|port|arrest|search|chase` sets up a review scene, `?policelight=0` drops the blue light), `?nofight` (no fist fights; `?fight` puts an islander squaring up in front of the player, `?fightdemo` loops fights, falls and grapples, `?blackprobe` counts frames that render nearly black), `?noeconomy` (no wallet, fines or jobs: the story keeps its own purse; `?econdemo=wait|ride|paid|jobs|wallet|deliver` sets up a review scene, `?fare` brings a taxi shift's first fare at once with a short ride), `?noshops` (shopfronts are not shops; `?shopdemo=bar|closed|panel|short|street` with `&foot` sets up a review scene), `?noshopfronts` (no name boards, goods in the windows or roller shutters on the shop arches near the camera: the facade's plain arch everywhere), `?noclothes` (no outfits to buy or wear; `?wear=lena:f02,nico:m03` dresses the leads at the start, `?clothesdemo=walk` walks them for review), `?nolooks` (no hair dye or accessories; `?look=lena:blonde+cap+shades,nico:grey+hat` sets them up at the start), `?noproperty` (no homes, lets or property; `?propdemo=home|let|agency|sleep` with `&foot` sets up a review scene), `?nosound` (no sound; `?sounddemo=siren|bell|cicadas|storm|harbour` sets a scene up to listen to; `?soundhold`, `?soundrate=48000` and `?soundlat=playback` are for measuring the audio thread), `?nofade` (far buildings swap to detailed facades at once, without the half-second cross-fade), `?uidemo[=harbour|coast|lane|night]` (fills the HUD panels with the mockup's sample content).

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
python -I tools/play.py                                 # scripted play check with real keyboard input
python -I tools/look.py                                 # look parity: mockup and game side by side, docs/look/<view>-p3.webp
python -I tools/soak.py "auto&debug&scale=0.75&cap=30" 120 1920 1080 --page=index.html --out=docs/perf/x.json   # frame-time soak (docs/perf)
python -I tools/rotate.py 4 30 "on=8951:view=harbour&debug&scale=0.75&cap=30" "off=8951:view=harbour&debug&scale=0.75&cap=30&nopolice"   # A/B by rotating runs and comparing medians (a busy laptop)
python -I tools/cpuprof.py 8951 "view=harbour&debug&scale=0.75&cap=30" 20 --incl="systems/"   # CPU profile per file and function, ms per frame
python -I tools/bootprof.py 8951 debug                  # the start-up: when each loading step began and where the main thread's time went (docs/perf)
python -I tools/audiocheck.py                           # the sound without ears: each voice rendered offline, its level, strongest frequencies and spectrogram
python -I tools/audioload.py idle static churn          # what the sound costs the browser's audio thread, as a share of one core (docs/perf)
node tools/bake_town.mjs                                # re-bake data/town.js after changing the island or the town rules
node tools/bake_dressing.mjs                            # re-bake data/dressing.js after changing the island, the town, the lamps or the dressing rules
node tools/route_road.mjs x0 z0 x1 z1                   # route a road at the 12 % grade limit (prints control points)
```

Asset tools: `tools/fbx2glb.py` (FBX characters and clips to GLB, in headless Edge), `tools/atlas.py` (one texture atlas per character), `tools/fetch_polyhaven.py` (CC0 materials to WebP), `tools/textures.py` (resize and convert textures).

## Layout

```
js/sim/     pure simulation (runs under Node): parameters, randomness, world, vehicles, traffic, people, police, social, economy, missions
js/phys/    Rapier adapter          js/render/  drawing          js/game/  shell (loop) and systems/, save, audio
js/ui/      HUD, minimap, dialogue  js/test/    tests            data/     island layout, vehicle specs, missions, dialogue
tools/      server, screenshots, generators                      vendor/   three.js r186, Rapier 0.21.0
mockup/     look mockup and screenshots                          docs/     research report, story bible
```

Third-party files and licences are listed in `ASSETS.md`.
