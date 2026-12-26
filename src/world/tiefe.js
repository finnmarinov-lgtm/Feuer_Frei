import * as THREE from 'three';

// Reihenfolge beim Zeichnen von Hof, Halle und Hafen. Jedes Material ist dort ein einziges Netz über die ganze Karte, der
// Rechner kann es also nicht nach Entfernung ordnen und malte oft erst die ferne Hauswand und dann die Kiste davor. Zwei
// Mittel dagegen, zusammen auf schwachen Chips rund ein Zehntel der Bildzeit:
// - was vorn steht oder auf einer Wand sitzt (Requisiten, Bauteile), kommt zuerst, die großen Wände danach;
// - bis Mittel schreibt vorab ein Netz aus den großen Flächen nur die Tiefe: Was dahinter liegt, wird nie gerechnet.
// Nicht für die Insel: Dort sind Mauern zerstörbar, und ihre Netze sind schon nach Gegenden geteilt.

const REIHE = { teile: -1, klein: -1, bau: -1, ziegel: 1, quader: 1, backstein: 1, kasten: 1, beton: 1, kalk: 2 };
const GROSS = ['kalk', 'kasten', 'beton', 'backstein', 'quader', 'ziegel'];
// kleinere Dreiecke (Quadratmeter) verdecken zu wenig
const MIN = 0.1;

export function reihenfolge(arena) {
  const pos = [], idx = [];
  for (const o of arena.group.children) {
    if (o.isInstancedMesh) o.renderOrder = -3;
    const key = o.name.replace('Arena_', '').split('_')[0];
    if (!o.name.startsWith('Arena_') || REIHE[key] === undefined) continue;
    o.renderOrder = REIHE[key];
    if (GROSS.includes(key)) grosse(o.geometry, pos, idx);
  }
  if (!idx.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  // einen Hauch nach hinten versetzt, damit die Wand selbst sicher davor liegt
  const m = new THREE.ShaderMaterial({
    name: 'Tiefe', colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
    vertexShader: 'void main() { gl_Position = projectionMatrix * (modelViewMatrix * vec4(position, 1.0)); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
  });
  arena.materials.push(m);
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'Arena_tiefe';
  mesh.renderOrder = -10;
  mesh.matrixAutoUpdate = false;
  arena.group.add(mesh);
  arena.onDetail((level) => { mesh.visible = level <= 2; });
}

/** die großen Dreiecke eines Netzes anhängen (nur Ecken, die sie brauchen) */
function grosse(g, pos, idx) {
  const p = g.attributes.position.array, I = g.index.array, neu = new Map();
  const ecke = (i) => {
    let n = neu.get(i);
    if (n === undefined) {
      neu.set(i, (n = pos.length / 3));
      pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    }
    return n;
  };
  for (let k = 0; k < I.length; k += 3) {
    const [a, b, c] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2 >= MIN) idx.push(ecke(I[k]), ecke(I[k + 1]), ecke(I[k + 2]));
  }
}
