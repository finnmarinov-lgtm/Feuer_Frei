import * as THREE from 'three';
import { SHADE, SHADE_FRAG_PARS, SHADE_VERT_PARS, SNOW_COLOR } from './shade.js';
import { WIND, windVertex } from './wind.js';
import { BODEN_EINFACH, KACHEL, PFLASTER, PFLASTER_EINFACH } from './bodenglsl.js';
import { KAI_GLSL, KORN } from './kai.js';

// Sparsame Oberfläche der Arena für die Grafikstufe "Sehr niedrig": Farbe aus der Textur, Sonne mit
// Schatten und das Umgebungslicht als grobe Näherung. Sonne und Umgebungslicht rechnet schon der
// Eckpunkt (die Kästen haben ebene Flächen, da ändert sich nichts dazwischen), pro Bildpunkt bleiben
// eine Textur und ein Blick in die Schattenkarte. Auf Intel UHD etwa ein Drittel der Kosten des normalen
// Materials. Relief, Glanz und Licht von Mündungsfeuer gibt es hier nicht.

// Licht für alle sparsamen Materialien: wird von environment.js gefüllt (und vom Blitz der Atombombe)
export const LIGHT = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Vector3() },
  // Umgebungslicht: Grundwert und Richtungsanteile
  uAmb0: { value: new THREE.Vector3() },
  uAmbX: { value: new THREE.Vector3() },
  uAmbY: { value: new THREE.Vector3() },
  uAmbZ: { value: new THREE.Vector3() },
  // Schein der Sonnenscheibe im Himmel: hellt alles auf, was zu ihr zeigt, auch im Schatten
  uGlare: { value: new THREE.Vector3() },
};

/** Stufen weich überblenden (Bäume): vBlende 0 = ganz da, sonst Anteil beim Kommen (+) oder Gehen (-) */
export const BLENDE_FRAG = /* glsl */ `
  if (vBlende != 0.0) {
    float raster = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (vBlende > 0.0 ? raster > vBlende : raster < -vBlende) discard;
  }`;

const VERT = /* glsl */ `
#include <common>
#ifdef SIMPLE_SHADE
${SHADE_VERT_PARS}
#endif
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
uniform vec3 uColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmb0;
uniform vec3 uAmbX;
uniform vec3 uAmbY;
uniform vec3 uAmbZ;
uniform vec3 uGlare;
uniform float uSnow;
varying vec2 vUvS;
varying vec3 vAmb;
varying vec3 vSun;
// Farbe der Fläche, w = Schnee darauf (ohne Schattierung aus der Karte von oben)
varying vec4 vBase;
#ifdef SIMPLE_BLENDE
attribute float SIMPLE_BLENDE;
varying float vBlende;
#endif
// ZUSATZ_VERT_PARS
void main() {
  // ZUSATZ_VERT
  #ifdef SIMPLE_BLENDE
  vBlende = SIMPLE_BLENDE;
  #endif
  #ifdef SIMPLE_UV
  vUvS = SIMPLE_UV;
  #else
  vUvS = uv;
  #endif
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  #include <fog_vertex>
  vec3 n = normalize(transformNormalByInverseViewMatrix(transformedNormal, viewMatrix));
  vec3 base = uColor;
  #ifdef USE_COLOR
  base *= color;
  #endif
  #ifdef USE_INSTANCING_COLOR
  base *= instanceColor;
  #endif
  float toSun = max(0.0, dot(n, uSunDir));
  vAmb = max(vec3(0.0), uAmb0 + uAmbX * n.x + uAmbY * n.y + uAmbZ * n.z + uGlare * toSun);
  #ifdef SIMPLE_LAUB
  // Laub: die Sonne scheint durch die Blätter
  toSun = max(toSun, SIMPLE_LAUB * clamp(0.45 - 0.55 * dot(n, uSunDir), 0.0, 1.0));
  #endif
  // ZUSATZ_LICHT
  vSun = uSunColor * toSun;
  vBase = vec4(base, uSnow * smoothstep(0.2, 0.65, n.y));
  #ifdef SIMPLE_SHADE
  shadeVertex(worldPosition.xyz, n);
  #endif
}`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
#include <shadowmap_pars_fragment>
#ifdef SIMPLE_MAP
uniform sampler2D map;
#endif
#ifdef SIMPLE_BODEN
${BODEN_EINFACH}
#endif
#ifdef SIMPLE_PFLASTER
${PFLASTER_EINFACH}
#endif
#ifdef SIMPLE_KAI
${KAI_GLSL}
#endif
varying vec2 vUvS;
varying vec3 vAmb;
varying vec3 vSun;
varying vec4 vBase;
#ifdef SIMPLE_SHADE
${SHADE_FRAG_PARS}
#endif
#ifdef SIMPLE_BLENDE
varying float vBlende;
#endif
// ZUSATZ_FRAG_PARS
void main() {
  #ifdef SIMPLE_BLENDE
  ${BLENDE_FRAG}
  #endif
  #ifdef SIMPLE_BODEN
  // Boden der Insel: Farbe aus der Bodenkarte, Gras und Wege gemischt wie im normalen Material (boden.js)
  vec4 tex = vec4(bodenNah(vec2(vUvS.x, -vUvS.y) * ${KACHEL.toFixed(3)}), 1.0);
  #elif defined(SIMPLE_PFLASTER)
  // Dorfplatz: eigener Ton je Platte, am Rand fehlen welche (bodenglsl.js)
  float platteH;
  vec4 tex = vec4(pflasterNah(map, vec2(vUvS.x, -vUvS.y) * ${PFLASTER.toFixed(1)}, 1.0 / gl_FragCoord.w, platteH), 1.0);
  #elif defined(SIMPLE_KAI)
  // Hafen: gemalter Beton und Asphalt mit Fugen (kai.js)
  vec4 tex = vec4(kaiFarbe(vec2(vUvS.x, -vUvS.y) * ${KORN.toFixed(2)}, dot(texture2D(map, vUvS).rgb, vec3(0.2126, 0.7152, 0.0722)) * SIMPLE_KAI), 1.0);
  #elif defined(SIMPLE_MAP)
  vec4 tex = texture2D(map, vUvS);
  #ifdef SIMPLE_ALPHA
  // Laub: Blätter ausgestanzt wie im normalen Material
  if (tex.a < 0.5) discard;
  #endif
  #ifdef SIMPLE_LUMA
  // Kalkputz: nur die Helligkeit der Textur, die Farbe kommt vom Eckpunkt
  tex.rgb = vec3(mix(0.74, dot(tex.rgb, vec3(0.299, 0.587, 0.114)) * SIMPLE_LUMA, 0.6));
  #endif
  #endif
  vec3 albedo = vBase.rgb;
  #ifdef SIMPLE_MAP
  albedo *= tex.rgb;
  #endif
  // ZUSATZ_FARBE
  float sh = 1.0;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF)
  vec3 c = vDirectionalShadowCoord[0].xyz;
  c.z += directionalLightShadows[0].shadowBias;
  // außerhalb der Schattenkarte ist Sonne
  if (c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 && c.z < 1.0) sh = texture(directionalShadowMap[0], c);
  #if NUM_DIR_LIGHT_SHADOWS > 1
  else {
    c = vDirectionalShadowCoord[1].xyz;
    c.z += directionalLightShadows[1].shadowBias;
    if (c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 && c.z < 1.0) sh = texture(directionalShadowMap[1], c);
  }
  #endif
  #endif
  #ifdef SIMPLE_SHADE
  vec3 shadeTint;
  float ao = shadeOf(shadeTint);
  vec3 col = (vAmb * ao + vSun * (sh * (0.6 + 0.4 * ao))) * mix(albedo * shadeTint, ${SNOW_COLOR} * (0.76 + 0.5 * min(0.6, albedo.g)), shadeSnow);
  #else
  vec3 col = (vAmb + vSun * sh) * mix(albedo, ${SNOW_COLOR}, vBase.w);
  #endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/**
 * Eigene Farbrechnung eines Materials (material.userData.simple.zusatz): vertPars, vert, fragPars, farbe (setzt albedo aus tex,
 * vUvS und vBase), licht (ändert vAmb), uniforms. So sehen z. B. abgeplatzter Putz und Rost auch auf "Sehr niedrig" richtig aus (stoffe.js).
 */
function mitZusatz(code, z) {
  if (!z) return code;
  return code.replace('// ZUSATZ_VERT_PARS', () => z.vertPars || '').replace('// ZUSATZ_VERT', () => z.vert || '').replace('// ZUSATZ_LICHT', () => z.licht || '')
    .replace('// ZUSATZ_FRAG_PARS', () => z.fragPars || '').replace('// ZUSATZ_FARBE', () => z.farbe || '');
}

const cache = new WeakMap();

/** sparsames Gegenstück zu einem Material der Arena (null: gibt es nicht, z. B. leuchtende Lampen) */
export function simpleMaterial(full) {
  if (!full?.isMeshStandardMaterial) return null;
  let m = cache.get(full);
  if (m) return m;
  const defines = {};
  // Zusätze einzelner Materialien: boden, pflaster = Werte für Inselboden und Dorfplatz (boden.js), kai = Hafen, luma = Kalkputz
  const extra = full.userData.simple || {};
  if (full.map) defines.SIMPLE_MAP = '';
  // Arena: Schattierung aus der Karte von oben (shade.js)
  if (full.userData.shaded) defines.SIMPLE_SHADE = '';
  if (full.map && full.alphaTest > 0) defines.SIMPLE_ALPHA = '';
  // Büsche: Spalte der Pflanzenart im Blätterbild je Instanz
  if (extra.uv) defines.SIMPLE_UV = extra.uv;
  if (full.map && extra.boden) defines.SIMPLE_BODEN = '';
  if (full.map && extra.pflaster) defines.SIMPLE_PFLASTER = '';
  if (full.map && extra.kai) defines.SIMPLE_KAI = extra.korn;
  if (extra.laub) defines.SIMPLE_LAUB = extra.laub.toFixed(3);
  // Bäume: Attribut mit dem Anteil beim Wechsel der Feinheitsstufe
  if (extra.blende) defines.SIMPLE_BLENDE = extra.blende;
  if (full.map && extra.luma) defines.SIMPLE_LUMA = extra.luma.toFixed(3);
  m = new THREE.ShaderMaterial({
    name: `Einfach ${full.name || ''}`,
    defines,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...LIGHT,
      ...SHADE,
      ...WIND,
      uColor: { value: new THREE.Vector3(full.color.r, full.color.g, full.color.b) },
      map: { value: full.map },
      ...extra.boden,
      ...extra.zusatz?.uniforms,
      ...extra.pflaster,
      ...extra.kai,
    },
    // Pflanzen bewegen sich im Wind wie im normalen Material (wind.js)
    vertexShader: full.userData.wind ? windVertex(VERT, full.userData.wind) : mitZusatz(VERT, extra.zusatz),
    fragmentShader: mitZusatz(FRAG, extra.zusatz),
    lights: true,
    fog: true,
    vertexColors: !!full.vertexColors,
    side: full.side,
  });
  cache.set(full, m);
  return m;
}

export function dropSimple(full) {
  cache.get(full)?.dispose();
  cache.delete(full);
}
