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
  vec2 uv = vec2(u, clamp(v, 0.002, 0.998));

  // the paint creeps along its own strokes: two copies sliding, one coming up as the other goes
  vec3 f = texture2D(tFlow, vec2(u, v)).rgb;
  float th = 0.5 * atan(f.g * 2.0 - 1.0, f.r * 2.0 - 1.0);
  vec2 dir = vec2(cos(th), sin(th));
  float ph = uTime * 0.20 + vnoise(uv * 11.0);
  float p0 = fract(ph), p1 = fract(ph + 0.5);
  float amp = uAmp * (0.30 + 0.70 * f.b) * uAlive;
  vec3 c0 = paintAt(uv - dir * amp * (p0 - 0.5) * 2.0);
  vec3 c1 = paintAt(uv - dir * amp * (p1 - 0.5) * 2.0);
  vec3 c = mix(c1, c0, 1.0 - abs(2.0 * p0 - 1.0));

  // it is night: deep ground, and every pale stroke keeps its heat
  c = pow(c, vec3(1.5)) * 0.34;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c += c * smoothstep(0.28, 0.85, l) * 0.45;

  // the two ends of the canvas are the same place in the sky: let them melt into one another
  float nearSeam = smoothstep(0.90, 1.0, abs(u - 0.5) * 2.0);
  c = mix(c, paintAt(vec2(1.0 - u, v)) * 0.62, nearSeam * 0.35);

  // the foot of the dome falls into the dark of the room
  float edge = smoothstep(1.02, 0.92, v);
  gl_FragColor = vec4(c * edge, 1.0);
}
