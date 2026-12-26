import * as THREE from 'three';
import { PANO_MAX } from './panorama.js';
import TAFELN from './ferninseln.json';

// Ferne Inseln der Insel-Karte: gebogene Tafeln, die an ihrer Küste im Meer stehen, mit Bildern aus Blender
// (blender/ferninseln.py, von der Mitte der Karte aus gerechnet, Dunst schon enthalten). Früher waren sie Teil der
// Aufnahme im Himmel: Dort schwebten sie aus der Luft über dem Horizont und verschoben sich nicht gegeneinander.
// Neun Tafeln in einem Zeichenaufruf, nach dem Himmel, mit weichem Rand.

// Höhe des Auges in Blender, Teile je Tafel in der Breite und in der Höhe
const AUGE = 6;
const BREIT = 10, HOCH = 3;

export class Ferninseln {
  constructor(scene, helligkeit) {
    this.scene = scene;
    this.mat = new THREE.ShaderMaterial({
      name: 'Ferne Inseln',
      uniforms: { map: { value: null }, uIntensity: helligkeit },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          vec4 p = texture2D(map, vUv);
          if (p.a < 0.01) discard;
          gl_FragColor = vec4(p.rgb * p.rgb * ${PANO_MAX.toFixed(1)} * uIntensity, p.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      // in der Verdeckung (Hoch) haben sie wie der Himmel nichts verloren
      allowOverride: false,
    });
    this.mesh = null;
  }

  zeigen(bild) {
    this.mat.uniforms.map.value = bild;
    if (!this.mesh) {
      this.mesh = new THREE.Mesh(this._netz(), this.mat);
      this.mesh.name = 'Ferne Inseln';
      this.mesh.frustumCulled = false;
      this.mesh.matrixAutoUpdate = false;
      // vor allem anderen Durchsichtigen
      this.mesh.renderOrder = -100;
    }
    this.scene.add(this.mesh);
  }

  weg() {
    this.mesh?.removeFromParent();
    this.mat.uniforms.map.value = null;
  }

  _netz() {
    const pos = [], uv = [], idx = [];
    // Fernes zuerst, damit Nahes davor liegt
    for (const t of [...TAFELN].sort((a, b) => b.weit - a.weit)) {
      const start = pos.length / 3;
      for (let j = 0; j <= HOCH; j++) {
        for (let i = 0; i <= BREIT; i++) {
          const a = t.von + ((t.bis - t.von) * i) / BREIT, h = t.oben + ((t.unten - t.oben) * j) / HOCH;
          pos.push(Math.cos(a) * t.weit, AUGE + Math.tan(h) * t.weit, Math.sin(a) * t.weit);
          uv.push(t.uv[0] + (t.uv[2] - t.uv[0]) * (i / BREIT), 1 - (t.uv[1] + (t.uv[3] - t.uv[1]) * (j / HOCH)));
          if (i < BREIT && j < HOCH) {
            const k = start + j * (BREIT + 1) + i, n = k + BREIT + 1;
            idx.push(k, n, k + 1, k + 1, n, n + 1);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
}
