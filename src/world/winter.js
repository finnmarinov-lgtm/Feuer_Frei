import * as THREE from 'three';
import { MAP } from './map.js';
import { SHADE, SNOW } from './shade.js';

// Winter im Hof (seit 24.12.2026): Von Dezember bis Februar liegt auf der Karte Hof Schnee, in den Einstellungen
// abschaltbar, mit ?winter bzw. ?sommer in der Adresse zum Ansehen. Der Schnee ist nur Farbe: Was nach oben zeigt und
// kein Dach über sich hat, wird weiß, mit freien Stellen (shade.js, simple.js, landscape.js). Unter den Dächern bleibt
// es trocken. Dazu fallen ein paar Flocken rund um die Kamera, ein Zeichenaufruf. Keine Wirkung aufs Spiel: Jeder
// Mitspieler sieht seine eigene Einstellung.

const MAPS = ['hof'];
// Streulicht vom Schnee statt vom Sand
const BOUNCE = 0xc3cedb;
// Kasten um die Kamera, in dem Flocken fallen (Meter), und wie viele
const BOX = new THREE.Vector3(26, 13, 26);
const COUNT = { sehrniedrig: 350, niedrig: 700 };

const wish = (() => {
  const q = new URLSearchParams(globalThis.location?.search || '');
  return q.has('winter') ? true : q.has('sommer') ? false : null;
})();

/** liegt auf dieser Karte gerade Schnee? */
export function isWinter(settings, map = MAP.id, date = new Date()) {
  if (!MAPS.includes(map)) return false;
  if (wish !== null) return wish;
  return settings.winter !== false && [11, 0, 1].includes(date.getMonth());
}

function flakes() {
  const n = 1100;
  const pos = new Float32Array(n * 3), kind = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) pos[i] = Math.random();
  for (let i = 0; i < n * 2; i++) kind[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
  const m = new THREE.ShaderMaterial({
    name: 'Schneeflocken',
    uniforms: {
      uShadeMap: SHADE.uShadeMap, uShadeRect: SHADE.uShadeRect,
      uTime: { value: 0 }, uAt: { value: new THREE.Vector3() }, uBox: { value: BOX }, uScale: { value: 600 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 kind;
      uniform sampler2D uShadeMap;
      uniform vec4 uShadeRect;
      uniform float uTime;
      uniform vec3 uAt;
      uniform vec3 uBox;
      uniform float uScale;
      varying float vA;
      void main() {
        // jede Flocke fällt etwas anders schnell und pendelt dabei; der Kasten wandert mit der Kamera
        vec3 p = position * uBox;
        p.y -= uTime * (0.75 + 0.7 * kind.x);
        p.x += uTime * 0.35 + sin(uTime * (0.7 + kind.y) + kind.x * 40.0) * 0.35;
        p.z += uTime * 0.15 + cos(uTime * (0.6 + kind.x) + kind.y * 40.0) * 0.35;
        p = mod(p - uAt, uBox) - uBox * 0.5 + uAt;
        // unter einem Dach schneit es nicht
        vec4 t = texture2D(uShadeMap, (p.xz - uShadeRect.xy) * uShadeRect.zw);
        float dry = step(0.35, t.g) * step(p.y, t.b * 16.0 + 0.2);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = 0.85 * smoothstep(0.5, 1.6, d) * smoothstep(13.0, 8.0, d) * (1.0 - dry) * step(0.0, p.y);
        gl_PointSize = clamp((0.022 + 0.022 * kind.y) * uScale / max(d, 0.1), 1.5, 14.0);
        gl_Position = vA > 0.01 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(1.35, 1.4, 1.5), vA * smoothstep(1.0, 0.35, r));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  const p = new THREE.Points(g, m);
  p.name = 'Schneeflocken';
  p.frustumCulled = false;
  return p;
}

export class Winter {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.points = null;
  }

  /** nach Kartenwechsel, neuer Grafikstufe oder geänderter Einstellung; true, wenn sich der Schnee geändert hat */
  refresh(level) {
    const g = this.g;
    const on = isWinter(g.settings);
    const changed = SNOW.value !== (on ? 1 : 0);
    this.on = on;
    SNOW.value = on ? 1 : 0;
    g.env.setGround(on ? BOUNCE : MAP.bounce);
    if (on && !this.points) g.scene.add((this.points = flakes()));
    if (this.points) {
      this.points.visible = on;
      this.points.geometry.setDrawRange(0, COUNT[level] || 1100);
    }
    return changed;
  }

  update(dt, camera, height) {
    if (!this.on || !this.points) return;
    const u = this.points.material.uniforms;
    u.uTime.value += dt;
    u.uAt.value.copy(camera.position);
    u.uScale.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.points.visible = camera.position.y < 40;
  }
}
