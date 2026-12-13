"""Pack the whole scene into one HTML file: shaders, painted sky, flow map, code.
Three.js itself comes from a CDN through the import map, so the file opens by
double-click and needs no server."""
import base64
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHADERS = ['common.glsl', 'paint.vert.glsl', 'paint.frag.glsl', 'sky_live.frag.glsl',
           'post.vert.glsl', 'post.glsl', 'bloom.glsl']

def main():
    shaders = {}
    for name in SHADERS:
        shaders['./src/shaders/' + name] = (ROOT / 'src' / 'shaders' / name).read_text()

    assets = {}
    for name in ('sky_paint.png', 'sky_flow.png', 'sky_photo.jpg'):
        raw = (ROOT / 'src' / name).read_bytes()
        assets['./src/' + name] = 'data:image/png;base64,' + base64.b64encode(raw).decode()

    main_js = (ROOT / 'src' / 'main.js').read_text()

    html = ['<!doctype html>', '<html lang="en">', '<head>', '<meta charset="utf-8" />',
            '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />',
            '<title>Starry Night — the cafe terrace, alive</title>',
            '<meta name="google" content="notranslate" />',
            '<style>html,body{margin:0;height:100%;background:#04050a;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style>',
            '<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.187.0/build/three.module.js"}}</script>',
            '</head>', '<body>', '<canvas id="gl"></canvas>',
            '<script type="module">',
            'globalThis.__INLINE = ' + json.dumps({'shaders': shaders, 'assets': assets}) + ';',
            main_js,
            '</script>', '</body>', '</html>']

    out = ROOT / 'starry-night.html'
    out.write_text('\n'.join(html))
    print('wrote', out, round(out.stat().st_size / 1e6, 2), 'MB')

if __name__ == '__main__':
    main()
