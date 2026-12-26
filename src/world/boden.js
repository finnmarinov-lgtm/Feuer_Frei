import * as THREE from 'three';
import { FARBE, KARTE } from './bodenkarte.js';
import { BODEN_EINFACH, KACHEL, PFLASTER, PFLASTER_EINFACH, PLATZ, WIESE_GLSL, v3 } from './bodenglsl.js';
import { KAI, KAI_GLSL, KORN, kaiKarte, kaiWerte } from './kai.js';
import { LIGHT } from './simple.js';

export { KACHEL, PFLASTER };

// Boden der Insel. Die Farbe kommt aus der Bodenkarte (bodenkarte.js: große, unregelmäßige Flecken, Wege, Felder,
// Strand), die Texturen aus blender/wiese.py steuern nur bei, was man aus der Nähe sieht: Halme, Klee, Kies, Relief. Sie
// werden dafür durch ihre mittlere Farbe geteilt. So ist der Boden in der Ferne genau so hell und bunt wie die Karte,
// und das Kachelmuster fällt nicht auf.
//
// Stufen: 0 (simple.js) und 1 nehmen ein Bild, in dem Halme, Kies und Büschel zusammen stecken (bodenglsl.js), 2 dazu
// Gras, trockenes Gras und Weg einzeln mit Relief und scharfe Fahrspuren, ab 3 zwei versetzte Abtastungen je Textur
// gegen jede Wiederholung und Relief in allen Schichten.
//
// Licht: Wiese und Erde glänzen nicht. Deshalb rechnet der Boden nur matt, und das Himmelslicht kommt aus derselben
// Näherung wie auf "Sehr niedrig" (simple.js) statt aus dem Himmelsbild. Das spart auf schwachen Chips mehr, als die
// Halme kosten, und Halme und Boden sind immer gleich hell.

const LICHT_PARS = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uAmb0;
uniform vec3 uAmbX;
uniform vec3 uAmbY;
uniform vec3 uAmbZ;
uniform vec3 uGlare;
#ifdef MATT
void RE_Direct_Matt(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.directDiffuse += saturate(dot(geometryNormal, directLight.direction)) * directLight.color * BRDF_Lambert(material.diffuseColor);
}
void RE_IndirectDiffuse_Matt(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert(material.diffuseColor);
}
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Matt
#define RE_IndirectDiffuse RE_IndirectDiffuse_Matt
#endif`;

const LICHT_UMGEBUNG = /* glsl */ `
#ifdef MATT
  {
    vec3 nw = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
    irradiance = PI * max(vec3(0.0), uAmb0 + uAmbX * nw.x + uAmbY * nw.y + uAmbZ * nw.z + uGlare * max(0.0, dot(nw, uSunDir)));
  }
#else
#include <lights_fragment_maps>
#endif`;

/** mattes Licht in ein MeshStandardMaterial einbauen, wo MATT vereinbart ist */
function mattesLicht(sh) {
  for (const k of ['uSunDir', 'uAmb0', 'uAmbX', 'uAmbY', 'uAmbZ', 'uGlare']) sh.uniforms[k] = LIGHT[k];
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${LICHT_PARS}`)
    .replace('#include <lights_fragment_maps>', LICHT_UMGEBUNG);
}

const PARS = /* glsl */ `
${BODEN_EINFACH}
#if BODEN >= 2
uniform vec3 uGrasM;
uniform sampler2D uGrasN;
uniform sampler2D uKarteB;
uniform sampler2D uTrocken;
uniform vec3 uTrockenM;
uniform sampler2D uWeg;
uniform vec3 uWegM;
uniform sampler2D uWegN;
${WIESE_GLSL}
#endif
#if BODEN >= 3
uniform sampler2D uTrockenN;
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
varying vec2 vBoden;
// Farbe, Neigung (x, z der Welt) und wie nass der Boden ist
void bodenAt(out vec3 farbe, out vec2 neig, out float nass) {
  vec2 p = vBoden;
  nass = 0.0;
#if BODEN < 2
  farbe = bodenNah(p);
  neig = vec2(0.0);
#else
  float weit = length(vViewPosition);
  vec4 A = texture2D(uKarteA, p * ${(1 / KARTE.span).toFixed(8)} + 0.5);
  vec4 B = texture2D(uKarteB, p * ${(1 / KARTE.span).toFixed(8)} + 0.5);
  vec2 uv = vec2(p.x, -p.y) * ${(1 / KACHEL).toFixed(6)}, uw = uv * 1.07 + 0.37, ut = uv * 0.93 + 0.61;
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
  // Büschel und Mulden, die man auf 5 bis 50 m sieht: die Büschel des trockenen Grases noch einmal, fünfmal so groß
  float grob = texture2D(uNah, uv * 0.19 + 0.37).b;
  float fern = smoothstep(3.0, 18.0, weit);
  g *= mix(1.0, 0.62 + 0.76 * grob, 0.55 + 0.35 * fern);
  t *= mix(1.0, 0.72 + 0.56 * grob, 0.5 + 0.3 * fern);

  // trockenes Gras, wo es trocken oder schon halb kahl ist
  float kt = smoothstep(0.32, 0.66, B.r * 0.72 + A.a * 0.6 - 0.05 + (tn.b - gn.b) * 0.3 + (grob - 0.5) * 0.2);
  // Fahrspuren aus dem Abstand zur Wegmitte: scharf, auch wenn die Karte grob ist
  float d = min(B.a * 5.0, 4.0), sand = smoothstep(0.83, 0.97, B.a);
  float imWeg = 1.0 - smoothstep(2.3, 3.0, d);
  float spur = 1.0 - smoothstep(0.26, 0.52, abs(d - 0.95));
  float k = mix(A.a, max(A.a * 0.92, spur), imWeg * 0.85);
  // Rand kahler Stellen: Büschel halten sich länger als die Lücken dazwischen, so franst er aus
  k += (1.0 - abs(2.0 * k - 1.0)) * ((0.5 - mix(gn.b, tn.b, 0.4 + 0.6 * kt)) * 0.7 + (0.5 - grob) * 0.6 + (wn.b - 0.5) * 0.2);
  float kc = smoothstep(0.40 - 0.2 * sand, 0.60 + 0.2 * sand, k);
  vec3 erde = mix(mix(${v3(FARBE.erde)}, ${v3(FARBE.weg)}, 1.0 - smoothstep(2.0, 3.6, d)), ${v3(FARBE.sand)}, sand);
  // Sand ist feiner als der Weg
  w = mix(w, vec3(1.0), 0.6 * sand);
  farbe = bFarbe(A, kc, wiesenFarbe(B.r), erde) * mix(mix(g, t, kt), w, kc);
  vec3 n = mix(mix(gn, tn, kt), wn, kc);
  neig = vec2(n.r * 2.0 - 1.0, 1.0 - n.g * 2.0) * mix(0.75, 1.0 - 0.45 * sand, kc);
  nass = sand * (1.0 - smoothstep(0.2, 0.33, bLum(A.rgb)));
  // zwischen dichten Halmen kommt weniger Licht unten an
  farbe *= 1.0 - 0.28 * smoothstep(0.2, 0.7, B.g) * (1.0 - kc) * (1.0 - smoothstep(6.0, 30.0, weit));
  #if BODEN >= 3
  // Spuren sind eingefahren: Kanten im Licht, dafür der Abstand zur Mitte ein Stück weiter
  if (d < 3.4) {
    vec2 q = p * ${(1 / KARTE.span).toFixed(8)} + 0.5;
    vec2 gr = (min(vec2(texture2D(uKarteB, q + vec2(0.0014, 0.0)).a, texture2D(uKarteB, q + vec2(0.0, 0.0014)).a) * 5.0, 4.0) - d) / 0.36;
    float e = (d - 0.95) / 0.42;
    neig += -gr * 0.3 * e * exp(-e * e) * 1.6 * (1.0 - smoothstep(18.0, 60.0, weit));
  }
  #endif
  // weit weg ist das Relief nur noch Flimmern
  neig *= 1.0 - 0.75 * smoothstep(20.0, 90.0, weit);
#endif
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

/** Bild mit Werten statt Farben als Textur, einmal je Datei (assets.bilder) */
function werte(assets, id, genau = false) {
  const alle = (assets.werte ||= {});
  if (alle[id]) return alle[id];
  const t = new THREE.Texture(assets.bilder[id]);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (genau) {
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
  }
  t.needsUpdate = true;
  return (alle[id] = t);
}

/** welche Platte des Dorfplatzes wo liegt (auch für die Halme in den Fugen, gras.js) */
export const plattenTextur = (assets) => werte(assets, 'pflaster/platten.png', true);

/** Material des Inselbodens; die Bodenkarte setzt bodenAn() ein, die Feinheit bodenStufe() */
export function grasBoden(assets) {
  const { gras, trocken, weg } = assets.textures;
  const u = {
    uKarteA: { value: null }, uKarteB: { value: null }, uNah: { value: werte(assets, 'boden/nah.jpg') },
    uWeg: { value: weg.diff }, uTrocken: { value: trocken.diff },
    uGrasN: { value: gras.nor }, uTrockenN: { value: trocken.nor }, uWegN: { value: weg.nor },
    uGrasM: { value: kehrwert(gras.diff) }, uTrockenM: { value: kehrwert(trocken.diff) }, uWegM: { value: kehrwert(weg.diff) },
  };
  const m = new THREE.MeshStandardMaterial({ name: 'gras', map: gras.diff, roughness: 1, metalness: 0 });
  m.defines.BODEN = 1;
  m.defines.MATT = '';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBoden;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoden = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\n${PARS}`)
      .replace('#include <map_fragment>', `vec2 bNeig;
  float bNass;
  bodenAt(diffuseColor.rgb, bNeig, bNass);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(normal + mat3(viewMatrix) * vec3(bNeig.x, 0.0, bNeig.y));')
      // nasser Sand spiegelt den Himmel
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if BODEN >= 3 && defined(USE_ENVMAP)
  if (bNass > 0.02) reflectedLight.indirectSpecular += bNass * (0.03 + 0.7 * pow(1.0 - saturate(dot(geometryViewDir, geometryNormal)), 5.0)) * getIBLRadiance(geometryViewDir, geometryNormal, 0.3);
#endif`);
    mattesLicht(sh);
  };
  m.customProgramCacheKey = () => 'inselboden';
  m.userData.boden = u;
  m.userData.simple = { boden: { uKarteA: u.uKarteA, uNah: u.uNah } };
  return m;
}

export function bodenAn(m, karte) {
  m.userData.boden.uKarteA.value = karte.a;
  m.userData.boden.uKarteB.value = karte.b;
}

export function bodenStufe(m, level) {
  // Filterung für flach gesehenen Boden: auf schwachen Chips teuer
  const { uKarteA, uKarteB, uNah } = m.userData.boden, n = [1, 2, 4, 8, 8][level];
  for (const { value: t } of [uKarteA, uKarteB, uNah]) {
    if (!t || t.anisotropy === n) continue;
    t.anisotropy = n;
    t.needsUpdate = true;
  }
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

/**
 * Pflaster des Dorfplatzes: abgetretene Kalksteinplatten verschiedener Größe, Moos in den Fugen. Jede Platte hat ihren
 * eigenen Ton und liegt ein wenig anders, am Rand fehlen Platten (bodenglsl.js).
 */
/** Rechtecke mit Pflaster als Werte für den Shader (PLATZ der Insel oder platz einer Karte) */
export const platzWerte = (platz = PLATZ) => ({ value: platz.map((r) => new THREE.Vector4(...r)) });

export function pflasterBoden(assets, platz) {
  const t = assets.textures.pflaster;
  const u = { uPlatten: { value: plattenTextur(assets) }, uPlatz: platzWerte(platz), uPflasterN: { value: t.nor } };
  const m = new THREE.MeshStandardMaterial({ name: 'pflaster', map: t.diff, roughness: 0.82, metalness: 0, vertexColors: true });
  m.defines.MATT = '';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBoden;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoden = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\nvarying vec2 vBoden;\nuniform sampler2D uPflasterN;\n${PFLASTER_EINFACH}`)
      .replace('#include <map_fragment>', `float pH;
  diffuseColor.rgb *= pflasterNah(map, vBoden, length(vViewPosition), pH);
  vec2 pN = texture2D(uPflasterN, vec2(vBoden.x, -vBoden.y) * ${(1 / PFLASTER).toFixed(6)}).rg * 2.0 - 1.0;
  pN.y = -pN.y;
  // jede Platte liegt ein wenig schief
  if (pH >= 0.0) pN += (fract(pH * vec2(13.1, 31.7)) - 0.5) * 0.07;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  if (pH < 0.0) roughnessFactor = 1.0;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(normal + mat3(viewMatrix) * vec3(pN.x, 0.0, pN.y));');
    mattesLicht(sh);
  };
  m.customProgramCacheKey = () => 'pflaster';
  m.userData.simple = { uv: `vec2(position.x, -position.z) * ${(1 / PFLASTER).toFixed(6)}`, pflaster: { uPlatten: u.uPlatten, uPlatz: u.uPlatz } };
  return m;
}

/** Hafen: gemalter Beton und Asphalt nach plan (kai.js: KAI, MOLE), aus der Nähe das Korn der Betontextur */
export function kaiBoden(assets, plan = KAI) {
  const t = assets.textures.concrete_floor_worn_001, k = kehrwert(t.diff);
  // Kehrwert der mittleren Helligkeit
  const korn = (1 / (0.2126 / k.x + 0.7152 / k.y + 0.0722 / k.z)).toFixed(3);
  const u = { uKai: { value: (plan.bild ||= kaiKarte(plan)) }, ...kaiWerte(plan), uKaiN: { value: t.nor } };
  const m = new THREE.MeshStandardMaterial({ name: 'kai', map: t.diff, roughness: 0.86, metalness: 0, vertexColors: true });
  m.defines.MATT = '';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBoden;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoden = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\nvarying vec2 vBoden;\nuniform sampler2D uKaiN;\n${KAI_GLSL}`)
      .replace('#include <map_fragment>', `vec2 kUv = vec2(vBoden.x, -vBoden.y) * ${(1 / KORN).toFixed(6)};
  diffuseColor.rgb *= kaiFarbe(vBoden, dot(texture2D(map, kUv).rgb, vec3(0.2126, 0.7152, 0.0722)) * ${korn});
  vec2 kN = texture2D(uKaiN, kUv).rg * 2.0 - 1.0;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(normal + mat3(viewMatrix) * vec3(kN.x, 0.0, -kN.y) * 0.8);');
    mattesLicht(sh);
  };
  m.customProgramCacheKey = () => 'kai';
  m.userData.simple = { korn, kai: { uKai: u.uKai, ...kaiWerte(plan) } };
  return m;
}

/** Glanz der Platten nur ab Hoch */
export function pflasterStufe(m, level) {
  const matt = level < 3;
  if ('MATT' in m.defines === matt) return;
  if (matt) m.defines.MATT = '';
  else delete m.defines.MATT;
  m.needsUpdate = true;
}
