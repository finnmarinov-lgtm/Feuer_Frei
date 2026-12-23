import * as THREE from 'three';
import { MAP } from './map.js';
import { KIND, fbm, noise, smooth } from './landplan.js';
import { SNOW } from './shade.js';

// Rundblick am Boden (Finns Wunsch vom 22.12.2026: „auch die Berge und so drumherum“). Berge, Orte, Wälder und
// Schiffe rund um die Karte gab es schon, aber nur in der Luftansicht, denn sie dauernd zu zeichnen ist für
// schwache Grafikchips zu teuer. Deshalb wird die Landschaft beim Laden der Karte einmal in alle vier Richtungen
// fotografiert (mit feineren Bergen als aus der Luft), und der Himmel zeigt diese Aufnahme mit. Im Spiel kostet
// das nur einen Blick in eine weitere Textur, und nur dort, wo Himmel zu sehen ist.
//
// Damit sich der Hintergrund beim Laufen glaubwürdig verschiebt, liegt die Aufnahme auf einer gedachten Kugel
// (Radius reach) um die Mitte der Karte. Was näher als CLOSE steht, würde dabei verrutschen: Das zeichnet
// landscape.js am Boden als echte Häuser und Bäume (close).

const SIZE = 1024;
export const CLOSE = 95;
const EYE = 3;
// hellster Wert in der Aufnahme (gespeichert wird die Wurzel, dann reichen 8 Bit)
export const PANO_MAX = 3;

// Inseln am Horizont der Insel-Karte: Richtung (rad), Abstand, Radius, Höhe
const ISLES = [
  [0.35, 1250, 420, 210], [0.72, 1500, 260, 120], [1.75, 1050, 200, 75], [2.6, 1450, 520, 290],
  [3.05, 1300, 210, 95], [4.05, 1150, 300, 150], [4.9, 1500, 380, 190], [5.45, 950, 110, 40],
];

export class Panorama {
  constructor(renderer, scene, env, landscape) {
    this.r = renderer;
    this.scene = scene;
    this.env = env;
    this.land = landscape;
    this.key = null;
    this.cube = null;
  }

  /** neue Karte: Aufnahme machen (die Landschaft muss schon gebaut sein) */
  build() {
    const key = `${MAP.land}/${MAP.id}/${SNOW.value}`;
    if (this.key === key) return;
    this.key = key;
    const t0 = performance.now();
    const sea = MAP.land === 'meer';
    const group = new THREE.Group();
    const terrain = new THREE.Mesh(sea ? this._isles() : this._terrain(), this.land.mats.land);
    terrain.frustumCulled = false;
    const own = [terrain];
    group.add(terrain);
    let borrowed = null;
    if (!sea) {
      const far = this.land.farGroup();
      own.push(...far.children);
      group.add(far);
      borrowed = this.land.group.children.find((o) => o.name === 'Straßen');
      if (borrowed) group.add(borrowed);
    }
    this._shoot(group);
    if (borrowed) this.land.group.add(borrowed);
    for (const o of own) {
      if (o.isInstancedMesh) o.dispose();
      else o.geometry.dispose();
    }
    const u = this.env.sky.material.uniforms;
    u.uPano.value = this.cube.texture;
    u.uPanoReach.value = sea ? 1600 : 480;
    // unter dem Horizont, wo nichts gezeichnet ist: Boden der Gegend im Dunst
    const K = KIND[MAP.land];
    u.uFloor.value.setRGB(...(SNOW.value ? [1.05, 1.1, 1.16] : K ? K.low.map((v, i) => v * [1.5, 1.45, 1.4][i]) : [0.12, 0.2, 0.25]));
    this.ms = Math.round(performance.now() - t0);
  }

  // Gelände in Ringen um die Mitte: in jede Richtung gleich fein, die Berge höher und mit Graten
  _terrain() {
    const L = this.land;
    const K = KIND[MAP.land];
    const rings = [];
    for (let r = 28; r < 780; r *= 1.16) rings.push(r);
    for (let r = 780; r <= 1640; r += 36) rings.push(r);
    return this._polar(rings, 600, (x, z, r) => {
      const h = L.height(x, z);
      if (r < 700) return h;
      const m = smooth(700, 1050, r) * Math.max(0, h - 14);
      if (m <= 0) return h;
      // Grate und Rinnen; hohe Einzelgipfel gedeckelt, damit keine Nadeln stehen bleiben
      const ridge = 1 - Math.abs(fbm(x / 105, z / 105, K.seed + 31) * 2 - 1);
      const top = m < 130 ? m : 130 + (m - 130) * 0.45;
      return h - m + top * 1.12 + (ridge - 0.7) * Math.min(1, m / 70) * 46;
    }, (x, z, h, steep) => L.groundColor(K, x, z, h, steep));
  }

  _isles() {
    const K = KIND.kueste;
    const rings = [];
    for (let r = 760; r <= 2100; r += 30) rings.push(r);
    return this._polar(rings, 900, (x, z) => {
      let h = -30;
      for (const [a, d, R, H] of ISLES) {
        const e = Math.hypot(x - Math.cos(a) * d, z - Math.sin(a) * d) / R + (fbm(x / 160, z / 160, 5) - 0.5) * 0.7;
        if (e >= 1) continue;
        const ridge = 1 - Math.abs(fbm(x / 190, z / 190, K.seed) * 2 - 1);
        const fine = 1 - Math.abs(fbm(x / 60, z / 60, K.seed + 8) * 2 - 1);
        h = Math.max(h, -4 + H * smooth(1, 0.1, e) * (0.35 + 0.65 * ridge) + fine * 16 * smooth(1, 0.7, e));
      }
      return h;
    }, (x, z, h, steep) => {
      const w = smooth(0.42, 0.6, fbm(x / 55, z / 55, 12)) * smooth(6, 16, h) * (1 - smooth(0.9, 1.4, steep));
      const c = this.land.groundColor(K, x, z, h, steep);
      return c.map((v, i) => v * (1 - w) + [0.045, 0.068, 0.034][i] * 1.4 * w);
    });
  }

  _polar(rings, segs, height, color) {
    const n = rings.length, row = segs + 1;
    const pos = new Float32Array(n * row * 3), col = new Float32Array(n * row * 3);
    for (let j = 0, i = 0; j < n; j++) {
      for (let k = 0; k < row; k++, i += 3) {
        const a = ((k % segs) / segs) * Math.PI * 2;
        const x = Math.cos(a) * rings[j], z = Math.sin(a) * rings[j];
        pos[i] = x;
        pos[i + 1] = height(x, z, rings[j]);
        pos[i + 2] = z;
      }
    }
    const idx = [];
    for (let j = 0; j + 1 < n; j++) {
      for (let k = 0; k < segs; k++) {
        const a = j * row + k, b = a + 1, c = a + row, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const N = g.attributes.normal.array;
    for (let i = 0; i < pos.length; i += 3) {
      const ny = Math.max(0.05, N[i + 1]);
      const c = color(pos[i], pos[i + 2], pos[i + 1], Math.sqrt(Math.max(0, 1 - ny * ny)) / ny);
      // Schichten im Gestein (waagerechte Bänder) und Körnung
      const steep = Math.min(1, (1 - ny) * 3);
      const k = (0.86 + 0.28 * noise(pos[i] / 13, pos[i + 2] / 13, 77)) * (1 - steep * 0.3 * noise(pos[i + 1] / 7 + noise(pos[i] / 60, pos[i + 2] / 60, 4) * 5, 0.5, 9));
      col[i] = c[0] * k;
      col[i + 1] = c[1] * k;
      col[i + 2] = c[2] * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }

  // Aufnahme in vier Richtungen (oben ist immer Himmel, unten der Boden der Karte)
  _shoot(group) {
    const { r, scene } = this;
    this.cube ||= new THREE.WebGLCubeRenderTarget(SIZE, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
    const shot = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
    const cams = new THREE.CubeCamera(5, 2800, this.cube);
    cams.position.set(0, EYE, 0);
    cams.coordinateSystem = r.coordinateSystem;
    cams.updateCoordinateSystem();
    cams.updateMatrixWorld(true);
    // Wurzel der Helligkeit; an den Kanten steckt der durchsichtige Rand schon in der Farbe, also herausrechnen
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: shot.texture }, full: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float full; varying vec2 vUv;
        void main() {
          vec4 c = texture2D(map, vUv);
          gl_FragColor = vec4(sqrt(min(vec3(1.0), c.rgb / max(c.a, 0.02) / ${PANO_MAX.toFixed(1)})), c.a) * full;
        }`,
      depthTest: false, depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    const flat = new THREE.Scene();
    flat.add(quad);
    // nur diese Landschaft und das Licht: so passen die Shader der Luftansicht
    const shown = scene.children.filter((o) => o.visible && !o.isLight);
    for (const o of shown) o.visible = false;
    scene.add(group);
    const { near, far } = scene.fog;
    scene.fog.near = 200;
    scene.fog.far = 2900;
    const prev = r.getRenderTarget();
    const color = r.getClearColor(new THREE.Color()).clone(), alpha = r.getClearAlpha();
    const auto = r.shadowMap.autoUpdate, wants = r.shadowMap.needsUpdate, clear = r.autoClear;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = false;
    r.autoClear = true;
    r.setClearColor(0x000000, 0);
    const mips = this.cube.texture.generateMipmaps;
    const faces = [0, 1, 4, 5, 2, 3];
    faces.forEach((f, i) => {
      if (i < 4) {
        r.setRenderTarget(shot);
        r.render(scene, cams.children[f]);
      } else {
        // oben und unten leer. Den Zwischenpuffer nur zu leeren reicht nicht: Mit Kantenglättung kommt das in seiner
        // Textur nie an, und über einem hing die letzte Himmelsrichtung noch einmal (23.12.2026)
        mat.uniforms.full.value = 0;
      }
      // die kleineren Fassungen erst nach der letzten Seite rechnen
      this.cube.texture.generateMipmaps = mips && i === 5;
      r.setRenderTarget(this.cube, f);
      r.render(flat, cams.children[f]);
    });
    r.setRenderTarget(prev);
    r.setClearColor(color, alpha);
    r.autoClear = clear;
    r.shadowMap.autoUpdate = auto;
    r.shadowMap.needsUpdate = wants;
    scene.fog.near = near;
    scene.fog.far = far;
    scene.remove(group);
    for (const o of shown) o.visible = true;
    quad.geometry.dispose();
    mat.dispose();
    shot.dispose();
  }
}
