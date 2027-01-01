import * as THREE from 'three';
import { noise } from './landplan.js';

// Schattierung der Arena, die sonst nur teure Grafikstufen rechnen (seit 22.12.2026): Wo Wand und Boden
// zusammenstoßen, in Ecken, unter Kisten und Büschen kommt weniger Himmelslicht hin, unter Dächern auch. Das
// wird beim Bauen der Karte einmal ausgerechnet und als kleine Karte von oben (eine Textur) gespeichert; beim
// Zeichnen kostet es einen Blick in diese Textur. Dazu große, weiche Flecken gegen das sichtbare Kachelmuster
// (an Wänden laufen sie senkrecht herunter wie alte Regenspuren) und ein Schmutzrand unten an der Wand.
//
// Kanäle: r = wie viel ringsum verstellt ist, g = Dach darüber, b = Höhe des Dachs (Meter / 16), a = Flecken

/** Schnee (world/winter.js): 0 oder 1, gilt für Arena, Pflanzen und Landschaft; dazu seine Farbe */
export const SNOW = { value: 0 };
export const SNOW_COLOR = 'vec3(0.53, 0.575, 0.64)';

/** gemeinsame Werte für alle Materialien der Arena */
export const SHADE = {
  uShadeMap: { value: null },
  // Ecke der Karte (x, z) und 1 / Größe
  uShadeRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  // wie dunkel es unter Dächern ist
  uShadeCover: { value: 0.45 },
  uSnow: SNOW,
};

export const SHADE_VERT_PARS = /* glsl */ `
uniform vec4 uShadeRect;
varying vec4 vShade;
// 35 cm vor der Wand nachsehen: dort steht, wie eng es davor ist
void shadeVertex(vec3 p, vec3 n) {
  vShade = vec4((p.xz + n.xz * 0.35 - uShadeRect.xy) * uShadeRect.zw, p.y, n.y);
}`;

export const SHADE_FRAG_PARS = /* glsl */ `
uniform sampler2D uShadeMap;
uniform float uShadeCover;
uniform float uSnow;
varying vec4 vShade;
// wie viel Schnee hier liegt (rechnet shadeOf mit aus)
float shadeSnow;
// Himmelslicht (0 bis 1); tint: Flecken und Schmutzrand für die Farbe
float shadeOf(out vec3 tint) {
  vec4 t = texture2D(uShadeMap, vShade.xy);
  float y = max(0.0, vShade.z);
  float low = exp(-y * 1.7);
  float wall = 1.0 - smoothstep(0.3, 0.8, abs(vShade.w));
  float side = max(0.0, t.r - 0.3) * 0.9 * exp(-y * 0.2) + 0.46 * low;
  float occ = mix(vShade.w < 0.0 ? 0.35 : min(0.62, t.r * 1.2) * low, side, wall);
  float ao = 1.0 - 0.95 * occ;
  float lid = t.g * smoothstep(0.15, -0.1, y - t.b * 16.0);
  ao *= 1.0 - uShadeCover * lid;
  // Schnee: auf allem, was nach oben zeigt und kein Dach über sich hat, mit freien Stellen; unten an Wänden ein Rand
  float lay = smoothstep(0.5, 0.85, vShade.w) * smoothstep(0.16, 0.42, t.a + 0.16 * min(1.0, y) + 0.25 * t.r);
  float foot = wall * smoothstep(0.17, 0.03, vShade.z - 0.2 * t.a);
  shadeSnow = uSnow * max(lay, foot) * (1.0 - smoothstep(0.15, 0.6, lid));
  tint = vec3(0.84 + 0.32 * t.a) * mix(vec3(1.0), vec3(0.76, 0.7, 0.62), wall * exp(-y * 3.0) * (0.35 + 0.5 * t.a));
  return ao;
}`;

/** die Schattierung in ein normales Material einbauen (einmal je Material) */
export function shadeMaterial(m) {
  if (!m?.isMeshStandardMaterial || m.userData.shaded) return;
  m.userData.shaded = true;
  const before = m.onBeforeCompile;
  const key = `${m.customProgramCacheKey()}/schattiert`;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, SHADE);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>${SHADE_VERT_PARS}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
  {
    vec4 sp = vec4(transformed, 1.0);
    vec3 sn = objectNormal;
    #ifdef USE_INSTANCING
    sp = instanceMatrix * sp;
    sn = mat3(instanceMatrix) * sn;
    #endif
    shadeVertex((modelMatrix * sp).xyz, normalize(mat3(modelMatrix) * sn));
  }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${SHADE_FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 shadeTint;
  float shadeAo = shadeOf(shadeTint);
  // die Körnung des Bodens scheint schwach durch, sonst wäre der Schnee eine glatte weiße Fläche
  diffuseColor.rgb *= shadeTint;
  diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR} * (0.84 + 0.45 * min(0.6, diffuseColor.g)), shadeSnow);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.85, shadeSnow);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  metalnessFactor *= 1.0 - shadeSnow;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(mix(normal, nonPerturbedNormal, shadeSnow * 0.25));`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= shadeAo;
  reflectedLight.indirectSpecular *= shadeAo;
  reflectedLight.directDiffuse *= 0.6 + 0.4 * shadeAo;`);
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
}

/** Schnee auf Laub: was nach oben zeigt, wird heller (die Blätter haben keine Schattierung aus der Karte von oben) */
export function snowLeaves(m) {
  if (!m?.isMeshStandardMaterial || m.userData.snowy) return;
  m.userData.snowy = true;
  const before = m.onBeforeCompile;
  const key = `${m.customProgramCacheKey()}/schnee`;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.uSnow = SNOW;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vSnow;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n  vSnow = uSnow * 0.8 * smoothstep(0.1, 0.8, normalize(mat3(modelMatrix) * objectNormal).y);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSnow;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, vSnow);`);
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
}

// kachelbares Rauschen (256 x 256) für die Flecken, einmal gerechnet
let tile = null;
function spots() {
  if (tile) return tile;
  const n = 256;
  tile = new Float32Array(n * n);
  // über den Rand hinweg gemischt, damit es sich nahtlos wiederholt
  const at = (x, y, f, s) => noise((x / n) * f, (y / n) * f, s);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const wx = Math.min(1, (n - x) / 48), wy = Math.min(1, (n - y) / 48);
      const v = (a, b) => 0.5 * at(a, b, 9, 5) + 0.3 * at(a, b, 23, 6) + 0.2 * at(a, b, 57, 7);
      let k = v(x, y);
      if (wx < 1) k = k * wx + v(x - n, y) * (1 - wx);
      if (wy < 1) k = k * wy + v(x, y - n) * (1 - wy);
      tile[y * n + x] = k;
    }
  }
  return tile;
}

// drei Mittelungen hintereinander sind fast eine Glockenkurve; laufende Summe, also unabhängig vom Radius
function blur(a, w, h, r) {
  const b = new Float32Array(a.length);
  const pass = (src, dst, n, m, sx, sy) => {
    const k = 1 / (2 * r + 1);
    for (let j = 0; j < m; j++) {
      const o = j * sy;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += i >= 0 && i < n ? src[o + i * sx] : 0;
      for (let i = 0; i < n; i++) {
        dst[o + i * sx] = sum * k;
        if (i + r + 1 < n) sum += src[o + (i + r + 1) * sx];
        if (i - r >= 0) sum -= src[o + (i - r) * sx];
      }
    }
  };
  for (let i = 0; i < 2; i++) {
    pass(a, b, w, h, 1, w);
    pass(b, a, h, w, w, 1);
  }
  return a;
}

// aufgehobene Stücke der Karte von oben: [Anfang, Bytes]
let zurueck = [];

/** Hier steht kein Haus mehr (der Panzer hat es umgefahren, breakables.js): kein Dach mehr darüber, kaum noch Schatten der Wände */
export function shadeWeg(x0, x1, z0, z1) {
  const t = SHADE.uShadeMap.value, R = SHADE.uShadeRect.value;
  if (!t?.image?.data) return;
  const { data, width: w, height: h } = t.image, m = 0.9;
  const i0 = Math.max(0, Math.floor((x0 - m - R.x) * R.z * w)), i1 = Math.min(w, Math.ceil((x1 + m - R.x) * R.z * w));
  const j0 = Math.max(0, Math.floor((z0 - m - R.y) * R.w * h)), j1 = Math.min(h, Math.ceil((z1 + m - R.y) * R.w * h));
  for (let j = j0; j < j1; j++) {
    const o = (j * w + i0) * 4;
    zurueck.push([o, data.slice(o, o + (i1 - i0) * 4)]);
    for (let i = 0; i < i1 - i0; i++) {
      data[o + i * 4] *= 0.4;
      data[o + i * 4 + 1] = 0;
    }
    // nur diese Zeilen an die Grafikkarte
    t.addUpdateRange(o, (i1 - i0) * 4);
  }
  t.needsUpdate = true;
}

/** alles steht wieder (neue Partie) */
export function shadeHeil() {
  const t = SHADE.uShadeMap.value;
  if (!zurueck.length || !t?.image?.data) return;
  for (const [o, alt] of zurueck.reverse()) {
    t.image.data.set(alt, o);
    t.addUpdateRange(o, alt.length);
  }
  zurueck = [];
  t.needsUpdate = true;
}

/** Karte von oben für die gerade gebaute Arena rechnen */
export function buildShade(arena) {
  const map = arena.map;
  zurueck = [];
  const [sw, sd] = map.size;
  const W = sw + 4, D = sd + 4;
  const px = Math.max(0.13, Math.max(W, D) / 1024);
  const w = Math.ceil(W / px), h = Math.ceil(D / px);
  const block = new Float32Array(w * h), cover = new Float32Array(w * h), high = new Float32Array(w * h);
  const X = (x) => (x + W / 2) / px, Z = (z) => (z + D / 2) / px;
  const rect = (x0, x1, z0, z1, fn) => {
    const i0 = Math.max(0, Math.round(X(x0))), i1 = Math.min(w, Math.round(X(x1)));
    const j0 = Math.max(0, Math.round(Z(z0))), j1 = Math.min(h, Math.round(Z(z1)));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) fn(j * w + i);
  };
  const disc = (x, z, r, v) => rect(x - r, x + r, z - r, z + r, (k) => {
    const dx = (k % w) + 0.5 - X(x), dz = Math.floor(k / w) + 0.5 - Z(z);
    const f = 1 - Math.hypot(dx, dz) * px / r;
    if (f > 0) block[k] = Math.max(block[k], v * Math.min(1, f * 2));
  });
  for (const b of arena.boxes) {
    if (!b.mat || b.mat === 'ground' || b.mat === 'lamp') continue;
    const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max;
    if (y0 < 0.4 && y1 > 0.25) {
      const v = Math.min(1, y1 / 1.1);
      rect(x0, x1, z0, z1, (k) => { if (block[k] < v) block[k] = v; });
    }
    // Dächer und Decken: breit genug, damit Stangen und Leitungen nicht zählen
    if (y0 > 1.7 && Math.min(x1 - x0, z1 - z0) > 0.9) {
      rect(x0, x1, z0, z1, (k) => {
        cover[k] = 1;
        if (high[k] < y0) high[k] = y0;
      });
    }
  }
  for (const p of arena.props) if (p.top < 2.4) disc(p.x, p.z, Math.max(p.hx, p.hz) * 1.25, Math.min(1, p.top / 1.1));
  for (const b of arena.bushes || []) disc(b.x, b.z, b.r * 1.15, 0.75);
  for (const [x, z, s = 1] of arena.floraSpec?.trees || []) disc(x, z, 1.7 * s, 0.55);
  blur(block, w, h, Math.max(1, Math.round(0.42 / px)));
  blur(cover, w, h, Math.max(1, Math.round(0.45 / px)));
  // Dachhöhe über den Rand hinaus, sonst hätte der weiche Rand des Dachs die Höhe 0
  const reach = Math.max(1, Math.round(1.4 / px));
  const wide = high.slice();
  for (const [sx, n, m, sy] of [[1, w, h, w], [w, h, w, 1]]) {
    for (let j = 0; j < m; j++) {
      let last = -1e9, v = 0;
      for (let i = 0; i < n; i++) {
        const k = j * sy + i * sx;
        if (wide[k] > 0) { last = i; v = wide[k]; } else if (i - last <= reach) wide[k] = v;
      }
      last = 1e9;
      for (let i = n - 1; i >= 0; i--) {
        const k = j * sy + i * sx;
        if (high[k] > 0) { last = i; v = high[k]; } else if (last - i <= reach && !wide[k]) wide[k] = v;
      }
    }
    high.set(wide);
  }
  const T = spots();
  const data = new Uint8Array(w * h * 4);
  const f = px / 0.13;
  for (let j = 0, k = 0; j < h; j++) {
    for (let i = 0; i < w; i++, k++) {
      const a = T[((j * f) & 255) * 256 + ((i * f) & 255)], b = T[((j * f * 0.31) & 255) * 256 + ((i * f * 0.31) & 255)];
      data[k * 4] = 255 * Math.min(1, block[k]);
      data[k * 4 + 1] = 255 * Math.min(1, cover[k]);
      data[k * 4 + 2] = 255 * Math.min(1, high[k] / 16);
      data[k * 4 + 3] = 255 * Math.min(1, Math.max(0, 0.5 + (0.45 * a + 0.55 * b - 0.5) * 1.9));
    }
  }
  const t = new THREE.DataTexture(data, w, h);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  SHADE.uShadeMap.value?.dispose();
  SHADE.uShadeMap.value = t;
  SHADE.uShadeRect.value.set(-W / 2, -D / 2, 1 / (w * px), 1 / (h * px));
  SHADE.uShadeCover.value = map.shadeCover ?? 0.45;
  return t;
}
