"""Convert source textures (TGA, PNG, JPG, EXR is not supported) to WebP at a target size.
Usage: python -I tools/textures.py <in_dir> <out_dir> [size=1024] [--only=color,normal,opacity] [--quality=82]
Keeps the alpha channel when the image has one that is not fully opaque."""
import sys, os, glob
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

args = [a for a in sys.argv[1:] if not a.startswith('--')]
flags = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
src, dst = args[0], args[1]
size = int(args[2]) if len(args) > 2 else 1024
only = [s for s in flags.get('only', '').split(',') if s]
quality = int(flags.get('quality', 82))
os.makedirs(dst, exist_ok=True)
total = 0
for f in sorted(glob.glob(os.path.join(src, '*'))):
    base, ext = os.path.splitext(os.path.basename(f))
    if ext.lower() not in ('.tga', '.png', '.jpg', '.jpeg', '.bmp', '.tif', '.tiff'): continue
    if only and not any(k in base.lower() for k in only): continue
    im = Image.open(f)
    has_alpha = im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250
    im = im.convert('RGBA' if has_alpha else 'RGB')
    if max(im.size) > size:
        im = im.resize((size * im.size[0] // max(im.size), size * im.size[1] // max(im.size)), Image.LANCZOS)
    out = os.path.join(dst, base.lower() + '.webp')
    # normal maps keep more quality so lighting does not band
    im.save(out, 'WEBP', quality=92 if 'normal' in base.lower() or 'nor_' in base.lower() else quality, method=6)
    total += os.path.getsize(out)
    print('%-44s %4dx%-4d %s %6.0f kB' % (os.path.basename(out), im.size[0], im.size[1], 'alpha' if has_alpha else '     ', os.path.getsize(out) / 1024))
print('total %.1f MB' % (total / 1048576))
