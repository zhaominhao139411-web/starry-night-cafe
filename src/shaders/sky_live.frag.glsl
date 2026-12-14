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
uniform sampler2D tMoon;
uniform vec3 uMC;
uniform vec3 uMR;
uniform vec3 uMU;
uniform vec2 uMTan;
uniform float uMoonOn;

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

  // his moon, cut out of the painting and hung in our own sky
  float moon = 0.0;
  vec3 mc = vec3(0.0);
  float zz = dot(d, uMC);
  if (zz > 0.06) {
    vec2 q = vec2(dot(d, uMR), dot(d, uMU)) / zz;
    vec2 muv = vec2(0.5 + q.x / (2.0 * uMTan.x), 0.5 + q.y / (2.0 * uMTan.y));
    if (muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0) {
      vec4 m = texture2D(tMoon, vec2(muv.x, 1.0 - muv.y));
      mc = m.rgb;
      moon = m.a * uMoonOn;
      // the square the moon is painted on must not leave a rim: fade it out well
      // inside its own border
      moon *= smoothstep(0.0, 0.16, min(min(muv.x, 1.0 - muv.x), min(muv.y, 1.0 - muv.y)));
    }
  }
  c = mix(c, mc, moon);

  // night: deep ground, pale strokes keep their heat — and the moon keeps its light
  c = pow(c, vec3(1.24)) * mix(0.40, 0.50, moon);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c += c * smoothstep(0.34, 0.88, l) * mix(0.28, 0.02, moon);

  // the two ends of the sky are the same place: let them melt into one another
  float seam = smoothstep(0.975, 1.0, abs(u - 0.5) * 2.0);
  c = mix(c, paintAt(vec2(1.0 - u, v)) * 0.85, seam * 0.45);

  // the foot of the sky, under the horizon, goes dark
  c *= smoothstep(1.02, 0.94, v);

  // warm air over the roofs
  c += vec3(0.040, 0.018, 0.004) * smoothstep(0.06, -0.01, d.y);
  gl_FragColor = vec4(c, 1.0);
}
