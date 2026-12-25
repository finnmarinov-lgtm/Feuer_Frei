import * as THREE from 'three';
import { OLIVE, PINE, barkTexture, foliageMaterial, leafTexture, leaves, limb } from './laub.js';
import { Gebiete } from './gebiete.js';

// Bäume der Insel: Olivenbaum, Schirmpinie, Zypresse. Nur der Stamm hält auf (Zylinder), die Krone nicht.

/** list: [[x, z, Größe, 'olive' | 'pinie' | 'zypresse']], r: Zufall */
export function buildTrees(arena, list, r) {
  const physics = arena.physics;
  const mats = {
    olive: foliageMaterial(leafTexture({ count: 170, spread: 0.86, len: 26, palette: OLIVE, seed: 4 })),
    pine: foliageMaterial(leafTexture({ count: 120, spread: 0.84, len: 40, palette: PINE, seed: 6, needles: true })),
    bark: new THREE.MeshStandardMaterial({ name: 'bark', map: barkTexture(), vertexColors: true, roughness: 0.95, metalness: 0 }),
  };
  for (const m of Object.values(mats)) {
    arena.materials.push(m);
    arena.textures.push(m.map);
  }
  const G = new Gebiete(arena, mats);
  const at = (x, z, kind) => G.at(x, z, kind);

  for (const [x, z, s = 1, kind = 'olive'] of list) {
    const marks = G.mark(x, z, ['bark', kind === 'olive' ? 'olive' : 'pine']);
    const ob = at(x, z, 'bark');
    const yaw = r() * Math.PI * 2;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    let trunkR = 0.2, trunkH = 2;
    if (kind === 'olive') {
      // knorriger, schiefer Stamm, darüber vier bis fünf graugrüne Ballen
      const lean = 0.35 * s;
      trunkR = 0.24 * s;
      trunkH = 1.7 * s;
      limb(ob, x, -0.1, z, x + dx * lean * 0.5, 1.0 * s, z + dz * lean * 0.5, 0.3 * s, 0.22 * s, 7, [1, 1, 1]);
      limb(ob, x + dx * lean * 0.5, 1.0 * s, z + dz * lean * 0.5, x + dx * lean, 1.9 * s, z + dz * lean, 0.22 * s, 0.15 * s, 7, [1, 1, 1]);
      const tx = x + dx * lean, tz = z + dz * lean;
      for (let k = 0; k < 4; k++) {
        const a = yaw + (k / 4) * Math.PI * 2 + r() * 0.6;
        limb(ob, tx, 1.8 * s, tz, tx + Math.cos(a) * 1.0 * s, (2.5 + r() * 0.5) * s, tz + Math.sin(a) * 1.0 * s, 0.11 * s, 0.05 * s, 5, [1, 1, 1]);
      }
      const ol = at(x, z, 'olive');
      const tint = [0.95 + 0.1 * r(), 1, 0.92 + 0.12 * r()];
      leaves(ol, r, Math.round(36 * s), tx, 3.0 * s, tz, 1.7 * s, 0.95 * s, 1.7 * s, 1.0 * s, tint, 0.45);
      for (let k = 0; k < 4; k++) {
        const a = yaw + (k / 4) * Math.PI * 2 + 0.4;
        leaves(ol, r, Math.round(16 * s), tx + Math.cos(a) * 1.25 * s, (2.6 + r() * 0.5) * s, tz + Math.sin(a) * 1.25 * s,
          1.05 * s, 0.7 * s, 1.05 * s, 0.85 * s, tint, 0.4);
      }
    } else if (kind === 'pinie') {
      // Schirmpinie: hoher, leicht gebogener Stamm, flacher, breiter Schirm
      trunkR = 0.26 * s;
      trunkH = 6 * s;
      const bend = 0.6 * s;
      limb(ob, x, -0.1, z, x + dx * bend * 0.4, 3.4 * s, z + dz * bend * 0.4, 0.3 * s, 0.24 * s, 8, [1, 0.95, 0.9]);
      limb(ob, x + dx * bend * 0.4, 3.4 * s, z + dz * bend * 0.4, x + dx * bend, 6.6 * s, z + dz * bend, 0.24 * s, 0.14 * s, 8, [1, 0.95, 0.9]);
      const tx = x + dx * bend, tz = z + dz * bend;
      for (let k = 0; k < 5; k++) {
        const a = yaw + (k / 5) * Math.PI * 2;
        limb(ob, tx, 6.3 * s, tz, tx + Math.cos(a) * 2.2 * s, 7.4 * s, tz + Math.sin(a) * 2.2 * s, 0.1 * s, 0.05 * s, 5, [1, 0.95, 0.9]);
      }
      const pl = at(x, z, 'pine');
      const tint = [0.95 + 0.1 * r(), 1, 0.95];
      leaves(pl, r, Math.round(64 * s), tx, 7.6 * s, tz, 3.6 * s, 1.05 * s, 3.6 * s, 1.35 * s, tint, 0.35);
    } else {
      // Zypresse: schmal und hoch, Stamm kaum zu sehen
      trunkR = 0.18 * s;
      trunkH = 1.2 * s;
      limb(ob, x, -0.1, z, x, 1.4 * s, z, 0.2 * s, 0.16 * s, 6, [0.9, 0.85, 0.8]);
      const pl = at(x, z, 'pine');
      const tint = [0.75, 0.85, 0.72];
      for (let k = 0; k < 4; k++) {
        const y = (1.6 + k * 1.55) * s;
        const w = (0.95 - k * 0.17) * s;
        leaves(pl, r, Math.round(22 * s), x, y, z, w, 1.15 * s, w, 0.9 * s, tint, 0.3);
      }
    }
    const c = arena._collider(physics.addCylinder({ x, y: trunkH / 2, z }, trunkH / 2, trunkR, 'wood'));
    G.add({
      kind: 'tree', tree: kind, x, z, hx: trunkR, hz: trunkR, h: (kind === 'olive' ? 4 : 8.6) * s, colliders: [c],
    }, marks);
  }
  G.build();
}
