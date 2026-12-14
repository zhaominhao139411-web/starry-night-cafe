precision highp float;
varying vec3 vP;
uniform sampler2D tPaint;
uniform sampler2D tFlow;
uniform float uTime;
uniform float uAlive;
uniform float uAz0;
uniform float uAzSpan;
uniform float uElTop;
uniform float uAmp;
uniform sampler2D tPhoto;
uniform sampler2D tPhotoFlow;
uniform vec3 uPC;
uniform vec3 uPR;
uniform vec3 uPU;
uniform vec2 uPTan;
uniform float uPhotoOn;

float hash21(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec3 paintAt(vec2 uv){ return texture2D(tPaint, clamp(uv, vec2(0.0015), vec2(0.9985))).rgb; }

void main(){
  vec3 d = normalize(vP - cameraPosition);
  float az = atan(d.z, d.x) - uAz0;
  az = mod(az + 3.14159265, 6.2831853) - 3.14159265;
  float u = az / uAzSpan + 0.5;
  float v = 1.0 - asin(clamp(d.y, -1.0, 1.0)) / uElTop;
  vec2 uv = clamp(vec2(u, v), vec2(0.002), vec2(0.998));

  // the paint creeps along its own strokes: two copies sliding, one coming up as the other goes
  vec3 f = texture2D(tFlow, uv).rgb;
  float th = 0.5 * atan(f.g * 2.0 - 1.0, f.r * 2.0 - 1.0);
  vec2 dir = vec2(cos(th), sin(th));
  float ph = uTime * 0.11 + vnoise(uv * 10.0);
  float p0 = fract(ph), p1 = fract(ph + 0.5);
  float amp = uAmp * (0.30 + 0.70 * f.b) * uAlive;
  vec3 c0 = paintAt(uv - dir * amp * (p0 - 0.5) * 2.0);
  vec3 c1 = paintAt(uv - dir * amp * (p1 - 0.5) * 2.0);
  vec3 c = mix(c1, c0, 1.0 - abs(2.0 * p0 - 1.0));

  // his own sky, hung in front of everything: a plane of paint fixed in the world
  float photo = 0.0;
  vec3 pc = vec3(0.0);
  float zz = dot(d, uPC);
  if (zz > 0.06) {
    vec2 q = vec2(dot(d, uPR), dot(d, uPU)) / zz;
    vec2 uv = vec2(0.5 + q.x / (2.0 * uPTan.x), 0.5 + q.y / (2.0 * uPTan.y));
    float e = smoothstep(0.0, 0.10, uv.x) * smoothstep(1.0, 0.90, uv.x)
            * smoothstep(0.0, 0.10, uv.y) * smoothstep(1.0, 0.80, uv.y);
    vec2 tuv = vec2(uv.x, 1.0 - uv.y);
    // his strokes creep along their own direction, exactly as the town sky does
    vec3 f = texture2D(tPhotoFlow, tuv).rgb;
    float th = 0.5 * atan(f.g * 2.0 - 1.0, f.r * 2.0 - 1.0);
    vec2 dr = vec2(cos(th), sin(th)) * vec2(1.0, 2048.0 / 900.0);
    float ph = uTime * 0.085 + vnoise(tuv * 6.0);
    float q0 = fract(ph), q1 = fract(ph + 0.5);
    float ampp = 0.0075 * (0.25 + 0.75 * f.b) * uAlive;
    vec3 p0c = texture2D(tPhoto, clamp(tuv - dr * ampp * (q0 - 0.5) * 2.0, vec2(0.001), vec2(0.999))).rgb;
    vec3 p1c = texture2D(tPhoto, clamp(tuv - dr * ampp * (q1 - 0.5) * 2.0, vec2(0.001), vec2(0.999))).rgb;
    pc = mix(p1c, p0c, 1.0 - abs(2.0 * q0 - 1.0));
    photo = e * uPhotoOn;
  }
  c = mix(c, pc, photo);

  // night: deep ground, pale strokes keep their heat
  c = pow(c, vec3(1.24)) * mix(0.40, 0.50, photo);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c += c * smoothstep(0.34, 0.88, l) * mix(0.28, 0.06, photo);

  // the two ends of the sky are the same place: let them melt into one another
  float seam = smoothstep(0.975, 1.0, abs(u - 0.5) * 2.0);
  c = mix(c, paintAt(vec2(1.0 - u, v)) * 0.85, seam * 0.45);

  // the foot of the sky, under the horizon, goes dark
  c *= smoothstep(1.02, 0.94, v);

  // warm air over the roofs
  c += vec3(0.040, 0.018, 0.004) * smoothstep(0.06, -0.01, d.y);
  gl_FragColor = vec4(c, 1.0);
}
