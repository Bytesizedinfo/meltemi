"""Convert binary glTF (.glb) files to JSON glTF with the binary buffer embedded as a base64 data URI.
Used for hosts that do not serve .glb files. Output name: <name>.gltf.json
Usage: python -I tools/glb2json.py <out_dir> file.glb [file.glb ...]"""
import sys, os, json, struct, base64

out_dir = sys.argv[1]
os.makedirs(out_dir, exist_ok=True)
for path in sys.argv[2:]:
    data = open(path, 'rb').read()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF' and version == 2, path
    off, doc, binchunk = 12, None, b''
    while off < length:
        clen, ctype = struct.unpack_from('<I4s', data, off); off += 8
        chunk = data[off:off + clen]; off += clen
        if ctype == b'JSON': doc = json.loads(chunk.decode('utf-8'))
        elif ctype == b'BIN\x00': binchunk = chunk
    if binchunk:
        doc['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(binchunk).decode('ascii')
    out = os.path.join(out_dir, os.path.basename(path)[:-4] + '.gltf.json')
    json.dump(doc, open(out, 'w'), separators=(',', ':'))
    print('%-28s %7.0f kB -> %7.0f kB' % (os.path.basename(path), len(data) / 1024, os.path.getsize(out) / 1024))
