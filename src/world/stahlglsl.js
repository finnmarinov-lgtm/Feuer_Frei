// Farbe der Materialien kasten und bau (stoffe.js), dieselbe Rechnung für das normale und das sparsame Material (simple.js).

/**
 * Blech mit Sicken. Das Farbbild trägt Werte: R Lack, G wie fest er sitzt, B Kratzer; uMakro die ganze Seite eines Containers:
 * R Rost, G Schmutz, B Schriftzug. Wo mehr Rost ist, als der Lack hält, liegt das Eisen frei: So entstehen aus einem
 * groben Bild scharfe, unregelmäßige Ränder.
 */
export const KASTEN_GLSL = /* glsl */ `
uniform sampler2D uMakro;
varying vec2 vAux;
vec3 kastenFarbe(vec3 det, vec3 ton) {
  vec3 mk = texture2D(uMakro, vAux).rgb;
  float hell = dot(ton, vec3(0.3, 0.59, 0.11)), lack = det.r * 1.28;
  vec3 c = mix(ton, vec3(hell * 1.15 + 0.02), 0.45 * (1.0 - mk.g)) * lack;
  vec3 schrift = hell > 0.34 ? vec3(0.035, 0.06, 0.13) : vec3(0.70, 0.69, 0.65);
  c = mix(c, schrift * lack, smoothstep(0.42, 0.58, mk.b) * smoothstep(0.02, 0.13, det.g));
  c = mix(c * mix(0.4, 1.08, mk.g), vec3(0.34, 0.33, 0.31), 0.4 * smoothstep(0.4, 0.8, det.b));
  float r = mk.r - det.g;
  vec3 rost = mix(vec3(0.27, 0.115, 0.045), vec3(0.115, 0.054, 0.032), smoothstep(0.02, 0.4, r)) * (0.55 + 0.6 * det.r);
  return mix(c, rost, smoothstep(-0.02, 0.035, r));
}`;

/**
 * Bauteile vom Blatt: Was dort grau ist, bekommt die Farbe aus tint, Rost, Holz, Pappe und Glas behalten ihre. Je heller, desto
 * bunter muss es dafür sein: Rostfahnen und die Ränder der Rostflecken sind nur angehaucht und blieben sonst als weiße
 * Flecken im dunklen Lack stehen.
 */
export const BAU_GLSL = /* glsl */ `
vec3 bauFarbe(vec3 t, vec3 ton) {
  float hoch = max(t.r, max(t.g, t.b)), tief = min(t.r, min(t.g, t.b));
  return t * mix(ton * 1.28, vec3(1.0), smoothstep(0.0, 0.2, (hoch - tief) / max(hoch, 0.01) - 0.10 - 0.38 * smoothstep(0.28, 0.55, hoch)));
}`;
