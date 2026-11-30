import * as THREE from 'three';
import { MAP } from './map.js';
import { simpleMaterial } from './simple.js';

// Umgebung rund um die Karte, wie man sie aus dem Bomber und aus der Ferne sieht: Gelände bis zu den
// Bergen am Horizont, Ortschaften, Straßen, Bäume oder Felsen, im Hafen Küste und Schiffe. Am Boden sieht
// man davon nichts (Mauern), deshalb wird sie nur im Flug und bei der Explosion gezeichnet und kostet
// sonst nichts. Alles zusammen sind gut 20.000 Dreiecke in einer Handvoll Zeichenaufrufen; Schatten sind
// aufgemalt. Die Druckwelle der Atombombe (blast) drückt Häuser und Bäume platt, wenn sie vorbeikommt.

const SIZE = 3400;
const N = 84;
// so weit um die Karte herum bleibt es flach
const FLAT0 = 85;
const FLAT1 = 300;
// Straßen: Breite und Abstand der Stützpunkte
const ROAD = 8.5;
const ROAD_STEP = 9;
// so weit von der Mitte gibt es Straßen (weiter draußen ist das Gelände zu grob dafür)
const ROAD_END = 440;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(ix, iy, s), hash(ix + 1, iy, s), u), mix(hash(ix, iy + 1, s), hash(ix + 1, iy + 1, s), u), v);
}
function fbm(x, y, s, oct = 4) {
  let v = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    v += a * noise(x, y, s + i);
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return v;
}

const KIND = {
  wueste: {
    seed: 11, hills: 34, peaks: 210,
    low: [0.36, 0.235, 0.125], high: [0.45, 0.32, 0.18], rock: [0.2, 0.135, 0.09], road: [0.2, 0.17, 0.14],
    houses: 260, wall: [[0.62, 0.47, 0.32], [0.7, 0.57, 0.42], [0.5, 0.37, 0.26], [0.68, 0.63, 0.55]], flat: [0.46, 0.37, 0.27], roofs: 0, trees: 0, rocks: 170,
  },
  gruen: {
    seed: 23, hills: 40, peaks: 150,
    low: [0.088, 0.108, 0.05], high: [0.128, 0.14, 0.066], rock: [0.15, 0.145, 0.13], road: [0.075, 0.075, 0.08],
    houses: 230, wall: [[0.6, 0.58, 0.52], [0.46, 0.3, 0.22], [0.66, 0.64, 0.6], [0.34, 0.36, 0.38]], flat: [0.2, 0.2, 0.21], roofs: 1, trees: 460, rocks: 0,
    fields: [[0.2, 0.165, 0.07], [0.1, 0.125, 0.05], [0.155, 0.122, 0.072], [0.075, 0.11, 0.045]],
  },
  kueste: {
    seed: 37, hills: 36, peaks: 170,
    low: [0.095, 0.112, 0.056], high: [0.135, 0.145, 0.072], rock: [0.165, 0.158, 0.142], road: [0.1, 0.1, 0.105], beach: [0.36, 0.29, 0.19],
    houses: 190, wall: [[0.46, 0.26, 0.19], [0.6, 0.58, 0.54], [0.4, 0.41, 0.43], [0.17, 0.25, 0.35]], flat: [0.2, 0.2, 0.21], roofs: 1, trees: 320, rocks: 0, ships: 9,
  },
};

// Druckwelle: Mitte (x, z) und Radius; Häuser und Bäume innerhalb liegen flach (alle Materialien teilen sich das)
const BLAST = { value: new THREE.Vector3(0, 0, -1) };

/** graue, kachelbare Körnung für den Boden: macht ihn aus der Nähe nicht glatt, aus der Ferne verschwindet sie */
function grainTexture() {
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  const wrapNoise = (x, y, f, s) => {
    const X = (x / n) * f, Y = (y / n) * f;
    const ix = Math.floor(X), iy = Math.floor(Y);
    const fx = X - ix, fy = Y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const h = (a, b) => hash(((a % f) + f) % f, ((b % f) + f) % f, s);
    return mix(mix(h(ix, iy), h(ix + 1, iy), u), mix(h(ix, iy + 1), h(ix + 1, iy + 1), u), v);
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = 0.42 * wrapNoise(x, y, 8, 1) + 0.28 * wrapNoise(x, y, 23, 2) + 0.18 * wrapNoise(x, y, 61, 3) + 0.12 * wrapNoise(x, y, 128, 4);
      const c = Math.round(255 * clamp01(0.62 + 0.62 * (v - 0.5)));
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Hauswand: ein Stockwerk mit zwei Fenstern, kachelbar */
const facadeTexture = () => canvasTexture(128, 128, (g, w, h) => {
  g.fillStyle = '#f2f0ec';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(60, 50, 40, ${Math.random() * 0.06})`;
    g.fillRect(Math.random() * w, Math.random() * h, 3, 2);
  }
  for (const x of [18, 78]) {
    g.fillStyle = '#b9b3a8';
    g.fillRect(x - 4, 34, 40, 62);
    g.fillStyle = '#1c242c';
    g.fillRect(x, 38, 32, 54);
    g.fillStyle = 'rgba(150, 180, 205, 0.45)';
    g.fillRect(x, 38, 32, 18);
    g.fillStyle = '#8d877c';
    g.fillRect(x + 15, 38, 2, 54);
    g.fillRect(x - 6, 94, 44, 5);
  }
  g.fillStyle = 'rgba(0, 0, 0, 0.14)';
  g.fillRect(0, h - 5, w, 5);
});

/** Straße: Asphalt mit gestricheltem Mittelstreifen und dunklem Rand */
const roadTexture = () => canvasTexture(64, 128, (g, w, h) => {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0, 0, 0, 0.12)';
  for (let i = 0; i < 260; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 3);
  g.fillStyle = 'rgba(0, 0, 0, 0.35)';
  g.fillRect(0, 0, 4, h);
  g.fillRect(w - 4, 0, 4, h);
  g.fillStyle = 'rgba(0, 0, 0, 0.3)';
  g.fillRect(w / 2 - 2, 0, 4, h * 0.5);
});

/** Dreiecke sammeln: Lage, Normale, Farbe, Textur-Koordinaten, Mitte des Dings (für die Druckwelle) */
class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.uv = [];
    this.mid = [];
  }

  quad(a, b, c, d, n, color, uv, mid) {
    for (const [p, t] of [[a, uv[0]], [b, uv[1]], [c, uv[2]], [a, uv[0]], [c, uv[2]], [d, uv[3]]]) {
      this.pos.push(...p);
      this.nor.push(...n);
      this.col.push(...color);
      this.uv.push(...t);
      this.mid.push(...mid);
    }
  }

  tri(a, b, c, n, color, mid) {
    for (const p of [a, b, c]) {
      this.pos.push(...p);
      this.nor.push(...n);
      this.col.push(...color);
      this.uv.push(0, 0);
      this.mid.push(...mid);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    const set = (name, list, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    set('position', this.pos, 3);
    set('normal', this.nor, 3);
    set('color', this.col, 3);
    set('uv', this.uv, 2);
    set('mid', this.mid, 3);
    return g;
  }
}

/** konvexe Hülle von Punkten [x, z] (für die aufgemalten Schatten) */
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}

export class Landscape {
  constructor(scene, sunDir) {
    this.scene = scene;
    this.sun = sunDir;
    this.group = new THREE.Group();
    this.group.name = 'Landschaft';
    this.group.visible = false;
    scene.add(this.group);
    this.kind = null;
    const mat = (name, opts = {}, squash = '') => {
      const m = simpleMaterial(new THREE.MeshStandardMaterial({ name, ...opts }));
      if (squash) {
        m.uniforms.uBlast = BLAST;
        m.vertexShader = m.vertexShader
          .replace('void main() {', `uniform vec3 uBlast;\n${squash === 'mid' ? 'attribute vec3 mid;\n' : ''}void main() {`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 c = ${squash === 'mid' ? 'mid' : '(instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz'};
    float hit = smoothstep(0.0, 70.0, uBlast.z - distance(c.xz, uBlast.xy));
    ${squash === 'mid' ? 'transformed.y = mix(transformed.y, c.y + (transformed.y - c.y) * 0.16, hit);' : 'transformed *= vec3(1.0, 1.0 - 0.86 * hit, 1.0);'}
  }`);
      }
      return m;
    };
    this.mats = {
      land: mat('Landschaft', { vertexColors: true, map: grainTexture() }),
      walls: mat('Landschaft Wände', { vertexColors: true, map: facadeTexture() }, 'mid'),
      roofs: mat('Landschaft Dächer', { vertexColors: true, side: THREE.DoubleSide }, 'mid'),
      things: mat('Landschaft Dinge', {}, 'instance'),
      road: mat('Landschaft Straßen', { vertexColors: true, map: roadTexture(), side: THREE.DoubleSide }),
      shadow: new THREE.MeshBasicMaterial({
        name: 'Landschaft Schatten', color: 0x0c0a12, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }),
    };
    this.mats.road.polygonOffset = true;
    this.mats.road.polygonOffsetFactor = -2;
    this.mats.road.polygonOffsetUnits = -2;
  }

  /** Druckwelle der Atombombe: alles im Umkreis r um (x, z) liegt flach; r < 0 = heil */
  blast(x, z, r) {
    BLAST.value.set(x, z, r);
  }

  /** Höhe des Geländes (Meter) */
  height(x, z) {
    const K = KIND[this.kind] || KIND.wueste;
    const r = Math.hypot(x, z);
    const away = smooth(FLAT0, FLAT1, r);
    const n = fbm(x / 260, z / 260, K.seed) - 0.5;
    let h = -0.4 + away * Math.max(-6, n * 2 * K.hills);
    // Berge in einem Ring; zum Rand des Geländes hin fallen sie wieder ab (sonst wären sie abgeschnitten)
    let far = smooth(820, 1300, r) * (1 - 0.9 * smooth(1380, 1690, Math.max(Math.abs(x), Math.abs(z))));
    // an der Küste keine Steilwände
    if (K.ships) far *= smooth(20, 420, 33 + Math.max(0, Math.abs(x) - 50) * 0.95 - Math.abs(z));
    if (far > 0) {
      const ridge = 1 - Math.abs(fbm(x / 420, z / 420, K.seed + 50) * 2 - 1);
      h += far * ridge * ridge * K.peaks * 1.6;
    }
    if (K.ships) {
      // Küste: Land nur hinter den beiden Enden der Mole, sonst Meer
      h = mix(-14, h, this._land(x, z));
    }
    return h;
  }

  // Hafen: 1 auf dem Land, 0 im Meer (weicher Übergang am Strand)
  _land(x, z) {
    const ax = Math.abs(x);
    const wave = (noise(x / 90, z / 90, 91) - 0.5) * 60 * smooth(60, 160, ax);
    const halfWidth = 33 + Math.max(0, ax - 50) * 0.95 + wave;
    return smooth(-6, 22, halfWidth - Math.abs(z)) * smooth(43, 47.5, ax);
  }

  // Straßen: geschwungene Linien an der Karte vorbei (im Hafen eine auf jeder Seite der Mole)
  _roads() {
    const list = [];
    const line = (fn, a, b) => {
      const pts = [];
      for (let t = a; t <= b; t += ROAD_STEP) pts.push(fn(t));
      list.push(pts);
    };
    if (this.kind === 'kueste') {
      for (const s of [-1, 1]) line((t) => [s * t, Math.sin(t / 110) * 16], 50, ROAD_END);
    } else {
      line((t) => [-62 - Math.sin(t / 130) * 24, t], -ROAD_END, ROAD_END);
      line((t) => [t, 74 + Math.sin(t / 150) * 26], -ROAD_END, ROAD_END);
    }
    return list;
  }

  build() {
    const kind = MAP.land || 'wueste';
    if (this.kind === kind) return;
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      o.geometry.dispose();
      o.dispose?.();
    }
    this.kind = kind;
    const K = KIND[kind];
    let seed = K.seed * 7919;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    this._ground(K);
    const roads = this._roads();
    this._paveRoads(K, roads);
    this._things(K, rand, roads);
    this.group.traverse((o) => {
      o.updateMatrix();
      o.matrixAutoUpdate = false;
      if (o.isInstancedMesh) o.frustumCulled = false;
    });
    this.group.updateMatrixWorld(true);
  }

  // Gelände: in der Mitte fein, außen grob
  _ground(K) {
    const at = (i) => {
      const u = (i / N) * 2 - 1;
      return Math.sign(u) * Math.abs(u) ** 1.55 * (SIZE / 2);
    };
    const pos = [], col = [], idx = [], uv = [];
    const hs = [];
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const x = at(i), z = at(j);
        const h = this.height(x, z);
        hs.push(h);
        pos.push(x, h, z);
        uv.push(x / 34, z / 34);
      }
    }
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const k = j * (N + 1) + i;
        const x = pos[k * 3], z = pos[k * 3 + 2], h = hs[k];
        const hx = hs[j * (N + 1) + Math.min(N, i + 1)] - hs[j * (N + 1) + Math.max(0, i - 1)];
        const hz = hs[Math.min(N, j + 1) * (N + 1) + i] - hs[Math.max(0, j - 1) * (N + 1) + i];
        const w = at(Math.min(N, i + 1)) - at(Math.max(0, i - 1)) || 1;
        const steep = Math.hypot(hx, hz) / w;
        let c = mix3(K.low, K.high, clamp01(fbm(x / 120, z / 120, K.seed + 9)));
        if (K.fields) {
          // Felder: Flicken in verschiedenen Farben
          const fx = Math.floor((x + noise(z / 300, 1, 5) * 80) / 130), fz = Math.floor((z + noise(x / 300, 2, 6) * 80) / 95);
          const f = hash(fx, fz, 77);
          if (f > 0.35 && Math.hypot(x, z) > 130) c = mix3(c, K.fields[Math.floor(f * 97) % K.fields.length], 0.85);
        }
        c = mix3(c, K.rock, smooth(0.22, 0.6, steep));
        c = mix3(c, K.rock, 0.55 * smooth(60, 180, h));
        if (K.beach) c = mix3(c, K.beach, 1 - smooth(-1.2, 2.6, h));
        const shade = (0.8 + 0.4 * noise(x / 31, z / 31, K.seed + 3)) * 1.5;
        col.push(c[0] * shade, c[1] * shade, c[2] * shade);
      }
    }
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i, b = a + 1, d = a + N + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const land = new THREE.Mesh(geo, this.mats.land);
    land.name = 'Gelände';
    this.group.add(land);
  }

  _paveRoads(K, roads) {
    const b = new Builder();
    const c = K.road;
    for (const pts of roads) {
      let len = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1;
        const nx = (-dz / l) * (ROAD / 2), nz = (dx / l) * (ROAD / 2);
        const y0 = this.height(x0, z0), y1 = this.height(x1, z1);
        len += l;
        // unter Wasser, durch Berge oder zu nah an der Karte: keine Straße
        if (Math.min(y0, y1) < -1 || Math.max(y0, y1) > 60 || Math.abs(y1 - y0) > 9) continue;
        if (Math.abs(x0) < 46 && Math.abs(z0) < 34) continue;
        const up = 0.55 + 1.3 * smooth(FLAT0, ROAD_END, Math.hypot(x0, z0));
        const v0 = (len - l) / 16, v1 = len / 16;
        b.quad(
          [x0 - nx, y0 + up, z0 - nz], [x0 + nx, y0 + up, z0 + nz], [x1 + nx, y1 + up, z1 + nz], [x1 - nx, y1 + up, z1 - nz],
          [0, 1, 0], c, [[0, v0], [1, v0], [1, v1], [0, v1]], [0, 0, 0],
        );
      }
    }
    if (!b.pos.length) return;
    const m = new THREE.Mesh(b.geometry(), this.mats.road);
    m.name = 'Straßen';
    m.frustumCulled = false;
    this.group.add(m);
  }

  // Häuser mit Dächern, Bäume, Felsen, Schiffe und ihre Schatten
  _things(K, rand, roads) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const color = new THREE.Color();
    const add = (geo, list, name) => {
      if (!list.length) {
        geo.dispose();
        return;
      }
      const mesh = new THREE.InstancedMesh(geo, this.mats.things, list.length);
      mesh.name = name;
      list.forEach((t, i) => {
        m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.yaw || 0), s.set(t.w, t.h, t.d));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, color.setRGB(t.c[0], t.c[1], t.c[2]));
      });
      this.group.add(mesh);
    };
    const walls = new Builder(), roofs = new Builder(), shade = new Builder();
    // Schatten: so weit wirft ein Ding der Höhe 1
    const sx = -this.sun.x / Math.max(0.3, this.sun.y), sz = -this.sun.z / Math.max(0.3, this.sun.y);
    const shadow = (corners, h, y) => {
      const pts = hull([...corners, ...corners.map(([x, z]) => [x + sx * h, z + sz * h])]);
      for (let i = 1; i + 1 < pts.length; i++) {
        shade.tri([pts[0][0], y, pts[0][1]], [pts[i][0], y, pts[i][1]], [pts[i + 1][0], y, pts[i + 1][1]], [0, 1, 0], [1, 1, 1], [0, 0, 0]);
      }
    };
    const dry = (x, z) => !K.ships || this._land(x, z) > 0.95;
    const onRoad = (x, z, pad) => roads.some((pts) => pts.some(([rx, rz]) => Math.abs(rx - x) < ROAD_STEP + pad && Math.abs(rz - z) < ROAD_STEP + pad && Math.hypot(rx - x, rz - z) < ROAD / 2 + pad));
    // Kasten mit Wänden (Fenster) und flachem oder Satteldach
    const house = (x, z, y, w, d, h, yaw, wall, roof, gable) => {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const at = (lx, ly, lz) => [x + lx * c + lz * sn, y + ly, z - lx * sn + lz * c];
      const dir = (lx, lz) => [lx * c + lz * sn, 0, -lx * sn + lz * c];
      const mid = [x, y, z];
      const W = w / 2, D = d / 2;
      const side = (ax, az, bx, bz, n, len) => {
        const u = Math.max(1, Math.round(len / 5)), v = Math.max(1, Math.round(h / 3.4));
        walls.quad(at(ax, 0, az), at(bx, 0, bz), at(bx, h, bz), at(ax, h, az), n, wall, [[0, 0], [u, 0], [u, v], [0, v]], mid);
      };
      side(-W, D, W, D, dir(0, 1), w);
      side(W, -D, -W, -D, dir(0, -1), w);
      side(W, D, W, -D, dir(1, 0), d);
      side(-W, -D, -W, D, dir(-1, 0), d);
      const no = [[0, 0], [0, 0], [0, 0], [0, 0]];
      if (!gable) {
        roofs.quad(at(-W, h, D), at(W, h, D), at(W, h, -D), at(-W, h, -D), [0, 1, 0], roof, no, mid);
      } else {
        const g = h + gable, o = 0.6;
        const slope = dir(gable / W, 0);
        const nl = [-slope[0], 1, -slope[2]], nr = [slope[0], 1, slope[2]];
        roofs.quad(at(-W - o, h - 0.3, D + o), at(0, g, D + o), at(0, g, -D - o), at(-W - o, h - 0.3, -D - o), nl, roof, no, mid);
        roofs.quad(at(W + o, h - 0.3, -D - o), at(0, g, -D - o), at(0, g, D + o), at(W + o, h - 0.3, D + o), nr, roof, no, mid);
        roofs.tri(at(-W, h, D), at(W, h, D), at(0, g, D), dir(0, 1), wall, mid);
        roofs.tri(at(W, h, -D), at(-W, h, -D), at(0, g, -D), dir(0, -1), wall, mid);
      }
      shadow([[-W, -D], [W, -D], [W, D], [-W, D]].map(([lx, lz]) => {
        const v = at(lx, 0, lz);
        return [v[0], v[2]];
      }), h + (gable || 0) * 0.5, y + 1.35);
    };
    // Ortschaften: ein paar Haufen rund um die Karte, dazu Einzelhäuser
    const towns = [];
    for (let i = 0; i < 10; i++) {
      const a = rand() * Math.PI * 2, r = 140 + rand() * 480;
      towns.push([Math.cos(a) * r, Math.sin(a) * r, 45 + rand() * 75, rand() * 1.57]);
    }
    const taken = [];
    for (let i = 0, tries = 0; i < K.houses && tries < K.houses * 12; tries++) {
      const [tx, tz, tr, ty] = towns[Math.floor(rand() * towns.length)];
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * tr;
      const x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r;
      const w = 8 + rand() * 11, d = 8 + rand() * 9;
      const size = Math.hypot(w, d) / 2 + 2;
      if (Math.hypot(x, z) < 96 || !dry(x, z) || onRoad(x, z, size)) continue;
      if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < t[2] + size)) continue;
      taken.push([x, z, size]);
      i++;
      const h = 4.5 + rand() * rand() * 17;
      const y = this.height(x, z) - 1;
      // im Ort stehen die Häuser nach einem gemeinsamen Raster
      const yaw = ty + Math.round(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.12;
      const k = 0.85 + rand() * 0.25;
      const wall = K.wall[Math.floor(rand() * K.wall.length)].map((v) => v * k);
      const gable = K.roofs && h < 11 && rand() < 0.85 ? 2.4 + rand() * 1.8 : 0;
      const roof = gable ? (rand() < 0.65 ? [0.33, 0.1, 0.06] : [0.13, 0.13, 0.15]) : K.flat.map((v) => v * k);
      house(x, z, y, w, d, h + 1, yaw, wall, roof, gable);
    }
    const trees = [], rocks = [];
    for (let i = 0, tries = 0; i < K.trees && tries < K.trees * 6; tries++) {
      const a = rand() * Math.PI * 2, r = 110 + Math.sqrt(rand()) * 800;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (fbm(x / 140, z / 140, K.seed + 31) < 0.46 || !dry(x, z) || onRoad(x, z, 5)) continue;
      i++;
      const h = 7 + rand() * 8;
      const k = 0.7 + rand() * 0.5;
      const y = this.height(x, z) - 0.5;
      trees.push({ x, y, z, w: h * 0.58, h, d: h * 0.58, yaw: rand() * 3, c: [0.055 * k, 0.11 * k, 0.03 * k] });
      const t = h * 0.22;
      if (r < 500) shadow([[x - t, z - t], [x + t, z - t], [x + t, z + t], [x - t, z + t]], h * 0.7, y + 0.9);
    }
    for (let i = 0; i < K.rocks; i++) {
      const a = rand() * Math.PI * 2, r = 120 + rand() * 1000;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = 3 + rand() * rand() * 26;
      const k = 0.75 + rand() * 0.4;
      if (onRoad(x, z, h)) continue;
      const y = this.height(x, z) - h * 0.3;
      rocks.push({ x, y, z, w: h * (0.8 + rand() * 0.8), h, d: h * (0.8 + rand() * 0.8), yaw: rand() * 6, c: [0.27 * k, 0.19 * k, 0.125 * k] });
      const t = h * 0.36;
      if (r < 600) shadow([[x - t, z - t], [x + t, z - t], [x + t, z + t], [x - t, z + t]], h * 0.5, y + h * 0.3 + 0.5);
    }
    // Schiffe: Rumpf, Aufbau und Ladung aus Kästen
    const plain = [];
    for (let i = 0; i < (K.ships || 0); i++) {
      const side = i % 2 ? 1 : -1;
      const x = (rand() - 0.5) * 900, z = side * (130 + rand() * 560), yaw = rand() * Math.PI;
      if (this._land(x, z) > 0.02) continue;
      const len = 46 + rand() * 70, wid = len * 0.16;
      const dir = [Math.sin(yaw), Math.cos(yaw)];
      const y = (MAP.water ?? 0) - 2;
      plain.push({ x, y, z, w: wid, h: 7, d: len, yaw, c: rand() < 0.5 ? [0.28, 0.06, 0.05] : [0.06, 0.1, 0.17] });
      plain.push({ x: x - dir[0] * len * 0.36, y: y + 7, z: z - dir[1] * len * 0.36, w: wid * 0.8, h: 10, d: len * 0.12, yaw, c: [0.7, 0.7, 0.68] });
      for (let k = 0; k < 5; k++) {
        const f = -0.2 + k * 0.15;
        plain.push({ x: x + dir[0] * len * f, y: y + 7, z: z + dir[1] * len * f, w: wid * 0.82, h: 2.5 + rand() * 4, d: len * 0.12, yaw, c: [[0.5, 0.14, 0.08], [0.12, 0.25, 0.45], [0.16, 0.36, 0.2], [0.7, 0.4, 0.08]][Math.floor(rand() * 4)] });
      }
    }
    const mesh = (b, mat, name) => {
      if (!b.pos.length) return;
      const o = new THREE.Mesh(b.geometry(), mat);
      o.name = name;
      o.frustumCulled = false;
      this.group.add(o);
    };
    mesh(walls, this.mats.walls, 'Wände');
    mesh(roofs, this.mats.roofs, 'Dächer');
    mesh(shade, this.mats.shadow, 'Schatten');
    add(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), plain, 'Schiffe');
    add(new THREE.ConeGeometry(0.5, 1, 6, 1).translate(0, 0.5, 0), trees, 'Bäume');
    add(new THREE.IcosahedronGeometry(0.5, 0).translate(0, 0.5, 0), rocks, 'Felsen');
  }

  show(on) {
    if (on) this.build();
    this.group.visible = on;
    if (!on) this.blast(0, 0, -1);
  }
}
