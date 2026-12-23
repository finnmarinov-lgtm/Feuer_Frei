import * as THREE from 'three';
import { MAP } from './map.js';

// Möwen über Insel und Hafen (seit 23.12.2026), nach der Silbermöwe: weißer Körper, graue Flügel mit schwarzen Spitzen,
// gelber Schnabel, gut 1,4 m Spannweite. Sie kreisen in weiten Bögen, schlagen ein paar Mal mit den Flügeln und segeln
// dann. Alle zusammen sind ein Zeichenaufruf, Bahn und Flügelschlag rechnet die Grafikkarte. Keine Kollision, kein
// Einfluss aufs Spiel.

const FLOCK = { insel: { n: 14, r: [18, 75], y: [17, 34] }, hafen: { n: 9, r: [12, 40], y: [15, 27] } };

// eine Möwe, Schnabel nach -z. wing: 0 am Körper bis 1 an der Spitze (Vorzeichen = Seite)
function gull() {
  const pos = [], col = [], wing = [];
  const WHITE = [0.92, 0.93, 0.94], GREY = [0.5, 0.54, 0.6], BLACK = [0.05, 0.05, 0.06], BEAK = [0.95, 0.62, 0.1];
  const tri = (a, b, c, k, w = [0, 0, 0]) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) col.push(...k);
    wing.push(...w);
  };
  // Körper: Spindel mit sechs Seiten, Schwanzfächer, Schnabel
  const rings = [[-0.3, 0], [-0.24, 0.045], [-0.1, 0.075], [0.08, 0.06], [0.24, 0.018]];
  const at = (i, j) => {
    const [z, r] = rings[i];
    const a = (j / 6) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r * 0.9, z];
  };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < 6; j++) {
      tri(at(i, j), at(i + 1, j), at(i + 1, j + 1), WHITE);
      tri(at(i, j), at(i + 1, j + 1), at(i, j + 1), WHITE);
    }
  }
  tri([0, 0.005, 0.18], [-0.08, 0, 0.4], [0.08, 0, 0.4], WHITE);
  tri([0, 0.012, -0.36], [-0.014, 0, -0.28], [0.014, 0, -0.28], BEAK);
  // Flügel: Arm, Hand, schwarze Spitze (Vorder- und Hinterkante)
  const edge = [[0.04, -0.12, 0.08], [0.3, -0.18, 0.05], [0.54, -0.1, 0.06], [0.72, 0.03, 0.08]];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const [x0, f0, b0] = edge[i], [x1, f1, b1] = edge[i + 1];
      const w0 = (s * x0) / 0.72, w1 = (s * x1) / 0.72;
      const k = i === 2 ? BLACK : GREY;
      tri([s * x0, 0.03, f0], [s * x0, 0.03, b0], [s * x1, 0.03, f1], k, [w0, w0, w1]);
      tri([s * x1, 0.03, f1], [s * x0, 0.03, b0], [s * x1, 0.03, b1], k, [w1, w0, w1]);
    }
  }
  return { pos, col, wing };
}

export class Gulls {
  constructor(game) {
    this.g = game;
    this.mesh = null;
    this.u = { uTime: { value: 0 } };
  }

  _build() {
    const { pos, col, wing } = gull();
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
    this.orbit = new THREE.InstancedBufferAttribute(new Float32Array(16 * 4), 4);
    this.phase = new THREE.InstancedBufferAttribute(new Float32Array(16 * 2), 2);
    geo.setAttribute('orbit', this.orbit);
    geo.setAttribute('phase', this.phase);
    const mat = new THREE.MeshBasicMaterial({ name: 'Möwen', vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec4 orbit; // Mitte x, z, Radius (Vorzeichen = Richtung), Höhe
attribute vec2 phase; // Startwinkel, Takt
attribute float wing;
uniform float uTime;`)
        .replace('#include <begin_vertex>', `
  float r = abs(orbit.z), dir = sign(orbit.z);
  float a = phase.x + dir * uTime * 7.5 / r;
  // ein paar Schläge, dann segeln
  float beat = smoothstep(0.1, 0.5, sin(uTime * 0.7 + phase.y * 9.0));
  float up = mix(0.16, sin(uTime * 15.0 + phase.y * 20.0) * 0.55 + 0.1, beat);
  float w = abs(wing);
  vec3 p = position;
  p.y += up * (w * 0.62 - 0.1) - w * w * 0.16 * (1.0 - beat);
  p.x *= 1.0 - 0.14 * abs(up) * w;
  // in die Kurve legen
  float bank = dir * 0.38;
  p.xy = mat2(cos(bank), -sin(bank), sin(bank), cos(bank)) * p.xy;
  // Flugrichtung: entlang des Kreises, -z ist vorne
  vec2 fwd = vec2(-sin(a), cos(a)) * dir;
  vec2 side = vec2(-fwd.y, fwd.x);
  vec3 transformed = vec3(orbit.x + cos(a) * r, orbit.w + sin(uTime * 0.31 + phase.y * 6.0) * 1.6 + p.y, orbit.y + sin(a) * r);
  transformed.xz += side * p.x - fwd * p.z;

`)
        .replace('#include <color_vertex>', '#include <color_vertex>\n  vColor.rgb *= 0.86 + 0.14 * step(0.0, position.y);');
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'Möwen';
    this.mesh.frustumCulled = false;
    this.g.scene.add(this.mesh);
  }

  /** nach einem Kartenwechsel oder neuer Grafikstufe; auf „Sehr niedrig“ keine */
  refresh(level) {
    const f = level === 'sehrniedrig' ? null : FLOCK[MAP.id];
    if (!f) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    if (!this.mesh) this._build();
    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < f.n; i++) {
      const a = Math.random() * Math.PI * 2, d = rnd(f.r[0], f.r[1]);
      this.orbit.setXYZW(i, Math.cos(a) * d, Math.sin(a) * d, rnd(9, 22) * (Math.random() < 0.5 ? -1 : 1), rnd(f.y[0], f.y[1]));
      this.phase.setXY(i, Math.random() * 6.283, Math.random());
    }
    this.orbit.needsUpdate = this.phase.needsUpdate = true;
    this.mesh.geometry.instanceCount = f.n;
    this.mesh.visible = true;
  }

  update(dt) {
    if (this.mesh?.visible) this.u.uTime.value += dt;
  }
}
