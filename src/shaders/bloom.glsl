precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 uDir;
uniform float uBright;
void main(){
  if (uBright > 0.5) {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = max(c.r, max(c.g, c.b));
    float k = smoothstep(0.70, 2.40, l);
    gl_FragColor = vec4(c * k, 1.0);
  } else {
    vec3 sum = vec3(0.0);
    float ws = 0.0;
    for (int i = -4; i <= 4; i++){
      float f = exp(-abs(float(i)) * 0.55);
      sum += texture2D(tDiffuse, vUv + uDir * float(i) * 1.7).rgb * f;
      ws += f;
    }
    gl_FragColor = vec4(sum / ws, 1.0);
  }
}