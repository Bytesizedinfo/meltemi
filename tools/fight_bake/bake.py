"""Bake the fight clips (assets/characters/anim_f_fight.glb and anim_m_fight.glb) from Quaternius's Universal Animation
Library, CC0 (ASSETS.md, "Fight clips (P4)").

How to run it. Download the two Standard zips named in ASSETS.md,
  https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip   (v1)
  https://opengameart.org/sites/default/files/universal_animation_library_2standard.zip (v2)
into .dev/ual/ (gitignored; any folder under the repo root works, given with --src). With the repo served on 8951
(python -I tools/serve.py 8951 .), run from the repo root:
  python -I tools/fight_bake/bake.py
It takes the two GLBs out of the zips (v1 Godot/AnimationLibrary_Godot_Standard.glb, v2 Unreal-Godot/UAL2_Standard.glb)
into the same folder as ual1.glb and ual2.glb, opens tools/fight_bake/bake.html in headless Edge, which retargets the
clips onto Lena's and Nico's Biped (js/render/overlays.js, retargetKit) and clamps them to the joint limits, and writes
the two GLBs to assets/characters/ (or --out=<dir>). It prints, per clip, how many bones the clamp moved and the worst
excess before it. Nothing downloaded is executed: the zips are read with zipfile and the GLBs are parsed by three.js.
Options: --src=<folder> (default .dev/ual), --out=<dir> (default assets/characters), --base=<url> (default
http://127.0.0.1:8951), --noclamp (report the raw retarget only, write nothing)."""
import sys, os, json, base64, zipfile
from playwright.sync_api import sync_playwright

opt = dict((a[2:].split('=', 1) + [''])[:2] for a in sys.argv[1:] if a.startswith('--'))
src, out_dir = opt.get('src') or '.dev/ual', opt.get('out') or 'assets/characters'
base = opt.get('base') or 'http://127.0.0.1:8951'
ZIPS = [('universal_animation_librarystandard.zip', 'Godot/AnimationLibrary_Godot_Standard.glb', 'ual1.glb'),
        ('universal_animation_library_2standard.zip', 'Unreal-Godot/UAL2_Standard.glb', 'ual2.glb')]
for zname, member, glb in ZIPS:
    dst = os.path.join(src, glb)
    if os.path.exists(dst): continue
    zpath = os.path.join(src, zname)
    if not os.path.exists(zpath): sys.exit('missing %s (download it from the URL above into %s)' % (zpath, src))
    with zipfile.ZipFile(zpath) as z:
        name = next((n for n in z.namelist() if n.endswith(member)), None)
        if not name: sys.exit('%s has no %s' % (zpath, member))
        open(dst, 'wb').write(z.read(name))
    print('extracted', dst)

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"])
    pg = b.new_page(viewport={"width": 400, "height": 300})
    logs = []
    pg.on("console", lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on("pageerror", lambda e: logs.append('pageerror: ' + str(e)))
    q = '?ual=' + src.replace('\\', '/') + ('&noclamp' if 'noclamp' in opt else '')
    pg.goto(base + '/tools/fight_bake/bake.html' + q, wait_until='load')
    pg.wait_for_function("() => window.__report || /ERROR/.test(document.getElementById('diag').textContent)", timeout=600000)
    diag = pg.evaluate("() => document.getElementById('diag').textContent")
    res = pg.evaluate("() => window.__out")
    rep = pg.evaluate("() => window.__report")
    for l in logs[:20]: print(l[:300])
    if diag.startswith('ERROR'): sys.exit(diag[:2000])
    if res:
        os.makedirs(out_dir, exist_ok=True)
        for sex, b64 in res.items():
            data = base64.b64decode(b64)
            path = os.path.join(out_dir, 'anim_%s_fight.glb' % sex)
            open(path, 'wb').write(data)
            print('wrote', path, len(data))
    for sex in ('f', 'm'):
        for clip, r in (rep or {}).get(sex, {}).items():
            w = r['worst']
            print('%s %-12s frames %3d tracks %2d clamped %4d  worst %s %.1f deg over' % (sex, clip, r['frames'], r['tracks'], r['clamped'], w.get('bone') or '-', w.get('over', 0)))
    b.close()
