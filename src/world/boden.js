import * as THREE from 'three';
import { FARBE, KARTE } from './bodenkarte.js';

// Boden der Insel. Die Farbe kommt aus der Bodenkarte (bodenkarte.js: große, unregelmäßige Flecken, Wege, Felder,
// Strand), die Texturen aus blender/wiese.py steuern nur bei, was man aus der Nähe sieht: Halme, Klee, Kies, Relief. Sie
// werden dafür durch ihre mittlere Farbe geteilt. So ist der Boden in der Ferne genau so hell und bunt wie die Karte,
// und das Kachelmuster fällt nicht auf.
//
// Stufen: 0 (simple.js) und 1 mischen Gras und Weg, 2 dazu trockenes Gras und scharfe Fahrspuren, ab 3 zwei versetzte
// Abtastungen je Textur gegen jede Wiederholung und Relief in allen Schichten.

/** Kantenlänge der Texturen in Metern (blender/wiese.py) */
export const KACHEL = 2.4;

const v3 = (c) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;

// gemeinsam für das normale und das sparsame Material: Gras und Weg nach Höhe gemischt
const MISCH = /* glsl */ `
uniform sampler2D uKarteA;
uniform sampler2D uWeg;
uniform vec3 uGrasM;
uniform vec3 uWegM;
float bLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Farbe der Karte so verschieben, wie sich Wiese und Erde hier wirklich mischen (kc statt des mittleren k)
vec3 bFarbe(vec4 A, float kc, vec3 wiese, vec3 erde) {
  return max(A.rgb + (kc - A.a) * (erde - wiese), vec3(0.02));
}`;

/** für "Sehr niedrig" (simple.js): uv wie im Netz (x, -z durch die Kachel) */
export const BODEN_EINFACH = /* glsl */ `
${MISCH}
vec3 bodenEinfach(sampler2D gras, vec2 uv) {
  vec4 A = texture2D(uKarteA, vec2(uv.x, -uv.y) * ${(KACHEL / KARTE.span).toFixed(6)} + 0.5);
  vec3 g = texture2D(gras, uv).rgb * uGrasM;
  vec3 w = texture2D(uWeg, uv * 1.07 + 0.37).rgb * uWegM;
  float kc = smoothstep(0.0, 1.0, clamp((A.a - 0.5) * 1.6 + 0.5 + (bLum(w) - bLum(g)) * 0.3, 0.0, 1.0));
  return bFarbe(A, kc, ${v3(FARBE.mittel)}, ${v3(FARBE.weg)}) * mix(g, w, kc);
}`;

const PARS = /* glsl */ `
${MISCH}
uniform sampler2D uGrasN;
#if BODEN >= 2
uniform sampler2D uKarteB;
uniform sampler2D uTrocken;
uniform vec3 uTrockenM;
uniform sampler2D uWegN;
#endif
#if BODEN >= 3
uniform sampler2D uTrockenN;
#endif
varying vec2 vBoden;
vec3 wiesenFarbe(float t) {
  return t < 0.5 ? mix(${v3(FARBE.saft)}, ${v3(FARBE.mittel)}, t * 2.0) : mix(${v3(FARBE.mittel)}, ${v3(FARBE.stroh)}, t * 2.0 - 1.0);
}
#if BODEN >= 3
// zwei versetzte Stellen derselben Textur, dazwischen nach einem ruhigen Rauschen gemischt: nichts wiederholt sich
struct Stelle { vec2 a; vec2 b; vec2 dx; vec2 dy; float f; };
Stelle stelle(vec2 uv, float idx) {
  float i = floor(idx);
  return Stelle(uv + sin(vec2(3.1, 7.3) * i) * 3.7, uv + sin(vec2(3.1, 7.3) * (i + 1.0)) * 3.7, dFdx(uv), dFdy(uv), idx - i);
}
vec3 hol(sampler2D s, Stelle q, inout float m) {
  vec3 a = textureGrad(s, q.a, q.dx, q.dy).rgb, b = textureGrad(s, q.b, q.dx, q.dy).rgb;
  m = smoothstep(0.25, 0.75, q.f - 0.25 * (bLum(a) - bLum(b)));
  return mix(a, b, m);
}
vec3 holN(sampler2D s, Stelle q, float m) {
  return mix(textureGrad(s, q.a, q.dx, q.dy).rgb, textureGrad(s, q.b, q.dx, q.dy).rgb, m);
}
#endif
// Farbe, Neigung (x, z der Welt) und Rauheit des Bodens
void bodenAt(out vec3 farbe, out vec2 neig, out float rauh) {
  vec2 p = vBoden;
  vec4 A = texture2D(uKarteA, p * ${(1 / KARTE.span).toFixed(8)} + 0.5);
  vec2 uv = vec2(p.x, -p.y) * ${(1 / KACHEL).toFixed(6)};
  float weit = length(vViewPosition);
  rauh = 0.96;
#if BODEN < 2
  vec3 g = texture2D(map, uv).rgb * uGrasM;
  vec3 w = texture2D(uWeg, uv * 1.07 + 0.37).rgb * uWegM;
  float kc = smoothstep(0.0, 1.0, clamp((A.a - 0.5) * 1.6 + 0.5 + (bLum(w) - bLum(g)) * 0.3, 0.0, 1.0));
  farbe = bFarbe(A, kc, ${v3(FARBE.mittel)}, ${v3(FARBE.weg)}) * mix(g, w, kc);
  vec2 n = texture2D(uGrasN, uv).rg * 2.0 - 1.0;
  neig = vec2(n.x, -n.y) * 0.6 * (1.0 - 0.6 * kc);
#else
  vec4 B = texture2D(uKarteB, p * ${(1 / KARTE.span).toFixed(8)} + 0.5);
  vec2 uw = uv * 1.07 + 0.37, ut = uv * 0.93 + 0.61;
  #if BODEN >= 3
  float idx = 6.0 + 2.1 * sin(p.x * 0.43 + 1.3 * sin(p.y * 0.31)) + 2.1 * sin(p.y * 0.51 + 1.1 * sin(p.x * 0.27));
  Stelle qg = stelle(uv, idx), qt = stelle(ut, idx + 2.4), qw = stelle(uw, idx + 4.7);
  float mg, mt, mw;
  vec3 g = hol(map, qg, mg) * uGrasM, t = hol(uTrocken, qt, mt) * uTrockenM, w = hol(uWeg, qw, mw) * uWegM;
  vec3 gn = holN(uGrasN, qg, mg), tn = holN(uTrockenN, qt, mt), wn = holN(uWegN, qw, mw);
  #else
  vec3 g = texture2D(map, uv).rgb * uGrasM, t = texture2D(uTrocken, ut).rgb * uTrockenM, w = texture2D(uWeg, uw).rgb * uWegM;
  vec3 gn = texture2D(uGrasN, uv).rgb, wn = texture2D(uWegN, uw).rgb, tn = vec3(gn.rg, bLum(t) * 0.45);
  #endif
  // dieselbe Wiese noch einmal, siebenmal so groß: Büschel und Mulden, die man auf 10 bis 50 m sieht
  float grob = bLum(texture2D(map, uv * 0.137 + 0.21).rgb * uGrasM);
  float nah = smoothstep(3.0, 18.0, weit);
  g *= mix(1.0, grob, 0.35 + 0.35 * nah);
  t *= mix(1.0, grob, 0.2 + 0.2 * nah);

  // trockenes Gras, wo es trocken oder schon halb kahl ist
  float kt = smoothstep(0.32, 0.68, B.r * 0.75 + A.a * 0.55 - 0.05 + (tn.b - gn.b) * 0.3);
  // Fahrspuren aus dem Abstand zur Wegmitte: scharf, auch wenn die Karte grob ist
  float d = B.a * 5.0, sand = smoothstep(97.0, 103.0, length(p));
  float imWeg = 1.0 - smoothstep(2.3, 3.0, d);
  float spur = 1.0 - smoothstep(0.26, 0.52, abs(d - 0.95));
  float k = mix(A.a, max(A.a * 0.92, spur), imWeg * 0.85);
  float kc = smoothstep(0.30, 0.70, k + (wn.b - mix(gn.b, tn.b, kt)) * 0.42 * (1.0 - 0.6 * sand));
  vec3 erde = mix(mix(${v3(FARBE.erde)}, ${v3(FARBE.weg)}, 1.0 - smoothstep(2.0, 3.6, d)), ${v3(FARBE.sand)}, sand);
  // Sand ist feiner als der Weg
  w = mix(w, vec3(1.0), 0.6 * sand);
  farbe = bFarbe(A, kc, wiesenFarbe(B.r), erde) * mix(mix(g, t, kt), w, kc);
  vec3 n = mix(mix(gn, tn, kt), wn, kc);
  neig = vec2(n.r * 2.0 - 1.0, 1.0 - n.g * 2.0) * mix(0.75, 1.0 - 0.45 * sand, kc);
  rauh = mix(0.97, 0.9, kc);
  // nasser Sand glänzt
  float nass = sand * (1.0 - smoothstep(0.2, 0.33, bLum(A.rgb)));
  rauh = mix(rauh, 0.42, nass);
  #if BODEN >= 3
  // Spuren sind eingefahren: Kanten im Licht, dafür der Abstand zur Mitte ein Stück weiter
  if (d < 3.4) {
    vec2 q = p * ${(1 / KARTE.span).toFixed(8)} + 0.5;
    vec2 gr = (vec2(texture2D(uKarteB, q + vec2(0.0014, 0.0)).a, texture2D(uKarteB, q + vec2(0.0, 0.0014)).a) * 5.0 - d) / 0.36;
    float e = (d - 0.95) / 0.42;
    neig += -gr * 0.3 * e * exp(-e * e) * 1.6 * (1.0 - smoothstep(18.0, 60.0, weit));
  }
  // zwischen dichten Halmen kommt weniger Licht unten an
  farbe *= 1.0 - 0.3 * smoothstep(0.2, 0.7, B.g) * (1.0 - smoothstep(6.0, 30.0, weit));
  #endif
#endif
  // weit weg ist das Relief nur noch Flimmern
  neig *= 1.0 - 0.75 * smoothstep(20.0, 90.0, weit);
}`;

/** mittlere Farbe einer Textur (linear), als Kehrwert */
function kehrwert(tex) {
  const n = 64, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true });
  const sum = new THREE.Color(0, 0, 0), one = new THREE.Color();
  try {
    x.drawImage(tex.image, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data;
    for (let i = 0; i < d.length; i += 4) sum.add(one.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace));
    sum.multiplyScalar((4 / d.length) * 1.03);
  } catch {
    sum.setRGB(0.2, 0.2, 0.15);
  }
  return new THREE.Vector3(1 / Math.max(0.02, sum.r), 1 / Math.max(0.02, sum.g), 1 / Math.max(0.02, sum.b));
}

/** Material des Inselbodens; die Bodenkarte setzt bodenAn() ein, die Feinheit bodenStufe() */
export function grasBoden(assets) {
  const { gras, trocken, weg } = assets.textures;
  const u = {
    uKarteA: { value: null }, uKarteB: { value: null }, uWeg: { value: weg.diff }, uTrocken: { value: trocken.diff },
    uGrasN: { value: gras.nor }, uTrockenN: { value: trocken.nor }, uWegN: { value: weg.nor },
    uGrasM: { value: kehrwert(gras.diff) }, uTrockenM: { value: kehrwert(trocken.diff) }, uWegM: { value: kehrwert(weg.diff) },
  };
  const m = new THREE.MeshStandardMaterial({ name: 'gras', map: gras.diff, roughness: 1, metalness: 0 });
  m.defines.BODEN = 1;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBoden;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoden = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\n${PARS}`)
      .replace('#include <map_fragment>', `vec2 bNeig;
  float bRauh;
  bodenAt(diffuseColor.rgb, bNeig, bRauh);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = bRauh;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(normal + mat3(viewMatrix) * vec3(bNeig.x, 0.0, bNeig.y));');
  };
  m.customProgramCacheKey = () => 'inselboden';
  m.userData.boden = u;
  m.userData.simple = { boden: { uKarteA: u.uKarteA, uWeg: u.uWeg, uGrasM: u.uGrasM, uWegM: u.uWegM } };
  return m;
}

export function bodenAn(m, karte) {
  m.userData.boden.uKarteA.value = karte.a;
  m.userData.boden.uKarteB.value = karte.b;
}

export function bodenStufe(m, level) {
  const s = Math.max(1, Math.min(3, level));
  if (m.defines.BODEN === s) return;
  m.defines.BODEN = s;
  m.needsUpdate = true;
}

/**
 * Netz des Inselbodens: innen flach und deshalb mit wenigen großen Dreiecken, am Ufer Ringe entlang der Küste, wo das
 * Gelände ins Meer abfällt (weiter draußen liegt der Boden unter undurchsichtigem Wasser). Vorher waren es 80.000
 * Dreiecke, jetzt rund 2.700.
 */
export function inselNetz({ coast, groundY }) {
  const teile = 144, pos = [], uv = [], idx = [];
  const punkt = (x, z) => {
    pos.push(x, groundY(x, z), z);
    uv.push(x / KACHEL, -z / KACHEL);
  };
  const ringe = [() => 45, () => 85, () => 104, (c) => c, (c) => c + 1.6, (c) => c + 3.2, (c) => c + 4.8, (c) => c + 6.6, (c) => c + 9, (c) => c + 13];
  punkt(0, 0);
  for (const r of ringe) {
    for (let k = 0; k < teile; k++) {
      const a = (k / teile) * Math.PI * 2, q = r(coast(Math.atan2(Math.sin(a), Math.cos(a))));
      punkt(Math.cos(a) * q, Math.sin(a) * q);
    }
  }
  for (let k = 0; k < teile; k++) {
    const k1 = (k + 1) % teile;
    idx.push(0, 1 + k1, 1 + k);
    for (let r = 0; r < ringe.length - 1; r++) {
      const a = 1 + r * teile + k, b = 1 + r * teile + k1, c = a + teile, d = b + teile;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Pflaster des Dorfplatzes: Kalksteinplatten mit Moos in den Fugen, matt, in großen Flecken leicht verschieden */
export function pflasterBoden(assets) {
  const t = assets.textures.pflaster;
  const m = new THREE.MeshStandardMaterial({
    name: 'pflaster', map: t.diff, normalMap: t.nor, roughnessMap: t.arm, roughness: 1, metalness: 0, vertexColors: true,
  });
  return m;
}
