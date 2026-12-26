import * as THREE from 'three';
import { KARTE, malen } from './bodenmaler.js';

export { FARBE, KARTE, SRGB, laenge, lies, rauschen, rundum, weich } from './bodenmaler.js';

// Die Bodenkarte (Aufbau siehe bodenmaler.js) kostet auf einem schnellen Rechner knapp zwei Sekunden. Deshalb malt sie ein
// Worker schon, während man noch im Menü ist (seit 26.12.2026). Sie ist bei jedem Bau der Insel gleich und bleibt liegen.
let fertig = null;

/** Karte im Hintergrund malen; klappt das nicht, malt bodenKarte() sie beim Bau der Insel selbst */
export function vorrechnen(plan) {
  if (fertig) return;
  try {
    const w = new Worker(new URL('./bodenwerk.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { fertig ||= data; w.terminate(); };
    w.onerror = () => w.terminate();
    w.postMessage(plan);
  } catch { /* alter Browser ohne Module im Worker */ }
}

export function bodenKarte(plan) {
  fertig ||= malen(plan);
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, KARTE.n, KARTE.n, THREE.RGBAFormat);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  return { a: tex(fertig.A, true), b: tex(fertig.B, false) };
}
