import * as THREE from 'three';
import { TEIL, balken, mal, tafel, vier } from './hausbau.js';

// Trümmer (seit 27.12.2026, Finns Wunsch: der Panzer soll „alles umfahren“): Steine, Bretter, verbogene Bleche und
// Ziegelscherben, die liegen bleiben, wo etwas eingestürzt ist (breakables.js).
//
// Alle liegen in einem vorbereiteten Mesh mit dem Material der Bauteile (haeuser/blatt). Solange nichts kaputt ist, ist
// es unsichtbar und kostet keinen Zeichenaufruf, danach einen einzigen für alle Trümmer der Insel. Wird es voll, kommt
// ein weiteres dazu. Ein neues Material oder ein neuer Shader entsteht dabei nie, das Bild hängt also nicht.

const ECKEN = 16384, DREIECKE = 27000;
const BETON = [0.72, 0.71, 0.68], KALK = [1.02, 0.98, 0.92], FELS = [0.74, 0.79, 0.84], HOLZ = [0.92, 0.84, 0.76], ZIEGEL = [1.0, 0.92, 0.86];

const neu = () => ({ pos: [], nrm: [], uv: [], col: [], idx: [] });
const zufall = (a, b) => a + Math.random() * (b - a);

/** loser Stein: Kasten mit verzogenen Ecken, x, z Mitte, g halbe Größe, hoch: Höhe, roh: 0 behauen bis 1 Bruchstück */
function stein(acc, x, z, g, hoch, col, teil = 'ecke', y = 0, roh = 0) {
  const a = Math.random() * 6.28, c = Math.cos(a), s = Math.sin(a), lang = zufall(0.85, 1.5), E = [];
  for (let i = 0; i < 8; i++) {
    const oben = i & 4, k = (oben ? 0.82 - 0.25 * roh : 1) * zufall(0.8 - 0.25 * roh, 1.15);
    const u = (i & 1 ? 1 : -1) * g * lang * k, v = (i & 2 ? 1 : -1) * g * k;
    E.push([x + u * c + v * s, y + (oben ? hoch * zufall(0.75, 1.1) : -0.03), z + v * c - u * s]);
  }
  const u = Math.random() * 0.5, v = Math.random() * 0.75, aus = [u, v, u + 0.5, v + 0.25];
  for (const [f, k] of [[[2, 3, 7, 6], 0.92], [[1, 0, 4, 5], 0.92], [[0, 2, 6, 4], 0.85], [[3, 1, 5, 7], 0.85], [[6, 7, 5, 4], 1.08]]) tafel(acc, teil, f.map((i) => E[i]), mal(col, k), { aus });
}

/** Brett oder Balken, schräg auf dem Haufen */
function brett(acc, x, z, len, b, h, y, col, a = Math.random() * 6.28) {
  const c = Math.cos(a) * len * 0.5, s = Math.sin(a) * len * 0.5, y0 = y + h * 0.5, y1 = y0 + zufall(0, 0.32);
  balken(acc, 'bohle', [x - c, y0, z - s], [x + c, y1, z + s], b, h, col, { ab: Math.random() * 2 });
}

/** verbogenes Wellblech, von beiden Seiten zu sehen */
function blech(acc, x, z, len, b, y, col) {
  const a = Math.random() * 6.28, c = Math.cos(a), s = Math.sin(a), N = 6, M = 2;
  const kipp = zufall(-0.12, 0.12), knick = zufall(0.02, 0.22), P = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
    const u = (j / M - 0.5) * len, v = (i / N - 0.5) * b;
    const h = y + (i % 2 ? 0.035 : 0) + (j === 1 ? knick : 0) + v * kipp + zufall(0, 0.035);
    P.push([x + u * c + v * s, Math.max(0.03, h + 0.04), z + v * c - u * s]);
  }
  const [u0, v0, u1, v1] = TEIL.lack, uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([p, q]) => [(p + (u0 + u1)) / 3, (q + (v0 + v1)) / 3]);
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const p = j * (N + 1) + i, q = [P[p], P[p + 1], P[p + N + 2], P[p + N + 1]];
    // Rost an den Kanten, sonst die Farbe des Hauses
    const f = Math.random() < 0.22 ? [0.36, 0.2, 0.12] : mal(col, zufall(0.72, 1.05));
    vier(acc, q, uv, f);
    vier(acc, q, uv, mal(f, 0.55), true);
  }
}

/** Haufen je nach Art: was von b übrig bleibt (Maße wie in breakables.js), k: Menge (auf schwachen Stufen weniger) */
function haufen(b, k) {
  const acc = neu(), n = (v) => Math.max(1, Math.round(v * k));
  // Platz im Grundriss, etwas in Fahrtrichtung verschoben
  const ort = (rand = 0.4, vor = 0.4) => {
    const v = Math.random() * vor;
    return [b.x + zufall(-1, 1) * (b.hx + rand) + b.dx * v, b.z + zufall(-1, 1) * (b.hz + rand) + b.dz * v];
  };
  const steine = (zahl, g0, g1, col, teil, vor = 0.6, rand = 0.45, roh = 0) => {
    for (let i = 0; i < n(zahl); i++) {
      const g = zufall(g0, g1), [x, z] = ort(rand, vor);
      stein(acc, x, z, g, g * zufall(0.9, 1.5), mal(col, zufall(0.78, 1.12)), teil, 0, roh);
    }
  };
  const flaeche = 4 * b.hx * b.hz;
  if (b.kind === 'wall') {
    if (b.h > 2.6) {
      // hohe Ruinenmauer: ein Haufen aus Quadern, in der Mitte am höchsten; die Mauer selbst ist darunter verschwunden
      const laengs = b.hx > b.hz, halb = laengs ? b.hx : b.hz;
      for (let i = 0; i < n(14 + b.h * 3.4); i++) {
        const q = zufall(-1, 1) * Math.random(), u = zufall(-1, 1) * (halb + 0.15), v = q * 1.35, w = Math.random() * 0.7, g = zufall(0.14, 0.34);
        stein(acc, b.x + (laengs ? u : v) + b.dx * w, b.z + (laengs ? v : u) + b.dz * w, g, g * zufall(1, 1.6), mal(KALK, zufall(0.72, 1.02)), 'ecke', (1 - Math.abs(q)) * zufall(0, 0.38));
      }
    } else if (b.h > 2.2) steine(6 + b.h * 1.6, 0.13, 0.3, mal(KALK, 0.92), 'ecke', 1.4, 0.9);
    else steine(6, 0.08, 0.2, mal(KALK, 1.05), 'ecke');
  } else if (b.kind === 'tafel') steine(5, 0.07, 0.17, BETON, 'gewaende', 2.4);
  else if (b.kind === 'pfosten') steine(6, 0.08, 0.2, BETON, 'gewaende', 2.6);
  else if (b.kind === 'treppe') steine(12 + flaeche, 0.11, 0.3, mal(KALK, 1.05), 'gewaende');
  else if (b.kind === 'brunnen') steine(26, 0.1, 0.3, KALK, 'gesims', 0.9, 0.5);
  else if (b.kind === 'schutt') steine(5, 0.09, 0.2, mal(KALK, 0.92), 'ecke');
  else if (b.kind === 'fels') steine(4 + flaeche * 1.6, 0.07, 0.12 + 0.13 * Math.min(1.6, b.h), FELS, 'gewaende', 0.5, 0.35, 1);
  else if (b.kind === 'prop') {
    if (b.surface === 'wood') for (let i = 0; i < n(6); i++) {
      const [x, z] = ort(0.3, 0.5);
      brett(acc, x, z, zufall(0.4, 0.4 + 2 * b.hx), 0.12, 0.022, 0.05, mal(HOLZ, zufall(0.75, 1.1)));
    } else if (b.surface === 'stone') steine(6, 0.06, 0.16, BETON, 'gewaende');
  } else if (b.kind === 'turm') {
    for (let i = 0; i < n(7); i++) blech(acc, ...ort(0.2, 5), zufall(1.2, 2.2), 0.9, 0.03, b.farbe || [0.36, 0.4, 0.27]);
    steine(12, 0.1, 0.24, BETON, 'gewaende', 4);
  } else if (b.kind === 'haus') {
    // Beute im Haus bleibt frei: Um sie herum liegt nichts
    const frei = (x, z) => !(b.frei || []).some((f) => Math.hypot(f.x - x, f.z - z) < 1.05);
    const wohin = (rand, vor) => {
      for (let i = 0; i < 8; i++) { const p = ort(rand, vor); if (frei(...p)) return p; }
      return null;
    };
    const viele = (zahl, fn, rand = 0.2, vor = 0.8) => { for (let i = 0; i < n(zahl); i++) { const p = wohin(rand, vor); if (p) fn(...p); } };
    const farbe = b.farbe || KALK, dach = b.dachfarbe || farbe, holz = b.stoff === 'bretter';
    if (b.stoff === 'sheet') viele(Math.min(46, flaeche * 0.42), (x, z) => blech(acc, x, z, zufall(1.3, 2.6), zufall(0.8, 1.1), zufall(0.04, 0.3), Math.random() < 0.55 ? dach : farbe));
    if (holz) viele(Math.min(120, flaeche * 0.55), (x, z) => brett(acc, x, z, zufall(1.4, 4.2), 0.22, 0.035, zufall(0.03, 0.34), mal(farbe, zufall(0.6, 1.0))));
    if (b.stoff === 'kalk') {
      // die Mauern liegen als Wall an den alten Außenlinien, dazwischen Dach und Balken
      for (let i = 0; i < n((b.hx + b.hz) * 13); i++) {
        const s = Math.random() < b.hx / (b.hx + b.hz), v = Math.random() < 0.5 ? 1 : -1, g = zufall(0.09, 0.27);
        const x = b.x + (s ? zufall(-1, 1) * b.hx : v * (b.hx - 0.15 + zufall(-0.8, 0.7))), z = b.z + (s ? v * (b.hz - 0.15 + zufall(-0.8, 0.7)) : zufall(-1, 1) * b.hz);
        if (frei(x, z)) stein(acc, x, z, g, g * zufall(1, 1.7), mal(Math.random() < 0.6 ? KALK : farbe, zufall(0.8, 1.1)), 'ecke');
      }
    }
    // Ziegel vom Dach und die Balken darunter
    if (b.stoff !== 'sheet') viele(Math.min(150, flaeche * 1.5), (x, z) => stein(acc, x, z, zufall(0.09, 0.17), zufall(0.02, 0.05), mal(ZIEGEL, zufall(0.75, 1.1)), 'ton', zufall(0.02, 0.3)));
    viele(Math.min(26, 4 + flaeche * 0.12), (x, z) => brett(acc, x, z, zufall(1.8, Math.min(5, 2 * Math.min(b.hx, b.hz))), 0.13, 0.15, zufall(0.02, 0.25), mal(HOLZ, zufall(0.5, 0.8))));
  }
  return acc;
}

export class Truemmer {
  constructor(arena) {
    this.arena = arena;
    this.netze = [];
  }

  /** beim Bauen der Karte: das erste Mesh anlegen (unsichtbar), damit später kein Bild darauf wartet */
  bauen() {
    this.netze = [];
    this._netz();
  }

  _netz() {
    const { arena } = this;
    const g = new THREE.BufferGeometry();
    for (const [name, k] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
      const a = new THREE.BufferAttribute(new Float32Array(ECKEN * k), k);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(DREIECKE * 3), 1));
    g.setDrawRange(0, 0);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 160);
    const alt = this.netze[0]?.mesh;
    const m = new THREE.Mesh(g, alt ? alt.material : arena._material('teile'));
    // im Betrieb dazugekommen: dieselbe Oberfläche wie das erste (sparsam oder voll, map.js setSimple)
    if (alt?.userData.full) m.userData.full = alt.userData.full;
    m.name = 'Arena_truemmer';
    m.castShadow = m.receiveShadow = true;
    m.visible = false;
    m.matrixAutoUpdate = false;
    arena.group.add(m);
    const n = { mesh: m, ecken: 0, idx: 0 };
    this.netze.push(n);
    return n;
  }

  /** Trümmer eines Dings hinlegen; liefert { mesh, from, to } (sie wachsen aus dem Boden, siehe heben) oder null */
  legen(b, hebung = 0) {
    if (!this.netze.length) return null;
    const acc = haufen(b, this.arena.level > 1 ? 1 : 0.55), v = acc.pos.length / 3, i = acc.idx.length;
    if (!v) return null;
    let n = this.netze[this.netze.length - 1];
    if (n.ecken + v > ECKEN || n.idx + i > DREIECKE * 3) {
      if (v > ECKEN || i > DREIECKE * 3) return null;
      n = this._netz();
    }
    const { position, normal, uv, color } = n.mesh.geometry.attributes, index = n.mesh.geometry.index;
    if (hebung) for (let k = 1; k < acc.pos.length; k += 3) acc.pos[k] += hebung;
    for (const [a, werte] of [[position, acc.pos], [normal, acc.nrm], [uv, acc.uv], [color, acc.col]]) {
      a.array.set(werte, n.ecken * a.itemSize);
      a.addUpdateRange(n.ecken * a.itemSize, werte.length);
      a.needsUpdate = true;
    }
    for (let k = 0; k < i; k++) index.array[n.idx + k] = acc.idx[k] + n.ecken;
    index.addUpdateRange(n.idx, i);
    index.needsUpdate = true;
    const teil = { mesh: n.mesh, from: n.ecken, to: n.ecken + v };
    n.ecken += v;
    n.idx += i;
    n.mesh.geometry.setDrawRange(0, n.idx);
    n.mesh.visible = true;
    return teil;
  }

  /** alles weg (neue Partie) */
  leeren() {
    for (const n of this.netze) {
      n.ecken = n.idx = 0;
      n.mesh.geometry.setDrawRange(0, 0);
      n.mesh.visible = false;
    }
  }
}
