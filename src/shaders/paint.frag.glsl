precision highp float;
varying vec3 vP;
varying vec3 vN;
varying vec3 vV;
uniform float uTime;
uniform float uKind;
uniform float uDir;
uniform float uScale;
uniform float uEmis;
uniform float uGloss;
uniform float uBump;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uAmbient;
uniform vec3 uMoonDir;
uniform vec3 uMoonCol;
uniform vec3 uFog;
uniform vec3 uLPos[6];
uniform vec3 uLCol[6];
uniform float uLInt[6];
//COMMON

// one stroke: a long ellipse of paint, tapered at both ends, ragged down its sides,
// ridged where the bristles went. returns coverage and how thick the paint stands.
float dab(vec2 q, float len, float wid, float ang, float seed, out float relief, out float along){
  vec2 c = floor(q);
  vec2 f = fract(q) - 0.5;
  vec2 rnd = vec2(hash21(c + seed * 13.1), hash21(c + seed * 7.7 + 31.0));
  f -= (rnd - 0.5) * 0.55;
  float a = ang + (hash21(c * 1.31 + seed) - 0.5) * 1.15;
  vec2 r = rot2(f, a);
  float l = len * (0.55 + 0.85 * rnd.x);
  float w = wid * (0.72 + 0.60 * rnd.y);
  // the hand bows the stroke, most of all in its middle
  float bow = (hash21(c + seed * 3.7) - 0.5) * 0.9;
  r.y -= bow * w * (1.0 - (r.x / max(l, 1e-4)) * (r.x / max(l, 1e-4)));
  // taper: the stroke is narrower at its ends
  float s = clamp(r.x / max(l, 1e-4), -1.0, 1.0);
  float taper = sqrt(max(1.0 - s * s, 0.0));
  float rag = (vnoise(vec2(r.x * 30.0, r.y * 26.0 + c.x)) - 0.5) * 0.34;
  float e = 1.0 - length(vec2(r.x / max(l, 1e-4), r.y / max(w * taper, 1e-4))) * 0.55;
  float m = smoothstep(0.05, 0.55, e + rag * taper);
  along = s;
  relief = smoothstep(0.0, 0.75, e) * (0.55 + 0.45 * (0.5 + 0.5 * sin(r.y / max(w, 1e-3) * 5.0 + rnd.x * 6.28)));
  return m;
}

void main(){
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 t, b;
  if (abs(n.y) > 0.85) { t = vec3(1.0, 0.0, 0.0); b = vec3(0.0, 0.0, 1.0); }
  else { t = normalize(cross(vec3(0.0, 1.0, 0.0), n)); b = cross(n, t); }
  vec2 uv = vec2(dot(vP, t), dot(vP, b));
  float dist = length(vV);

  float bn = fbm(uv * 0.26 + uKind * 3.7);
  vec3 base = mix(uColA, uColB, smoothstep(0.18, 0.88, bn));

  float ang = uDir;
  if (ang < -0.5) ang = vnoise(uv * 0.5) * 3.14;
  if (uKind > 0.5 && uKind < 1.5) ang = 1.50 + (vnoise(uv * 0.9) - 0.5) * 1.5;   // stucco: upright, a little wild
  if (uKind > 1.5 && uKind < 2.5) ang = 0.30;
  if (uKind > 2.5 && uKind < 3.5) ang = 1.57;
  if (uKind > 3.5 && uKind < 4.5) ang = 1.57;

  // far away the whole canvas is one cloth of paint: big strokes carry it, then finer ones take over
  float w1 = smoothstep(3.5, 13.0, dist);
  float w2 = smoothstep(1.4, 5.5, dist) * (1.0 - smoothstep(10.0, 24.0, dist));
  vec3 under = (uKind < 0.5) ? base * 0.30 : base * 0.66;
  vec3 col = under;
  float hgt = 0.0;
  for (int i = 0; i < 3; i++){
    float sm = (uKind > 0.5 && uKind < 1.5) ? 1.45 : 1.0;
    float s = ((i == 0) ? (0.46 * uScale) : ((i == 1) ? (0.19 * uScale) : (0.055 * uScale))) * sm;
    float cover = (i == 0) ? w1 : ((i == 1) ? max(w2, 0.30) : 1.0);
    if (uKind < 0.5) {
      cover = (i == 0) ? w1 * 0.10 : ((i == 1) ? max(w2, 0.60) : 1.0);
    }
    float seed = float(i) * 19.0 + uKind * 3.0;
    float relief, along;
    float dl = (uKind < 0.5) ? 1.45 : 4.8;
    float dw = (uKind < 0.5) ? 1.00 : 0.36;
    float m = dab(uv / s + seed, dl, dw, ang, seed, relief, along);
    vec3 sc = base * (0.94 + 0.11 * hash21(floor(uv / s) + float(i) * 17.0));
    sc *= 0.93 + 0.20 * relief;
    if (uKind < 0.5) {
      // every stone a colour the lamps can find, and wet enough to catch them
      float hsh = hash21(floor(uv / s) + float(i) * 17.0);
      sc *= mix(vec3(1.0), vec3(1.30, 1.08, 0.82), hsh);
      sc *= mix(vec3(0.45, 0.52, 0.78), vec3(1.06), smoothstep(0.10, 0.80, relief));
    }
    sc += vec3(0.055, 0.045, 0.020) * smoothstep(0.60, 1.0, relief);
    col = mix(col, sc, clamp(m * cover, 0.0, 1.0));
    hgt += m * cover * (1.0 - float(i) * 0.22);
  }

  // canvas weave, and the breath of a hand across it
  col *= 0.94 + 0.12 * fbm(uv * 26.0);
  col *= 0.96 + 0.09 * vnoise(uv * 4.5);

  // the paint stands off the ground: each stroke catches the lamp on its ridge
  vec3 dpdx = dFdx(vP);
  vec3 dpdy = dFdy(vP);
  vec3 sn = cross(dpdx, dpdy);
  sn = normalize(dot(sn, n) < 0.0 ? -sn : sn);
  vec3 nl = normalize(sn - (dpdx * dFdx(hgt) + dpdy * dFdy(hgt)) * 0.012 * uBump);
  n = normalize(mix(n, dot(nl, n) < 0.0 ? -nl : nl, 0.85));

  vec3 irr = uAmbient;
  for (int i = 0; i < 6; i++){
    vec3 L = uLPos[i] - vP;
    float d2 = dot(L, L);
    L *= inversesqrt(d2 + 1e-4);
    float ndl = max(dot(n, L), 0.0);
    irr += uLCol[i] * (uLInt[i] / (1.0 + 0.85 * d2)) * (0.16 + 0.84 * ndl);
  }
  irr += uMoonCol * (0.28 + 0.72 * max(dot(n, uMoonDir), 0.0));

  // under the awning: the top of the wall is in the cloth's shadow
  if (uKind > 0.5 && uKind < 1.5) {
    irr *= mix(0.34, 1.0, smoothstep(4.8, 2.4, vP.y));
  }
  if (uKind > 1.5 && uKind < 2.5) {
    irr *= 1.0 + 0.35 * smoothstep(2.6, 3.6, vP.y);
  }

  vec3 lit = col * irr;

  if (uKind < 0.5) {
    vec3 h = reflect(-vV, n);
    float sp = pow(max(dot(h, uMoonDir), 0.0), 7.0);
    lit += vec3(0.30, 0.40, 0.70) * sp * uGloss * 0.55;
  }

  lit += base * uEmis * (1.5 + 0.05 * sin(uTime * 3.0));

  float fogk = smoothstep(22.0, 110.0, dist) * 0.80;
  lit = mix(lit, uFog, fogk);
  gl_FragColor = vec4(lit, 1.0);
}
