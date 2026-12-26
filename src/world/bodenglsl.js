import { FARBE, KARTE } from './bodenkarte.js';

// GLSL-Bausteine des Inselbodens, gemeinsam für boden.js (normales Material), simple.js ("Sehr niedrig") und gras.js
// (die Halme nehmen dieselben Farben und wachsen auf dem Dorfplatz nur in den Fugen).

/** Kantenlänge der Texturen in Metern (blender/wiese.py): Wiese und Wege, Pflaster */
export const KACHEL = 2.4;
export const PFLASTER = 4;

/** Dorfplatz und der Streifen vor der Kirche: [x0, x1, z0, z1]; der Streifen reicht unter den Platz und unter die Kirche */
export const PLATZ = [[-10, 10, -15, 5], [-2.4, 2.4, -19, -12]];

const f = (v) => v.toFixed(7);
export const v3 = (c) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;

/** Farbe der Wiese: 0 saftig, 0,5 oliv, 1 strohig */
export const WIESE_GLSL = /* glsl */ `
vec3 wiesenFarbe(float t) {
  return t < 0.5 ? mix(${v3(FARBE.saft)}, ${v3(FARBE.mittel)}, t * 2.0) : mix(${v3(FARBE.mittel)}, ${v3(FARBE.stroh)}, t * 2.0 - 1.0);
}`;

/**
 * Boden für die beiden schwachen Stufen: zwei Texturen statt sechs. uNah enthält in einem Bild die Halme (rot), den Kies
 * (grün), beide schon im Licht der Sonne, und wie hoch die Büschel stehen (blau). Etwas schärfer abgetastet als üblich
 * (-0,7), sonst verschwimmt der flach gesehene Boden ohne die teure Filterung schon nach wenigen Metern.
 */
export const BODEN_EINFACH = /* glsl */ `
uniform sampler2D uKarteA;
uniform sampler2D uNah;
float bLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Farbe der Karte so verschieben, wie sich Wiese und Erde hier wirklich mischen (kc statt des mittleren Anteils)
vec3 bFarbe(vec4 A, float kc, vec3 wiese, vec3 erde) {
  return max(A.rgb + (kc - A.a) * (erde - wiese), A.rgb * 0.5);
}
vec3 bodenNah(vec2 p) {
  vec4 A = texture2D(uKarteA, p * ${f(1 / KARTE.span)} + 0.5);
  vec3 d = texture2D(uNah, vec2(p.x, -p.y) * ${f(1 / KACHEL)}, -0.7).rgb;
  // am Rand kahler Stellen halten sich die Büschel länger als die Lücken dazwischen
  float kc = smoothstep(0.36, 0.64, A.a + (0.5 - d.b) * 0.95 * (1.0 - abs(2.0 * A.a - 1.0)));
  float g = d.r * 2.0;
  // ohne die vielen trockenen Spitzen der Halme wäre die Wiese hier satter als auf den hohen Stufen: etwas Stroh dazu
  vec3 gras = g * mix(vec3(0.96, 0.98, 0.93), vec3(1.13, 1.0, 1.12), clamp(g * 0.8 - 0.25, 0.0, 1.0));
  return bFarbe(A, kc, ${v3(FARBE.mittel)}, ${v3(FARBE.erde.map((v, i) => (v + FARBE.weg[i]) / 2))}) * mix(gras, vec3(d.g * 2.0), kc);
}`;

/**
 * Platten des Dorfplatzes. In uPlatten steht für jede Platte ihre Mitte (1/128 Kachel) und ihr Halbmesser, bei Fugen die der
 * nächsten Platte. So bekommt jede Platte ihren eigenen Zufall, obwohl sich das Bild alle 4 m wiederholt, und am Rand
 * des Platzes fehlen immer ganze Platten statt einer geraden Kante.
 */
export const PLATTEN_GLSL = /* glsl */ `
uniform sampler2D uPlatten;
// zwei Rechtecke, in denen Platten liegen: x0, x1, z0, z1
uniform vec4 uPlatz[2];
float imRechteck(vec2 p, vec4 r) { return min(min(p.x - r.x, r.y - p.x), min(p.y - r.z, r.w - p.y)); }
// Abstand zum Rand des Platzes (m), innen positiv
float platzInnen(vec2 p) { return max(imRechteck(p, uPlatz[0]), imRechteck(p, uPlatz[1])); }
// Zufall der Platte an dieser Stelle (0 bis 1); -2: Fuge; -1: hier liegt keine, der Boden darunter ist zu sehen
float platte(vec2 p) {
  vec2 uv = vec2(p.x, -p.y) * ${f(1 / PFLASTER)};
  vec3 q = floor(texture2D(uPlatten, uv).rgb * 255.0 + 0.5);
  vec2 z = q.rg - 64.0 + 128.0 * floor(uv);
  float h = fract(sin(dot(z, vec2(12.9898, 78.233))) * 43758.5453);
  float e = platzInnen(vec2(z.x, -z.y) * ${f(PFLASTER / 128)}) - mod(q.b, 128.0) * ${f(1 / 127)};
  if (e < 0.0 || (e < 0.8 && fract(h * 7.13) < 0.42) || fract(h * 17.7) < 0.012) return -1.0;
  return q.b < 127.5 ? -2.0 : h;
}`;

/** Pflaster mit eigenem Ton je Platte (bild: Farbe der Kachel, weit: Abstand zur Kamera); verwirft Stellen ohne Platte */
export const PFLASTER_EINFACH = /* glsl */ `
${PLATTEN_GLSL}
vec3 pflasterNah(sampler2D bild, vec2 p, float weit, out float h) {
  vec3 c = texture2D(bild, vec2(p.x, -p.y) * ${f(1 / PFLASTER)}).rgb;
  h = platte(p);
  if (h < 0.0 && h > -1.5) discard;
  vec3 ton = (0.80 + 0.36 * h) * mix(vec3(0.96, 1.0, 1.06), vec3(1.07, 1.0, 0.87), fract(h * 5.7));
  // in der Ferne sind die Platten kleiner als ein Bildpunkt: dort würden die Töne flimmern
  return h < 0.0 ? c : c * mix(ton, vec3(1.0), 0.75 * smoothstep(9.0, 26.0, weit));
}`;
