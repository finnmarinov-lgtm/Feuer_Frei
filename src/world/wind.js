import * as THREE from 'three';

// Wind für alles, was wächst: Bäume, Büsche, Gras und Blumen fragen dieselbe Böe ab, so läuft eine Welle sichtbar durch
// die Wiese, die Büsche und die Kronen. Gerechnet wird im Eckpunkt, das kostet auch schwache Chips kaum etwas. Der Wind
// bewegt nur das Bild, nie Kollision oder Sicht der KI.

export const WIND = {
  // Richtung (x, z), Stärke (0 bis 1), Zeit (s)
  uWind: { value: new THREE.Vector4(0.83, 0.56, 1, 0) },
};

/** einmal je Bild (game.js) */
export function windTick(dt) {
  const w = WIND.uWind.value;
  // nach einer Stunde von vorn: große Zahlen werden im Shader ungenau
  w.w = (w.w + dt) % 3600;
}

/**
 * GLSL: windAt(p, flex, phase) liefert die Verschiebung (Meter, Welt) einer Stelle p. flex: wie weit sie ausschlagen
 * darf (Meter bei voller Böe, am Boden 0), phase: 0 bis 1, damit nicht alles im Takt schwingt.
 */
export const WIND_GLSL = /* glsl */ `
uniform vec4 uWind;
float windGust(vec2 p) {
  // breite Böen, die mit gut 5 m/s über die Karte ziehen, dazwischen ruhigere Stellen
  float s = dot(p, uWind.xy) * 0.11 - uWind.w * 0.62;
  float c = dot(p, vec2(-uWind.y, uWind.x)) * 0.07;
  return 0.5 + 0.32 * sin(s + sin(c * 1.7 + uWind.w * 0.13) * 1.4) + 0.18 * sin(s * 2.3 + c * 3.1 + 1.7);
}
vec3 windAt(vec3 p, float flex, float phase) {
  float g = windGust(p.xz) * uWind.z;
  float t = uWind.w + phase * 6.2831;
  // Grundneigung in Windrichtung, darauf Schwingen und feines Zittern
  float lean = g * 0.6 + g * 0.4 * sin(t * 1.9 + p.x * 0.35 + p.z * 0.27);
  float side = 0.28 * g * sin(t * 2.7 + p.x * 0.8);
  float shiver = 0.12 * g * sin(t * 8.3 + p.x * 3.1 + p.y * 2.3 + p.z * 2.7);
  vec2 d = uWind.xy * (lean + shiver) + vec2(-uWind.y, uWind.x) * (side + shiver);
  return vec3(d.x, -0.18 * lean * lean, d.y) * flex;
}`;

/** die Teile eines Vertex-Shaders mit den üblichen Bausteinen von three.js um den Wind ergänzen (siehe windMaterial) */
export function windVertex(src, { pars = '', flex, phase = '0.0', plus = '' }) {
  return src
    .replace('#include <common>', `#include <common>\n${pars}\n${WIND_GLSL}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
  vec4 windP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  windP = instanceMatrix * windP;
  #endif
  vec3 windOff = windAt((modelMatrix * windP).xyz, ${flex}, ${phase})${plus && ` + ${plus}`};`)
    .replace('#include <project_vertex>', THREE.ShaderChunk.project_vertex.replace('mvPosition = modelViewMatrix * mvPosition;', 'mvPosition = modelViewMatrix * mvPosition;\n  mvPosition.xyz += mat3(viewMatrix) * windOff;'))
    .replace('#include <worldpos_vertex>', THREE.ShaderChunk.worldpos_vertex.replace('worldPosition = modelMatrix * worldPosition;', 'worldPosition = modelMatrix * worldPosition;\n\tworldPosition.xyz += windOff;'));
}

/**
 * Wind in ein fertiges Material einbauen (MeshStandardMaterial, MeshDepthMaterial). flex: GLSL-Ausdruck für den
 * Ausschlag in Metern, phase: GLSL-Ausdruck von 0 bis 1; beide dürfen Attribute benutzen, die pars vereinbart. Für den
 * Schatten dasselbe am customDepthMaterial aufrufen, sonst steht er still.
 *   windMaterial(m, { pars: 'attribute vec2 aWind;', flex: 'aWind.x', phase: 'aWind.y' })
 * plus: weitere Verschiebung (vec3, Welt), die nichts mit dem Wind zu tun hat (umgefahrene Bäume, baumvorlagen.js).
 * Das sparsame Gegenstück für "Sehr niedrig" (simple.js) bewegt sich dann von selbst mit. Eigene Shader binden
 * WIND_GLSL selbst ein und nehmen WIND.uWind als Uniform dazu.
 */
export function windMaterial(m, opts) {
  const before = m.onBeforeCompile;
  const key = `${m.customProgramCacheKey()}/wind:${opts.flex}:${opts.phase || ''}`;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.uWind = WIND.uWind;
    sh.vertexShader = windVertex(sh.vertexShader, opts);
  };
  m.customProgramCacheKey = () => key;
  m.userData.wind = opts;
  m.needsUpdate = true;
  return m;
}
