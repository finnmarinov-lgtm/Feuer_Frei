import * as THREE from 'three';
import { LIGHT } from './simple.js';
import { HAZE, HIMMEL_GLSL, WOLKEN } from './himmel.js';
import { NEBEL_TON, WOLKEN_SCHATTEN } from './look.js';

// Meer, Hafenbecken und Dorfbrunnen. Ein eigener Shader für alle Grafikstufen (neu gemacht am 26.12.2026: vorher war das
// Meer eine einzige blaue Fläche mit gestricheltem Schaumring).
//
// - Farbe nach Tiefe wie am Mittelmeer: über dem Sand klar und türkis, weiter draußen tiefblau, dazwischen dunkle Stellen
//   über Seegras und Windfelder. Wie weit das Ufer weg ist, steht an den Eckpunkten des Netzes (meerNetz), das rechnet
//   der Bildpunkt also nicht.
// - Wellen aus dem Ozean von Blender (blender/meer.py) in zwei bis vier Größen, Spiegelung des Himmels nach Blickwinkel,
//   Glitzern der Sonne, am Horizont derselbe Dunst wie im Himmel.
// - Am Strand (STRAND) liegt das Netz bis zum trockenen Sand auf dem Boden und ist dort durchsichtig: Schaumwellen laufen
//   ein, das Wasser leckt den Strand hinauf und zurück und lässt nassen, dunklen Sand liegen. Nur Bild: Wo man läuft,
//   schwimmt oder umkehren muss, bleibt gleich.
// - An der Kaimauer (KAI) schwappt etwas Schaum, der Brunnen (BRUNNEN) ist nur klares Wasser.

export const WATER_TIME = { value: 0 };

/** Wolkenschatten auf dem Meer (environment.js): Lage der festen Schattenkarte, Versatz und Stärke der Wolken */
export const MEER = { uFern: { value: new THREE.Matrix4() }, uSchatten: { value: new THREE.Vector3() } };

const VERT = /* glsl */ `
attribute float ufer;
varying vec3 vW;
varying float vD;
#if STUFE > 2
uniform mat4 uFern;
varying vec2 vWolk;
#endif
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vD = ufer;
  #if STUFE > 2
  vWolk = (uFern * w).xy * vec2(4.4, 3.2);
  #endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
#include <common>
${NEBEL_TON}
${HIMMEL_GLSL}
uniform sampler2D uWellen;
uniform sampler2D uSchaum;
uniform float uTime;
uniform vec3 uHaze;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmb0;
uniform vec3 uAmbY;
varying vec3 vW;
// Abstand zur Wasserlinie in Metern, nach außen positiv
varying float vD;
#if STUFE > 2
uniform vec3 uSchatten;
varying vec2 vWolk;
${WOLKEN_SCHATTEN}
#endif
// die Wellenlagen sind gegeneinander verdreht, sonst sähe man aus der Luft die Kacheln
const mat2 D1 = mat2(0.829, 0.559, -0.559, 0.829);
const mat2 D2 = mat2(-0.454, 0.891, -0.891, -0.454);
const mat2 D3 = mat2(0.358, -0.934, 0.934, 0.358);
void main() {
  vec3 V = cameraPosition - vW;
  float dist = length(V);
  V /= dist;
  vec2 p = vW.xz;
  float t = uTime;
  vec3 haze = uHaze * nebelTon(-dot(V, uSunDir));
  // Neigung (xy) und Höhe (z) der Wellen
  #ifdef BRUNNEN
  vec3 a = texture2D(uWellen, p / 5.0 + t * vec2(0.012, 0.009)).xyz - 0.5;
  vec2 n = a.xy * 0.16;
  float welle = 0.0;
  #else
  vec3 a = texture2D(uWellen, D1 * p / 9.0 + t * vec2(0.045, 0.02)).xyz - 0.5;
  vec3 b = texture2D(uWellen, D2 * p / 43.0 + t * vec2(-0.011, 0.018)).xyz - 0.5;
  vec2 n = (a.xy * D1) * 0.56 + (b.xy * D2) * 0.5;
  float welle = a.z * 0.45 + b.z * 0.55;
  #if STUFE > 2
  vec3 c = texture2D(uWellen, D3 * p / 167.0 + t * vec2(0.0065, -0.003)).xyz - 0.5;
  n += (c.xy * D3) * 0.34;
  welle += c.z * 0.4;
  #endif
  #if STUFE > 3
  n += (texture2D(uWellen, D3 * p / 2.9 + t * vec2(-0.07, 0.05)).xy - 0.5) * D3 * 0.42;
  #endif
  // große Flecken: Seegras (g), Windfelder (b)
  vec3 gross = texture2D(uSchaum, D1 * p / 190.0 + 0.31).rgb;
  // in der Ferne ruhiger, sonst rauscht es
  float fern = smoothstep(15.0, 700.0, dist);
  n *= (0.72 + 0.56 * gross.b) * (1.0 - 0.45 * fern);
  #ifdef KAI
  n *= 0.75;
  #endif
  #endif

  #ifdef STRAND
  // Eine Welle läuft ein: zug zählt die Wellen (ganze Zahl) und wo darin man steht (Rest, 0 = ihre Front)
  float phase = t * 0.115 + (gross.b + 0.6 * gross.g) * 1.7;
  float zug = vD / 8.5 + phase + welle * 0.35;
  float nr = floor(zug), u = zug - nr;
  float wurf = fract(sin(nr * 12.9898) * 437.585);
  float zone = smoothstep(11.5, 4.0, vD + (gross.g - 0.5) * 8.0 + wurf * 4.0) * smoothstep(-0.3, 0.5, vD);
  // der dünne Film am Rand ist glatter; vor der Front steigt das Wasser an
  n *= mix(0.3, 1.0, smoothstep(-0.5, 5.0, vD));
  n -= normalize(p) * smoothstep(0.72, 0.97, u) * zone * 0.42;
  // auf dem Strand liegt der Film schräg wie der Sand, sonst spiegelte er vom Meer aus gesehen den blauen Himmel
  n += normalize(p) * 0.3 * smoothstep(0.8, -0.4, vD);
  #endif

  vec3 N = normalize(vec3(n.x, 1.0, n.y));
  // in der Ferne sieht man vor allem die Wellenseiten, die einem zugewandt sind: weniger Spiegelung, höherer Himmel
  #ifdef BRUNNEN
  const float fern = 0.0;
  #endif
  float F = 0.02 + 0.98 * pow(1.0 - min(1.0, max(dot(N, V), 0.0) + 0.03 + 0.12 * fern), 5.0);
  #ifdef STRAND
  // knöcheltief sieht man vor allem den Grund
  F = min(F, 0.3 + 0.7 * smoothstep(1.0, 7.0, vD));
  #endif
  vec3 R = reflect(-V, N);
  float sonne = 1.0;
  #if STUFE > 2
  sonne -= uSchatten.z * wolken(vWolk + uSchatten.xy);
  #endif
  vec3 light = uAmb0 + uAmbY + uSunColor * (max(0.0, dot(N, uSunDir)) * sonne);
  vec3 oben = normalize(vec3(R.x, abs(R.y) + 0.05 + 0.12 * fern, R.z));
  vec3 sky = himmelBlau(oben.y, haze);
  #if STUFE > 2
  sky = wolkenVor(sky, texture2D(uWolken, wolkenStelle(oben), 1.5).rgb, oben.y, haze);
  #else
  sky = mix(sky, vec3(0.8), 0.12);
  #endif

  // Farbe des Wassers selbst
  #ifdef BRUNNEN
  vec3 body = vec3(0.07, 0.17, 0.16) * light;
  #else
  float d = max(vD, 0.0);
  #ifdef KAI
  vec3 body = mix(vec3(0.007, 0.045, 0.085), vec3(0.016, 0.115, 0.125), 0.25 + 0.75 * gross.g) * mix(0.55, 1.0, smoothstep(0.0, 5.0, d));
  #else
  // heller Sand am Grund, stellenweise Seegras. Das Wasser schluckt erst Rot, dann Grün: So wird aus Sand Türkis und daraus Blau
  float z = min(d * 0.24, 0.6 + d * 0.135);
  float gras = smoothstep(0.5, 0.62, gross.g) * smoothstep(8.0, 16.0, d);
  vec3 body = mix(vec3(0.5, 0.47, 0.35), vec3(0.03, 0.075, 0.05), gras * 0.8) * exp(-z * vec3(0.72, 0.17, 0.155)) + vec3(0.005, 0.046, 0.108) * (1.0 - exp(-0.22 * z));
  #endif
  // Windfelder; durch die Wellenkämme scheint Licht
  body *= 0.78 + 0.44 * gross.b;
  body += vec3(0.004, 0.05, 0.046) * max(0.0, welle + 0.1) * (1.0 - fern);
  body *= light;
  #endif

  // Glitzern: nah einzelne Blitze, fern ein breiter Schein
  float glanz = max(0.0, dot(R, uSunDir));
  vec3 blitz = uSunColor * (sonne * mix(7.0 * pow(glanz, 420.0), 0.42 * pow(glanz, 38.0), smoothstep(20.0, 260.0, dist)));

  #ifdef STRAND
  // Durchsichtig: P ist die Farbe mal Deckkraft, A die Deckkraft. Unter dem flachen Wasser bleibt der Sand samt Schatten sichtbar.
  float tief = clamp((vD + 5.5) / 16.0, 0.0, 1.0);
  tief = 3.6 * tief * tief * (3.0 - 2.0 * tief) - 1.0;
  // Der gezeichnete Boden hört 7,5 m vor der Linie auf. Schräg gesehen trifft der Blick ihn weiter draußen als die Oberfläche;
  // wo er daran vorbeiginge, muss das Wasser dicht sein. Vom Land aus flach gesehen (flacher als der Hang mit 0,3) trifft er
  // ihn nie; am Rand hat das Wasser dann selbst die Farbe von nassem Sand
  float hinaus = -dot(V.xz, normalize(p));
  float schraeg = hinaus > 0.0 ? (max(tief, 0.0) + 0.03) / max(V.y / hinaus - 0.3, 0.003) : 0.0;
  float A = mix(1.0 - exp(-1.05 * max(tief, 0.0)), 1.0, smoothstep(3.0, 7.3, vD + schraeg));
  // Das Wasser läuft mit jeder Welle den Strand hinauf (schnell) und wieder zurück (langsam)
  float lauf = fract(phase + welle * 0.2), nr0 = floor(phase + welle * 0.2);
  float wurf0 = fract(sin(nr0 * 12.9898) * 437.585);
  float rand = -sin(3.1416 * pow(lauf, 0.55)) * (1.1 + 1.6 * wurf0) + welle * 0.7;
  float nass = smoothstep(rand - 0.04, rand + 0.08, vD);
  nass = max(nass, smoothstep(0.1, 0.5, vD));
  A = max(A, 0.13) * nass;
  vec3 P = body * (A * (1.0 - F)) + (sky * F + blitz) * nass;
  A += F * nass * (1.0 - A);
  float netz = texture2D(uSchaum, p / 2.7 + n * 0.12 + t * vec2(0.012, 0.007)).r;
  #if STUFE > 1
  // Lichtflecken auf dem Grund
  float licht = min(netz, texture2D(uSchaum, D1 * p / 3.3 - t * vec2(0.03, 0.017)).r);
  P += uSunColor * vec3(0.5, 0.56, 0.42) * (licht * licht * 1.6 * sonne * (1.0 - A) * smoothstep(0.05, 0.4, tief));
  #endif
  // nasser Sand oberhalb des Wassers: dunkler, bei flachem Blick spiegelt er
  float feucht = smoothstep(-3.7, -2.5, vD + (gross.g - 0.5) * 1.4 + b.z * 0.9) * (1.0 - nass);
  // (auch hier: wo der Blick unter der Kante hindurchginge, selbst die Farbe von nassem Sand annehmen)
  float kante = feucht * smoothstep(3.0, 7.3, schraeg);
  A += max(feucht * 0.42, kante) * (1.0 - A);
  P += sky * (feucht * min(F, 0.5) * 0.3) + vec3(0.3, 0.26, 0.18) * light * kante;
  // Schaum: die Front der einlaufenden Wellen, dahinter ein zerfallendes Netz; am Rand des Wassers ein Saum
  float breit = mix(0.62, 0.22, smoothstep(0.5, 9.0, vD));
  float s = smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.04, breit, u)) * zone * (0.62 + 0.5 * wurf);
  float hinter = vD - rand;
  float saum = max(1.0 - smoothstep(0.0, 0.5, hinter), (1.0 - smoothstep(0.2, 3.2, hinter)) * (0.86 - 0.62 * lauf)) * nass * smoothstep(1.6, 0.3, vD);
  s = max(s, saum);
  s = smoothstep(0.0, 0.34, netz + s * 1.3 - 1.02);
  P = mix(P, vec3(0.8, 0.84, 0.85) * light, s * 0.94);
  A = mix(A, 1.0, s * 0.94);
  #else
  vec3 P = mix(body, sky, F) + blitz;
  #ifndef BRUNNEN
  // Schaumkronen im Wind
  float krone = smoothstep(0.3, 0.62, a.z * 0.8 + b.z * 0.5 + (gross.b - 0.62) * 0.4);
  #if STUFE > 2
  krone *= 0.35 + 0.65 * smoothstep(0.3, 0.7, texture2D(uSchaum, D2 * p / 6.1).r);
  #endif
  #ifdef KAI
  // an der Mauer schwappt es
  float netz = texture2D(uSchaum, p / 2.7 + n * 0.12 + t * vec2(0.012, 0.007)).r;
  krone = max(krone * 0.7, smoothstep(0.0, 0.4, netz - 0.42 - 0.55 * smoothstep(0.1, 1.5, d + 0.35 * sin(t * 0.9 + gross.b * 23.0) + welle)));
  #endif
  P = mix(P, vec3(0.8, 0.84, 0.85) * light, krone * 0.8);
  #endif
  #endif

  float weg = 1.0 - exp(-dist * dist / 1700000.0);
  #ifdef STRAND
  P = mix(P, haze * A, weg);
  gl_FragColor = vec4(P / max(A, 0.004), 1.0);
  #else
  gl_FragColor = vec4(mix(P, haze, weg), 1.0);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef STRAND
  gl_FragColor = vec4(gl_FragColor.rgb * A, A);
  #endif
}`;

const bilder = {};
/** Wellen- und Schaumbild (einmal geladen, für alle Karten) */
function bild(name) {
  if (bilder[name]) return bilder[name];
  const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/textures/meer/${name}.jpg`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = name === 'wellen' ? 4 : 2;
  return (bilder[name] = t);
}

/** art: STRAND, KAI, BRUNNEN oder '' (offenes Meer) */
export function waterMaterial(art = '') {
  const m = new THREE.ShaderMaterial({
    name: `water${art}`,
    defines: { STUFE: 1 },
    uniforms: {
      uWellen: { value: bild('wellen') }, uSchaum: { value: bild('schaum') }, uTime: WATER_TIME, uHaze: HAZE, ...WOLKEN, ...MEER,
      uSunDir: LIGHT.uSunDir, uSunColor: LIGHT.uSunColor, uAmb0: LIGHT.uAmb0, uAmbY: LIGHT.uAmbY,
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: false,
  });
  if (art) m.defines[art] = '';
  if (art === 'STRAND') {
    // mischt mit dem Boden darunter, bleibt aber in der Reihe der festen Dinge (nach dem Boden, vor dem Himmel)
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    // liegt auf dem Sand: aus der Ferne reicht die Tiefe sonst nicht, um beide zu trennen
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -3;
  }
  return m;
}

/** Feinheit nach Grafikstufe: ab Mittel Licht am Grund, ab Hoch dritte Wellenlage, Wolken und ihre Schatten, Ultra vierte */
function meerStufe(m, level) {
  if (m.defines.STUFE === level) return;
  m.defines.STUFE = level;
  m.needsUpdate = true;
}

/**
 * Netz des Wassers in Streifen entlang der Uferlinie. linie: Punkte der Wasserlinie mit Richtung nach außen
 * [x, z, nx, nz], abstand: Ringe (Meter vor der Linie, negativ = an Land), hoehe(x, z, d): Höhe des Eckpunkts
 */
function meerNetz(linie, abstand, hoehe) {
  const n = linie.length, pos = [], nor = [], ufer = [], idx = [];
  for (const d of abstand) {
    for (const [x, z, nx, nz] of linie) {
      const px = x + nx * d, pz = z + nz * d;
      pos.push(px, hoehe(px, pz, d), pz);
      nor.push(0, 1, 0);
      ufer.push(d);
    }
  }
  for (let r = 0; r + 1 < abstand.length; r++) {
    for (let k = 0; k < n; k++) {
      const a = r * n + k, b = r * n + ((k + 1) % n);
      idx.push(a, b, a + n, b, b + n, a + n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('ufer', new THREE.Float32BufferAttribute(ufer, 1));
  g.setIndex(idx);
  return g;
}

/** Uferlinie einer Insel: dieselben Winkel wie im Netz des Bodens (inselNetz), damit der Wasserfilm sauber darauf liegt */
function kueste(coast) {
  const teile = 144;
  return Array.from({ length: teile }, (_, k) => {
    const a = (k / teile) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = coast(Math.atan2(s, c)) + 5.5;
    return [c * r, s * r, c, s];
  });
}

/** Rand einer rechteckigen Mole, an den Ecken aufgefächert */
function mole(hx, hz) {
  const out = [];
  for (const [i, sx, sz] of [[0, 1, 1], [1, -1, 1], [2, -1, -1], [3, 1, -1]]) {
    for (let k = 0; k <= 6; k++) {
      const a = ((i + k / 6) * Math.PI) / 2;
      out.push([hx * sx, hz * sz, Math.cos(a), Math.sin(a)]);
    }
  }
  return out;
}

/**
 * Meer rund um die Karte, ohne Kollision. Es reicht bis zum Horizont, weiter als das Gelände der Luftansicht (3.400 m), sonst
 * sähe man von oben einen Streifen Meeresboden.
 */
export function meerBauen(arena) {
  const { map } = arena, y = map.water;
  const teil = (g, art) => {
    const m = waterMaterial(art);
    arena.materials.push(m);
    arena.onDetail((level) => meerStufe(m, level));
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = y;
    mesh.name = 'Arena_water';
    // nach dem Boden, der es oft verdeckt, und vor dem Himmel
    mesh.renderOrder = 6;
    arena.group.add(mesh);
  };
  if (map.coastAt) {
    const linie = kueste(map.coastAt);
    // Ringe wie im Boden (dort ab der Küste gezählt, 5,5 m vor der Wasserlinie); darauf 2 cm Wasserfilm
    teil(meerNetz(linie, [-3.9, -2.3, -0.7, 0, 1.1, 3.5, 7.5, 11, 15], (x, z, d) => (d > 0.5 ? 0 : Math.max(0, map.groundY(x, z) - y) + 0.025)), 'STRAND');
    teil(meerNetz(linie, [15, 24, 36, 52, 72, 100, 150, 260, 500, 1100, 2800, 9000], () => 0), '');
  } else {
    const [w, d] = map.size;
    teil(meerNetz(mole(w / 2, d / 2 + 0.35), [-0.4, 0.8, 2.5, 6, 15, 40, 120, 400, 1100, 2900], () => 0), 'KAI');
  }
}
