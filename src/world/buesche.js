import * as THREE from 'three';
import { GREEN, barkTexture, foliageMaterial, leafTexture, leaves, limb } from './laub.js';
import { Gebiete } from './gebiete.js';

// Büsche der Insel. Sie halten weder Kugeln noch Spieler auf, verdecken aber die Sicht: wer darin hockt, ist von weitem
// nicht zu sehen. Größe und Lage müssen deshalb auf jeder Grafikstufe gleich sein.

/**
 * list: [[x, z, Größe, Art]] (Art 0 rund, 1 breit wie eine Hecke, 2 hoch), r: Zufall.
 * Liefert die Büsche als Kugeln { x, y, z, r, h } für die Sicht der KI (flora.js).
 */
export function buildBushes(arena, list, r) {
  const mats = {
    bush: foliageMaterial(leafTexture({ count: 150, spread: 0.86, len: 30, palette: GREEN, seed: 3 })),
    bark: new THREE.MeshStandardMaterial({ name: 'bark', map: barkTexture(), vertexColors: true, roughness: 0.95, metalness: 0 }),
  };
  for (const m of Object.values(mats)) {
    arena.materials.push(m);
    arena.textures.push(m.map);
  }
  const G = new Gebiete(arena, mats);
  const at = (x, z, kind) => G.at(x, z, kind);
  const bushes = [];

  // Büsche: rund, breit (Hecke) oder hoch. Seit 14.12.2026 aus mehreren Ballen mit Zweigen (Finn: „Die Büsche …
  // sehen noch ein bisschen komisch aus“; vorher war jeder eine glatte Ellipse aus großen Blattkarten und wirkte wie
  // ein grüner Ball): unten breit, oben unregelmäßig, kleinere Karten, darunter ein paar Stämmchen. Mal sattgrün
  // (Myrte, Lorbeer), mal graugrün (Mastix, Zistrose), wie in der Macchia der Mittelmeerinseln
  for (const [x, z, s = 1, kind = 0] of list) {
    const marks = G.mark(x, z, ['bush', 'bark']);
    const first = bushes.length;
    const w = (kind === 1 ? 1.6 : kind === 2 ? 0.85 : 1.05) * s;
    const h = (kind === 2 ? 1.75 : kind === 1 ? 1.15 : 1.25) * s;
    const d = (kind === 1 ? 0.9 : kind === 2 ? 0.85 : 1.05) * s;
    const yaw = r() * Math.PI;
    const cu = Math.cos(yaw), su = Math.sin(yaw);
    // örtlich: u entlang yaw (die lange Seite der Hecke), v quer dazu
    const at2 = (u, v) => [x + cu * u - su * v, z + su * u + cu * v];
    const o = at(x, z, 'bush');
    const base = r() < 0.4 ? [1.2 + 0.08 * r(), 1.0, 1.15 + 0.1 * r()] : [0.97 + 0.12 * r(), 0.97 + 0.1 * r(), 0.82 + 0.16 * r()];
    // Ballen: [u, v, Höhe der Mitte, Halbachsen x, y, z]
    const lobes = [];
    if (kind === 1) {
      // Hecke: fünf Ballen nebeneinander, die mittleren höher
      for (let k = 0; k < 5; k++) {
        const f = k / 4 - 0.5;
        const hk = h * (0.78 + 0.22 * (1 - Math.abs(f) * 2) + 0.1 * (r() - 0.5));
        lobes.push([f * w * 1.5 + (r() - 0.5) * 0.12 * w, (r() - 0.5) * 0.2 * d, hk * 0.5, w * (0.36 + 0.08 * r()), hk * 0.52, d * (0.78 + 0.15 * r())]);
      }
    } else if (kind === 2) {
      // hoch: drei Ballen übereinander, oben schmaler, dazu einer seitlich
      lobes.push([0, 0, h * 0.27, w * 0.92, h * 0.3, d * 0.92]);
      lobes.push([(r() - 0.5) * 0.3 * w, (r() - 0.5) * 0.3 * d, h * 0.56, w * 0.74, h * 0.27, d * 0.74]);
      lobes.push([(r() - 0.5) * 0.3 * w, (r() - 0.5) * 0.3 * d, h * 0.82, w * 0.48, h * 0.18, d * 0.48]);
      const a = r() * Math.PI * 2;
      lobes.push([Math.cos(a) * 0.55 * w, Math.sin(a) * 0.55 * d, h * 0.4, w * 0.5, h * 0.24, d * 0.5]);
    } else {
      // rund: ein großer Ballen unten, drei kleinere rundherum, einer obendrauf
      lobes.push([0, 0, h * 0.38, w * 0.8, h * 0.4, d * 0.8]);
      const a0 = r() * Math.PI * 2;
      for (let k = 0; k < 3; k++) {
        const a = a0 + (k / 3) * Math.PI * 2 + (r() - 0.5) * 0.8;
        const q = 0.85 + 0.3 * r();
        lobes.push([Math.cos(a) * 0.46 * w, Math.sin(a) * 0.46 * d, h * (0.34 + 0.12 * r()), w * 0.54 * q, h * 0.36 * q, d * 0.54 * q]);
      }
      lobes.push([(r() - 0.5) * 0.3 * w, (r() - 0.5) * 0.3 * d, h * 0.7, w * 0.5, h * 0.3, d * 0.5]);
    }
    for (const [lu, lv, ly, rx, ry, rz] of lobes) {
      const [px, pz] = at2(lu, lv);
      // unten dunkler (im Schatten der oberen Ballen), jeder Ballen etwas anders getönt
      const k = (0.8 + 0.3 * Math.min(1, ly / h)) * (0.93 + 0.14 * r());
      const n = Math.max(6, Math.round((rx * ry + rx * rz + ry * rz) * 14));
      leaves(o, r, n, px, ly, pz, rx, ry, rz, 0.62 * Math.sqrt(s), [base[0] * k, base[1] * k, base[2] * k], 0.58);
    }
    // drei bis vier dünne Stämmchen vom Boden in den Busch
    const ob = at(x, z, 'bark');
    const stems = 3 + Math.floor(r() * 2);
    for (let k = 0; k < stems; k++) {
      const a = r() * Math.PI * 2, rr = 0.35 * Math.min(w, d);
      const [bx, bz] = at2(Math.cos(a) * rr * 0.4, Math.sin(a) * rr * 0.4);
      const [tx, tz] = at2(Math.cos(a) * rr * 1.3, Math.sin(a) * rr * 1.3);
      limb(ob, bx, -0.05, bz, tx, h * (0.42 + 0.15 * r()), tz, 0.035 * s, 0.015 * s, 4, [0.75, 0.68, 0.6]);
    }
    // für die Sicht der KI wie bisher: eine Kugel, bei der Hecke zwei
    const parts = kind === 1 ? 2 : 1;
    for (let k = 0; k < parts; k++) {
      const [px, pz] = at2(parts > 1 ? (k - 0.5) * w * 0.9 : 0, 0);
      const rx = parts > 1 ? w * 0.62 : w;
      bushes.push({ x: px, y: h * 0.5, z: pz, r: Math.max(rx, d) * 0.92, h });
    }
    G.add({ kind: 'bush', x, z, hx: d * 0.6, hz: d * 0.6, h, bush: bushes.slice(first) }, marks);
  }
  G.build();
  return bushes;
}
