import * as THREE from 'three';
import { laubMaterial, laubSchatten, laubStufe, laubTextur } from './laub.js';
import { seeded } from './zufall.js';

// Lavendelfeld am Bauernhof (25.12.2026): niedrige Reihen (höchstens 35 cm, niemand kann sich dahinter verstecken), je
// Stock drei gekreuzte Bilder aus dem Kräuteratlas (blender/wiese.py). Fest auf der Karte, auf jeder Stufe gleich.

const ZELLEN = [[1, 2], [2, 2]];

/** ein Lavendelstock: drei gekreuzte Flächen, Normalen nach oben und außen (weich beleuchtet) */
function stock(zelle) {
  const pos = [], nrm = [], uv = [], col = [], idx = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI + 0.3, c = Math.cos(a), s = Math.sin(a), base = pos.length / 3;
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
      pos.push(c * x * 0.46, y * 0.37 - 0.012, s * x * 0.46);
      const n = new THREE.Vector3(c * x * 1.2, 0.8, s * x * 1.2).normalize();
      nrm.push(n.x, n.y, n.z);
      uv.push((zelle[0] + 0.5 + x * 0.98) / 4, (zelle[1] + 0.99 - y * 0.98) / 4);
      const k0 = y ? 1 : 0.5;
      col.push(k0, k0, k0);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** fields: [[x0, x1, z0, z1, Art, Abstand der Reihen]], hier nur Art 'lavendel' (Stoppeln malt die Bodenkarte) */
export function buildFields(arena, fields) {
  const r = seeded(404), a = arena.assets;
  const list = [[], []];
  for (const [x0, x1, z0, z1, art, abstand] of fields) {
    if (art !== 'lavendel') continue;
    for (let z = z0 + abstand / 2; z < z1; z += abstand) {
      for (let x = x0 + 0.4; x < x1 - 0.2; x += 0.42 + 0.1 * r()) {
        // hier und da fehlt ein Stock
        if (r() < 0.05) continue;
        list[r() < 0.5 ? 0 : 1].push([x, z + (r() - 0.5) * 0.14, 0.78 + 0.2 * r(), r() * Math.PI * 2, 0.85 + 0.3 * r()]);
      }
    }
  }
  const map = (a.kraut ||= laubTextur(a.bilder['wiese/kraut.webp'], { schwelle: 0.4 }));
  const m = laubMaterial({ name: 'lavendel', map, licht: 0.35, alphaTest: 0.42, wind: { flex: '0.14 * position.y', phase: 'fract(position.x * 3.0)' } });
  arena.materials.push(m);
  laubStufe(arena, m);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  list.forEach((l, i) => {
    if (!l.length) return;
    const mesh = new THREE.InstancedMesh(stock(ZELLEN[i]), m, l.length);
    l.forEach(([x, z, s, w, k], j) => {
      mesh.setMatrixAt(j, M.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, w), new THREE.Vector3(s, s, s)));
      mesh.setColorAt(j, c.setRGB(k, k, k));
    });
    mesh.name = 'Lavendel';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = laubSchatten(m);
    mesh.computeBoundingSphere();
    arena.group.add(mesh);
  });
}
