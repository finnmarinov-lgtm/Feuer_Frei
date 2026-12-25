import * as THREE from 'three';
import { acc } from './laub.js';
import { Gebiete } from './gebiete.js';
import { clamp01, seeded } from './zufall.js';

// Felsbrocken der Insel: verbeulte Zwanzigflächner mit konvexer Hülle als Kollision. Die Hülle muss auf jedem Rechner
// und auf jeder Grafikstufe dieselbe sein (Deckung), deshalb ein eigener Zufall mit festem Startwert.

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();

/** Felsbrocken: verbeulter Zwanzigflächner, flach schattiert; gibt die Eckpunkte für die Kollision zurück */
function rockGeo(o, r, x, z, w, h, d, yaw, tint, sink) {
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const p = ico.attributes.position;
  // verbeulen: gleiche Punkte gleich verschieben (die Geometrie hat doppelte Punkte an den Nähten)
  const bump = new Map();
  const pts = [];
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const key = `${vx.toFixed(3)},${vy.toFixed(3)},${vz.toFixed(3)}`;
    let k = bump.get(key);
    if (k === undefined) bump.set(key, (k = 0.78 + 0.4 * r()));
    // unten flacher (liegt auf), oben runder
    const lx = vx * k * w * 0.5, ly = (vy < 0 ? vy * 0.55 : vy) * k * h * 0.5, lz = vz * k * d * 0.5;
    pts.push(x + lx * cy + lz * sy, ly + h * 0.5 - sink, z - lx * sy + lz * cy);
  }
  const idx = ico.index ? ico.index.array : null;
  const tri = idx ? idx.length : p.count;
  const base = o.pos.length / 3;
  for (let t = 0; t < tri; t += 3) {
    const ia = idx ? idx[t] : t, ib = idx ? idx[t + 1] : t + 1, ic = idx ? idx[t + 2] : t + 2;
    const A = pts.slice(ia * 3, ia * 3 + 3), Bp = pts.slice(ib * 3, ib * 3 + 3), C = pts.slice(ic * 3, ic * 3 + 3);
    _a.set(Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]);
    _b.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]);
    _n.copy(_a).cross(_b).normalize();
    // Textur von der Seite, auf die die Fläche am meisten zeigt
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
    const shade = 0.86 + 0.22 * r();
    for (const v of [A, Bp, C]) {
      o.pos.push(v[0], v[1], v[2]);
      o.nrm.push(_n.x, _n.y, _n.z);
      if (ay >= ax && ay >= az) o.uv.push(v[0] / 2.2, v[2] / 2.2);
      else if (ax >= az) o.uv.push(v[2] / 2.2, v[1] / 2.2);
      else o.uv.push(v[0] / 2.2, v[1] / 2.2);
      // Moos und Schmutz unten etwas dunkler
      const low = clamp01(v[1] / Math.max(0.5, h * 0.6));
      const k = shade * (0.7 + 0.3 * low);
      o.col.push(tint[0] * k, tint[1] * k, tint[2] * k);
    }
  }
  const n = (o.pos.length / 3) - base;
  for (let i = 0; i < n; i++) o.idx.push(base + i);
  ico.dispose();
  return pts;
}

/** list: [[x, z, Breite, Höhe, Tiefe, Drehung]] */
export function buildRocks(arena, list) {
  // so stand der gemeinsame Zufallsgenerator bis 24.12.2026 beim ersten Felsen: die Felsen bleiben, wie sie waren
  const r = seeded(384777684);
  const T = arena.assets.textures;
  const rockMat = new THREE.MeshStandardMaterial({
    name: 'rock', map: T.concrete_floor_worn_001.diff, normalMap: T.concrete_floor_worn_001.nor,
    vertexColors: true, roughness: 0.92, metalness: 0, flatShading: false,
  });
  arena.materials.push(rockMat);
  const G = new Gebiete(arena, { rock: rockMat });
  for (const [x, z, w, h, d, yaw = 0] of list) {
    const o = G.at(x, z, 'rock');
    const g = 0.92 + 0.16 * r();
    // heller Kalkstein (die Betontextur allein wäre fast schwarz)
    const pts = rockGeo(o, r, x, z, w, h, d, yaw, [2.3 * g, 2.2 * g, 1.95 * g], h * 0.22);
    const c = arena.physics.addHull?.(pts, 'stone');
    if (c) arena._collider(c);
  }
  G.build();
}
