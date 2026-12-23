import * as THREE from 'three';
import { MAP } from './map.js';

// Echte Grashalme auf der Insel (seit 23.12.2026). Die Büschel liegen fest in der Welt, gezeichnet wird aber nur ein
// Quadrat vor der Kamera: Jedes Büschel hat einen Platz in einer Kachel mit Kantenlänge L, und der Vertex-Shader
// rückt es um ganze Kacheln dorthin, wo die Kamera gerade ist. So reicht ein einziger Zeichenaufruf für die ganze
// Insel, und am Prozessor kostet es nichts. Eine kleine Karte (MASK) sagt je Stelle, wie dicht das Gras steht (nicht
// auf Wegen, in Häusern, am Strand) und welche Farbe der Boden dort hat. Die Halme sind niedrig (höchstens knapp
// 30 cm): Niemand kann sich darin verstecken, sonst wäre man mit wenig Grafik im Vorteil.

const MASK = 512;
const SPAN = 224;
// so nah an Wänden und Platten wächst nichts (m)
const PAD = 0.3;
// je Grafikstufe: Büschel und Kantenlänge der Kachel (m)
export const GRASS = {
  niedrig: { n: 4200, L: 26 },
  mittel: { n: 11000, L: 36 },
  hoch: { n: 24000, L: 46 },
  ultra: { n: 52000, L: 62 },
};

/** ein Büschel: sechs schmale Halme (je ein Dreieck), leicht nach außen geneigt; y = 0 unten, 1 an der Spitze */
function tuft() {
  const pos = [];
  const blades = 6;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.5;
    const r = 0.05 + 0.075 * (i % 3);
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    // Breite quer zu einer eigenen Richtung, Spitze nach außen geneigt
    const b = a + 1.1 + i * 0.7;
    const w = 0.015;
    const h = [1, 0.72, 0.86, 0.62, 0.94, 0.78][i];
    const lean = 0.05 + 0.03 * (i % 3);
    pos.push(cx - Math.cos(b) * w, 0, cz - Math.sin(b) * w, cx + Math.cos(b) * w, 0, cz + Math.sin(b) * w, cx + Math.cos(a) * lean, h, cz + Math.sin(a) * lean);
  }
  return new Float32Array(pos);
}

/** mittlere Farbe einer Textur (linear) */
function meanColor(tex) {
  const c = document.createElement('canvas');
  c.width = c.height = 4;
  const x = c.getContext('2d', { willReadFrequently: true });
  try {
    x.drawImage(tex.image, 0, 0, 4, 4);
    const d = x.getImageData(0, 0, 4, 4).data;
    const col = new THREE.Color(0, 0, 0), one = new THREE.Color();
    for (let i = 0; i < 64; i += 4) {
      one.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
      col.add(one);
    }
    return col.multiplyScalar(1 / 16);
  } catch {
    return new THREE.Color(0.12, 0.14, 0.05);
  }
}

export class Grass {
  constructor(game) {
    this.g = game;
    this.mesh = null;
    this.mapId = null;
    this.level = null;
  }

  /** Karte, wo was wächst; nur für Karten mit Grasboden */
  _mask(arena) {
    const data = new Uint8Array(MASK * MASK * 4);
    const step = SPAN / MASK;
    for (let j = 0; j < MASK; j++) {
      for (let i = 0; i < MASK; i++) {
        const x = (i + 0.5) * step - SPAN / 2, z = (j + 0.5) * step - SPAN / 2;
        const k = (j * MASK + i) * 4;
        if (Math.hypot(x, z) > 108) continue;
        const [r, g, b, blend] = MAP.groundColor(x, z);
        data[k] = Math.min(255, r * 128);
        data[k + 1] = Math.min(255, g * 128);
        data[k + 2] = Math.min(255, b * 128);
        // ab etwa einem Drittel Kies wird es dünn, an Wegen wächst nichts
        data[k + 3] = Math.max(0, Math.min(1, 1.15 - blend * 1.9)) * 255;
      }
    }
    // Häuser, Mauern, Platten, Felder mit eigenem Boden
    const cell = (v) => (v + SPAN / 2) / step;
    for (const b of arena.boxes) {
      if (b.mat === 'ground' || b.min[1] > 0.5 || b.max[1] < 0.01) continue;
      const x0 = Math.max(0, Math.floor(cell(b.min[0] - PAD))), x1 = Math.min(MASK - 1, Math.ceil(cell(b.max[0] + PAD)) - 1);
      const z0 = Math.max(0, Math.floor(cell(b.min[2] - PAD))), z1 = Math.min(MASK - 1, Math.ceil(cell(b.max[2] + PAD)) - 1);
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) data[(j * MASK + i) * 4 + 3] = 0;
    }
    const t = new THREE.DataTexture(data, MASK, MASK, THREE.RGBAFormat);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  _build() {
    const most = GRASS.ultra.n;
    const geo = new THREE.InstancedBufferGeometry();
    const pos = tuft();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // zeigt überall nach oben (ohne Normalen rechnete three.js mit ebenen Flächen)
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    // Platz in der Kachel (0 bis 1), Größe, Drehung
    const spot = new Float32Array(most * 4);
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < most * 4; i++) spot[i] = rnd();
    geo.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4));
    this.u = {
      uMask: { value: null }, uBase: { value: new THREE.Color() }, uAt: { value: new THREE.Vector2() },
      uCam: { value: new THREE.Vector2() }, uL: { value: 30 }, uTime: { value: 0 },
    };
    const mat = new THREE.MeshLambertMaterial({ name: 'Halme', side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec4 spot;
uniform sampler2D uMask;
uniform vec3 uBase;
uniform vec2 uAt;
uniform vec2 uCam;
uniform float uL;
uniform float uTime;
varying vec3 vTint;`)
        // von oben beleuchtet wie der Boden: sonst wären Halme quer zur Sonne schwarz
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', `
  vec2 at = uAt + (fract(spot.xy - uAt / uL + 0.5) - 0.5) * uL;
  vec4 m = texture2D(uMask, at / ${SPAN.toFixed(1)} + 0.5);
  vec2 rim = abs(at - uAt) / (uL * 0.5);
  float fade = 1.0 - smoothstep(0.72, 1.0, max(max(rim.x, rim.y), distance(at, uCam) / (uL * 0.82)));
  // dünner werdend: Büschel fallen nacheinander weg, statt dass alle schrumpfen
  float grow = smoothstep(spot.z * 0.85, spot.z * 0.85 + 0.15, m.a) * fade;
  float ca = cos(spot.w * 6.2832), sa = sin(spot.w * 6.2832);
  vec3 p = position;
  p.xz = mat2(ca, -sa, sa, ca) * p.xz * (0.9 + 0.7 * spot.z);
  float tip = p.y;
  float tall = (0.12 + 0.17 * fract(spot.w * 7.31) * (0.6 + 0.4 * spot.x)) * grow;
  // Wind: große Wellen über die Wiese, dazu ein feines Zittern
  float w = sin(at.x * 0.35 + at.y * 0.22 + uTime * 1.6) + 0.4 * sin(at.x * 1.7 - at.y * 1.3 + uTime * 4.1);
  vec3 transformed = vec3(at.x + p.x * step(0.001, grow) + tip * w * 0.022 * grow, tip * tall, at.y + p.z * step(0.001, grow) + tip * w * 0.012 * grow);
  vTint = uBase * m.rgb * 2.0 * mix(0.6, 1.32, tip) * (0.82 + 0.36 * fract(spot.w * 13.7));`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;')
        // auch die Rückseite zeigt nach oben
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    };
    mat.customProgramCacheKey = () => 'halme';
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'Gras';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.g.scene.add(this.mesh);
  }

  /** nach einem Kartenwechsel oder neuer Grafikstufe */
  refresh(level) {
    this.level = level;
    const cfg = GRASS[level];
    if (!cfg || MAP.ground !== 'gras') {
      if (this.mesh) this.mesh.visible = false;
      this.on = false;
      return;
    }
    if (!this.mesh) this._build();
    if (this.mapId !== MAP.id) {
      this.u.uMask.value?.dispose();
      this.u.uMask.value = this._mask(this.g.arena);
      this.u.uBase.value.copy(meanColor(this.g.assets.textures.gras.diff));
      this.mapId = MAP.id;
    }
    this.mesh.geometry.instanceCount = cfg.n;
    this.u.uL.value = cfg.L;
    this.on = true;
    // gleich an, damit der Shader mit übersetzt wird
    this.mesh.visible = true;
  }

  /** pro Bild: Kachel vor die Kamera legen (von hoch oben sieht man die Halme nicht) */
  update(dt, camera) {
    if (!this.on) return;
    const e = camera.matrixWorld.elements;
    const high = e[13] > 24;
    this.mesh.visible = !high;
    if (high) return;
    this.u.uTime.value += dt;
    const L = this.u.uL.value;
    const len = Math.hypot(e[8], e[10]) || 1;
    this.u.uCam.value.set(e[12], e[14]);
    this.u.uAt.value.set(e[12] - (e[8] / len) * L * 0.34, e[14] - (e[10] / len) * L * 0.34);
  }
}
