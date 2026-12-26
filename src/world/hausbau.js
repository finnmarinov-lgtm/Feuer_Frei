import BLATT from './haeuserblatt.json';
import ARENEN from './arenenblatt.json';

// Werkzeug für alles, was an Häusern kein glatter Kasten ist (haeuser.js, orte.js): Flächen, Bahnen und Balken mit
// Texturen vom Blatt der Bauteile (blender/haeuser.py), die direkt in die gesammelten Geometrien der Karte geschrieben
// werden (map.js, byMat). So kostet ein ganzes Dorf nur eine Handvoll Zeichenaufrufe.
//
// acc: Sammler { pos, nrm, uv, col, idx }, beim Kalkputz dazu aux (Putz ab, schmutzig; stoffe.js).
// Punkte sind [x, y, z] in Metern, Farben [r, g, b] (linear) oder je Ecke eine.

// Bauteile der Häuser (Material teile) und die von Halle und Hafen (Material bau) liegen auf zwei Blättern
export const TEIL = { ...BLATT, ...ARENEN };

/** Haufen nach Gegend, damit der Rechner weglassen kann, was hinter einem liegt */
export function gegend(x, z) {
  if (Math.hypot(x, z + 4) < 47) return 'dorf';
  if (z > 45 && x > -35) return 'sued';
  return x > 25 ? 'ost' : 'west';
}

export const mal = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const misch = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** aux für alles nachtragen, was map.js als glatten Kasten geschrieben hat: unten etwas Schmutz und bröckelnder Putz */
export function auxNach(acc) {
  if (!acc.aux) return;
  for (let i = acc.aux.length / 2; i < acc.pos.length / 3; i++) {
    const fuss = Math.abs(acc.nrm[i * 3 + 1]) < 0.5 && acc.pos[i * 3 + 1] < 0.05;
    acc.aux.push(fuss ? 0.2 : 0, fuss ? 0.8 : 0.12);
  }
}

/** Viereck a, b, c, d (von außen gesehen gegen den Uhrzeigersinn); uv und Farbe je Ecke, kehr: andersherum */
export function vier(acc, p, uv, col, kehr = false, ax = null) {
  auxNach(acc);
  const [a, b, c, d] = p;
  let nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]);
  let ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
  let nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
  let l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) {
    // a und d fallen zusammen (Dreieck): Normale aus b, c, d
    nx = (c[1] - b[1]) * (d[2] - b[2]) - (c[2] - b[2]) * (d[1] - b[1]);
    ny = (c[2] - b[2]) * (d[0] - b[0]) - (c[0] - b[0]) * (d[2] - b[2]);
    nz = (c[0] - b[0]) * (d[1] - b[1]) - (c[1] - b[1]) * (d[0] - b[0]);
    l = Math.hypot(nx, ny, nz) || 1;
  }
  if (kehr) l = -l;
  const o = acc.pos.length / 3;
  for (let i = 0; i < 4; i++) {
    acc.pos.push(p[i][0], p[i][1], p[i][2]);
    acc.nrm.push(nx / l, ny / l, nz / l);
    acc.uv.push(uv[i][0], uv[i][1]);
    const f = Array.isArray(col[0]) ? col[i] : col;
    acc.col.push(f[0], f[1], f[2]);
    if (acc.aux) acc.aux.push(ax ? ax[i][0] : 0, ax ? ax[i][1] : 0.1);
  }
  if (kehr) acc.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  else acc.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
}

const GANZ = [0, 0, 1, 1];
/** Bauteil vom Blatt auf ein Viereck; aus: Ausschnitt [u0, v0, u1, v1] (0 bis 1). Lack (lackb) behält ohne aus seine Größe */
export function tafel(acc, name, p, col, { kehr = false, spiegel = false, aus = GANZ } = {}) {
  const [u0, v0, u1, v1, W, H] = TEIL[name];
  if (name === 'lackb' && aus === GANZ) aus = [0, 0, Math.min(1, Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]) / W), Math.min(1, Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]) / H)];
  let a = u0 + (u1 - u0) * aus[0], b = u0 + (u1 - u0) * aus[2];
  if (spiegel) [a, b] = [b, a];
  const c = v0 + (v1 - v0) * aus[1], d = v0 + (v1 - v0) * aus[3];
  vier(acc, p, [[a, c], [b, c], [b, d], [a, d]], col, kehr);
}

/**
 * Bauteil, das sich entlang einer Strecke wiederholt (Traufe, Gesims, Gewände). P(s, t): Punkt nach s Metern, quer t von
 * 0 bis 1; hoch: das Bild läuft senkrecht (Gewände, Ecksteine), sonst waagerecht. ab: Anfang im Bild (m), t0, t1: Ausschnitt quer
 */
export function bahn(acc, name, len, P, col, { hoch = false, ab = 0, t0 = 0, t1 = 1, kehr = false, skala = 1 } = {}) {
  const [u0, v0, u1, v1, W, H] = TEIL[name];
  // Lack ist ein langer Streifen: immer der Länge nach nehmen, höchstens doppelt gestreckt
  if (name === 'lackb') {
    if (hoch) kehr = !kehr;
    hoch = false;
    skala = Math.min(2, Math.max(1, skala / 4));
  }
  const L = (hoch ? H : W) * skala;
  const c = (k, s) => (Array.isArray(col[0]) ? misch(col[0], col[1], s / len) : col);
  for (let s = 0, w = ((ab % L) + L) % L; s < len - 1e-4;) {
    const e = Math.min(len, s + L - w), f0 = w / L, f1 = (w + e - s) / L;
    if (hoch) {
      const a = u0 + (u1 - u0) * t0, b = u0 + (u1 - u0) * t1, y0 = v0 + (v1 - v0) * f0, y1 = v0 + (v1 - v0) * f1;
      vier(acc, [P(s, 0), P(s, 1), P(e, 1), P(e, 0)], [[a, y0], [b, y0], [b, y1], [a, y1]], [c(0, s), c(1, s), c(2, e), c(3, e)], kehr);
    } else {
      const a = u0 + (u1 - u0) * f0, b = u0 + (u1 - u0) * f1, y0 = v0 + (v1 - v0) * t0, y1 = v0 + (v1 - v0) * t1;
      vier(acc, [P(s, 0), P(e, 0), P(e, 1), P(s, 1)], [[a, y0], [b, y0], [b, y1], [a, y1]], [c(0, s), c(1, e), c(2, e), c(3, s)], kehr);
    }
    s = e;
    w = 0;
  }
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Balken, Stange oder Seil von a nach b, breit (quer) und hoch, enden: auch die Stirnseiten */
export function balken(acc, name, a, b, breit, hoch, col, { enden = true, ab = 0, seiten = [1, 1, 1, 1], skala = 1 } = {}) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const dir = norm(d);
  const q = norm(cross(dir, Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
  const h = cross(q, dir);
  const at = (s, x, y) => plus(plus(plus(a, dir, s), q, x * breit * 0.5), h, y * hoch * 0.5);
  const H = TEIL[name][5];
  const f = (m) => Math.min(1, m / H);
  // rechts, links, oben, unten
  if (seiten[0]) bahn(acc, name, len, (s, t) => at(s, 1, t * 2 - 1), col, { ab, skala, t1: f(hoch) });
  if (seiten[1]) bahn(acc, name, len, (s, t) => at(len - s, -1, t * 2 - 1), col, { ab, skala, t1: f(hoch) });
  if (seiten[2]) bahn(acc, name, len, (s, t) => at(s, 1 - t * 2, 1), col, { ab, skala, t1: f(breit) });
  if (seiten[3]) bahn(acc, name, len, (s, t) => at(s, t * 2 - 1, -1), col, { ab, skala, t1: f(breit) });
  if (enden) {
    const aus = [0, 0, Math.min(1, breit / TEIL[name][4]), f(hoch)];
    tafel(acc, name, [at(0, -1, -1), at(0, 1, -1), at(0, 1, 1), at(0, -1, 1)], col, { aus });
    tafel(acc, name, [at(len, 1, -1), at(len, -1, -1), at(len, -1, 1), at(len, 1, 1)], col, { aus });
  }
}

/**
 * Wandseite als eigenes Maß: u nach rechts (von außen gesehen), y nach oben, w nach außen. seite: 'n', 's', 'w', 'e' des
 * Rechtecks; innen: dieselbe Wand von drinnen (t = Wandstärke)
 */
export function seite(R, name, innen = 0) {
  const { x0, x1, z0, z1 } = R;
  const f = { n: [x1, z0, -1, 0, 0, -1, x1 - x0], s: [x0, z1, 1, 0, 0, 1, x1 - x0], w: [x0, z0, 0, 1, -1, 0, z1 - z0], e: [x1, z1, 0, -1, 1, 0, z1 - z0] }[name];
  let [ox, oz, rx, rz, nx, nz, len] = f;
  if (innen) {
    // andere Seite der Wand: von rechts nach links gezählt, Ecken um die Wandstärke eingerückt
    ox += rx * (len - innen) - nx * innen;
    oz += rz * (len - innen) - nz * innen;
    rx = -rx; rz = -rz; nx = -nx; nz = -nz;
    len -= innen * 2;
  }
  return {
    name, len, r: [rx, 0, rz], n: [nx, 0, nz],
    p: (u, y, w = 0) => [ox + rx * u + nx * w, y, oz + rz * u + nz * w],
    // Lage auf der Wand für einen Punkt (x, z)
    u: (x, z) => (x - ox) * rx + (z - oz) * rz,
  };
}

/** Kasten auf einer Wandseite: u0..u1, y0..y1, w0..w1; Bild ungefähr maßstäblich, ohne: Seiten weglassen (Zeichen v, l, r, o, u, h) */
export function kasten(acc, name, F, u0, u1, y0, y1, w0, w1, col, ohne = 'h') {
  const [, , , , W, H] = TEIL[name];
  const aus = (b, h) => [0, 0, Math.min(1, b / W), Math.min(1, h / H)];
  const P = F.p;
  if (!ohne.includes('v')) tafel(acc, name, [P(u0, y0, w1), P(u1, y0, w1), P(u1, y1, w1), P(u0, y1, w1)], col, { aus: aus(u1 - u0, y1 - y0) });
  if (!ohne.includes('h')) tafel(acc, name, [P(u1, y0, w0), P(u0, y0, w0), P(u0, y1, w0), P(u1, y1, w0)], col, { aus: aus(u1 - u0, y1 - y0) });
  if (!ohne.includes('r')) tafel(acc, name, [P(u1, y0, w1), P(u1, y0, w0), P(u1, y1, w0), P(u1, y1, w1)], col, { aus: aus(w1 - w0, y1 - y0) });
  if (!ohne.includes('l')) tafel(acc, name, [P(u0, y0, w0), P(u0, y0, w1), P(u0, y1, w1), P(u0, y1, w0)], col, { aus: aus(w1 - w0, y1 - y0) });
  if (!ohne.includes('o')) tafel(acc, name, [P(u0, y1, w1), P(u1, y1, w1), P(u1, y1, w0), P(u0, y1, w0)], col, { aus: aus(u1 - u0, w1 - w0) });
  if (!ohne.includes('u')) tafel(acc, name, [P(u0, y0, w0), P(u1, y0, w0), P(u1, y0, w1), P(u0, y0, w1)], col, { aus: aus(u1 - u0, w1 - w0) });
}

/**
 * Wandfläche mit Öffnungen als Raster: teilt sich an den Öffnungen und an su, sy (Stellen, an denen sich Farbe oder Schaden
 * ändern) und fragt je Ecke farbe(u, y) und schaden(u, y) -> [Putz ab, schmutzig]. kachel: Meter je Bild, ab: Versatz im Bild
 */
export function flaeche(acc, F, u0, u1, y0, y1, loecher, { farbe, schaden, su = [], sy = [], w = 0, kachel = 3, ab = [0, 0] }) {
  auxNach(acc);
  const linien = (a, b, extra) => [...new Set([a, b, ...extra].filter((v) => v >= a && v <= b).map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
  const U = linien(u0, u1, [...su, ...loecher.flatMap((l) => [l[0], l[1]])]);
  const Y = linien(y0, y1, [...sy, ...loecher.flatMap((l) => [l[2], l[3]])]);
  const nr = new Map();
  const ecke = (i, j) => {
    const k = i * 1000 + j;
    let n = nr.get(k);
    if (n !== undefined) return n;
    nr.set(k, (n = acc.pos.length / 3));
    const p = F.p(U[i], Y[j], w);
    const c = farbe(U[i], Y[j]), s = schaden ? schaden(U[i], Y[j]) : [0, 0.1];
    acc.pos.push(p[0], p[1], p[2]);
    acc.nrm.push(F.n[0], F.n[1], F.n[2]);
    // wie bei den Kästen in map.js: Bild an der Welt ausgerichtet, dazu ein Versatz je Haus
    acc.uv.push((p[0] * F.r[0] + p[2] * F.r[2]) / kachel + ab[0], p[1] / kachel + ab[1]);
    // ohne aux (Bretter, Blech) steckt der Schmutz in der Farbe
    const k2 = acc.aux ? 1 : 1 - 0.45 * s[1];
    acc.col.push(c[0] * k2, c[1] * k2, c[2] * k2);
    if (acc.aux) acc.aux.push(s[0], s[1]);
    return n;
  };
  for (let i = 0; i < U.length - 1; i++) {
    for (let j = 0; j < Y.length - 1; j++) {
      const u = (U[i] + U[i + 1]) / 2, y = (Y[j] + Y[j + 1]) / 2;
      if (loecher.some((l) => u > l[0] && u < l[1] && y > l[2] && y < l[3])) continue;
      const a = ecke(i, j), b = ecke(i + 1, j), c = ecke(i + 1, j + 1), d = ecke(i, j + 1);
      acc.idx.push(a, b, c, a, c, d);
    }
  }
}
