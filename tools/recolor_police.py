"""Recolour the Rocketbox police and security atlases to a plain dark-navy uniform and paint out every badge, patch,
crest and lettering, so the characters read as a generic Italian force (no real insignia, nothing American).
Usage: python -I tools/recolor_police.py [prefix ...]      (default: all prefixes below)
Reads  assets/characters/tex/<prefix>_atlas.webp and <prefix>_atlas_nor.webp  (tools/atlas.py output, never modified)
Writes assets/characters/tex/<prefix>_atlas_it.webp and <prefix>_atlas_nor_it.webp (the AVATARS entries use variant 'it').
Atlas cells (view coordinates here are the 2048 px atlas halved, so a cell is 512 wide): body (0,0), head (512,0),
hair (0,512), equipment or hat (512,512). Per atlas:
  - body and equipment cells: every non-skin pixel is retoned to navy, keeping the cloth folds (luminance);
  - head cell: only the listed cap rectangles are retoned (face and hair stay), pixels with a warm skin tint are skipped
    unless the rectangle is in 'force' (a red beret);
  - 'paint' rectangles are filled with the median colour of a ring around them and their normal-map relief is flattened."""
import sys, os, math
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'characters', 'tex')
NAVY = (0.75, 1.0, 1.8)   # tint of the luminance ramp: about (37, 49, 88) for mid-dark cloth, (19, 25, 45) for black

# rectangles are (x0, y0, x1, y1) in view coordinates (atlas / 2)
CFG = {
    'm220': dict(  # light-blue tunic with a national flag and crest on the sleeves, blue cap
        cap=[(570, 285, 1024, 512)], force=[],
        paint=[(52, 252, 98, 286), (398, 246, 448, 292), (195, 182, 226, 204), (283, 182, 316, 204)]),
    'm172': dict(  # black uniform with POLICE on the vest plate, pocket and cap band
        cap=[(570, 285, 1024, 512)], force=[],
        paint=[(220, 98, 290, 124), (292, 280, 328, 298), (148, 248, 172, 272), (350, 248, 374, 272), (780, 460, 960, 496)]),
    'm173': dict(  # black polo with SECURITY patches, rank chevrons and a red beret
        cap=[(570, 285, 1024, 512)], force=[(795, 322, 1024, 505)],
        paint=[(55, 228, 95, 250), (420, 228, 462, 250), (192, 255, 238, 278), (286, 286, 320, 316), (150, 266, 190, 296), (314, 266, 354, 296),
               (870, 862, 1024, 1008)]),
    'm169': dict(  # white shirt with gold epaulettes, cap with an anchor crest and gold braid
        cap=[(565, 285, 1024, 512)], force=[],
        paint=[(156, 240, 188, 294), (331, 240, 363, 294), (566, 296, 648, 404), (698, 335, 842, 398), (696, 405, 918, 472)]),
    'f170': dict(  # black security jacket with SECURITY on the back, breast tag and cap
        cap=[], force=[],
        paint=[(216, 110, 294, 140), (188, 238, 228, 256), (778, 898, 862, 938)]),
    'm171': dict(  # grey shirt with sleeve badges, breast tag, silver belt badge and a dark cap
        cap=[(680, 288, 1024, 512)], force=[],
        paint=[(58, 248, 102, 292), (422, 248, 464, 292), (272, 226, 304, 244), (752, 698, 798, 768), (538, 574, 586, 612)]),
}

def navy(r, g, b):
    L = 0.2126 * r + 0.7152 * g + 0.0722 * b
    out = 10 + 40 * (1 - math.exp(-L / 55.0))
    return tuple(min(255, int(out * k)) for k in NAVY)

def skin(r, g, b):
    return r - b >= 28 and r >= g - 4

def region(img, rect, fn, force=False):
    x0, y0, x1, y1 = [v * 2 for v in rect]
    px = img.load()
    for y in range(y0, y1):
        for x in range(x0, x1):
            p = px[x, y]
            if p[3] == 0 or (not force and skin(*p[:3])): continue
            px[x, y] = navy(*p[:3]) + (p[3],)

def median_ring(img, rect, w=6):
    x0, y0, x1, y1 = [v * 2 for v in rect]
    px, vals = img.load(), []
    for y in range(y0 - w, y1 + w):
        for x in range(x0 - w, x1 + w):
            if x0 <= x < x1 and y0 <= y < y1: continue
            if 0 <= x < img.width and 0 <= y < img.height and not skin(*px[x, y][:3]): vals.append(px[x, y][:3])
    vals.sort(key=lambda v: sum(v))
    return vals[len(vals) // 2] if vals else (30, 40, 70)

def fill(img, rect, rgb):
    x0, y0, x1, y1 = [v * 2 for v in rect]
    px = img.load()
    for y in range(y0, y1):
        for x in range(x0, x1):
            a = px[x, y][3]
            px[x, y] = tuple(rgb) + (a,)

def run(prefix):
    c = CFG[prefix]
    img = Image.open(os.path.join(DIR, prefix + '_atlas.webp')).convert('RGBA')
    nor = Image.open(os.path.join(DIR, prefix + '_atlas_nor.webp')).convert('RGB')
    region(img, (0, 0, 512, 512), None)                 # body cell
    region(img, (512, 512, 1024, 1024), None)           # equipment or hat cell
    for r in c['cap']: region(img, r, None)
    for r in c['force']: region(img, r, None, force=True)
    for r in c['paint']:
        fill(img, r, median_ring(img, r))
        x0, y0, x1, y1 = [v * 2 for v in r]
        nor.paste((128, 128, 255), (x0, y0, x1, y1))
    img.save(os.path.join(DIR, prefix + '_atlas_it.webp'), 'WEBP', quality=86, method=6)
    nor.save(os.path.join(DIR, prefix + '_atlas_nor_it.webp'), 'WEBP', quality=90, method=6)
    print(prefix, 'ok')

for p in (sys.argv[1:] or CFG): run(p)
