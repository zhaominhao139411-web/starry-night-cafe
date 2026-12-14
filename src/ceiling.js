import * as THREE from 'three';

const W = 1600, H = 1200;
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(95, W / H, 0.05, 300);
camera.position.set(0, 1.45, 2.0);
camera.lookAt(0, 4.0, -1.2);

async function text(p) { const r = await fetch(p); return r.text(); }
const [common, paintVert, paintFragSrc, ceilFrag, postVert, postFrag, bloomFrag] = await Promise.all([
  text('./src/shaders/common.glsl'), text('./src/shaders/paint.vert.glsl'), text('./src/shaders/paint.frag.glsl'),
  text('./src/shaders/ceiling.frag.glsl'), text('./src/shaders/post.vert.glsl'), text('./src/shaders/post.glsl'), text('./src/shaders/bloom.glsl'),
]);
const paintFrag = paintFragSrc.replace('//COMMON', common);

function loadTex(url, flip) {
  return new Promise(function (res, rej) {
    const t = new THREE.TextureLoader().load(url, res, undefined, rej);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = !!flip;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    t.needsUpdate = true;
  });
}
const paintTex = await loadTex('./src/ceiling_paint.png', false);
const flowTex = await loadTex('./src/ceiling_flow.png', false);
flowTex.colorSpace = THREE.NoColorSpace;

const shared = {
  uTime: { value: 0 },
  uAmbient: { value: new THREE.Color(0x0c1220) },
  uMoonDir: { value: new THREE.Vector3(0.2, 0.9, -0.35).normalize() },
  uMoonCol: { value: new THREE.Color(0x223055) },
  uFog: { value: new THREE.Color(0x05070f) },
  uLPos: { value: [new THREE.Vector3(-3.2, 1.4, 2.6), new THREE.Vector3(2.8, 1.1, -2.2), new THREE.Vector3(0, 3.4, 0), new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, 0.4, 0)] },
  uLCol: { value: [new THREE.Color(0xffab48), new THREE.Color(0xff8a2c), new THREE.Color(0x8fa8ff), new THREE.Color(0x334466), new THREE.Color(0x000000), new THREE.Color(0x000000)] },
  uLInt: { value: [3.2, 1.6, 1.2, 0.6, 0.0, 0.0] },
};

function paint(kind, a, b, o) {
  o = o || {};
  return new THREE.ShaderMaterial({
    vertexShader: paintVert, fragmentShader: paintFrag,
    uniforms: Object.assign({}, shared, {
      uKind: { value: kind }, uColA: { value: new THREE.Color(a) }, uColB: { value: new THREE.Color(b) },
      uDir: { value: o.dir === undefined ? -1 : o.dir }, uScale: { value: o.scale || 1 },
      uEmis: { value: o.emis || 0 }, uGloss: { value: o.gloss || 0 },
      uBump: { value: o.bump === undefined ? 1 : o.bump },
    }),
  });
}

const wallMat = paint(7, 0x1a1610, 0x2a2418, { scale: 1.4 });
const floorMat = paint(0, 0x151a26, 0x202736, { scale: 0.8, gloss: 0.6 });
const stoneMat = paint(5, 0x2a2418, 0x3a3222, { scale: 0.7 });

const floor = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6), floorMat);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

function wall(w, h, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
  m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
}
wall(9.6, 3.1, 0, 1.55, -4.8, 0);
wall(9.6, 3.1, 0, 1.55, 4.8, Math.PI);
wall(9.6, 3.1, -4.8, 1.55, 0, Math.PI / 2);
wall(9.6, 3.1, 4.8, 1.55, 0, -Math.PI / 2);

const ring = new THREE.Mesh(new THREE.RingGeometry(2.55, 7.2, 96), stoneMat);
ring.rotation.x = Math.PI / 2;
ring.position.y = 3.08;
scene.add(ring);
const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.55, 0.30, 96, 1, true), stoneMat);
rim.position.y = 3.22;
scene.add(rim);

const domeMat = new THREE.ShaderMaterial({
  vertexShader: paintVert, fragmentShader: ceilFrag, side: THREE.BackSide, depthWrite: false,
  uniforms: {
    tPaint: { value: paintTex }, tFlow: { value: flowTex },
    uTime: { value: 0 }, uAlive: { value: 0 },
    uAz0: { value: 0.55 }, uAzSpan: { value: Math.PI * 2 }, uElTop: { value: Math.PI / 2 },
    uAmp: { value: 0.012 },
  },
});
const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 96, 48), domeMat);
dome.renderOrder = -1;
scene.add(dome);

const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.2, 8), paint(8, 0x0a0c12, 0x141822, { dir: 1.57 }));
lampPost.position.set(-3.2, 0.6, 2.6);
scene.add(lampPost);
const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), paint(6, 0xffb050, 0xffe08a, { emis: 2.2, dir: 1.57, scale: 0.5 }));
bulb.position.set(-3.2, 1.28, 2.6);
scene.add(bulb);

const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
const postScene = new THREE.Scene();
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const postMat = new THREE.ShaderMaterial({
  vertexShader: postVert, fragmentShader: postFrag,
  uniforms: { tDiffuse: { value: rt.texture }, tBloom: { value: null }, uExposure: { value: 1.15 }, uTime: { value: 0 } },
  depthWrite: false,
});
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

const BW = W >> 2, BH = H >> 2;
const rtB = new THREE.WebGLRenderTarget(BW, BH, { type: THREE.HalfFloatType });
const rtC = new THREE.WebGLRenderTarget(BW, BH, { type: THREE.HalfFloatType });
const bloomScene = new THREE.Scene();
const bloomCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const brightMat = new THREE.ShaderMaterial({ vertexShader: postVert, fragmentShader: bloomFrag, uniforms: { tDiffuse: { value: rt.texture }, uDir: { value: new THREE.Vector2() }, uBright: { value: 1 } }, depthWrite: false });
const blurMat = new THREE.ShaderMaterial({ vertexShader: postVert, fragmentShader: bloomFrag, uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() }, uBright: { value: 0 } }, depthWrite: false });
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), brightMat);
bloomScene.add(quad);

const clock = new THREE.Clock();
function frame() {
  const t = clock.getElapsedTime();
  shared.uTime.value = t;
  postMat.uniforms.uTime.value = t;
  domeMat.uniforms.uTime.value = t;
  domeMat.uniforms.uAlive.value = Math.min(1.0, Math.max(0.0, (t - 2.0) / 6.0));
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  quad.material = brightMat;
  renderer.setRenderTarget(rtB);
  renderer.render(bloomScene, bloomCam);
  quad.material = blurMat;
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
  requestAnimationFrame(frame);
}
frame();
