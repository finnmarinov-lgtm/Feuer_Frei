import * as THREE from 'three';
import { flattenParts } from '../engine/merge.js';

// F-22 Raptor (seit 23.12.2026, Finns Wunsch: dieselbe wie in seinen Kurzvideos): fliegt den Luftschlag
// (airstrike.js) und begleitet das Transportflugzeug im Battle Royale (drop.js). Das Modell ist von bohmerang
// (CC BY-NC-SA 4.0, siehe public/lizenzen/f22.txt), hier kommt dazu, was sich bewegt: die flachen Flammen der beiden
// rechteckigen Düsen mit ihren hellen Knoten, Wirbelfäden an den Flügelspitzen und die Dampfwolke über den Flügeln,
// die in engen Kurven entsteht. Nase zeigt nach -Z.

const COMMON = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
};
const VERT = /* glsl */ `
attribute vec2 plume;
varying vec2 vPlume;
varying vec3 vP;
varying vec3 vN;
varying vec3 vView;
void main() {
  vPlume = plume;
  vP = position;
  vN = normalMatrix * normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

// Flamme: plume.x = Anteil der Länge ab der Düse, plume.y = 0 äußere Hülle, 1 heller Kern
const PLUME_FRAG = /* glsl */ `
uniform float uTime;
uniform float uPower;
varying vec2 vPlume;
varying vec3 vP;
varying vec3 vN;
varying vec3 vView;
void main() {
  float a = vPlume.x / max(uPower, 0.05);
  if (a > 1.0 || uPower < 0.02) discard;
  // zum Rand der Hülle hin durchsichtig: wirkt wie leuchtendes Gas statt wie ein Kegel
  float face = abs(dot(normalize(vN), normalize(vView)));
  float flick = 0.88 + 0.12 * sin(uTime * 71.0 + vP.z * 5.0) * sin(uTime * 43.0 + vP.x * 9.0);
  // Stoßknoten: helle Rauten in gleichem Abstand, nach hinten schwächer
  float knots = pow(0.5 + 0.5 * cos(vPlume.x * 46.0), 3.0) * (1.0 - a);
  vec3 outer = mix(vec3(1.5, 0.62, 0.16), vec3(0.8, 0.13, 0.03), a) * pow(max(0.0, 1.0 - a), 1.4) * face * face * 1.1;
  vec3 core = mix(vec3(3.4, 2.1, 1.15), vec3(1.7, 0.5, 0.12), a) * pow(max(0.0, 1.0 - a), 1.1) * face * (0.5 + 2.6 * knots);
  gl_FragColor = vec4(mix(outer, core, vPlume.y) * flick * smoothstep(0.0, 0.25, uPower), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Dampf: plume.y = 0 Wirbelfaden (x = Anteil der Länge), 1 Wolke über den Flügeln (x = Abstand zum Rand)
const VAPOR_FRAG = /* glsl */ `
uniform float uTime;
uniform float uPower;
varying vec2 vPlume;
varying vec3 vP;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  // in Strömungsrichtung lang gezogen
  vec2 q = vec2(vP.x * 1.5 + 0.8 * noise(vP.xz * 0.6), vP.z * 0.42 - uTime * 14.0);
  float n = noise(q) * 0.5 + noise(q * 2.3 + 7.0) * 0.3 + noise(q * 5.1 + 3.0) * 0.2;
  float cloud = smoothstep(0.2, 0.85, n) * vPlume.x * 0.7;
  float thread = pow(clamp(1.0 - vPlume.x, 0.0, 1.0), 1.5) * (0.4 + 0.3 * n);
  gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), mix(thread, cloud, vPlume.y) * uPower);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Fläche aus Punktreihen: rows = [[x, y, z, plume.x], …] je Reihe gleich viele Punkte */
class Sheet {
  constructor() {
    this.pos = [];
    this.plume = [];
    this.index = [];
  }

  add(rows, kind) {
    const base = this.pos.length / 3;
    const n = rows[0].length;
    for (const row of rows) for (const [x, y, z, u] of row) {
      this.pos.push(x, y, z);
      this.plume.push(u, kind);
    }
    for (let r = 0; r + 1 < rows.length; r++) {
      for (let i = 0; i + 1 < n; i++) {
        const a = base + r * n + i;
        this.index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('plume', new THREE.Float32BufferAttribute(this.plume, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

// Länge der Flamme bei vollem Schub (Meter)
const FLAME = 7.5;
let shared = null;

function sharedGeometry(at) {
  if (shared) return shared;
  const flames = new Sheet();
  for (const p of [at.GlowL, at.GlowR]) {
    for (const [kind, k, len] of [[0, 1, 1], [1, 0.62, 0.8]]) {
      const rows = [];
      for (let r = 0; r <= 18; r++) {
        const t = (r / 18) * len;
        // in der Düse flach und eckig, weiter hinten rund, am Ende spitz
        const round = Math.min(1, t * 3);
        const w = (0.47 - 0.12 * round) * k * (1 - 0.75 * (t / len) ** 1.6);
        const h = (0.15 + 0.17 * round) * k * (1 - 0.75 * (t / len) ** 1.6);
        const e = 0.35 + 0.65 * round;
        const row = [];
        for (let i = 0; i <= 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          const c = Math.cos(a), s = Math.sin(a);
          row.push([p.x + Math.sign(c) * Math.abs(c) ** e * w, p.y + Math.sign(s) * Math.abs(s) ** e * h, p.z + t * FLAME, t]);
        }
        rows.push(row);
      }
      flames.add(rows, kind);
    }
  }
  const vapor = new Sheet();
  for (const p of [at.TipL, at.TipR]) {
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const rows = [];
      for (let r = 0; r <= 10; r++) {
        const t = r / 10;
        const w = 0.05 + 0.2 * t;
        rows.push([-1, 0, 1].map((s) => [p.x + dx * w * s, p.y + dy * w * s, p.z + t * 26, s ? 1 : t]));
      }
      vapor.add(rows, 0);
    }
  }
  // Wolke: gewölbt über Rumpf und Flügeln, von kurz hinter der Vorderkante bis hinter die Hinterkante
  const rows = [];
  for (let r = 0; r <= 12; r++) {
    const v = r / 12;
    const row = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 10 - 1;
      const x = u * 5.8;
      const front = -1.8 + Math.max(0, Math.abs(x) - 1.6) * 0.9;
      const z = front + v * (6.4 - front);
      const edge = Math.sin(v * Math.PI) * Math.min(1, (1 - Math.abs(u)) * 3);
      row.push([x, 0.35 + (1.1 - 0.5 * Math.abs(u)) * Math.sin(v * Math.PI) + 0.5 * Math.max(0, 1 - Math.abs(x) / 1.4), z, edge]);
    }
    rows.push(row);
  }
  vapor.add(rows, 1);
  shared = { flames: flames.geometry(), vapor: vapor.geometry(), glow: new THREE.PlaneGeometry(0.94, 0.3) };
  return shared;
}

/**
 * Eine F-22: root hängt man in die Szene, muzzle ist die Mündung der Bordkanone (rechte Flügelwurzel), update stellt
 * Schub und Dampf ein (je 0 bis 1).
 */
export class Raptor {
  constructor(src, shadow = true) {
    const root = new THREE.Group();
    root.name = 'F-22';
    root.rotation.order = 'YXZ';
    const nodes = ['GlowL', 'GlowR', 'TipL', 'TipR', 'Muzzle'];
    const jet = flattenParts(src.clone(), ['F22Skin'], nodes);
    jet.traverse((o) => { if (o.isMesh) o.castShadow = shadow; });
    root.add(jet);
    const at = Object.fromEntries(nodes.map((n) => [n, jet.getObjectByName(n).position]));
    const geo = sharedGeometry(at);
    this.root = root;
    this.muzzle = at.Muzzle;
    const fx = (geometry, name, fragmentShader, blending) => {
      const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        ...COMMON, name, blending, vertexShader: VERT, fragmentShader, uniforms: { uTime: { value: 0 }, uPower: { value: 1 } },
      }));
      m.name = name;
      root.add(m);
      return m;
    };
    this.flames = fx(geo.flames, 'F-22 Flammen', PLUME_FRAG, THREE.AdditiveBlending);
    this.vapor = fx(geo.vapor, 'F-22 Dampf', VAPOR_FRAG, THREE.NormalBlending);
    // Glut tief in den Düsen
    this.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.5, 0.5) });
    for (const n of ['GlowL', 'GlowR']) {
      const g = new THREE.Mesh(geo.glow, this.glow);
      g.position.copy(at[n]).z -= 0.5;
      root.add(g);
    }
  }

  /** power: Schub mit Nachbrenner, vapor: wie viel Dampf an den Flügeln steht */
  update(dt, power, vapor) {
    const f = this.flames.material.uniforms, v = this.vapor.material.uniforms;
    f.uTime.value = (f.uTime.value + dt) % 100;
    v.uTime.value = f.uTime.value;
    f.uPower.value = power;
    v.uPower.value = vapor;
    this.flames.visible = power > 0.02;
    this.vapor.visible = vapor > 0.02;
    this.glow.color.setRGB(0.25 + 3.2 * power, 0.08 + 1.4 * power, 0.03 + 0.5 * power);
  }

  dispose() {
    this.flames.material.dispose();
    this.vapor.material.dispose();
    this.glow.dispose();
  }
}
