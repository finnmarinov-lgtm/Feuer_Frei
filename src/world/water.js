import * as THREE from 'three';
import { LIGHT } from './simple.js';
import { noise } from './landplan.js';
import { NEBEL_TON } from './look.js';

// Meer und Hafenbecken: kleine Wellen (zwei wandernde Schichten einer Wellentextur), Spiegelung des Himmels je
// nach Blickwinkel, Glitzern der Sonne und am Horizont derselbe Dunst wie im Himmel, ohne Kante dazwischen.
// Ein eigener kleiner Shader für alle Grafikstufen, billiger als das normale Material von vorher.

export const WATER_TIME = { value: 0 };

const VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
#include <common>
${NEBEL_TON}
uniform sampler2D uWaves;
uniform float uTime;
uniform vec3 uHaze;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmb0;
uniform vec3 uAmbY;
// Ufer einer runden Insel: Radius und Breite des hellen Streifens (0 = keiner)
uniform vec2 uShore;
// Insel: Grundradius der Küste (0 = keine). Dieselbe Formel wie coast() und groundY() in insel.js
uniform float uCoast;
varying vec3 vW;
// Abstand zur Wasserlinie (Meter, nach außen positiv)
float offshore(vec2 p) {
  float a = atan(p.y, p.x);
  return length(p) - uCoast - 5.0 * (1.0 + sin(3.0 * a + 0.7)) - 3.0 * (1.0 + sin(7.0 * a + 2.1)) - 5.5;
}
void main() {
  vec3 V = cameraPosition - vW;
  float dist = length(V);
  V /= dist;
  vec3 haze = uHaze * nebelTon(-dot(V, uSunDir));
  vec2 a = texture2D(uWaves, vW.xz / 6.5 + uTime * vec2(0.031, 0.019)).xy;
  vec2 b = texture2D(uWaves, vW.zx / 21.0 - uTime * vec2(0.011, 0.016)).xy;
  // weit weg glatter, sonst flimmert es
  vec2 n = (a + b - 1.0) * (0.62 / (1.0 + dist * 0.012));
  vec3 N = normalize(vec3(n.x, 1.0, n.y));
  float F = 0.03 + 0.8 * pow(1.0 - max(0.0, dot(N, V)), 4.0);
  vec3 R = reflect(-V, N);
  vec3 light = uAmb0 + uAmbY + uSunColor * max(0.0, dot(N, uSunDir));
  vec3 sky = mix(haze, vec3(0.17, 0.33, 0.6), sqrt(clamp(R.y, 0.0, 1.0)));
  float shore = uShore.x > 0.0 ? 1.0 - smoothstep(uShore.x, uShore.x + uShore.y, length(vW.xz) + (a.x - 0.5) * 9.0) : 0.0;
  vec3 body = mix(vec3(0.012, 0.07, 0.092), vec3(0.075, 0.24, 0.225), shore) * light;
  vec3 col = mix(body, sky, F);
  if (uCoast > 0.0) {
    float d = offshore(vW.xz);
    if (d < 14.0) {
      // seicht: der Sand scheint durch
      float shallow = 1.0 - smoothstep(-0.5, 5.0, d);
      col = mix(col, vec3(0.3, 0.26, 0.17) * light, shallow * 0.72 * (1.0 - F));
      // Brandung: schmale Schaumkämme laufen auf den Strand zu, dazu ein Saum, der auf und ab leckt
      float rough = (a.x - 0.5) * 2.4 + (b.y - 0.5) * 3.4;
      float roll = fract((d + rough) / 5.2 + uTime * 0.13);
      float crest = smoothstep(0.8, 0.93, roll) * (1.0 - smoothstep(0.96, 1.0, roll)) * (1.0 - smoothstep(4.0, 12.0, d));
      float edge = 1.0 - smoothstep(0.1, 1.0, d + rough * 0.5 - 0.55 * sin(uTime * 0.82) - 0.1);
      float holes = smoothstep(0.32, 0.62, texture2D(uWaves, vW.xz / 2.3 + uTime * 0.02).x + 0.12);
      col = mix(col, vec3(0.8, 0.85, 0.86) * light, clamp((crest * 0.6 + edge * 0.85) * (0.45 + 0.55 * holes), 0.0, 0.92));
    }
  }
  col += uSunColor * 5.0 * pow(max(0.0, dot(R, uSunDir)), 260.0);
  col = mix(col, haze, 1.0 - exp(-dist * dist / 2400000.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let waves = null;
/** kachelbare Wellen: Neigung in x und z als Farbe */
function waveTexture() {
  if (waves) return waves;
  const n = 256;
  const H = new Float32Array(n * n);
  // Summe von Sinuswellen mit ganzen Schwingungen je Kachel: nahtlos
  let s = 41;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 34; k++) {
    const f = 2 + Math.floor(rand() ** 1.6 * 17), dir = rand() * Math.PI * 2;
    const fx = Math.round(Math.cos(dir) * f), fy = Math.round(Math.sin(dir) * f);
    const amp = 1 / (1.5 + Math.hypot(fx, fy)), ph = rand() * 7;
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        const v = Math.sin(((x * fx + y * fy) / n) * Math.PI * 2 + ph);
        // spitze Kämme, runde Täler
        H[i] += amp * (1 - Math.abs(v)) * 0.8 + amp * v * 0.4;
      }
    }
  }
  const data = new Uint8Array(n * n * 4);
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i++) {
      const dx = H[y * n + ((x + 1) % n)] - H[y * n + ((x + n - 1) % n)];
      const dy = H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x];
      data[i * 4] = 128 - Math.max(-127, Math.min(127, dx * 260 * (0.8 + 0.4 * noise(x / 40, y / 40, 3))));
      data[i * 4 + 1] = 128 - Math.max(-127, Math.min(127, dy * 260));
      data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
  }
  waves = new THREE.DataTexture(data, n, n);
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
  waves.magFilter = THREE.LinearFilter;
  waves.minFilter = THREE.LinearMipmapLinearFilter;
  waves.generateMipmaps = true;
  waves.anisotropy = 4;
  waves.needsUpdate = true;
  return waves;
}

// Farbe des Dunstes: dieselbe wie im Himmel (environment.js trägt sie ein, die Atombombe färbt sie)
export const HAZE = { value: new THREE.Color(0xc3cdd6) };

export function waterMaterial(map) {
  return new THREE.ShaderMaterial({
    name: 'water',
    uniforms: {
      uWaves: { value: waveTexture() }, uTime: WATER_TIME, uHaze: HAZE,
      uSunDir: LIGHT.uSunDir, uSunColor: LIGHT.uSunColor, uAmb0: LIGHT.uAmb0, uAmbY: LIGHT.uAmbY,
      uCoast: { value: map.coast || 0 },
      uShore: { value: new THREE.Vector2(map.shore?.[0] || 0, map.shore?.[1] || 1) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: false,
  });
}
