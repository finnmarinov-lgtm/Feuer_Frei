// Farbe der verputzten Wände (Material kalk in stoffe.js), für das normale und das sparsame Material (simple.js) dieselbe
// Rechnung. vAux.x: wie viel Putz hier ab ist (0 bis 1; 1 = Mauer ohne Putz), vAux.y: wie schmutzig die Wand ist.
// uHaft sagt je Stelle, wie fest der Putz sitzt: So entstehen aus wenigen Eckpunkten unregelmäßige, scharfe Ränder.

export const WAND_FRAG_PARS = /* glsl */ `
// darunter fehlen nur einzelne Krümel: die lässt die sparsame Oberfläche weg und spart das Nachschlagen
#ifdef SIMPLE_MAP
#define PUTZ_AB 0.03
#else
#define PUTZ_AB 0.004
#endif
uniform sampler2D uHaft;
uniform sampler2D uBruch;
varying vec2 vAux;
// Anteil Bruchstein an diesem Bildpunkt (braucht auch das Relief)
float wandStein;
vec3 wandFarbe(vec3 putz, vec2 uv, vec3 ton) {
  float hell = dot(putz, vec3(0.3, 0.59, 0.11)) * 1.38;
  // Schmutz folgt den Laufspuren und Flecken im Putz: helle Stellen bleiben heller
  vec3 c = putz * 1.24 * ton * mix(vec3(1.0), vec3(0.66, 0.6, 0.51) * hell * hell, vAux.y);
  wandStein = 0.0;
  if (vAux.x > PUTZ_AB) {
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    float ab = vAux.x > 0.995 ? 1.0 : vAux.x - textureGrad(uHaft, uv, dx, dy).r;
    wandStein = smoothstep(-0.008, 0.008, ab);
    // Bruchkante: frischer Putz am Rand, darunter liegt der Stein im Schatten der Kante
    c *= 1.0 + 0.12 * smoothstep(-0.05, -0.012, ab);
    if (wandStein > 0.0) {
      vec3 s = textureGrad(uBruch, uv, dx, dy).rgb * (vAux.x > 0.995 ? ton : vec3(1.12, 1.08, 1.02));
      c = mix(c, s * mix(0.55, 1.0, smoothstep(0.0, 0.07, ab)) * mix(1.0, 0.8, vAux.y), wandStein);
    }
  }
  return c;
}`;

export const WAND_NORMAL = /* glsl */ `
  if (wandStein > 0.0) {
    // Relief des Bruchsteins (Blau im Bild ist seine Höhe, daher die dritte Richtung aus den ersten beiden)
    vec3 sn = vec3(textureGrad(uBruchNor, vNormalMapUv, dFdx(vNormalMapUv), dFdy(vNormalMapUv)).xy * 2.0 - 1.0, 0.0);
    sn.z = sqrt(max(0.05, 1.0 - dot(sn.xy, sn.xy)));
    normal = normalize(mix(normal, normalize(tbn * sn), wandStein));
  }`;

export const WAND_FARBE = '  albedo = wandFarbe(tex.rgb, vUvS, vBase.rgb);';
