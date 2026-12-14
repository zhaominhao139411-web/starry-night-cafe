import * as THREE from 'three';

// the picture is the window: one pixel of paint per pixel of screen, up to a cap,
// so a phone and a wide monitor both see the same shapes, just narrower or wider
function viewSize() {
  const w = Math.max(320, Math.round(window.innerWidth || 1600));
  const h = Math.max(240, Math.round(window.innerHeight || 1200));
  const s = Math.min(1, Math.sqrt(2.6e6 / (w * h)));
  return [Math.max(2, Math.round(w * s)), Math.max(2, Math.round(h * s))];
}
let [W, H] = viewSize();
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const scene = new THREE.Scene();
const EYE = 1.66;
const player = { x: 4.9, y: 0, z: 7.4, vx: 0, vz: 0, vy: 0, yaw: 0.76, pitch: 0.06, bob: 0, onGround: true, visY: 0, stepDist: 0, dip: 0, prevSpd: 0 };
// a narrow window would cut the terrace in half, so hold the width of the view:
// the vertical angle opens up as the window gets taller, never past 100 degrees
function baseFov() {
  const a = W / H;
  const v = 2 * Math.atan(Math.tan((36 * Math.PI) / 180) * (4 / 3) / a) * (180 / Math.PI);
  return Math.min(100, Math.max(72, v));
}
let BASE_FOV = baseFov();
const camera = new THREE.PerspectiveCamera(BASE_FOV, W / H, 0.05, 400);
camera.rotation.order = 'YXZ';

const q = new URLSearchParams(location.search);
const skyT0 = q.has('t0') ? Number(q.get('t0')) : 0;
if (q.has('cam')) {
  const v = q.get('cam').split(',').map(Number);
  player.x = v[0]; player.z = v[2]; player.y = v[1] - EYE;
  const dx = v[3] - v[0], dy = v[4] - v[1], dz = v[5] - v[2];
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
if (q.has('fov')) { BASE_FOV = Number(q.get('fov')); camera.fov = BASE_FOV; }
camera.updateProjectionMatrix();
// a tall window sees less of the street, so lean the opening view a little to keep
// the moon and the corner of the awning in the same frame
if (!q.has('cam') && W / H < 1.0) player.yaw -= 0.10;
camera.position.set(player.x, player.y + EYE, player.z);
camera.rotation.set(player.pitch, player.yaw, 0);

const LIGHTS = [
  { p: [-6.0, 3.05, 1.35], c: 0xffab48, i: 4.0 },
  { p: [-1.6, 3.05, 1.35], c: 0xffa03a, i: 4.0 },
  { p: [-3.4, 5.20, 0.65], c: 0xff9a34, i: 2.2 },
  { p: [-3.2, 0.50, 2.60], c: 0xff9838, i: 6.0 },
  { p: [-3.3, 2.45, -2.55], c: 0xffb862, i: 4.2 },
  { p: [-3.0, 1.85, -4.55], c: 0xff8f3a, i: 2.4 },
];

const shared = {
  uTime: { value: 0 },
  uAmbient: { value: new THREE.Color(0x182642) },
  uMoonDir: { value: new THREE.Vector3(0.60, 0.42, -0.68).normalize() },
  uMoonCol: { value: new THREE.Color(0x2e4478) },
  uFog: { value: new THREE.Color(0x0a1128) },
  uLPos: { value: LIGHTS.map(l => new THREE.Vector3(l.p[0], l.p[1], l.p[2])) },
  uLCol: { value: LIGHTS.map(l => new THREE.Color(l.c)) },
  uLInt: { value: LIGHTS.map(l => l.i) },
};

const INLINE = globalThis.__INLINE || null;
function assetUrl(u) { return (INLINE && INLINE.assets && INLINE.assets[u]) || u; }
async function text(p) {
  if (INLINE && INLINE.shaders && INLINE.shaders[p]) return INLINE.shaders[p];
  const r = await fetch(p);
  return r.text();
}
const [common, paintVert, paintFragSrc, skyFragSrc, postVert, postFrag, bloomFrag] = await Promise.all([
  text('./src/shaders/common.glsl'),
  text('./src/shaders/paint.vert.glsl'),
  text('./src/shaders/paint.frag.glsl'),
  text('./src/shaders/sky_live.frag.glsl'),
  text('./src/shaders/post.vert.glsl'),
  text('./src/shaders/post.glsl'),
  text('./src/shaders/bloom.glsl'),
]);
const paintFrag = paintFragSrc.replace('//COMMON', common);
const skyFrag = skyFragSrc.replace('//COMMON', common);

const skyTex = await new Promise(function (res, rej) {
  new THREE.TextureLoader().load(assetUrl('./src/sky_paint.png'), res, undefined, rej);
});
skyTex.colorSpace = THREE.SRGBColorSpace;
skyTex.flipY = false;
skyTex.wrapS = THREE.RepeatWrapping;
skyTex.wrapT = THREE.ClampToEdgeWrapping;
skyTex.anisotropy = 4;

const skyFlow = await new Promise(function (res, rej) {
  new THREE.TextureLoader().load(assetUrl('./src/sky_flow.png'), res, undefined, rej);
});
skyFlow.colorSpace = THREE.NoColorSpace;
skyFlow.flipY = false;
skyFlow.wrapS = THREE.RepeatWrapping;
skyFlow.wrapT = THREE.ClampToEdgeWrapping;
skyFlow.anisotropy = 4;

let skyMoon;
let moonLoaded = true;
try {
  skyMoon = await new Promise(function (res, rej) {
    new THREE.TextureLoader().load(assetUrl('./src/moon.png'), res, undefined, rej);
  });
  skyMoon.colorSpace = THREE.SRGBColorSpace;
  skyMoon.flipY = false;
  skyMoon.anisotropy = 8;
} catch (e) {
  // no moon is better than a black screen: an empty stand-in keeps the rest drawing
  moonLoaded = false;
  skyMoon = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  skyMoon.needsUpdate = true;
}

function paint(kind, a, b, o) {
  o = o || {};
  return new THREE.ShaderMaterial({
    vertexShader: paintVert,
    fragmentShader: paintFrag,
    uniforms: Object.assign({}, shared, {
      uKind: { value: kind },
      uColA: { value: new THREE.Color(a) },
      uColB: { value: new THREE.Color(b) },
      uDir: { value: o.dir === undefined ? -1 : o.dir },
      uScale: { value: o.scale || 1 },
      uEmis: { value: o.emis || 0 },
      uGloss: { value: o.gloss || 0 },
      uBump: { value: o.bump === undefined ? 1 : o.bump },
    }),
    side: o.side || THREE.FrontSide,
  });
}

const M = {
  cobble: paint(0, 0x2a3050, 0x3d4468, { scale: 2.2, gloss: 1.0 }),
  stucco: paint(1, 0xb98a33, 0xe6b350, { scale: 0.95 }),
  awning: paint(2, 0xc28a24, 0xf0c34c, { scale: 1.0, emis: 0.06, side: THREE.DoubleSide }),
  awningUnder: paint(2, 0xe0ab3c, 0xffd873, { scale: 1.0, emis: 0.30, side: THREE.DoubleSide }),
  wood:   paint(3, 0x2a1a0f, 0x452c19, { scale: 0.65 }),
  roof:   paint(4, 0x1e1828, 0x332a40, { scale: 1.2 }),
  stone:  paint(5, 0x574a3a, 0x7a6a50, { scale: 0.75 }),
  glass:  paint(6, 0xffa238, 0xffcf6e, { emis: 1.25, dir: 1.57, scale: 0.5 }),
  glass2: paint(6, 0xffb050, 0xffdc8a, { emis: 1.55, dir: 1.57, scale: 0.5 }),
  glass3: paint(6, 0xff9420, 0xffc058, { emis: 0.95, dir: 1.57, scale: 0.5 }),
  dark:   paint(7, 0x0c1020, 0x161c30, { scale: 1.7 }),
  iron:   paint(8, 0x0a0c12, 0x141822, { scale: 0.55, dir: 1.57 }),
  leaf:   paint(9, 0x16210f, 0x223012, { scale: 0.55, dir: 1.2 }),
};

function box(w, h, d, mat, x, y, z, rx, ry, rz) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  if (ry) m.rotation.y = ry;
  if (rz) m.rotation.z = rz;
  scene.add(m);
  return m;
}
function plane(w, h, mat, x, y, z, rx, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  if (ry) m.rotation.y = ry;
  scene.add(m);
  return m;
}

// street, terrace, café
plane(120, 120, M.cobble, 0, 0, 0, -Math.PI / 2);
box(10.2, 0.26, 2.7, M.stone, -3.0, 0.13, 1.35);
// the wall, with a door in it that you can walk through
box(1.05, 4.90, 0.70, M.stucco, -7.575, 2.45, -0.35);
box(7.65, 4.90, 0.70, M.stucco, -1.725, 2.45, -0.35);
box(1.50, 2.15, 0.70, M.stucco, -6.30, 3.83, -0.35);
// door frame and the leaf standing open
box(0.10, 2.80, 0.16, M.wood, -7.02, 1.40, -0.02);
box(0.10, 2.80, 0.16, M.wood, -5.58, 1.40, -0.02);
box(1.54, 0.12, 0.16, M.wood, -6.30, 2.80, -0.02);
box(0.06, 2.62, 1.05, M.wood, -7.00, 1.34, -0.85, 0, 0.62);
box(10.8, 0.34, 0.95, M.stone, -3.0, 4.95, -0.35);
box(10.4, 0.14, 0.86, M.stone, -3.0, 4.52, -0.32);
box(10.4, 0.34, 0.84, M.stone, -3.0, 0.22, -0.31);
plane(0.72, 4.9, M.dark, 2.12, 2.45, -0.35, 0, Math.PI / 2);

// awning, sloping out over the tables
const aw = plane(9.4, 2.86, M.awning, -3.5, 3.29, 1.38);
aw.rotation.set(-Math.PI / 2 - 0.24, 0, 0);
const awU = plane(9.3, 2.8, M.awningUnder, -3.5, 3.24, 1.38);
awU.rotation.set(-Math.PI / 2 - 0.24, 0, 0);
for (let i = 0; i < 17; i++) {
  box(0.56, 0.20 + (i % 2) * 0.05, 0.035, M.awning, -8.0 + i * 0.56, 2.80 - (i % 2) * 0.02, 2.74);
}

// the light the terrace throws down on the wet cobbles
const poolMat = new THREE.ShaderMaterial({
  vertexShader: paintVert,
  fragmentShader: 'varying vec3 vP; void main(){ float d = length(vP.xz - vec2(-3.2, 2.0)); float a = smoothstep(4.4, 0.2, d) * 0.20; gl_FragColor = vec4(vec3(1.0, 0.48, 0.14) * a, 1.0); }',
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
plane(20, 16, poolMat, -3.2, 0.02, 2.0, -Math.PI / 2);
box(0.09, 2.9, 0.09, M.iron, -8.05, 1.45, 2.70);
box(0.09, 2.9, 0.09, M.iron, 1.62, 1.45, 2.70);
box(10.3, 0.16, 0.14, M.stone, -3.0, 0.08, 2.72);

// openings: warm rooms behind glass, and the frames that hold them
function opening(x, y, w, h, gm) {
  plane(w, h, gm || M.glass, x, y, 0.02);
  const f = 0.09;
  box(w + f * 2, f, 0.12, M.wood, x, y + h / 2 + f / 2, 0.06);
  box(w + f * 2, f, 0.12, M.wood, x, y - h / 2 - f / 2, 0.06);
  box(f, h + f * 2, 0.12, M.wood, x - w / 2 - f / 2, y, 0.06);
  box(f, h + f * 2, 0.12, M.wood, x + w / 2 + f / 2, y, 0.06);
  box(0.05, h, 0.1, M.wood, x, y, 0.07);
  box(w, 0.05, 0.1, M.wood, x, y + h * 0.12, 0.07);
}
// (the door opening is left open: you walk through it)
opening(-3.9, 1.95, 1.85, 1.45, M.glass);
opening(-1.4, 1.95, 1.35, 1.45, M.glass2);
opening(0.9, 2.05, 0.9, 1.2, M.glass3);

// ---- the room inside: floor, ceiling, three walls, a bar, a lamp
box(9.4, 0.10, 4.9, M.stone, -3.0, 0.05, -2.65);
box(9.4, 0.12, 4.9, M.dark, -3.0, 3.06, -2.65);
box(9.4, 3.10, 0.30, M.stucco, -3.0, 1.55, -5.10);
box(0.30, 3.10, 4.9, M.stucco, -7.75, 1.55, -2.65);
box(0.30, 3.10, 4.9, M.stucco, 1.75, 1.55, -2.65);
// the bar
box(4.8, 1.05, 0.60, M.wood, -3.0, 0.55, -4.55);
box(4.9, 0.10, 0.70, M.stone, -3.0, 1.10, -4.53);
box(0.55, 0.75, 0.50, M.wood, -5.7, 0.38, -4.55);
// a window at the back, and a lamp over the bar
plane(1.55, 1.05, M.glass3, -3.0, 2.05, -4.92);
box(1.75, 0.10, 0.12, M.wood, -3.0, 2.62, -4.96);
box(1.75, 0.10, 0.12, M.wood, -3.0, 1.48, -4.96);
// shelves and bottles behind the bar
box(4.2, 0.06, 0.34, M.wood, -3.0, 1.62, -4.92);
box(4.2, 0.06, 0.34, M.wood, -3.0, 2.04, -4.92);
for (let i = 0; i < 11; i++) {
  const bx = -4.9 + i * 0.38;
  const bh = 0.16 + ((i * 7) % 5) * 0.035;
  box(0.09, bh, 0.09, i % 3 === 0 ? M.glass3 : M.wood, bx, 1.68 + bh / 2, -4.90);
}
// a mirror behind the bar, catching the room
plane(1.9, 0.9, M.wood, -3.4, 2.55, -4.94);
box(0.26, 0.30, 0.26, M.glass, -3.3, 2.52, -2.55);
box(0.32, 0.05, 0.32, M.iron, -3.3, 2.70, -2.55);
box(0.03, 0.75, 0.03, M.iron, -3.3, 2.95, -2.55);
// a couple of tables indoors
table(-5.5, -2.1);
table(-2.2, -2.2);
chair(-5.5, -1.55, 0);
chair(-5.5, -2.65, Math.PI);
chair(-2.2, -1.65, 0);
chair(-2.2, -2.75, Math.PI);

// tables and chairs
function table(x, z) {
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.055, 22), M.wood);
  top.position.set(x, 0.86, z); scene.add(top);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.62, 10), M.iron);
  post.position.set(x, 0.55, z); scene.add(post);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.26, 0.05, 14), M.iron);
  base.position.set(x, 0.27, z); scene.add(base);
}
function chair(x, z, ry) {
  ry = ry || 0;
  box(0.40, 0.045, 0.38, M.wood, x, 0.47, z, 0, ry);
  const dx = Math.cos(ry) * 0.17, dz = -Math.sin(ry) * 0.17;
  box(0.045, 0.46, 0.045, M.wood, x - dx, 0.70, z - dz, 0, ry);
  box(0.045, 0.46, 0.045, M.wood, x + dx, 0.70, z - dz, 0, ry);
  box(0.40, 0.10, 0.035, M.wood, x, 0.90, z - dz, 0, ry);
  box(0.40, 0.06, 0.035, M.wood, x, 0.72, z - dz, 0, ry);
}
const TABLES = [[-7.6, 1.25], [-5.2, 1.25], [-3.2, 1.25], [-1.2, 1.25], [0.8, 1.25]];
TABLES.forEach(function (p) {
  table(p[0], p[1]);
  if (p[0] > -7.3) { chair(p[0] - 0.30, p[1] + 0.66, 0); chair(p[0] + 0.30, p[1] + 0.66, 0); }
  chair(p[0] - 0.30, p[1] - 0.62, Math.PI);
  chair(p[0] + 0.30, p[1] - 0.62, Math.PI);
});

// the people at the tables are only shapes against the light, as they are in his painting
function diner(x, z, ry) {
  ry = ry || 0;
  box(0.38, 0.52, 0.26, M.dark, x, 0.90, z, 0, ry);
  box(0.30, 0.16, 0.24, M.dark, x, 1.22, z - 0.02, 0, ry);
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), M.dark);
  hd.position.set(x, 1.40, z); scene.add(hd);
}
diner(-5.9, 1.90, 0.15);
diner(-2.3, 1.90, -0.1);
diner(-7.0, 0.60, 2.9);
diner(0.4, 1.90, 0.1);

// the waiter, standing by the door with a tray
box(0.34, 0.92, 0.24, M.dark, -4.6, 1.30, 0.55);
box(0.34, 0.70, 0.22, M.dark, -4.6, 0.42, 0.55);
const wh = new THREE.Mesh(new THREE.SphereGeometry(0.130, 10, 8), M.dark);
wh.position.set(-4.6, 1.92, 0.55); scene.add(wh);
box(0.42, 0.03, 0.30, M.dark, -4.78, 1.55, 0.55);

// two figures out in the dark street, for the scale of the night
function stander(x, z) {
  box(0.34, 0.95, 0.24, M.dark, x, 1.32, z);
  box(0.34, 0.72, 0.22, M.dark, x, 0.42, z);
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), M.dark);
  hd.position.set(x, 1.95, z); scene.add(hd);
}
stander(-11.5, 5.2);
stander(-13.6, 3.4);

// lanterns hung from the frame
function lantern(x) {
  box(0.26, 0.30, 0.26, M.glass, x, 3.05, 1.35);
  box(0.30, 0.04, 0.30, M.iron, x, 3.22, 1.35);
  box(0.03, 0.55, 0.03, M.iron, x, 3.50, 1.35);
}
lantern(-6.0);
lantern(-1.6);

// planters along the edge
function planter(x) {
  box(0.75, 0.34, 0.34, M.wood, x, 0.42, 2.55);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), M.leaf);
  b.scale.set(1.0, 0.8, 0.7); b.position.set(x, 0.78, 2.55); scene.add(b);
}
planter(-8.4);
planter(1.9);

// ---- the town: stone footings, plastered walls, pitched roofs, shutters
function shuttered(x, y, z, w, h, ry) {
  plane(w, h, M.glass, x, y, z, 0, ry || 0);
  const zf = z + (ry ? 0 : 0.02);
  box(w + 0.16, 0.08, 0.10, M.wood, x, y + h / 2 + 0.04, zf, 0, ry || 0);
  box(w + 0.16, 0.08, 0.10, M.wood, x, y - h / 2 - 0.04, zf, 0, ry || 0);
  box(0.08, h + 0.16, 0.10, M.wood, x - w / 2 - 0.04, y, zf, 0, ry || 0);
  box(0.08, h + 0.16, 0.10, M.wood, x + w / 2 + 0.04, y, zf, 0, ry || 0);
  box(0.36, h + 0.06, 0.07, M.wood, x - w / 2 - 0.28, y, zf + 0.02, 0, ry || 0);
  box(0.36, h + 0.06, 0.07, M.wood, x + w / 2 + 0.28, y, zf + 0.02, 0, ry || 0);
}

function house(x, z, w, d, h, roofRise, lit) {
  const fz = z + d / 2;
  box(w, h, d, M.dark, x, h / 2, z);
  box(w + 0.16, 0.42, d + 0.16, M.stone, x, 0.21, z);
  box(w + 0.16, 0.12, d + 0.16, M.stone, x, h - 0.10, z);
  // two roof planes meeting at the ridge
  const slope = Math.atan2(roofRise, w / 2);
  box(w / 2 + 0.30, 0.16, d + 0.55, M.roof, x - w / 4, h + roofRise / 2 + 0.05, z, 0, 0, slope);
  box(w / 2 + 0.30, 0.16, d + 0.55, M.roof, x + w / 4, h + roofRise / 2 + 0.05, z, 0, 0, -slope);
  box(w + 0.42, 0.10, d + 0.42, M.wood, x, h + 0.02, z);
  box(0.45, roofRise * 0.8, 0.45, M.dark, x + w * 0.24, h + roofRise * 0.75, z + d * 0.18);
  // the front, facing the street
  const wy = h * 0.70;
  shuttered(x - w * 0.26, wy, fz + 0.03, 0.62, 0.86);
  shuttered(x + w * 0.26, wy, fz + 0.03, 0.62, 0.86);
  if (lit) {
    shuttered(x - w * 0.22, h * 0.30, fz + 0.03, 0.66, 0.92);
    shuttered(x + w * 0.26, h * 0.30, fz + 0.03, 0.60, 0.92);
  }
  box(0.98, 1.95, 0.10, M.wood, x + w * 0.02, 0.98, fz + 0.04);
  box(0.80, 1.80, 0.06, M.glass3, x + w * 0.02, 0.98, fz + 0.10);
}

house(-12.8, 0.6, 6.2, 7.0, 7.2, 1.5, true);
house(-19.2, -2.2, 5.4, 6.0, 6.0, 1.3, true);
house(-17.0, 7.0, 4.6, 5.0, 5.2, 1.1, false);
house(-25.5, 2.5, 5.0, 5.6, 6.6, 1.4, true);
house(-30.0, -3.0, 4.4, 5.0, 5.4, 1.2, false);
function win(x, y, z, w, h, ry) { plane(w, h, M.glass, x, y, z, 0, ry || 0); }
win(-9.66, 4.9, 2.1, 0.5, 0.72, Math.PI / 2);
win(-9.66, 3.0, -1.2, 0.5, 0.72, Math.PI / 2);
win(-9.66, 5.6, -2.4, 0.5, 0.72, Math.PI / 2);
win(-22.0, 3.6, -2.0, 0.45, 0.65, Math.PI / 2);
win(-16.4, 3.2, 4.4, 0.45, 0.65, 0);

// the floor above the awning, with its own windows

// one far lamp, for depth
box(0.22, 0.3, 0.22, M.glass, -14.6, 3.1, 5.6);

// the sky
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(150, 48, 32),
  new THREE.ShaderMaterial({ vertexShader: paintVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, uniforms: {
    uTime: shared.uTime,
    tPaint: { value: skyTex },
    tFlow: { value: skyFlow },
    uAlive: { value: 0 },
    uAmp: { value: 0.0032 },
    uAz0: { value: 0 },
    uAzSpan: { value: Math.PI * 2 },
    uElTop: { value: Math.PI / 2 },
    tMoon: { value: skyMoon },
    uMC: { value: new THREE.Vector3(0, 0, -1) },
    uMR: { value: new THREE.Vector3(1, 0, 0) },
    uMU: { value: new THREE.Vector3(0, 1, 0) },
    uMTan: { value: new THREE.Vector2(0.075, 0.075) },
    uMoonOn: { value: moonLoaded ? 1.0 : 0.0 },
  } })
);
const viewDir = new THREE.Vector3();
camera.getWorldDirection(viewDir);
sky.material.uniforms.uAz0.value = Math.atan2(viewDir.z, viewDir.x) + 0.90;
{
  // his moon, fixed in the world, up and to the right of the opening view
  const pitch = 0.44;
  const turn = -0.30;
  const vx = viewDir.x * Math.cos(turn) + viewDir.z * Math.sin(turn);
  const vz = -viewDir.x * Math.sin(turn) + viewDir.z * Math.cos(turn);
  const pc = new THREE.Vector3(vx, 0, vz).normalize().multiplyScalar(Math.cos(pitch));
  pc.y = Math.sin(pitch);
  pc.normalize();
  const pr = new THREE.Vector3().crossVectors(pc, new THREE.Vector3(0, 1, 0)).normalize();
  const pu = new THREE.Vector3().crossVectors(pr, pc).normalize();
  sky.material.uniforms.uMC.value.copy(pc);
  sky.material.uniforms.uMR.value.copy(pr);
  sky.material.uniforms.uMU.value.copy(pu);
}
if (q.has('mt')) {
  // ?mt=0.09 — the moon's tangent radius, equal on both axes; 0 takes the moon away
  const mt = Number(q.get('mt')) || 0;
  sky.material.uniforms.uMTan.value.set(mt, mt);
  if (!(mt > 0)) sky.material.uniforms.uMoonOn.value = 0.0;
}
sky.renderOrder = -1;
scene.add(sky);

// post
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
const postScene = new THREE.Scene();
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const postMat = new THREE.ShaderMaterial({
  vertexShader: postVert,
  fragmentShader: postFrag,
  uniforms: { tDiffuse: { value: rt.texture }, tBloom: { value: null }, uExposure: { value: 1.0 }, uTime: { value: 0 } },
  depthWrite: false,
});
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

// bloom: pull the lights out, blur them twice, lay them back over the picture
let BW = W >> 2, BH = H >> 2;
const rtB = new THREE.WebGLRenderTarget(BW, BH, { type: THREE.HalfFloatType });
const rtC = new THREE.WebGLRenderTarget(BW, BH, { type: THREE.HalfFloatType });
const bloomScene = new THREE.Scene();
const bloomCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const brightMat = new THREE.ShaderMaterial({
  vertexShader: postVert,
  fragmentShader: bloomFrag,
  uniforms: { tDiffuse: { value: rt.texture }, uDir: { value: new THREE.Vector2(0, 0) }, uBright: { value: 1 } },
  depthWrite: false,
});
const blurMat = new THREE.ShaderMaterial({
  vertexShader: postVert,
  fragmentShader: bloomFrag,
  uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1 / BW, 0) }, uBright: { value: 0 } },
  depthWrite: false,
});
const bloomQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), brightMat);
bloomScene.add(bloomQuad);
postMat.uniforms.tBloom.value = rtB.texture;

// turn the phone, drag the window: the paint keeps its proportions
function resize() {
  const [w, h] = viewSize();
  if (w === W && h === H) return;
  W = w; H = h;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  if (!q.has('fov')) BASE_FOV = baseFov();
  camera.updateProjectionMatrix();
  rt.setSize(W, H);
  BW = Math.max(1, W >> 2); BH = Math.max(1, H >> 2);
  rtB.setSize(BW, BH);
  rtC.setSize(BW, BH);
}
addEventListener('resize', resize);
addEventListener('orientationchange', resize);

const clock = new THREE.Clock();
let lastT = 0;

// ---- what you can walk into: walls as boxes, furniture as circles
const solids = [
  // the cafe wall, split round the doorway (x -7.0 .. -5.8 is open)
  { x0: -8.12, x1: -7.05, z0: -0.78, z1: 0.04 },
  { x0: -5.55, x1: 2.12, z0: -0.78, z1: 0.04 },
  // the room inside
  { x0: -7.90, x1: -7.55, z0: -5.10, z1: -0.20 },
  { x0: 1.55, x1: 1.90, z0: -5.10, z1: -0.20 },
  { x0: -7.90, x1: 1.90, z0: -5.28, z1: -4.95 },
  { x0: -5.45, x1: -0.55, z0: -4.88, z1: -4.22 },
  // the town
  { x0: -16.1, x1: -9.55, z0: -3.0, z1: 4.2 },
  { x0: -22.3, x1: -16.2, z0: -5.4, z1: 1.1 },
  { x0: -19.6, x1: -14.4, z0: 4.4, z1: 9.6 },
];
const rounds = [
  { x: -8.05, z: 2.70, r: 0.10 },
  { x: 1.62, z: 2.70, r: 0.10 },
  { x: -8.40, z: 2.55, r: 0.42 },
  { x: 1.90, z: 2.55, r: 0.42 },
];
TABLES.forEach(function (t) {
  rounds.push({ x: t[0], z: t[1], r: 0.50 });
  if (t[0] > -7.3) {
    rounds.push({ x: t[0] - 0.30, z: t[1] + 0.66, r: 0.23 });
    rounds.push({ x: t[0] + 0.30, z: t[1] + 0.66, r: 0.23 });
  }
  rounds.push({ x: t[0] - 0.30, z: t[1] - 0.62, r: 0.23 });
  rounds.push({ x: t[0] + 0.30, z: t[1] - 0.62, r: 0.23 });
});
rounds.push({ x: -5.5, z: -2.1, r: 0.50 });
rounds.push({ x: -5.5, z: -1.55, r: 0.23 });
rounds.push({ x: -5.5, z: -2.65, r: 0.23 });
rounds.push({ x: -2.2, z: -2.2, r: 0.50 });
rounds.push({ x: -2.2, z: -1.65, r: 0.23 });
rounds.push({ x: -2.2, z: -2.75, r: 0.23 });
const TERRACE = { x0: -8.2, x1: 2.2, z0: -0.25, z1: 2.75 };

function groundAt(x, z) {
  if (x > -7.7 && x < 1.7 && z < -0.15 && z > -5.05) return 0.10;
  if (x > TERRACE.x0 && x < TERRACE.x1 && z > TERRACE.z0 && z < TERRACE.z1) return 0.26;
  return 0.0;
}
function pushOut(p, r) {
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (p.x > s.x0 - r && p.x < s.x1 + r && p.z > s.z0 - r && p.z < s.z1 + r) {
      const dx1 = s.x1 + r - p.x, dx0 = p.x - (s.x0 - r);
      const dz1 = s.z1 + r - p.z, dz0 = p.z - (s.z0 - r);
      const m = Math.min(dx1, dx0, dz1, dz0);
      if (m === dx1) p.x = s.x1 + r;
      else if (m === dx0) p.x = s.x0 - r;
      else if (m === dz1) p.z = s.z1 + r;
      else p.z = s.z0 - r;
    }
  }
  for (let i = 0; i < rounds.length; i++) {
    const c = rounds[i];
    const dx = p.x - c.x, dz = p.z - c.z;
    const d = Math.hypot(dx, dz);
    const min = c.r + r;
    if (d < min && d > 1e-4) {
      p.x = c.x + (dx / d) * min;
      p.z = c.z + (dz / d) * min;
    }
  }
}

// ---- sound, made here: no audio files
const SND = { ctx: null, master: null, noise: null };
function initAudio() {
  if (SND.ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.55;
  const conv = ctx.createConvolver();
  const n = Math.floor(ctx.sampleRate * 1.15);
  const ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.4);
  }
  conv.buffer = ir;
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  master.connect(ctx.destination);
  master.connect(conv);
  conv.connect(wet);
  wet.connect(ctx.destination);
  const nb = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  SND.ctx = ctx; SND.master = master; SND.noise = nb;
  if (ctx.state === 'suspended') ctx.resume();
}

function footstep(strength, wetGround) {
  const ctx = SND.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = SND.noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 230 + Math.random() * 170;
  bp.Q.value = 1.1;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1500 + Math.random() * 700;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5 * strength, t + 0.007);
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
  src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(SND.master);
  src.start(t); src.stop(t + 0.22);
  if (wetGround) {
    const s2 = ctx.createBufferSource();
    s2.buffer = SND.noise;
    s2.playbackRate.value = 1.5;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1900;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t + 0.012);
    g2.gain.exponentialRampToValueAtTime(0.10 * strength, t + 0.04);
    g2.gain.exponentialRampToValueAtTime(0.0006, t + 0.26);
    s2.connect(hp); hp.connect(g2); g2.connect(SND.master);
    s2.start(t + 0.012); s2.stop(t + 0.32);
  }
}

// ---- keys, and the mouse
const keys = Object.create(null);
addEventListener('keydown', function (e) {
  keys[e.code] = true;
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', function (e) { keys[e.code] = false; });
addEventListener('blur', function () { for (const k in keys) keys[k] = false; });

const isTouch = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);
const touchInput = { x: 0, z: 0, active: false };
canvas.addEventListener('click', function () {
  initAudio();
  if (!isTouch && canvas.requestPointerLock) canvas.requestPointerLock();
});
const hint = document.createElement('div');
hint.textContent = isTouch ? '拖屏幕看 · 左下摇杆走 · 右下按钮跳' : 'click to walk · W A S D · mouse to look · shift to run · space to jump · esc to let go';
hint.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);color:#e9e2cb;font:12px/1.6 ui-rounded,-apple-system,system-ui;opacity:1;transition:opacity .5s;letter-spacing:.06em;background:#0a0d18cc;padding:8px 14px;border-radius:999px;border:1px solid #ffffff1a;pointer-events:none;white-space:nowrap;z-index:9';
if (isTouch) hint.style.bottom = '178px';
document.body.appendChild(hint);
document.addEventListener('pointerlockchange', function () {
  hint.style.opacity = document.pointerLockElement === canvas ? '0' : '1';
});
document.addEventListener('mousemove', function (e) {
  if (document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * 0.0023;
  player.pitch -= e.movementY * 0.0023;
  player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch));
});

// ---- on a phone: a thumb looks, a thumb walks, a thumb leaps
if (isTouch) {
  const pad = document.createElement('div');
  pad.style.cssText = 'position:fixed;left:20px;bottom:22px;width:134px;height:134px;border-radius:50%;background:#0a0d18a6;border:1px solid #ffffff24;touch-action:none;z-index:10';
  const knob = document.createElement('div');
  knob.style.cssText = 'position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;background:#e9e2cbcc;box-shadow:0 2px 12px #0009;transition:transform .06s';
  pad.appendChild(knob);
  document.body.appendChild(pad);
  let joyId = null, cx = 0, cy = 0;
  const MAX = 42;
  function setKnob(dx, dy) { knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)'; }
  function onMove(e) {
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy) || 1;
    if (d > MAX) { dx = dx / d * MAX; dy = dy / d * MAX; }
    setKnob(dx, dy);
    touchInput.x = dx / MAX;
    touchInput.z = -dy / MAX;
    touchInput.active = true;
  }
  pad.addEventListener('pointerdown', function (e) {
    initAudio();
    joyId = e.pointerId;
    pad.setPointerCapture(joyId);
    const r = pad.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    onMove(e);
  });
  pad.addEventListener('pointermove', function (e) { if (e.pointerId === joyId) onMove(e); });
  function joyEnd(e) {
    if (e.pointerId !== joyId) return;
    joyId = null;
    setKnob(0, 0);
    touchInput.x = 0; touchInput.z = 0; touchInput.active = false;
  }
  pad.addEventListener('pointerup', joyEnd);
  pad.addEventListener('pointercancel', joyEnd);

  const jump = document.createElement('button');
  jump.textContent = '↑';
  jump.style.cssText = 'position:fixed;right:24px;bottom:28px;width:78px;height:78px;border-radius:50%;border:1px solid #ffffff24;background:#0a0d18a6;color:#e9e2cb;font:26px/1 ui-rounded;z-index:10;touch-action:none';
  document.body.appendChild(jump);
  jump.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    initAudio();
    if (player.onGround) { player.vy = 4.1; player.onGround = false; }
  });

  let lookId = null, lookX = 0, lookY = 0;
  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse') return;
    lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY;
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== lookId) return;
    player.yaw -= (e.clientX - lookX) * 0.006;
    player.pitch -= (e.clientY - lookY) * 0.006;
    player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch));
    lookX = e.clientX; lookY = e.clientY;
  });
  function lookEnd(e) { if (e.pointerId === lookId) lookId = null; }
  canvas.addEventListener('pointerup', lookEnd);
  canvas.addEventListener('pointercancel', lookEnd);
}

// a small dev hook: ?go=KeyW:1800 holds a key for that many ms (for testing on a headless run)
const forced = { code: null, until: 0 };
if (q.has('go')) {
  const parts = q.get('go').split(':');
  forced.code = parts[0] || 'KeyW';
  forced.until = performance.now() + Number(parts[1] || 1500);
}

let frames = 0;
function frame() {
  const t = clock.getElapsedTime();
  shared.uTime.value = t;
  postMat.uniforms.uTime.value = t;
  sky.material.uniforms.uTime.value = t + skyT0;
  sky.material.uniforms.uAlive.value = Math.min(1.0, Math.max(0.0, (t - 1.4) / 5.0));
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);

  bloomQuad.material = brightMat;
  renderer.setRenderTarget(rtB);
  renderer.render(bloomScene, bloomCam);
  bloomQuad.material = blurMat;
  blurMat.uniforms.tDiffuse.value = rtB.texture;
  blurMat.uniforms.uDir.value.set(1.6 / BW, 0);
  renderer.setRenderTarget(rtC);
  renderer.render(bloomScene, bloomCam);
  blurMat.uniforms.tDiffuse.value = rtC.texture;
  blurMat.uniforms.uDir.value.set(0, 1.6 / BH);
  renderer.setRenderTarget(rtB);
  renderer.render(bloomScene, bloomCam);
  postMat.uniforms.tBloom.value = rtB.texture;

  renderer.setRenderTarget(null);
  renderer.render(postScene, postCam);
  frames++;
  if (frames === 3) window.__ready = true;
  const forcedDt = q.has('dt') ? Number(q.get('dt')) : 0;
  const dt = forcedDt > 0 ? forcedDt : Math.min(0.05, Math.max(0.0, t - lastT));
  lastT = t;

  // ---- walk like a person
  if (forced.code) {
    if (performance.now() < forced.until) keys[forced.code] = true;
    else { keys[forced.code] = false; forced.code = null; }
  }
  if (q.has('dbg')) document.title = player.z.toFixed(2) + ' v' + player.vz.toFixed(2) + ' dt' + dt.toFixed(3) + ' k' + (keys.KeyW ? 1 : 0) + ' t' + t.toFixed(1);
  let ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  let iz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  if (touchInput.active) { ix = touchInput.x; iz = touchInput.z; }
  const running = !!(keys.ShiftLeft || keys.ShiftRight);
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  let wx = -sy * iz + cy * ix;
  let wz = -cy * iz - sy * ix;
  const rawLen = Math.hypot(wx, wz);
  const mag = Math.min(1, rawLen);
  if (rawLen > 1e-4) { wx /= rawLen; wz /= rawLen; } else { wx = 0; wz = 0; }
  const want = (running ? 3.4 : 1.55) * mag;
  const k = 1 - Math.exp(-10 * dt);
  player.vx += (wx * want - player.vx) * k;
  player.vz += (wz * want - player.vz) * k;
  player.x += player.vx * dt;
  player.z += player.vz * dt;
  pushOut(player, 0.34);

  const g = groundAt(player.x, player.z);
  const wasOnGround = player.onGround;
  if (keys.Space && player.onGround) { player.vy = 4.1; player.onGround = false; }
  player.vy -= 9.8 * dt;
  player.y += player.vy * dt;
  if (player.y <= g) { player.y = g; player.vy = 0; player.onGround = true; }
  else { player.onGround = false; }
  if (!wasOnGround && player.onGround) footstep(1.0, g < 0.20);

  const spd = Math.hypot(player.vx, player.vz);
  // steps, at the pace of a person, with the wet street answering
  if (player.onGround && spd > 0.30) {
    player.stepDist += spd * dt;
    const stride = running ? 0.98 : 0.74;
    if (player.stepDist >= stride) {
      player.stepDist -= stride;
      footstep(running ? 0.95 : 0.62, groundAt(player.x, player.z) < 0.20);
    }
  } else if (spd < 0.20) {
    player.stepDist = running ? 0.90 : 0.62;
  }
  if (spd > 0.15) player.bob += dt * (running ? 11.5 : 7.6);
  const bobY = Math.sin(player.bob) * (running ? 0.032 : 0.019) * Math.min(1, spd);
  const tilt = Math.cos(player.bob * 0.5) * 0.006 * Math.min(1, spd);
  // the step up to the terrace is a step, not a lift
  player.visY += (player.y - player.visY) * (1 - Math.exp(-12 * dt));
  // the breath you take when you stand still
  const breath = Math.sin(t * 1.7) * 0.0045 * (1 - Math.min(1, spd));
  // running opens the view a little; stopping settles you down onto your heels
  const targetFov = (running && spd > 2.0) ? BASE_FOV + 6 : BASE_FOV;
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-5 * dt));
  camera.updateProjectionMatrix();
  if (player.prevSpd > 1.1 && spd < 0.25) player.dip = 0.045;
  player.dip *= Math.exp(-5.5 * dt);
  player.prevSpd = spd;
  camera.position.set(player.x, player.visY + EYE + bobY + breath - player.dip, player.z);
  camera.rotation.set(player.pitch, player.yaw, tilt);

  requestAnimationFrame(frame);
}
frame();
