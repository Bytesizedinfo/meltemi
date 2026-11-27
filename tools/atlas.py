"""Pack a Rocketbox avatar's textures into one 2x2 atlas (matches tools/fbx2glb.py avatar --atlas).
Usage: python -I tools/atlas.py <texture_dir> <prefix> <out_dir> [cell=1024]
The fourth cell (1,1) holds the equipment or hat texture when the avatar has one (belt, vest, cap).
Writes <out_dir>/<prefix>_atlas.webp (RGBA: colour, alpha only in the hair/lash cell)
and <out_dir>/<prefix>_atlas_nor.webp (tangent-space normals; the hair cell is flat)."""
import sys, os
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

src, prefix, dst = sys.argv[1], sys.argv[2], sys.argv[3]
cell = int(sys.argv[4]) if len(sys.argv) > 4 else 1024
os.makedirs(dst, exist_ok=True)

def find(kind, required=True):
    for ext in ('.tga', '.png', '.webp', '.jpg'):
        p = os.path.join(src, '%s_%s%s' % (prefix, kind, ext))
        if os.path.exists(p) and os.path.getsize(p) > 1024: return p
    if required: raise SystemExit('missing %s_%s in %s' % (prefix, kind, src))
    return None

def load(kind, mode):
    return Image.open(find(kind)).convert(mode).resize((cell, cell), Image.LANCZOS)

col = Image.new('RGBA', (2 * cell, 2 * cell), (128, 128, 128, 255))
nor = Image.new('RGB', (2 * cell, 2 * cell), (128, 128, 255))
col.paste(load('body_color', 'RGB').convert('RGBA'), (0, 0))
col.paste(load('head_color', 'RGB').convert('RGBA'), (cell, 0))
if find('opacity_color', required=False):  # some avatars (short hair, bald) have no hair-card texture
    col.paste(load('opacity_color', 'RGBA'), (0, cell))
else:
    col.paste(Image.new('RGBA', (cell, cell), (0, 0, 0, 0)), (0, cell))
nor.paste(load('body_normal', 'RGB'), (0, 0))
nor.paste(load('head_normal', 'RGB'), (cell, 0))
for part in ('equipment', 'hat'):   # fourth cell: police belts and vests, caps
    if find(part + '_color', required=False):
        col.paste(load(part + '_color', 'RGB').convert('RGBA'), (cell, cell))
        if find(part + '_normal', required=False): nor.paste(load(part + '_normal', 'RGB'), (cell, cell))
        print('extra cell:', part); break
a = os.path.join(dst, prefix + '_atlas.webp'); col.save(a, 'WEBP', quality=86, method=6)
n = os.path.join(dst, prefix + '_atlas_nor.webp'); nor.save(n, 'WEBP', quality=90, method=6)
print('%s %.0f kB, %s %.0f kB' % (os.path.basename(a), os.path.getsize(a) / 1024, os.path.basename(n), os.path.getsize(n) / 1024))
