"""Pack the whole scene into one HTML file: shaders, painted sky, flow map, code.
Three.js rides in the import map too, as data URLs, so the file opens by
double-click and talks to no server at all."""
import base64
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHADERS = ['common.glsl', 'paint.vert.glsl', 'paint.frag.glsl', 'sky_live.frag.glsl',
           'post.vert.glsl', 'post.glsl', 'bloom.glsl']

def three_importmap():
    """Three as two data URLs: the core module, and the module that imports it."""
    core = base64.b64encode((ROOT / 'vendor' / 'three.core.js').read_bytes()).decode()
    core_url = 'data:text/javascript;base64,' + core
    mod = (ROOT / 'vendor' / 'three.module.js').read_text().replace('./three.core.js', core_url)
    mod_url = 'data:text/javascript;base64,' + base64.b64encode(mod.encode()).decode()
    return '<script type="importmap">' + json.dumps({'imports': {'three': mod_url}}) + '</script>'

def main():
    shaders = {}
    for name in SHADERS:
        shaders['./src/shaders/' + name] = (ROOT / 'src' / 'shaders' / name).read_text()

    assets = {}
    for name in ('sky_paint.png', 'sky_flow.png', 'moon.png'):
        raw = (ROOT / 'src' / name).read_bytes()
        assets['./src/' + name] = 'data:image/png;base64,' + base64.b64encode(raw).decode()

    main_js = (ROOT / 'src' / 'main.js').read_text()

    html = ['<!doctype html>', '<html lang="en">', '<head>', '<meta charset="utf-8" />',
            '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />',
            '<title>Starry Night — the cafe terrace, alive</title>',
            '<meta name="google" content="notranslate" />',
            '<style>html,body{margin:0;height:100%;background:#04050a;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style>',
            three_importmap(),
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
