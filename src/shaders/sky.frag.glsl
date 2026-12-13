precision highp float;
varying vec3 vP;
uniform sampler2D tSky;
uniform float uTime;
uniform float uAz0;   // azimuth of the way we are looking, so the painted sky faces us
uniform float uAzSpan;
uniform float uElTop;

void main(){
  vec3 d = normalize(vP - cameraPosition);
  float az = atan(d.z, d.x) - uAz0;
  az = mod(az + 3.14159265, 6.2831853) - 3.14159265;
  float u = az / uAzSpan + 0.5;
  float v = 1.0 - asin(clamp(d.y, -1.0, 1.0)) / uElTop;
  vec3 c = texture2D(tSky, clamp(vec2(u, v), vec2(0.001), vec2(0.999))).rgb;
  // past the painted window, fall away into the dark
  float edge = smoothstep(0.02, 0.10, u) * smoothstep(0.98, 0.90, u) * smoothstep(1.15, 1.0, v);
  c *= edge;

  float below = smoothstep(0.005, -0.10, d.y);
  c = mix(c, c * 0.45 + vec3(0.008, 0.014, 0.030), below);
  c += vec3(0.085, 0.040, 0.008) * smoothstep(0.07, -0.01, d.y);
  // it is night: the painted sky is kept low and deep
  c = pow(c, vec3(1.25)) * 0.40;
  gl_FragColor = vec4(c, 1.0);
}
