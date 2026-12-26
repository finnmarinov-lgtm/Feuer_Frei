import * as THREE from 'three';
import { atlasTexture } from './sprites.js';

// Kleine gemalte Texturen: Lichtschein, Brandfleck der Atombombe, Mündungsfeuer des Jets. Rauch, Feuer und Einschusslöcher
// kommen aus Blender (sprites.js, blender/effekte.py).

function canvas(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function sparkTexture() {
  return canvas(64, (g, n) => {
    const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.8)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, n, n);
  });
}

export function scorchTexture() {
  return canvas(128, (g, n) => {
    const rand = rng(5);
    const c = n / 2;
    for (let i = 0; i < 40; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * c * 0.5;
      const rad = c * (0.2 + rand() * 0.4);
      const x = c + Math.cos(a) * d, y = c + Math.sin(a) * d;
      const r = g.createRadialGradient(x, y, 0, x, y, rad);
      r.addColorStop(0, 'rgba(10,8,6,0.25)');
      r.addColorStop(1, 'rgba(10,8,6,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, n, n);
    }
  });
}

/** Stern des Mündungsfeuers als fertiges Bild (für das Mündungsfeuer des Jets): aus dem Atlas, Glut in Farbe */
export function muzzleTexture() {
  const t = canvas(128, (g, n) => {
    const bild = atlasTexture().image;
    if (!bild) return;
    const z = bild.width / 8;
    g.drawImage(bild, 4 * z, 7 * z, z, z, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n), s = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
    for (let i = 0; i < d.data.length; i += 4) {
      // Rot ist die Glut (0 bis 1), dieselbe Farbkurve wie im Shader
      const h = d.data[i] / 255;
      d.data[i] = 255 * s(0.02, 0.55, h);
      d.data[i + 1] = 255 * 0.58 * s(0.16, 0.85, h);
      d.data[i + 2] = 255 * 0.35 * s(0.5, 1.05, h);
      d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
