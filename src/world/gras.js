import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { plattenTextur, platzWerte } from './boden.js';
import { PLATTEN_GLSL, WIESE_GLSL, v3 } from './bodenglsl.js';
import { FARBE, KARTE } from './bodenkarte.js';
import { laubTextur } from './laub.js';
import { LIGHT } from './simple.js';
import { WIND, WIND_GLSL } from './wind.js';

// Wiese der Insel: Halme, Blumen und Kräuter, Steinchen und Laub am Boden (seit 23.12.2026, neu am 25.12.2026). Alles
// liegt fest in der Welt, gezeichnet wird aber nur, was vor der Kamera steht: Jedes Büschel hat einen Platz in einer
// Kachel, und der Vertex-Shader rückt es um ganze Kacheln dorthin, wo die Kamera gerade ist. So reicht ein Zeichenaufruf
// je Sorte für die ganze Insel, und am Prozessor kostet es nichts.
//
// Jedes Büschel hat dabei seine eigene Kachelgröße, von wenigen Metern bis weit in die Ferne. Vorn stehen die Halme
// dadurch dicht und werden nach hinten immer weniger, ohne dass man irgendwo einen Rand sieht. Wo was wächst und in
// welcher Farbe, steht in der Bodenkarte (bodenkarte.js), aus der auch der Boden seine Farbe hat. Licht und Schatten
// rechnet der Eckpunkt, pro Bildpunkt bleibt fast nichts.
//
// Alles bleibt unter 35 cm: Niemand kann sich darin verstecken, sonst wäre man mit wenig Grafik im Vorteil.

// je Grafikstufe. halme: ein oder zwei Netze (vorn fein, hinten grob) aus [Büschel, Halme im Büschel, Abschnitte je Halm,
// kleinste Kachel, größte Kachel (m), halbe Breite eines Halms (m)]; kraut: Blumen, Ähren, Klee, Laub (Bilder aus dem
// Atlas); steine
export const GRASS = {
  sehrniedrig: { halme: [[820, 5, 2, 8, 15, 0.0082], [1200, 4, 1, 15, 34, 0.0092]] },
  niedrig: { halme: [[4200, 6, 2, 8.5, 19, 0.0062], [6600, 5, 1, 19, 58, 0.0074]], kraut: 1300, krautL: [10, 44], steine: 300 },
  mittel: { halme: [[7400, 6, 2, 8.5, 20, 0.0053], [10800, 5, 1, 20, 68, 0.0062]], kraut: 2200, krautL: [10, 56], steine: 560 },
  hoch: { halme: [[19000, 7, 3, 8, 21, 0.0042], [30000, 6, 2, 21, 95, 0.0046]], kraut: 5200, krautL: [10, 80], steine: 1300 },
  ultra: { halme: [[46000, 7, 3, 8, 24, 0.0036], [58000, 7, 2, 24, 135, 0.0042]], kraut: 9000, krautL: [10, 110], steine: 2600 },
};

const KOPF = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
${WIND_GLSL}
${WIESE_GLSL}
${PLATTEN_GLSL}
// Platz in der Kachel (0 bis 1), Größe der Kachel (0 klein, 1 groß), Zufall
attribute vec4 spot;
uniform sampler2D uKarteA;
uniform sampler2D uKarteB;
uniform sampler2D uSonne;
uniform vec2 uCam;
uniform vec2 uVor;
uniform vec2 uL;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmb0;
uniform vec3 uAmbX;
uniform vec3 uAmbY;
uniform vec3 uAmbZ;
uniform vec3 uGlare;
#if NUM_DIR_LIGHTS > 1
struct DirectionalLight { vec3 direction; vec3 color; };
uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
#endif
float zufall(float s) { return fract(s * 57.31 + spot.x * 13.7 + spot.y * 7.9); }
// Wo steht dieses Stück gerade? Liefert, wie weit es ausgewachsen ist (am Rand seiner Kachel 0)
float stelle(out vec2 p) {
  float L = uL.x * pow(uL.y / uL.x, spot.z);
  vec2 at = uCam + uVor * L * 0.34;
  p = at + (fract(spot.xy - at / L + 0.5) - 0.5) * L;
  vec2 rim = abs(p - at) / (L * 0.5);
  return 1.0 - smoothstep(0.74, 1.0, max(rim.x, rim.y));
}
vec2 aufKarte(vec2 p) { return p * ${(1 / KARTE.span).toFixed(8)} + 0.5; }
// nicht im Bild (hinter der Kamera oder seitlich daneben): gar nicht erst weiterrechnen
bool draussen(vec2 p) {
  vec3 c = (viewMatrix * vec4(p.x, 0.12, p.y, 1.0)).xyz;
  return c.z > 0.5 || abs(c.x) * projectionMatrix[0][0] > 0.7 - c.z;
}
// Wolkenschatten wie in look.js (dort im Bildpunkt, hier im Eckpunkt)
float wolken(vec2 p) {
  p += 0.55 * sin(p.yx * 1.31 + vec2(1.7, 4.2));
  float n = sin(p.x * 1.07 + 0.6) * sin(p.y * 0.93 + 2.1) + 0.5 * sin(p.x * 2.3 + p.y * 1.7) * sin(p.y * 2.9 - p.x * 0.8 + 1.0);
  return smoothstep(-0.05, 0.75, n);
}
// Wie viel Sonne am Boden ankommt (_sonnenKarte), dazu die ziehenden Wolken aus look.js
float sonne(vec3 p) {
  float s = textureLod(uSonne, aufKarte(p.xz), 0.0).r;
  #if NUM_DIR_LIGHTS > 1 && NUM_DIR_LIGHT_SHADOWS > 1
  vec3 w = directionalLights[1].color;
  if (w.z > 0.0) s *= 1.0 - w.z * wolken((directionalShadowMatrix[1] * vec4(p, 1.0)).xy * vec2(4.4, 3.2) + w.xy);
  #endif
  return s;
}
// Himmelslicht und Sonne auf eine Fläche mit Normale n
vec3 licht(vec3 n, float ao, float sh) {
  float s = max(0.0, dot(n, uSunDir));
  return max(vec3(0.0), uAmb0 + uAmbX * n.x + uAmbY * n.y + uAmbZ * n.z + uGlare * s) * ao + uSunColor * (s * sh);
}
#define NICHTS { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
`;

const ENDE = /* glsl */ `
  vec4 mvPosition = viewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
`;

const HALM_VERT = /* glsl */ `
${KOPF}
// Halm im Büschel: Richtung, Zufall
attribute vec2 halm;
uniform float uBreit;
varying vec3 vCol;
void main() {
  vCol = vec3(0.0);
  vec2 p;
  float da = stelle(p);
  if (da < 0.02 || draussen(p)) NICHTS
  vec4 B = texture2D(uKarteB, aufKarte(p));
  // wird es dünner, fallen die Büschel nacheinander weg, statt dass alle schrumpfen
  float wuchs = da * smoothstep(spot.w * 0.5, spot.w * 0.5 + 0.14, B.g);
  if (wuchs < 0.03) NICHTS
  // auf dem Dorfplatz nur in den Fugen und wo Platten fehlen
  float fuge = step(0.0, platzInnen(p));
  if (fuge > 0.5 && platte(p) >= 0.0) NICHTS
  vec4 A = texture2D(uKarteA, aufKarte(p));
  float h1 = zufall(spot.w), h2 = zufall(spot.w * 3.7 + 1.3), r = halm.y, r2 = fract(halm.y * 7.31 + h1), t = position.y;
  float weit = distance(vec3(p.x, 0.0, p.y), cameraPosition);
  // Stoppelfeld (bodenkarte.js: ganz trocken): kurz und steif
  float stoppel = step(0.985, B.r);
  // Flecken mit hohen, trockenen Halmen zwischen kurzem Rasen, dazu an Mauern und Wegrändern
  float fleck = sin(p.x * 0.41 + 1.7 * sin(p.y * 0.33)) * sin(p.y * 0.37 + 1.3 * sin(p.x * 0.29));
  float hoch = step(h1, clamp(0.05 + 0.30 * B.r + 0.26 * fleck + 0.45 * smoothstep(0.74, 0.95, B.g), 0.0, 0.65)) * (1.0 - fuge) * (1.0 - stoppel);
  float h = mix(mix(0.07, 0.155, h2), mix(0.18, 0.31, h2), hoch) * mix(0.72, 1.1, smoothstep(0.35, 1.0, B.g)) * mix(0.6, 1.0, r);
  h = mix(h, mix(0.08, 0.14, r2), stoppel) * (1.0 - 0.45 * fuge) * wuchs;
  // Fuß im Büschel, weiter weg breiter verteilt
  float a = (halm.x + h2) * 6.2832;
  float streu = mix(0.105, 0.06, hoch) * (1.0 + 0.045 * weit) * (0.25 + 0.75 * r2);
  vec2 fuss = p + vec2(cos(a * 1.7 + 2.0), sin(a * 1.7 + 2.0)) * streu;
  // gebogen: unten steil, oben neigt sich die Spitze
  vec2 weg = vec2(cos(a), sin(a));
  float neig = h * mix(mix(0.3, 0.95, r2), 0.28, hoch) * (1.0 - 0.75 * stoppel);
  vec3 pos = vec3(fuss.x + weg.x * neig * t * t, h * t * (1.0 - 0.2 * t * mix(1.0, 0.3, hoch)), fuss.y + weg.y * neig * t * t);
  // Breite quer zum Blick, etwas verdreht; in der Ferne breiter, sonst flimmern sie. Hohe Halme tragen oben eine Ähre
  vec2 zu = normalize(uCam - fuss + 0.001), quer = vec2(-zu.y, zu.x);
  vec2 eigen = vec2(-weg.y, weg.x);
  quer = normalize(quer + eigen * 0.55 * sign(dot(quer, eigen)));
  float breit = uBreit * (0.75 + 0.5 * r) * (1.0 + 0.075 * weit) * (1.0 - t * sqrt(t));
  breit *= mix(1.0, 0.5 + 1.7 * smoothstep(0.5, 0.72, t) * step(t, 0.95), hoch);
  pos.xz += quer * position.x * breit;
  vec3 wind = windAt(vec3(p.x, 0.0, p.y), h * 0.75 * t * t, h1);
  pos += wind;
  // Farbe: wie der Boden darunter, von Büschel zu Büschel etwas grüner oder trockener
  vec3 gras = wiesenFarbe(clamp(B.r + (h1 - 0.5) * 0.34 + hoch * 0.3, 0.0, 1.0));
  gras = mix(gras, A.rgb, mix(0.4, 0.92, smoothstep(8.0, 45.0, weit)) * (1.0 - A.a) * (1.0 - 0.6 * hoch));
  gras *= 0.84 + 0.34 * r2;
  float nah = 1.0 - smoothstep(7.0, 34.0, weit);
  float ao = mix(1.0, mix(0.4, 1.0, smoothstep(0.0, 0.75, t)), nah);
  gras *= mix(1.0, mix(0.72, 1.22, t), 0.35 + 0.65 * nah);
  gras = mix(gras, ${v3(FARBE.stroh)}, 0.3 * t * t * step(0.6, r));
  vec3 n = normalize(vec3(-weg.x * 0.3 + quer.x * position.x * 0.45, 1.0, -weg.y * 0.3 + quer.y * position.x * 0.45));
  float sh = sonne(pos + vec3(0.0, 0.03, 0.0));
  vec3 V = normalize(pos - cameraPosition);
  // gegen die Sonne leuchten die Halme: Licht scheint durch
  float gegen = pow(max(0.0, dot(V, uSunDir)), 3.0);
  // Böen: niedergedrückte Spitzen zeigen ihre helle Seite, so läuft eine Welle durch die Wiese
  float boe = 1.0 + 0.3 * t * (windGust(p) - 0.5) * nah;
  vCol = gras * licht(n, ao, sh) * boe + gras * vec3(1.2, 1.15, 0.55) * uSunColor * (sh * t * (0.16 + 1.5 * gegen));
  ${ENDE}
}`;

const EINFACH_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vCol;
void main() {
  gl_FragColor = vec4(vCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const KRAUT_VERT = /* glsl */ `
${KOPF}
varying vec3 vCol;
varying vec2 vUvK;
void main() {
  vCol = vec3(0.0);
  vUvK = vec2(0.0);
  vec2 p;
  float da = stelle(p);
  if (da < 0.02 || draussen(p)) NICHTS
  vec4 B = texture2D(uKarteB, aufKarte(p));
  vec4 A = texture2D(uKarteA, aufKarte(p));
  float h1 = zufall(spot.w), h2 = zufall(spot.w * 3.7), h3 = zufall(spot.w * 9.1);
  float bunt = B.b * 2.0 - 1.0;
  float weit = distance(vec3(p.x, 0.0, p.y), cameraPosition);
  if (B.r > 0.9 && B.g < 0.02) NICHTS
  float zelle = -1.0, liegt = 0.0;
  float fuge = step(0.0, platzInnen(p));
  if (fuge > 0.5 && platte(p) >= 0.0) NICHTS
  // Blumen in Gruppen: in einem Fleck überwiegt eine Art
  vec2 g = floor(p / 11.0 + 0.8 * sin(p.yx * 0.33));
  float art = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453);
  float sandig = smoothstep(0.82, 0.9, B.a);
  if (bunt < -0.12) {
    if (h1 < -bunt * 0.9) {
      liegt = 1.0;
      zelle = h2 < 0.08 ? 13.0 : (A.r > A.g * 1.32 ? 14.0 : 12.0);
    }
  } else if (B.g > 0.12 && B.r < 0.985) {
    if (h1 < bunt * 0.95) {
      zelle = art < 0.32 ? (h2 < 0.5 ? 0.0 : 1.0) : art < 0.56 ? 2.0 : art < 0.70 ? 3.0 : art < 0.88 ? 4.0 : 5.0;
      if (h3 > 0.72) zelle = h2 < 0.35 ? 2.0 : h2 < 0.6 ? 4.0 : h2 < 0.7 ? 0.0 : 15.0;
    } else if (sandig > 0.4) zelle = 8.0;
    else if (h1 > 0.3) zelle = B.r > 0.5 ? (h2 < 0.2 ? 6.0 : h2 < 0.32 ? 7.0 : h2 < 0.36 ? 2.0 : 15.0) : (h2 < 0.24 ? 5.0 : h2 < 0.36 ? 11.0 : h2 < 0.44 ? 4.0 : h2 < 0.47 ? 6.0 : 15.0);
  }
  if (zelle < 0.0) NICHTS
  float wuchs = da * mix(smoothstep(0.1, 0.35, B.g), 1.0, liegt);
  float s = 0.4 * mix(0.68, 0.9, h3) * (1.0 - 0.5 * fuge);
  vec2 ecke = position.xy;
  vec3 pos;
  vec3 n = vec3(0.0, 1.0, 0.0);
  if (liegt > 0.5) {
    float w = h3 * 6.2832;
    vec2 q = mat2(cos(w), sin(w), -sin(w), cos(w)) * vec2(ecke.x, ecke.y - 0.5) * s * (0.8 + 0.5 * h1) * wuchs;
    pos = vec3(p.x + q.x, 0.012 + 0.01 * h2, p.y + q.y);
  } else {
    vec2 zu = normalize(uCam - p + 0.001), quer = vec2(-zu.y, zu.x);
    float seite = h2 < 0.5 ? 1.0 : -1.0;
    pos = vec3(p.x, -0.01, p.y);
    pos.xz += quer * ecke.x * s * seite * mix(0.6, 1.0, wuchs) - zu * ecke.y * s * 0.12;
    pos.y += ecke.y * s * wuchs;
    pos += windAt(vec3(p.x, 0.0, p.y), s * 0.42 * ecke.y * ecke.y, h1);
    n = normalize(vec3(zu.x * 0.35, 1.0, zu.y * 0.35));
  }
  vUvK = (vec2(mod(zelle, 4.0), floor(zelle / 4.0)) + vec2(ecke.x + 0.5, 1.0 - ecke.y) * 0.98 + 0.01) * 0.25;
  float sh = sonne(pos + vec3(0.0, 0.05, 0.0));
  vec3 V = normalize(pos - cameraPosition);
  float gegen = pow(max(0.0, dot(V, uSunDir)), 3.0) * (1.0 - liegt);
  // weiter weg heller am Fuß und in der Farbe des Bodens: Sonst stehen die Büschel als dunkle Punkte auf der trockenen Wiese
  float fern = smoothstep(2.0, 20.0, weit);
  float ao = mix(mix(0.5 + 0.35 * fern, 1.0, smoothstep(0.0, 0.45, ecke.y)), 1.0, liegt);
  vCol = (licht(n, ao, sh) + uSunColor * (sh * ecke.y * (0.12 + 0.9 * gegen))) * mix(1.0, 0.85, liegt);
  // Mohn leuchtet sonst greller als alles andere im Bild
  if (zelle < 1.5) vCol *= 0.8;
  // Ähren: im Bild hell wie Stroh in der Sonne, zwischen den Halmen fielen sie sonst als weiße Zacken auf
  if (zelle > 5.5 && zelle < 7.5) vCol *= mix(vec3(0.40, 0.42, 0.34), vec3(0.72, 0.68, 0.60), fract(h3 * 5.3));
  // reine Grasbüschel in der Farbe der Wiese ringsum (die im Bild ist frisch grün)
  if (zelle > 14.5) vCol *= mix(wiesenFarbe(clamp(B.r + (h1 - 0.5) * 0.3, 0.0, 1.0)), A.rgb, mix(0.65, 1.0, fern) * (1.0 - A.a)) / vec3(0.150, 0.172, 0.062) * (1.45 + 0.35 * fern);
  // Strandhafer: von der Sonne gebleicht
  if (zelle > 7.5 && zelle < 8.5) vCol *= mix(vec3(1.35, 1.25, 0.95), vec3(1.9, 1.65, 1.15), fern);
  ${ENDE}
}`;

const KRAUT_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uAtlas;
varying vec3 vCol;
varying vec2 vUvK;
void main() {
  vec4 c = texture2D(uAtlas, vUvK);
  #ifdef WEICH
  // Kanten glätten (alphaToCoverage): Übergang auf einen Bildpunkt strecken
  c.a = (c.a - 0.4) / max(fwidth(c.a), 0.0001) + 0.5;
  if (c.a < 0.02) discard;
  #else
  if (c.a < 0.4) discard;
  c.a = 1.0;
  #endif
  gl_FragColor = vec4(c.rgb * vCol, c.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const STEIN_VERT = /* glsl */ `
${KOPF}
varying vec3 vCol;
void main() {
  vCol = vec3(0.0);
  vec2 p;
  float da = stelle(p);
  // ab hier fällt der Strand zum Meer ab, dort schwebten die Steinchen über dem Wasser
  if (da < 0.02 || draussen(p) || length(p) > 108.0) NICHTS
  vec4 B = texture2D(uKarteB, aufKarte(p));
  vec4 A = texture2D(uKarteA, aufKarte(p));
  float h1 = zufall(spot.w), h2 = zufall(spot.w * 3.7), h3 = zufall(spot.w * 9.1), d = min(B.a * 5.0, 4.0);
  // am Wegrand und auf nackter Erde, selten in der Wiese, nicht in der Fahrspur und kaum am Strand
  float hier = 0.12 + 0.75 * smoothstep(0.1, 0.5, A.a) + 0.5 * smoothstep(1.4, 2.0, d) * (1.0 - smoothstep(2.6, 3.6, d));
  hier *= smoothstep(0.1, 0.5, abs(d - 0.95)) * (1.0 - 0.8 * smoothstep(0.82, 0.95, B.a));
  if (h1 > hier || (B.r > 0.9 && B.g < 0.02) || (A.a < 0.05 && B.g < 0.05) || (platzInnen(p) > 0.0 && platte(p) >= 0.0)) NICHTS
  // viele kleine, wenige große (höchstens 12 cm breit)
  float r = mix(0.011, 0.058, h2 * h2 * h2) * da;
  float w = h3 * 6.2832;
  mat3 dreh = mat3(cos(w), 0.0, -sin(w), 0.0, 1.0, 0.0, sin(w), 0.0, cos(w));
  vec3 form = vec3(1.0, 0.45 + 0.35 * h1, 0.65 + 0.4 * h3);
  vec3 v = position * (1.0 + 0.22 * sin(position.yzx * 3.1 + h2 * 40.0));
  vec3 pos = dreh * (v * form) * r + vec3(p.x, r * 0.12, p.y);
  vec3 n = normalize(dreh * (position / form));
  vec3 farbe = mix(vec3(0.40, 0.355, 0.29), vec3(0.56, 0.52, 0.45), h3) * (0.75 + 0.4 * fract(h2 * 9.0));
  vCol = farbe * licht(n, 0.55 + 0.45 * smoothstep(-0.4, 0.5, position.y), sonne(pos + n * 0.03));
  ${ENDE}
}`;

// Feste Schattenkarte auf den Boden der Insel gelegt, von oben gesehen
const SONNE_FRAG = /* glsl */ `
uniform highp sampler2DShadow uSchatten;
uniform mat4 uZurKarte;
uniform float uAbstand;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * ${KARTE.span.toFixed(1)};
  vec3 c = (uZurKarte * vec4(p.x, 0.12, p.y, 1.0)).xyz;
  c.z += uAbstand;
  float s = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 o = (vec2(float(i % 3), float(i / 3)) - 1.0) * 0.11;
    s += textureLod(uSchatten, c + (uZurKarte * vec4(o.x, 0.0, o.y, 0.0)).xyz, 0.0);
  }
  gl_FragColor = vec4(s / 9.0, 0.0, 0.0, 1.0);
}`;

/** ein Büschel: je Halm ein Streifen mit teile Abschnitten; position = (Seite, Höhe 0 bis 1, 0), halm = (Richtung, Zufall) */
function bueschel(je, teile) {
  const pos = [], halm = [], idx = [];
  // Abschnitte: unten lang, zur Spitze hin kürzer (dort biegt sich der Halm)
  const stufen = [[0], [0, 0.55], [0, 0.42, 0.75], [0, 0.32, 0.6, 0.83]][teile - 1];
  for (let i = 0; i < je; i++) {
    const base = pos.length / 3, h = [i / je + 0.07 * (i % 3), ((i * 0.618 + 0.35) % 1)];
    for (const t of stufen) {
      pos.push(-1, t, 0, 1, t, 0);
      halm.push(...h, ...h);
    }
    pos.push(0, 1, 0);
    halm.push(...h);
    for (let k = 0; k < teile; k++) {
      const a = base + k * 2;
      if (k === teile - 1) idx.push(a, a + 1, a + 2);
      else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return { pos, halm, idx };
}

const zufallsReihe = (seed) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

export class Grass {
  constructor(game) {
    this.g = game;
    this.meshes = {};
    this.mapId = null;
    this.level = null;
    this.on = false;
  }

  /** Netz mit n Plätzen: kleine Kacheln zuerst, dann verdecken die nahen Halme die fernen, bevor diese gerechnet werden */
  _geometry(n, { pos, halm, idx }, seed) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (halm) geo.setAttribute('halm', new THREE.Float32BufferAttribute(halm, 2));
    geo.setIndex(idx);
    const spot = new Float32Array(n * 4), r = zufallsReihe(seed);
    for (let i = 0; i < n; i++) spot.set([r(), r(), (i + 0.5) / n, r()], i * 4);
    geo.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4));
    geo.instanceCount = n;
    return geo;
  }

  _mesh(key, vert, frag, extra = {}) {
    if (this.meshes[key]) return this.meshes[key];
    const mat = new THREE.ShaderMaterial({
      name: key,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        ...LIGHT, ...WIND, ...this.u, uL: { value: new THREE.Vector2(9, 40) }, uBreit: { value: 0.005 }, ...extra,
      },
      vertexShader: vert, fragmentShader: frag, lights: true, fog: true, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    // unter diesem Namen lässt die Umgebungsverdeckung alles hier aus (renderer.js)
    m.name = 'Gras';
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    m.visible = false;
    // vor dem Boden zeichnen: Was die Halme verdecken, muss der teurere Boden nicht mehr rechnen
    m.renderOrder = -1;
    this.g.scene.add(m);
    return (this.meshes[key] = m);
  }

  /** nach einem Kartenwechsel oder neuer Grafikstufe */
  refresh(level) {
    const cfg = GRASS[level], karte = this.g.arena.bodenkarte;
    this.on = !!cfg && !!karte;
    if (!this.on) {
      for (const m of Object.values(this.meshes)) m.visible = false;
      return;
    }
    this.u ||= { uKarteA: { value: null }, uKarteB: { value: null }, uSonne: { value: null }, uPlatten: { value: plattenTextur(this.g.assets) }, uPlatz: platzWerte(), uCam: { value: new THREE.Vector2() }, uVor: { value: new THREE.Vector2(0, -1) } };
    this.u.uKarteA.value = karte.a;
    this.u.uKarteB.value = karte.b;
    const halme = [0, 1].map((k) => this._mesh(`Halme${k}`, HALM_VERT, EINFACH_FRAG));
    const kraut = this._mesh('Kraut', KRAUT_VERT, KRAUT_FRAG, { uAtlas: { value: this._atlas() } });
    const steine = this._mesh('Steinchen', STEIN_VERT, EINFACH_FRAG);
    if (this.level !== level) {
      this.level = level;
      const neu = (m, n, bau, L, seed) => {
        m.geometry.dispose();
        m.geometry = n ? this._geometry(n, bau(), seed) : new THREE.BufferGeometry();
        m.userData.da = !!n;
        if (n) m.material.uniforms.uL.value.set(...L);
      };
      halme.forEach((m, k) => {
        const [n, je, teile, L0, L1, breit] = cfg.halme[k] || [0];
        neu(m, n, () => bueschel(je, teile), [L0, L1], 7 + k * 4);
        if (n) m.material.uniforms.uBreit.value = breit;
      });
      neu(kraut, cfg.kraut, () => ({ pos: [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], idx: [0, 1, 2, 0, 2, 3] }), cfg.krautL, 11);
      neu(steine, cfg.steine, () => {
        const g = new THREE.IcosahedronGeometry(1, 0), key = new Map(), pos = [], idx = [], p = g.attributes.position;
        // gemeinsame Ecken: 12 statt 60
        for (let i = 0; i < p.count; i++) {
          const q = [p.getX(i), p.getY(i), p.getZ(i)], k = q.map((v) => v.toFixed(2)).join();
          if (!key.has(k)) {
            key.set(k, pos.length / 3);
            pos.push(...q);
          }
          idx.push(key.get(k));
        }
        g.dispose();
        return { pos, idx };
      }, [6, 26], 13);
      // weiche Ränder, wo Kantenglättung läuft
      const weich = !['sehrniedrig', 'niedrig'].includes(level);
      if (kraut.material.alphaToCoverage !== weich) {
        kraut.material.alphaToCoverage = weich;
        kraut.material.defines = weich ? { WEICH: '' } : {};
        kraut.material.needsUpdate = true;
      }
    }
    // gleich an, damit die Shader mit übersetzt werden
    for (const m of Object.values(this.meshes)) m.visible = m.userData.da;
  }

  /**
   * Sonne und Schatten am Boden als Bild von oben, neu nach jedem Zeichnen der festen Schatten (game.js). Die Halme
   * schlagen darin nach statt in der Schattenkarte selbst: Vergleichen im Vertex-Shader (sampler2DShadow) brachte auf
   * NVIDIA den Grafikprozess von Chrome zum Absturz (26.12.2026), und ein einfaches Bild ist auch billiger.
   */
  sonnenKarte() {
    if (!this.on) return;
    const { renderer, quality } = this.g.renderer, env = this.g.env, licht = quality.staticShadows ? env.sun : env.fern;
    const tiefe = licht.shadow.map?.depthTexture;
    if (!tiefe) return;
    const n = ['sehrniedrig', 'niedrig', 'mittel'].includes(this.level) ? 1024 : 2048;
    if (this.sonne?.width !== n) {
      this.sonne?.dispose();
      this.sonne = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, depthBuffer: false });
    }
    this.zeichner ||= new FullScreenQuad(new THREE.ShaderMaterial({
      name: 'Sonnenkarte', uniforms: { uSchatten: { value: null }, uZurKarte: { value: new THREE.Matrix4() }, uAbstand: { value: 0 } },
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: SONNE_FRAG, depthTest: false, depthWrite: false,
    }));
    const u = this.zeichner.material.uniforms;
    u.uSchatten.value = tiefe;
    u.uZurKarte.value.copy(licht.shadow.matrix);
    u.uAbstand.value = licht.shadow.bias;
    const vorher = renderer.getRenderTarget();
    renderer.setRenderTarget(this.sonne);
    this.zeichner.render(renderer);
    renderer.setRenderTarget(vorher);
    this.u.uSonne.value = this.sonne.texture;
  }

  /** Blumen, Ähren, Laub und Zweige (blender/wiese.py); auch für das Lavendelfeld (feld.js) */
  _atlas() {
    const a = this.g.assets;
    return (a.kraut ||= laubTextur(a.bilder['wiese/kraut.webp'], { schwelle: 0.4 }));
  }

  /** pro Bild: Kachel vor die Kamera legen (von hoch oben sieht man die Halme nicht) */
  update(dt, camera) {
    if (!this.on) return;
    const e = camera.matrixWorld.elements;
    const show = e[13] < 24;
    for (const m of Object.values(this.meshes)) m.visible = show && m.userData.da;
    if (!show) return;
    const len = Math.hypot(e[8], e[10]) || 1;
    this.u.uCam.value.set(e[12], e[14]);
    this.u.uVor.value.set(-e[8] / len, -e[10] / len);
  }
}
