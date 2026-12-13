precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform float uExposure;
uniform float uTime;

vec3 aces(vec3 x){
  float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main(){
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  c += texture2D(tBloom, vUv).rgb * 0.85;
  c *= uExposure;
  c = aces(c);
  c = pow(c, vec3(1.0 / 2.2));

  // cool in the dark, warm where the lamps are
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c * vec3(0.90, 0.96, 1.10), c * vec3(1.07, 1.02, 0.93), smoothstep(0.12, 0.75, l));
  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.06);

  // vignette, and a breath of grain so it reads as paint on a wall
  vec2 p = vUv - 0.5;
  c *= 1.0 - dot(p, p) * 0.62;
  float g = fract(sin(dot(vUv * vec2(1273.0, 951.0) + uTime, vec2(12.9898, 78.233))) * 43758.5453);
  c += (g - 0.5) * 0.018;
  gl_FragColor = vec4(c, 1.0);
}
