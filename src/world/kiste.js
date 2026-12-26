import * as THREE from 'three';
import { makeMaterial } from './stoffe.js';

// Versandkisten aus Fichtenbrettern (seit 26.12.2026, vorher crates.glb: dunkelbraun und glatt). Maße wie vorher: ein Würfel
// von 1 m (Crate_S) und einer von 1,3 m (Crate_L). Die vier Ansichten kommen aus blender/arenen.py (kiste), jede Seite liegt
// genau darüber: Leisten und Strebe stehen hier wirklich vor, Nägel, Fugen und Aufschrift stecken im Bild.

// Breite der Leisten, wie tief die Bretter dahinter liegen, Fase der Kanten, Dicke der Leisten auf dem Deckel
const L = 0.082, TIEF = 0.03, FASE = 0.009, DECKEL = 0.022;
// Lage der Ansichten im Bild: Strebe mit Aufschrift, FRAGILE, Rückseite, Deckel
const BILD = { a: [0, 0.5], b: [0.5, 0.5], d: [0, 0], c: [0.5, 0] };
// Seiten: x nach rechts, y nach oben (von außen gesehen), w nach außen, alles in Kantenlängen
const SEITEN = [
  ['a', (x, y, w) => [x - 0.5, y, 0.5 + w]],
  ['b', (x, y, w) => [0.5 + w, y, 0.5 - x]],
  ['d', (x, y, w) => [0.5 - x, y, -0.5 - w]],
  ['b', (x, y, w) => [-0.5 - w, y, x - 0.5]],
];

function form(s) {
  const pos = [], nrm = [], uv = [], idx = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), hin = new THREE.Vector3(), null_ = new THREE.Vector3();
  /** Viereck in Seitenkoordinaten; aussen: ungefähre Richtung der Vorderseite, bei: eigene Stellen im Bild */
  const vier = (bild, P, p, aussen = [0, 0, 1], bei = p) => {
    const q = p.map((v) => new THREE.Vector3(...P(...v)));
    n.crossVectors(a.subVectors(q[1], q[0]), b.subVectors(q[2], q[0]));
    if (n.lengthSq() < 1e-12) n.crossVectors(b, a.subVectors(q[3], q[0]));
    n.normalize();
    hin.set(...P(...aussen)).sub(null_.set(...P(0, 0, 0)));
    const kehr = n.dot(hin) < 0, i = pos.length / 3, [u0, v0] = BILD[bild];
    if (kehr) n.negate();
    for (const [k, v] of q.entries()) {
      pos.push(v.x * s, v.y * s, v.z * s);
      nrm.push(n.x, n.y, n.z);
      // kleiner Abstand zum Rand: sonst mischt sich in der Ferne die Nachbaransicht hinein
      uv.push(u0 + 0.5 * Math.min(0.996, Math.max(0.004, bei[k][0])), v0 + 0.5 * Math.min(0.996, Math.max(0.004, bei[k][1])));
    }
    idx.push(...(kehr ? [i, i + 2, i + 1, i, i + 3, i + 2] : [i, i + 1, i + 2, i, i + 2, i + 3]));
  };
  const platte = (bild, P, x0, x1, y0, y1, w) => vier(bild, P, [[x0, y0, w], [x1, y0, w], [x1, y1, w], [x0, y1, w]]);
  /** schmale Seite einer Leiste von w0 nach w1 entlang p-q; das Bild wird d weit in die Leiste hinein genommen */
  const kante = (bild, P, p, q, w0, w1, aussen, d) => vier(bild, P, [[...p, w0], [...q, w0], [...q, w1], [...p, w1]], [...aussen, 0],
    [p, q, [q[0] + d[0], q[1] + d[1]], [p[0] + d[0], p[1] + d[1]]]);

  const oben = 1 - DECKEL, r = 1 - L;
  for (const [bild, P] of SEITEN) {
    platte(bild, P, FASE, L, 0, oben - FASE, 0);
    platte(bild, P, r, 1 - FASE, 0, oben - FASE, 0);
    platte(bild, P, L, r, 0, L, 0);
    platte(bild, P, L, r, r, oben - FASE, 0);
    platte(bild, P, L, r, L, r, -TIEF);
    kante(bild, P, [L, L], [L, r], 0, -TIEF, [1, 0], [-0.03, 0]);
    kante(bild, P, [r, L], [r, r], 0, -TIEF, [-1, 0], [0.03, 0]);
    kante(bild, P, [L, L], [r, L], 0, -TIEF, [0, 1], [0, -0.03]);
    kante(bild, P, [L, r], [r, r], 0, -TIEF, [0, -1], [0, 0.03]);
    // gebrochene Kanten: zur nächsten Seite, nach oben, die Ecke dazwischen
    const y = oben - FASE, x = 1 - FASE;
    vier(bild, P, [[x, 0, 0], [1, 0, -FASE], [1, y, -FASE], [x, y, 0]], [1, 0, 1]);
    vier(bild, P, [[FASE, y, 0], [x, y, 0], [x, oben, -FASE], [FASE, oben, -FASE]], [0, 1, 1]);
    vier(bild, P, [[x, y, 0], [1, y, -FASE], [x, oben, -FASE], [x, oben, -FASE]], [1, 1, 1]);
    if (bild === 'b') continue;
    // Strebe
    const k = 0.0566, m = bild === 'a' ? (v) => v : ([u, ...o]) => [1 - u, ...o], w = -0.012, R = bild === 'a' ? 1 : -1;
    vier(bild, P, [[L, L, w], [L + k, L, w], [r, r - k, w], [r, r, w]].map(m));
    vier(bild, P, [[L, L, w], [r, r, w], [r - k, r, w], [L, L + k, w]].map(m));
    kante(bild, P, m([L + k, L]), m([r, r - k]), w, -TIEF, [R, -1], [-0.018 * R, 0.018]);
    kante(bild, P, m([L, L + k]), m([r - k, r]), w, -TIEF, [-R, 1], [0.018 * R, -0.018]);
  }
  const D = (x, y, w) => [x - 0.5, 1 + w, 0.5 - y];
  platte('c', D, FASE, 1 - FASE, FASE, 1 - FASE, -DECKEL);
  for (const x of [0.2, 0.8 - L]) {
    platte('c', D, x, x + L, FASE, 1 - FASE, 0);
    kante('c', D, [x, FASE], [x, 1 - FASE], 0, -DECKEL, [-1, 0], [0.02, 0]);
    kante('c', D, [x + L, FASE], [x + L, 1 - FASE], 0, -DECKEL, [1, 0], [-0.02, 0]);
    kante('c', D, [x, FASE], [x + L, FASE], 0, -DECKEL, [0, -1], [0, 0.02]);
    kante('c', D, [x, 1 - FASE], [x + L, 1 - FASE], 0, -DECKEL, [0, 1], [0, -0.02]);
  }
  platte('c', (x, y, w) => [x - 0.5, -w, y - 0.5], 0, 1, 0, 1, 0);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

let stoff = null;
/** Vorlage einer Kiste (ein Zeichenaufruf statt zwei): 'Crate_S' oder 'Crate_L' */
export function kisteBauen(assets, name) {
  stoff ||= makeMaterial(assets, 'kiste');
  const o = new THREE.Object3D(), m = new THREE.Mesh(form(name === 'Crate_L' ? 1.3 : 1), stoff);
  m.name = 'Mesh';
  o.add(m);
  return o;
}

const TON = [[1.06, 0.95, 0.8], [0.9, 0.88, 0.83], [1.0, 0.92, 0.82], [0.82, 0.77, 0.68], [1.1, 0.96, 0.76]];
/** Jede Kiste ist anders verwittert und anders herum aufgestellt (Vierteldrehungen: der Würfel steht genau gleich) */
export function kisteAnders(i, x, z, q, farbe) {
  const h = Math.abs(Math.floor(x * 7.3 + z * 3.1)) + i;
  farbe.setRGB(...TON[h % TON.length]);
  return q.multiply(_q.setFromAxisAngle(_oben, ((h * 7) % 4) * Math.PI / 2));
}
const _q = new THREE.Quaternion(), _oben = new THREE.Vector3(0, 1, 0);
