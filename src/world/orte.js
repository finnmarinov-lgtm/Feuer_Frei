import { auxNach, bahn, balken, flaeche, gegend, kasten, mal, plus, seite, tafel, vier } from './hausbau.js';
import { EISEN, HOLZ, STEIN, fluegel, lampe, seil } from './haeuser.js';
import { BOX } from './parts.js';

// Einzelne Bauten der Insel, die mehr brauchen als ein Wohnhaus: Kirche, Leuchtturm, Scheune, Blechhallen, Container.
// Dazu die Formen für Säcke, Stroh, Trockenmauern und Balken, die statt glatter Kästen in die Karte kommen (map.js, form):
// Sie gehören zu denselben Bruchstücken wie vorher, ein Panzer wirft also weiter alles zusammen um.

const BETON = [0.6, 0.59, 0.56], ROT = [0.62, 0.1, 0.07];

// ---------- Formen für Kästen ----------

/** Querschnitt entlang der langen Seite eines Kastens ziehen; pts: [quer, y] von links unten über oben nach rechts unten */
function zug(acc, name, b, pts, col, breit = 1) {
  const X = b.max[0] - b.min[0] >= b.max[2] - b.min[2];
  const a0 = X ? b.min[0] : b.min[2], len = X ? b.max[0] - b.min[0] : b.max[2] - b.min[2];
  const m = X ? (b.min[2] + b.max[2]) / 2 : (b.min[0] + b.max[0]) / 2;
  // Achse z: gespiegelt, also andersherum
  const W = (s, q, y) => (X ? [a0 + s, y, m + q] : [m + q, y, a0 + s]);
  let l = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [q0, y0] = pts[i], [q1, y1] = pts[i + 1], d = Math.hypot(q1 - q0, y1 - y0);
    // von -quer nach oben: außen gesehen läuft s nach links, deshalb umgedreht
    bahn(acc, name, len, (s, t) => W(s, q0 + (q1 - q0) * t, y0 + (y1 - y0) * t), col, { ab: a0 + m * 3, kehr: X, t0: l / breit, t1: (l + d) / breit });
    l = (l + d) % breit;
    if (l + 0.4 > breit) l = 0;
  }
  const [q0] = pts[0], [q1, y0] = pts[pts.length - 1], top = Math.max(...pts.map((p) => p[1]));
  const aus = [0, 0, Math.min(1, (q1 - q0) / 1.3), Math.min(1, (top - y0) / breit)];
  const k = 0.12;
  for (const [s, r] of [[0, 1], [len, -1]]) {
    tafel(acc, name, [W(s, q0 * r, y0), W(s, q1 * r, y0), W(s, (q1 - k) * r, top), W(s, (q0 + k) * r, top)], col, { aus, kehr: !X });
  }
}

export const FORM = {
  sack(acc, b, col) {
    const h = (Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2])) / 2, [y0, y1] = [b.min[1], b.max[1]];
    void col;
    zug(acc, 'sack', b, [[-h, y0], [-h, y1 - 0.13], [-h * 0.82, y1 - 0.03], [0, y1], [h * 0.82, y1 - 0.03], [h, y1 - 0.13], [h, y0]], y0 > 0.1 ? [1.25, 1.2, 1.1] : [1.12, 1.07, 0.98], 1.05);
  },
  stroh(acc, b) {
    const h = (Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2])) / 2, [y0, y1] = [b.min[1], b.max[1]];
    zug(acc, 'stroh', b, [[-h, y0], [-h, y1 - 0.05], [-h + 0.05, y1], [h - 0.05, y1], [h, y1 - 0.05], [h, y0]], [0.86, 0.8, 0.72], 0.8);
  },
  /** Trockenmauer: Bruchstein (aux 1), obenauf eine Lage hochkant gestellter Steine */
  stein(acc, b) {
    acc.aux ||= [];
    auxNach(acc);
    const X = b.max[0] - b.min[0] >= b.max[2] - b.min[2];
    const R = { x0: b.min[0], x1: b.max[0], z0: b.min[2], z1: b.max[2] }, h = b.max[1];
    const col = (y) => mal(STEIN, y < 0.1 ? 0.72 : 1);
    for (const s of ['n', 's', 'w', 'e']) flaeche(acc, seite(R, s), 0, seite(R, s).len, 0, h - 0.08, [], { farbe: (u, y) => col(y), schaden: (u, y) => [1, y < 0.1 ? 0.6 : 0.1] });
    const a0 = X ? R.x0 : R.z0, a1 = X ? R.x1 : R.z1, c0 = (X ? R.z0 : R.x0) - 0.025, c1 = (X ? R.z1 : R.x1) + 0.025;
    const W = (s, q, y) => (X ? [s, y, q] : [q, y, s]);
    const n = Math.max(2, Math.round((a1 - a0) / 0.36));
    for (let i = 0; i < n; i++) {
      const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n;
      const z = Math.abs(Math.sin(p * 12.9 + c0 * 7.3)), y0 = h - 0.1, y1 = h - 0.03 + z * 0.06, k = 0.82 + 0.3 * Math.abs(Math.sin(p * 5.1 + c0));
      const c = mal(STEIN, k), ax = [[1, 0.1], [1, 0.1], [1, 0.1], [1, 0.1]], uv = [[p / 3, 0.1 + z], [q / 3, 0.1 + z], [q / 3, 0.15 + z], [p / 3, 0.15 + z]];
      const e = 0.02 + z * 0.03;
      vier(acc, [W(p, c1, y0), W(q, c1, y0), W(q - 0.02, c1 - e, y1), W(p + 0.02, c1 - e, y1)], uv, c, !X, ax);
      vier(acc, [W(q, c0, y0), W(p, c0, y0), W(p + 0.02, c0 + e, y1), W(q - 0.02, c0 + e, y1)], uv, c, !X, ax);
      vier(acc, [W(p + 0.02, c1 - e, y1), W(q - 0.02, c1 - e, y1), W(q - 0.02, c0 + e, y1), W(p + 0.02, c0 + e, y1)], [[p / 3, 0], [q / 3, 0], [q / 3, 0.15], [p / 3, 0.15]], mal(c, 1.05), !X, ax);
      vier(acc, [W(q - 0.02, c1 - e, y1), W(q, c1, y0), W(q, c0, y0), W(q - 0.02, c0 + e, y1)], uv, mal(c, 0.6), !X, ax);
      vier(acc, [W(p, c1, y0), W(p + 0.02, c1 - e, y1), W(p + 0.02, c0 + e, y1), W(p, c0, y0)], uv, mal(c, 0.6), !X, ax);
    }
  },
  /** Poller: gegossen, oben breiter */
  poller(acc, b) {
    drehkoerper(acc, [(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2], [[0.24, 0], [0.24, 0.05], [0.15, 0.09], [0.13, 0.34], [0.23, 0.42], [0.24, 0.49], [0.16, 0.55], [0.01, 0.56]], [0.2, 0.21, 0.23], 12);
  },
  /** Pfosten, Latte: Balken entlang der längsten Seite */
  holz(acc, b) {
    const d = [0, 1, 2].map((i) => b.max[i] - b.min[i]), m = [0, 1, 2].map((i) => (b.max[i] + b.min[i]) / 2);
    const l = d.indexOf(Math.max(...d)), a = [...m], e = [...m];
    a[l] = b.min[l];
    e[l] = b.max[l];
    const [q, h] = l === 1 ? [d[2], d[0]] : [d[l === 0 ? 2 : 0], d[1]];
    balken(acc, 'bohle', a, e, q, h, mal(HOLZ, 0.85), { ab: m[0] * 1.7 + m[2] * 2.3 });
  },
  /** Stacheldraht auf der Mauer der Militärbasis: zwei gekreuzte Flächen, von beiden Seiten zu sehen */
  draht(acc, b) {
    const X = b.max[0] - b.min[0] >= b.max[2] - b.min[2], y0 = b.min[1], y1 = b.max[1];
    const a0 = X ? b.min[0] : b.min[2], len = (X ? b.max[0] : b.max[2]) - a0, c = X ? (b.min[2] + b.max[2]) / 2 : (b.min[0] + b.max[0]) / 2;
    const W = (s, q, y) => (X ? [a0 + s, y, c + q] : [c + q, y, a0 + s]);
    for (const g of [1, -1]) for (const kehr of [false, true]) bahn(acc, 'draht', len, (s, t) => W(s, g * (t - 0.5) * 0.32, y0 + t * (y1 - y0)), [0.55, 0.55, 0.57], { ab: a0, kehr });
  },
};

// ---------- Burgruine ----------

// Lagen und Stoßfugen im Quaderbild (blender/haeuser.py, quader; 3 m je Bild): Was aus der Mauer vorsteht oder oben stehen
// geblieben ist, sitzt dadurch genau auf den gemalten Steinen
const LAGEN = [0, 0.48, 0.95, 1.283, 1.752, 2.215, 2.596];
const FUGEN = [[0.068, 0.268, 0.42, 0.621, 0.836], [0.029, 0.152, 0.332, 0.527, 0.783], [0.023, 0.186, 0.352, 0.529, 0.756], [0.029, 0.172, 0.352, 0.609, 0.869],
  [0.064, 0.215, 0.459, 0.732, 0.861], [0.01, 0.172, 0.402, 0.664, 0.834], [0.047, 0.176, 0.394, 0.621, 0.81]];
const lage = (n) => Math.floor(n / 7) * 3 + LAGEN[n % 7];
const wuerfel = (a, b, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };

/** Steine der Lage n, die zwischen a0 und a1 liegen: [von, bis] */
function steineIn(n, a0, a1) {
  const f = FUGEN[n % 7], out = [];
  for (let k = Math.floor(a0 / 3) - 1; k * 3 < a1 + 3; k++) for (let i = 0; i < 5; i++) {
    const p = (k + f[i]) * 3, q = (i < 4 ? k + f[i + 1] : k + 1 + f[0]) * 3;
    if (q > a0 && p < a1) out.push([p, q]);
  }
  return out;
}

/** loser Stein: Kasten mit verzogenen Ecken, m Mitte unten, l halbe Maße */
function brocken(acc, m, [lx, ly, lz], yaw, col, z) {
  const c = Math.cos(yaw), s = Math.sin(yaw), E = [];
  for (let i = 0; i < 8; i++) {
    const w = (k) => 0.78 + 0.36 * wuerfel(z, i, k), x = (i & 1 ? 1 : -1) * lx * w(1), zz = (i & 2 ? 1 : -1) * lz * w(2), oben = i & 4;
    const k = oben ? 0.8 : 1;
    E.push([m[0] + (x * c + zz * s) * k, m[1] + (oben ? ly * 2 * w(3) : -0.04), m[2] + (zz * c - x * s) * k]);
  }
  const u = wuerfel(z, 3) * 3, v = 0.05 + wuerfel(z, 4) * 0.08, uv = [[u, v], [u + 0.13, v], [u + 0.13, v + 0.1], [u, v + 0.1]];
  for (const [f, k] of [[[2, 3, 7, 6], 0.92], [[1, 0, 4, 5], 0.92], [[0, 2, 6, 4], 0.85], [[3, 1, 5, 7], 0.85], [[6, 7, 5, 4], 1.1]]) vier(acc, f.map((i) => E[i]), uv, mal(col, k));
}

/**
 * Stück einer zerfallenen Burgmauer (map.js, form). Hinauf bis b.max bleibt es der volle Kasten von früher (Kollision und
 * Deckung); darüber stehen bei hohen Stücken einzelne Steine, zum höheren Nachbarn hin mehr. X: läuft die Mauer längs x,
 * links, rechts: Höhe der Nachbarstücke
 */
export const ruine = (X, links, rechts) => (acc, b, tint) => {
  const a0 = X ? b.min[0] : b.min[2], a1 = X ? b.max[0] : b.max[2], c0 = X ? b.min[2] : b.min[0], c1 = X ? b.max[2] : b.max[0], h = b.max[1];
  const W = (s, q, y) => (X ? [s, y, q] : [q, y, s]);
  // unten feucht und dunkel, oben von Flechten hell, dazwischen wolkig; auf der Krone ein Hauch Moos
  const farbe = (s, y, moos = 0) => {
    const k = (0.62 + 0.38 * Math.min(1, y / 0.7)) * (0.93 + 0.1 * Math.sin(s * 1.9 + y * 1.3 + c0) + 0.06 * Math.sin(s * 0.7 - y * 2.1)) * (y > h - 0.5 ? 1.08 : 1);
    return [tint[0] * k * (1 - 0.3 * moos), tint[1] * k * (1 - 0.1 * moos), tint[2] * k * (1 - 0.42 * moos)];
  };
  const wand = (s0, s1, y0, y1, q, vorn, f = 1) => {
    const [p, r2] = vorn ? [s0, s1] : [s1, s0];
    vier(acc, [W(p, q, y0), W(r2, q, y0), W(r2, q, y1), W(p, q, y1)], [[p / 3, y0 / 3], [r2 / 3, y0 / 3], [r2 / 3, y1 / 3], [p / 3, y1 / 3]], [[p, y0], [r2, y0], [r2, y1], [p, y1]].map(([s, y]) => mal(farbe(s, y), f)), !X);
  };
  const ende = (s, q0, q1, y0, y1, vorn, f = 0.94) => {
    const [p, r2] = vorn ? [q1, q0] : [q0, q1];
    vier(acc, [W(s, p, y0), W(s, r2, y0), W(s, r2, y1), W(s, p, y1)], [[p / 3, y0 / 3], [r2 / 3, y0 / 3], [r2 / 3, y1 / 3], [p / 3, y1 / 3]], [y0, y0, y1, y1].map((y) => mal(farbe(s, y), f)), !X);
  };
  const deckel = (s0, s1, q0, q1, y, moos) => vier(acc, [W(s0, q1, y), W(s1, q1, y), W(s1, q0, y), W(s0, q0, y)], [[s0 / 3, q1 / 3], [s1 / 3, q1 / 3], [s1 / 3, q0 / 3], [s0 / 3, q0 / 3]], farbe(s0, y, moos), !X);
  const Y = [0, 0.35, 1.2, h - 0.45, h].filter((y, i, a) => i < 1 || y > a[i - 1] + 0.05), m = (a0 + a1) / 2;
  for (let j = 0; j < Y.length - 1; j++) {
    for (const [s0, s1] of [[a0, m], [m, a1]]) for (const v of [true, false]) wand(s0, s1, Y[j], Y[j + 1], v ? c1 : c0, v);
    // auch wo der Nachbar davorsteht: Fällt er unter dem Panzer um, sähe man sonst in die Mauer hinein
    ende(a1, c0, c1, Y[j], Y[j + 1], true);
    ende(a0, c0, c1, Y[j], Y[j + 1], false);
  }
  deckel(a0, a1, c0, c1, h, 0.7);
  // einzelne Steine stehen zwei bis fünf Zentimeter vor: Das gibt Kanten und Schatten
  for (let n = 0; lage(n + 1) < h + 0.02; n++) for (const [p, q] of steineIn(n, a0, a1)) for (const v of [true, false]) {
    if (p < a0 - 0.01 || q > a1 + 0.01 || wuerfel(p, n + c0, v ? 1 : 2) > 0.26) continue;
    const w = 0.018 + 0.035 * wuerfel(p, n, 5), s0 = p + 0.012, s1 = q - 0.012, y0 = lage(n) + 0.012, y1 = lage(n + 1) - 0.012, k = v ? c1 : c0, e = k + (v ? w : -w);
    wand(s0, s1, y0, y1, e, v, 0.92 + 0.22 * wuerfel(q, n));
    const [q0, q1] = v ? [k, e] : [e, k];
    deckel(s0, s1, q0, q1, y1, 0.3);
    ende(s1, q0, q1, y0, y1, true, 0.8);
    ende(s0, q0, q1, y0, y1, false, 0.8);
    vier(acc, [W(s0, q0, y0), W(s1, q0, y0), W(s1, q1, y0), W(s0, q1, y0)], [[0, 0], [0.1, 0], [0.1, 0.01], [0, 0.01]], mal(tint, 0.35), !X);
  }
  if (h > 2.15) {
    let n = 0;
    while (lage(n + 1) < h + 0.13) n++;
    let y = h;
    // zwei Lagen: Was unten fehlt, trägt darüber nichts
    let stehen = [[a0, a1]];
    for (let e = 0; e < 3; e++, n++) {
      const neu = [], oben = lage(n + 1);
      for (const [p0, q0] of steineIn(n, a0, a1)) {
        const p = Math.max(p0, a0), q = Math.min(q0, a1), mi = (p + q) / 2;
        if (q - p < 0.16 || !stehen.some(([l, r2]) => mi > l && mi < r2)) continue;
        const nah = Math.max(links >= oben ? 1.15 - (mi - a0) * (0.5 + 0.35 * e) : 0, rechts >= oben ? 1.15 - (a1 - mi) * (0.5 + 0.35 * e) : 0, h >= 3 && !e ? 0.42 : 0);
        if (wuerfel(p0, n, c0) > nah) continue;
        const i0 = c0 + 0.02 + 0.1 * wuerfel(p, n, 7), i1 = c1 - 0.02 - 0.1 * wuerfel(q, n, 8), s0 = p + 0.006, s1 = q - 0.006, y1 = oben - 0.01 - 0.05 * wuerfel(p, n, 9);
        for (const v of [true, false]) wand(s0, s1, y, y1, v ? i1 : i0, v);
        ende(s1, i0, i1, y, y1, true);
        ende(s0, i0, i1, y, y1, false);
        deckel(s0, s1, i0, i1, y1, 0.6);
        // ragt der Stein über den darunter hinaus, sieht man seine Unterseite
        if (e) vier(acc, [W(s0, i0, y), W(s1, i0, y), W(s1, i1, y), W(s0, i1, y)], [[s0 / 3, 0.1], [s1 / 3, 0.1], [s1 / 3, 0.2], [s0 / 3, 0.2]], mal(tint, 0.45), !X);
        neu.push([p, q]);
      }
      stehen = neu;
      // tiefer als der niedrigste Stein der Lage darunter, sonst bleibt ein Spalt
      y = oben - 0.065;
    }
  }
  // heruntergefallene Steine am Fuß, höchstens kniehoch
  for (let i = 0; i < 3; i++) {
    const z = a0 * 3.1 + c0 * 1.7 + i * 5.3, g = 0.09 + 0.1 * wuerfel(z, 1), v = wuerfel(z, 2) > 0.5;
    const p = W(a0 + 0.2 + (a1 - a0 - 0.4) * wuerfel(z, 5), v ? c1 + g + 0.1 + 0.8 * wuerfel(z, 6) ** 2 : c0 - g - 0.1 - 0.8 * wuerfel(z, 6) ** 2, 0);
    brocken(acc, p, [g * 1.3, g * 0.75, g], wuerfel(z, 7) * 6, mal(tint, 0.8 + 0.3 * wuerfel(z, 8)), z);
  }
};

/** Schutthaufen: innen der alte Kasten (etwas kleiner), darum und darauf große Steine */
export function schutt(acc, b, tint) {
  const w = (b.max[0] - b.min[0]) / 2, h = b.max[1], x = b.min[0] + w, z = b.min[2] + w, n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + x, r1 = w * (0.62 + 0.2 * wuerfel(x, i)), g = w * (0.36 + 0.14 * wuerfel(z, i));
    brocken(acc, [x + Math.cos(a) * r1, 0, z + Math.sin(a) * r1], [g * 1.15, h * (0.34 + 0.16 * wuerfel(i, x)), g], a + 1.2, mal(tint, 0.78 + 0.3 * wuerfel(i, z)), x + i * 3.7);
  }
  brocken(acc, [x, 0, z], [w * 0.62, h * 0.52, w * 0.56], x, mal(tint, 1.02), z);
  brocken(acc, [x + w * 0.25, h * 0.55, z - w * 0.2], [w * 0.36, h * 0.24, w * 0.3], x + 2, mal(tint, 0.94), z + 9);
  for (let i = 0; i < 5; i++) {
    const a = wuerfel(x, i, 3) * 6.283, r1 = w * (1.25 + 0.7 * wuerfel(z, i, 3)), g = 0.07 + 0.07 * wuerfel(i, x, 4);
    brocken(acc, [x + Math.cos(a) * r1, 0, z + Math.sin(a) * r1], [g * 1.3, g * 0.8, g], a, mal(tint, 0.85), i + z);
  }
}

// ---------- Blechhallen ----------

/** Seite eines Blechgebäudes: Betonsockel, Eckwinkel, Rahmen, Rost, Lüfter; groß: Lagerhalle am Hafen */
export function blechSeite(acc, t, k, drin, F, I, loecher, h, r, s) {
  const P = F.p, gross = h.h > 5, sh = gross ? 0.72 : 0.3;
  flaeche(acc('kalk'), F, 0, F.len, 0, sh, loecher.filter((l) => l[2] < sh), { w: 0.035, farbe: () => BETON, schaden: (u, y) => [0, y < 0.1 ? 0.8 : 0.25], ab: [0.3, 0.1] });
  let u0 = 0;
  for (const [a, b] of [...loecher.filter((l) => l[2] < sh), [F.len, F.len]]) {
    if (a - u0 > 0.05) {
      const c = u0, len = a - u0;
      bahn(t, 'lack', len, (q, v) => P(c + q, sh, 0.035 - v * 0.035), mal(BETON, 1.15), { skala: 4 });
      bahn(t, 'rost', len, (q, v) => P(c + q, sh + v * 0.24, 0.004), [1, 1, 1], { ab: r() * 2.4 });
    }
    u0 = b;
  }
  const rand = mal(h.tint, 0.62);
  for (const [a, b] of [[-0.02, 0.13], [F.len - 0.13, F.len + 0.02]]) bahn(t, 'lack', h.h - sh, (q, v) => P(a + v * (b - a), sh + q, 0.02), rand, { hoch: true, skala: 5 });
  for (const [a, b, y0, y1] of loecher) {
    const tor = b - a > 2.5, br = tor ? 0.2 : 0.09, c = tor ? [0.8, 0.56, 0.06] : rand, w = 0.045;
    for (const [p, q] of [[a - br, a], [b, b + br]]) kasten(t, 'lack', F, p, q, y0, y1 + br, 0, w, c, 'hu');
    kasten(t, 'lack', F, a, b, y1, y1 + br, 0, w, c, 'hlr');
    if (y0 > 0.3) kasten(t, 'lack', F, a - br, b + br, y0 - 0.06, y0, 0, 0.07, c, 'h');
    if (tor) {
      // Kasten des Rolltors, darüber Lampen und Schild
      kasten(t, 'lack', F, a - 0.3, b + 0.3, y1 + 0.2, y1 + 0.75, 0, 0.32, mal(h.tint, 0.9), 'h');
      bahn(t, 'rost', b - a + 0.6, (q, v) => P(a - 0.3 + q, y1 + 0.2 + v * 0.16, 0.325), [1, 1, 1]);
      for (const u of [a - 0.8, b + 0.8]) lampe(k, F, u, y1 + 0.35);
      const m = (a + b) / 2;
      kasten(t, 'lack', F, m - 1.9, m + 1.9, y1 + 0.95, y1 + 1.82, 0, 0.05, [0.7, 0.68, 0.62], 'h');
      tafel(t, 'schilder', [P(m - 1.84, y1 + 1.0, 0.055), P(m + 1.84, y1 + 1.0, 0.055), P(m + 1.84, y1 + 1.77, 0.055), P(m - 1.84, y1 + 1.77, 0.055)], [1, 1, 1], { aus: [0, 0, 1, 0.25] });
    } else if (y0 < 0.1) {
      lampe(k, F, (a + b) / 2 + 0.95, Math.min(2.6, h.h - 0.3));
      kasten(t, 'lack', F, a - 0.25, b + 0.25, y1 + 0.12, y1 + 0.17, 0, 0.55, rand, 'h');
      const n = Math.floor(r() * 5);
      if (a > 0.8) tafel(t, 'nummern', [P(a - 0.62, 1.7, 0.012), P(a - 0.24, 1.7, 0.012), P(a - 0.24, 1.98, 0.012), P(a - 0.62, 1.98, 0.012)], [1, 1, 1], { aus: [n / 5, 0.5, n / 5 + 0.2, 1] });
    }
  }
  // Lüftungsgitter hoch in der Wand, wo Platz ist
  for (const u of gross ? [2.2, F.len - 2.2] : [F.len * 0.22, F.len * 0.78]) {
    const y = h.h - (gross ? 1.6 : 0.72), g = gross ? 0.5 : 0.3;
    if (loecher.some(([a, b, , y1]) => u + g + 0.2 > a && u - g - 0.2 < b && y < y1 + 0.3)) continue;
    kasten(t, 'lack', F, u - g - 0.05, u + g + 0.05, y - 0.05, y + g * 1.4 + 0.05, 0, 0.04, rand, 'h');
    tafel(t, 'gitter', [P(u - g, y, 0.045), P(u + g, y, 0.045), P(u + g, y + g * 1.4, 0.045), P(u - g, y + g * 1.4, 0.045)], [1, 1, 1]);
    bahn(t, 'rost', g * 1.6, (q, v) => P(u + g * 0.8 - q, y - 0.05 - v * 0.3, 0.006), [0.9, 0.9, 0.9], { ab: u, kehr: false });
  }
  // Stahlrahmen innen
  const n = Math.max(2, Math.round(I.len / (gross ? 3 : 2.6)));
  for (let i = 0; i <= n; i++) {
    const u = 0.09 + ((I.len - 0.18) * i) / n;
    if (loecher.some(([a, b]) => { const x = F.len - 0.3 - u; return x > a - 0.12 && x < b + 0.12; })) continue;
    kasten(drin, 'lack', I, u - 0.07, u + 0.07, 0, h.h, 0, 0.08, [0.4, 0.42, 0.44], 'hou');
  }
  if (gross) for (const y of [2.4, 4.9]) {
    let c = 0;
    for (const [a, b] of [...loecher.map(([p, q, y0, y1]) => (y > y0 - 0.1 && y < y1 + 0.1 ? [I.len - q + 0.3, I.len - p + 0.3] : null)).filter(Boolean).sort((p, q) => p[0] - q[0]), [I.len, I.len]]) {
      if (a - c > 0.2) balken(drin, 'lack', I.p(c, y, 0.05), I.p(a, y, 0.05), 0.06, 0.1, [0.42, 0.44, 0.46], { enden: false });
      c = b;
    }
  }
}

/** Dach der Lagerhalle: Lichtplatten und drehende Lüfter (stehen still), gebaut auf der Dachschräge */
export function hallenDach(t, h, y, rise) {
  const zm = (h.z0 + h.z1) / 2, half = zm - h.z0 + 0.3, yAt = (z) => y + rise * (1 - Math.abs(z - zm) / half);
  for (let x = h.x0 + 2.4; x < h.x1 - 2; x += 4.4) {
    for (const g of [1, -1]) {
      const z0 = zm + g * 1.4, z1 = zm + g * 5.2, a = [x - 0.45, yAt(z1) + 0.03, z1], b = [x + 0.45, yAt(z1) + 0.03, z1], c = [x + 0.45, yAt(z0) + 0.03, z0], d = [x - 0.45, yAt(z0) + 0.03, z0];
      tafel(t, 'lack', g > 0 ? [a, b, c, d] : [b, a, d, c], [0.72, 0.8, 0.78]);
    }
  }
  for (const x of [h.x0 + 4.6, h.x1 - 4.6]) haube(t, [x, y + rise, zm], 0.34, 0.62, [0.62, 0.64, 0.66]);
}

/** runder Lüfter */
function haube(t, [x, y, z], R, H, col) {
  drehkoerper(t, [x, y, z], [[0.6 * R, 0], [0.6 * R, H * 0.4], [R, H * 0.45], [R * 1.06, H * 0.7], [R * 0.75, H * 0.95], [0.01, H]], col, 12);
}

/** Drehkörper um die Senkrechte: profil [Radius, Höhe] von unten nach oben */
export function drehkoerper(acc, m, profil, col, n = 14, name = 'lack') {
  const p = (i, j) => { const w = (i / n) * Math.PI * 2, [r, y] = profil[j]; return [m[0] + Math.cos(w) * r, m[1] + y, m[2] - Math.sin(w) * r]; };
  for (let j = 0; j < profil.length - 1; j++) {
    for (let i = 0; i < n; i++) tafel(acc, name, [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], col, { aus: [i / n, 0.1, (i + 1) / n, 0.9] });
  }
}

// ---------- Scheune ----------

/** Bretterscheune auf Steinsockel: Eckbalken, Tore als Schiebetore offen an der Wand, Heuluke im Giebel */
export function scheunenSeite(acc, t, k, drin, F, I, loecher, h, r, s) {
  const P = F.p, H = mal(HOLZ, 0.8), S0 = 1.15;
  const unten = loecher.filter((l) => l[2] < S0);
  flaeche(acc('kalk'), F, 0, F.len, 0, S0, unten, { w: 0.045, farbe: (u, y) => mal(STEIN, y < 0.1 ? 0.75 : 1), schaden: (u, y) => [1, y < 0.1 ? 0.6 : 0.08], sy: [0.3] });
  let c = -0.045;
  for (const [a, b] of [...unten, [F.len + 0.045, 0]]) {
    if (a - c > 0.05) { const q0 = c; bahn(t, 'gesims', a - c, (q, v) => P(q0 + q, S0 + v * 0.05, 0.075 - v * 0.075), STEIN, { ab: r() }); }
    c = b;
  }
  // Eckpfosten, Riegel
  for (const [a, b] of [[-0.035, 0.2], [F.len - 0.2, F.len + 0.035]]) kasten(t, 'bohle', F, a, b, S0 + 0.05, h.h, 0, 0.035, H, 'hou');
  for (const [a, b] of [[-0.035, 0.2], [F.len - 0.2, F.len + 0.035]]) bahn(t, 'bohle', h.h - S0, (q, v) => P(b - v * (b - a), S0 + q, 0.036), H, { ab: r() });
  bahn(t, 'bohle', F.len, (q, v) => P(q, h.h - 0.2 + v * 0.2, 0.04), H, { ab: r() });
  for (const [a, b, y0, y1] of loecher) {
    const w = 0.05, br = 0.2;
    for (const [u, v2] of [[a - br, a], [b, b + br]]) bahn(t, 'bohle', y1 - y0 + br, (q, v) => P(v2 - v * br, y0 + q, w), H, { ab: r() });
    bahn(t, 'bohle', b - a, (q, v) => P(a + q, y1 + v * br, w), H, { ab: r() });
    if (y0 > 0.3) kasten(t, 'bohle', F, a - br, b + br, y0 - 0.1, y0 + 0.02, 0, 0.09, H, 'h');
    if (b - a < 2.5) continue;
    // Schiebetor: Laufschiene, zwei Flügel, ganz aufgeschoben
    balken(t, 'eisen', P(a - 2.5, y1 + 0.32, 0.12), P(b + 2.5, y1 + 0.32, 0.12), 0.05, 0.09, EISEN);
    const B = acc('bretter'), breit = Math.min(2.25, (F.len - (b - a)) / 2 - 0.35);
    for (const u0 of [a - breit - 0.1, b + 0.1]) {
      const u1 = u0 + breit, w0 = 0.09, w1 = 0.13, y2 = y1 + 0.2;
      flaeche(B, F, u0, u1, 0.06, y2, [], { w: w1, farbe: (u, y) => mal(h.tint, y < 0.1 ? 0.6 : 0.82), schaden: () => [0, 0], kachel: 2.4, ab: [u0 * 0.37, 0.2] });
      const kante = (p) => vier(B, p, [[0, 0], [0.02, 0], [0.02, 1.7], [0, 1.7]], mal(h.tint, 0.5));
      kante([P(u0, 0.06, w0), P(u0, 0.06, w1), P(u0, y2, w1), P(u0, y2, w0)]);
      kante([P(u1, 0.06, w1), P(u1, 0.06, w0), P(u1, y2, w0), P(u1, y2, w1)]);
      const Z = (p, q) => balken(t, 'bohle', p, q, 0.035, 0.17, mal(HOLZ, 0.95), { ab: u0 });
      const w = w1 + 0.012;
      for (const y of [0.32, 2.2, y2 - 0.25]) Z(P(u0 + 0.02, y, w), P(u1 - 0.02, y, w));
      Z(P(u0 + 0.12, 0.42, w), P(u1 - 0.12, 2.1, w));
      Z(P(u0 + 0.12, 2.32, w), P(u1 - 0.12, y2 - 0.35, w));
      for (const u of [u0 + 0.4, u1 - 0.4]) kasten(t, 'eisen', F, u - 0.03, u + 0.03, y2 - 0.3, y2 + 0.17, 0.13, 0.16, EISEN, 'h');
    }
    // Heuluke im Giebel, darüber der Balken mit Seilrolle
    const m = (a + b) / 2;
    fluegel(t, F, 'tuer', m, -1, 0.62, h.h + 0.35, h.h + 1.65, 0, H);
    fluegel(t, F, 'tuer', m, 1, 0.62, h.h + 0.35, h.h + 1.65, 0, H);
    kasten(t, 'bohle', F, m - 0.75, m + 0.75, h.h + 0.22, h.h + 0.35, 0, 0.09, H, 'h');
    balken(t, 'bohle', P(m, h.h + 1.86, 0), P(m, h.h + 1.86, 1.0), 0.13, 0.16, H);
    balken(k, 'seil', P(m, h.h + 1.8, 0.85), P(m, h.h + 0.75, 0.85), 0.03, 0.03, [0.8, 0.7, 0.55]);
    lampe(k, F, a - 0.55, 3.4);
  }
  // loses Heu entlang der Wand, knöchelhoch
  if (s === 'n') for (const [u, w, g] of [[1.6, 0.9, 0.9], [2.9, 0.7, 0.6], [I.len - 1.5, 1.0, 0.8], [I.len / 2 + 0.6, 0.6, 0.55], [I.len - 3.2, 0.5, 0.5]]) {
    drehkoerper(t, I.p(u, 0.02, w), [[g, 0], [g * 0.72, 0.1 * g + 0.02], [g * 0.36, 0.2 * g], [0.01, 0.24 * g]], [0.98, 0.9, 0.76], 11, 'stroh');
  }
  // Ständerwerk innen
  const n = Math.round(I.len / 2.7);
  for (let i = 0; i <= n; i++) {
    const u = 0.1 + ((I.len - 0.2) * i) / n, x = F.len - 0.3 - u;
    if (loecher.some(([a, b]) => x > a - 0.25 && x < b + 0.25)) continue;
    kasten(drin, 'bohle', I, u - 0.1, u + 0.1, 0, h.h, 0, 0.09, H, 'hou');
  }
}

// ---------- Kirche ----------

/** Brunnen auf dem Dorfplatz: Abdeckung des Beckens, Säule mit Schale (Kollision bleibt der alte Kasten) */
export function brunnen(t) {
  const stein = [1.02, 0.98, 0.92];
  for (const [R, tief] of [[{ x0: -2.2, x1: 2.2, z0: -7.2, z1: -2.8 }, 0.4]]) {
    for (const s of ['n', 's', 'w', 'e']) {
      const F = seite(R, s);
      bahn(t, 'gesims', F.len + 0.1, (q, v) => F.p(q - 0.05, 0.54 + v * 0.1, 0.05), stein);
      bahn(t, 'gesims', F.len + 0.1, (q, v) => F.p(q - 0.05, s === 'n' || s === 's' ? 0.64 : 0.645, 0.05 - v * (tief + 0.08)), stein, { ab: 0.7 });
    }
  }
  const m = [0, 0.3, -5];
  drehkoerper(t, m, [[0.42, 0], [0.42, 0.22], [0.3, 0.32], [0.25, 0.6], [0.24, 0.95], [0.32, 1.12], [0.62, 1.24], [0.78, 1.38], [0.8, 1.44], [0.7, 1.44], [0.55, 1.36], [0.12, 1.34]], stein, 16, 'gesims');
  drehkoerper(t, m, [[0.13, 1.34], [0.1, 1.55], [0.17, 1.62], [0.15, 1.74], [0.06, 1.84], [0.01, 1.87]], stein, 12, 'gesims');
  // vier Wasserstrahlen aus der Schale
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const P = (f) => [x * (0.78 + 0.3 * f), 1.72 - 1.26 * f * f, -5 + z * (0.78 + 0.3 * f)];
    for (let i = 0; i < 4; i++) balken(t, 'lack', P(i / 4), P((i + 1) / 4), 0.025, 0.025, [0.85, 0.95, 1.0], { enden: false });
  }
}

/** Kirchenschiff innen: flache Wandpfeiler, Gesimse, Deckenbalken, Kreuz über dem Altar, zwei Hängelampen */
function kirchenschiff(t, loecher) {
  const R = { x0: -5, x1: 5, z0: -33, z1: -17 }, H = 7.4, stein = [0.98, 0.94, 0.86], holz = mal(HOLZ, 0.62);
  for (const s of ['n', 's', 'w', 'e']) {
    const I = seite(R, s, 0.3), hoch = 6.35;
    bahn(t, 'gesims', I.len, (q, v) => I.p(q, hoch + v * 0.24, 0.015 + v * 0.12), stein);
    bahn(t, 'gesims', I.len, (q, v) => I.p(q, hoch + 0.24, 0.135 - v * 0.135), stein);
    if (s === 'w' || s === 'e') {
      // Pfeiler nur dort, wo kein Fenster ist (Öffnungen in Weltkoordinaten)
      const x = I.p(0, 0)[0], offen = loecher[s].map(([a, b]) => [I.u(x, a), I.u(x, b)].sort((p, q) => p - q));
      for (let i = 0; i <= 4; i++) {
        const u = 0.3 + (i * (I.len - 0.6)) / 4, frei = offen.every(([a, b]) => u + 0.27 < a || u - 0.27 > b);
        if (!frei) continue;
        kasten(t, 'gesims', I, u - 0.22, u + 0.22, 0, hoch, 0, 0.04, stein);
        kasten(t, 'gesims', I, u - 0.26, u + 0.26, hoch - 0.22, hoch, 0, 0.06, stein);
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const z = -33 + 0.3 + ((i + 0.5) * 15.4) / 6;
    balken(t, 'bohle', [-4.7, H - 0.16, z], [4.7, H - 0.16, z], 0.24, 0.32, holz, { enden: false, ab: i });
    for (const x of [-1, 1]) balken(t, 'bohle', [x * 4.7, H - 1.0, z], [x * 3.9, H - 0.28, z], 0.16, 0.16, holz, { enden: false });
  }
  for (const x of [-2.35, 0, 2.35]) balken(t, 'bohle', [x, H - 0.07, -32.7], [x, H - 0.07, -17.3], 0.14, 0.14, holz, { enden: false, ab: x });
  const N = seite(R, 'n', 0.3), m = N.len / 2, top = Math.min(...loecher.n.map((l) => l[2])) - 0.25;
  kasten(t, 'bohle', N, m - 0.06, m + 0.06, top - 1.35, top, 0.005, 0.04, holz);
  kasten(t, 'bohle', N, m - 0.42, m + 0.42, top - 0.5, top - 0.38, 0.005, 0.04, holz);
  for (const z of [-21, -28.5]) {
    balken(t, 'seil', [0, 4.1, z], [0, H - 0.3, z], 0.018, 0.018, [0.2, 0.18, 0.15], { enden: false });
    drehkoerper(t, [0, 3.7, z], [[0.02, 0], [0.12, 0.05], [0.26, 0.16], [0.3, 0.2], [0.27, 0.22], [0.05, 0.24], [0.02, 0.42]], [0.62, 0.42, 0.14], 12);
    for (let i = 0; i < 6; i++) drehkoerper(t, [Math.cos(i * 1.047) * 0.24, 3.91, z + Math.sin(i * 1.047) * 0.24], [[0.018, 0], [0.018, 0.12], [0.004, 0.14]], [1.1, 1.05, 0.9], 5);
  }
}

export function kirche(acc, schiff) {
  kirchenschiff(acc('innen_dorf'), schiff.loecher);
  const t = acc('teile_dorf'), W = [0.95, 0.9, 0.8];
  const S = { x0: -5, x1: 5, z0: -33, z1: -17 };
  const F = seite(S, 's'), P = F.p, m = 5;
  // Lisenen an den Ecken und Längsseiten, darüber ein Gesims
  const lisene = (G, u0, u1, y0, y1) => {
    kasten(t, 'lack', G, u0, u1, y0 + 0.5, y1, 0, 0.07, W, 'hou');
    kasten(t, 'band', G, u0 - 0.04, u1 + 0.04, y0, y0 + 0.5, 0, 0.1, STEIN, 'hu');
    kasten(t, 'gesims', G, u0 - 0.05, u1 + 0.05, y1 - 0.18, y1, 0, 0.12, STEIN, 'h');
  };
  for (const [a, b] of [[0, 0.6], [2.35, 2.75], [7.25, 7.65], [9.4, 10]]) lisene(F, a, b, 0, 6.95);
  for (const s of ['w', 'e']) for (const u of [0.3, 6, 10, 15.7]) lisene(seite(S, s), u - 0.3, u + 0.3, 0, 6.95);
  bahn(t, 'gesims', 10.24, (q, v) => P(q - 0.12, 7.02 + v * 0.2, 0.05 + v * 0.1), STEIN);
  bahn(t, 'gesims', 10.24, (q, v) => P(q - 0.12, 7.22, 0.15 - v * 0.15), STEIN);
  // Portal: gestufte Gewände, Kämpfer, Bogenfeld mit Kreuz
  for (const [u0, u1, w] of [[m - 1.46, m - 1.1, 0.12], [m + 1.1, m + 1.46, 0.12]]) {
    kasten(t, 'gewaende', F, u0, u1, 0, 2.3, 0, w, STEIN, 'hou');
    kasten(t, 'gesims', F, u0 - 0.07, u1 + 0.07, 2.25, 2.45, 0, 0.18, STEIN, 'h');
  }
  kasten(t, 'gesims', F, m - 1.1, m + 1.1, 2.25, 2.45, 0, 0.1, STEIN, 'hlr');
  tafel(t, 'tympanon', [P(m - 1.55, 2.44, 0.09), P(m + 1.55, 2.44, 0.09), P(m + 1.55, 4.02, 0.09), P(m - 1.55, 4.02, 0.09)], [1.05, 1.02, 0.97]);
  // Rosette, darunter ein Band
  tafel(t, 'rose', [P(m - 1.12, 4.55, 0.06), P(m + 1.12, 4.55, 0.06), P(m + 1.12, 6.79, 0.06), P(m - 1.12, 6.79, 0.06)], [1.1, 1.08, 1.05]);
  for (const u of [m - 1.95, m + 1.95]) lampe(acc('klein_dorf'), F, u, 2.95);
  // Kreuz auf dem Giebel
  const g = [0, 7.56 + 3.6, -16.75];
  balken(t, 'gesims', g, plus(g, [0, 1, 0], 1.05), 0.13, 0.13, STEIN);
  balken(t, 'gesims', plus(g, [-0.33, 0.68, 0]), plus(g, [0.33, 0.68, 0]), 0.13, 0.13, STEIN);

  // Glockenturm: Ecklisenen, Gesimse, Uhren, Blendfenster, Glocke
  const T = { x0: 3, x1: 7, z0: -37, z1: -33 };
  for (const s of ['n', 's', 'w', 'e']) {
    const G = seite(T, s), Q = G.p;
    for (const [a, b] of [[-0.05, 0.5], [3.5, 4.05]]) bahn(t, 'lack', 14.7, (q, v) => Q(a + v * (b - a), 0.3 + q, 0.05), W, { hoch: true, skala: 5 });
    for (const y of [4.4, 7.7, 10.55, 14.62]) {
      kasten(t, 'gesims', G, -0.16, 2, y, y + 0.22, 0, 0.16, STEIN, 'hr');
      kasten(t, 'gesims', G, 2, 4.16, y, y + 0.22, 0, 0.16, STEIN, 'hl');
    }
    tafel(t, 'uhr', [Q(1.05, 8.2, 0.05), Q(2.95, 8.2, 0.05), Q(2.95, 10.1, 0.05), Q(1.05, 10.1, 0.05)], [1.1, 1.08, 1.02]);
    if (s !== 's') {
      tafel(t, 'fenster', [Q(1.7, 5.5, 0.03), Q(2.3, 5.5, 0.03), Q(2.3, 6.9, 0.03), Q(1.7, 6.9, 0.03)], [0.5, 0.5, 0.5], { aus: [0, 0, 0.5, 1] });
      kasten(t, 'gesims', G, 1.55, 2.45, 5.36, 5.5, 0, 0.1, STEIN, 'h');
      kasten(t, 'gesims', G, 1.55, 2.45, 6.9, 7.05, 0, 0.08, STEIN, 'h');
    }
    const br = s === 'n' || s === 's' ? 0.8 : 0.65, mm = s === 'n' || s === 's' ? 2 : s === 'w' ? 2 : 2;
    for (const [a, b] of [[mm - br - 0.2, mm - br], [mm + br, mm + br + 0.2]]) bahn(t, 'gewaende', 2.4, (q, v) => Q(a + v * (b - a), 11.2 + q, 0.04), STEIN, { hoch: true });
    tafel(t, 'sturz', [Q(mm - 1.02, 13.58, 0.045), Q(mm + 1.02, 13.58, 0.045), Q(mm + 1.02, 14.05, 0.045), Q(mm - 1.02, 14.05, 0.045)], STEIN);
  }
  const bronze = [0.5, 0.36, 0.16];
  drehkoerper(t, [5, 11.75, -35], [[0.6, 0], [0.56, 0.12], [0.42, 0.42], [0.36, 0.75], [0.3, 0.95], [0.12, 1.05], [0.02, 1.06]], bronze, 14);
  drehkoerper(t, [5, 11.75, -35], [[0.05, 1.0], [0.3, 0.9], [0.4, 0.42], [0.55, 0.05], [0.6, 0]], mal(bronze, 0.4), 14);
  balken(t, 'bohle', [3.3, 12.95, -35], [6.7, 12.95, -35], 0.2, 0.22, mal(HOLZ, 0.7));
  balken(t, 'eisen', [5, 18.3, -35], [5, 19.75, -35], 0.06, 0.06, EISEN);
  balken(t, 'eisen', [4.65, 19.3, -35], [5.35, 19.3, -35], 0.06, 0.06, EISEN);
}

// ---------- Leuchtturm ----------

export function leuchtturm(acc) {
  const K = acc('kalk'), t = acc('teile_sued'), k = acc('klein_sued');
  const weiss = [0.95, 0.94, 0.9];
  const teil = (x0, x1, z0, z1, y0, y1, col, fuss) => {
    for (const s of ['n', 's', 'w', 'e']) {
      const F = seite({ x0, x1, z0, z1 }, s);
      const w = [F.len * (0.3 + 0.4 * Math.abs(Math.sin(y0 + s.charCodeAt(0)))), y0 + (y1 - y0) * 0.6, 1.1];
      flaeche(K, F, 0, F.len, y0, y1, [], {
        farbe: () => col, su: [0.5, w[0] - w[2], w[0], w[0] + w[2], F.len - 0.5], sy: [y0 + 0.35, y0 + 1, w[1] - 1, w[1], w[1] + 1, y1 - 0.8],
        schaden: (u, y) => [Math.max(fuss && y < y0 + 0.1 ? 0.35 : 0, 0.75 * (1 - Math.hypot(u - w[0], y - w[1]) / w[2]) * (fuss ? 1 : 0.4)), y > y1 - 0.05 ? 0.75 : y < y0 + 0.05 ? 0.7 : 0.12],
      });
    }
  };
  teil(63.5, 68.5, 67.5, 72.5, 0, 8, weiss, true);
  teil(64, 68, 68, 72, 8, 12, weiss);
  teil(64, 68, 68, 72, 12, 14, ROT);
  teil(64, 68, 68, 72, 14, 17, weiss);
  teil(64.5, 67.5, 68.5, 71.5, 17, 19.6, weiss);
  const kranz = (x0, x1, z0, z1, y, h, w) => {
    for (const s of ['n', 's', 'w', 'e']) {
      const F = seite({ x0, x1, z0, z1 }, s);
      for (let u = -w; u < F.len + w - 0.01; u += (F.len + 2 * w) / 2) kasten(t, 'gesims', F, u, u + (F.len + 2 * w) / 2, y, y + h, -0.3, w, STEIN, 'hlr');
    }
  };
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite({ x0: 63.5, x1: 68.5, z0: 67.5, z1: 72.5 }, s), P = F.p;
    for (const [i, w] of [0.09, 0.07, 0.05].entries()) kasten(t, 'band', F, -w, 2.5, i * 0.28, (i + 1) * 0.28, 0, w, STEIN, 'hru'), kasten(t, 'band', F, 2.5, 5 + w, i * 0.28, (i + 1) * 0.28, 0, w, STEIN, 'hlu');
    for (const [a, sp] of [[-0.016, 0], [5.016 - 0.46, 1]]) bahn(t, 'ecke', 6.9, (q, v) => P(a + v * 0.46, 0.84 + q, 0.016), STEIN, { hoch: true, ab: s === 'n' || s === 's' ? 0 : 0.42, t0: sp ? 1 : 0, t1: sp ? 0 : 1 });
    const G = seite({ x0: 64, x1: 68, z0: 68, z1: 72 }, s);
    const fenster = (H, u, y, b = 0.7, h = 1.05) => {
      const Q = H.p;
      tafel(t, 'fenster', [Q(u - b / 2, y, 0.012), Q(u + b / 2, y, 0.012), Q(u + b / 2, y + h, 0.012), Q(u - b / 2, y + h, 0.012)], [0.9, 0.9, 0.9]);
      for (const [a, c] of [[u - b / 2 - 0.14, u - b / 2], [u + b / 2, u + b / 2 + 0.14]]) kasten(t, 'gewaende', H, a, c, y, y + h, 0, 0.05, STEIN, 'hou');
      kasten(t, 'gesims', H, u - b / 2 - 0.2, u + b / 2 + 0.2, y - 0.12, y, 0, 0.11, STEIN, 'h');
      kasten(t, 'gesims', H, u - b / 2 - 0.2, u + b / 2 + 0.2, y + h, y + h + 0.16, 0, 0.08, STEIN, 'h');
    };
    if (s !== 'e') fenster(F, 2.5, s === 'w' ? 4.6 : 3.2);
    fenster(G, 2, s === 'n' || s === 's' ? 9.4 : 10.0);
    fenster(G, 2, 14.9);
    // Konsolen unter der Galerie
    const O = seite({ x0: 64.5, x1: 67.5, z0: 68.5, z1: 71.5 }, s);
    for (let i = 0; i <= 5; i++) kasten(t, 'gesims', O, i * 0.56, i * 0.56 + 0.2, 19.22, 19.6, 0, 0.5 - 0.001 * i, STEIN, 'ho');
    // Geländer
    const R = seite({ x0: 63.88, x1: 68.12, z0: 67.88, z1: 72.12 }, s), dunkel = [0.5, 0.1, 0.08];
    for (let i = 0; i < 6; i++) balken(t, 'lack', R.p((i / 6) * R.len, 19.85, 0), R.p((i / 6) * R.len, 20.8, 0), 0.05, 0.05, dunkel, { enden: false });
    for (const y of [20.32, 20.8]) balken(t, 'lack', R.p(0, y, 0), R.p(R.len, y, 0), 0.045, 0.045, dunkel, { enden: false });
    // Laterne: Sprossen vor dem Glas
    const L = seite({ x0: 64.9, x1: 67.1, z0: 68.9, z1: 71.1 }, s);
    for (const u of [0, 0.73, 1.47]) balken(t, 'lack', L.p(u, 19.85, 0.01), L.p(u, 22, 0.01), 0.07, 0.07, [0.75, 0.13, 0.09], { enden: false });
    balken(t, 'lack', L.p(0, 20.9, 0.01), L.p(L.len, 20.9, 0.01), 0.05, 0.05, [0.75, 0.13, 0.09], { enden: false });
  }
  kranz(63.5, 68.5, 67.5, 72.5, 7.78, 0.24, 0.12);
  kranz(64, 68, 68, 72, 16.8, 0.22, 0.12);
  kranz(64, 68, 68, 72, 11.9, 0.14, 0.06);
  kranz(64, 68, 68, 72, 13.95, 0.14, 0.06);
  // Tür nach Westen: Holz im Steinrahmen, Stufe, Lampe
  const F = seite({ x0: 63.5, x1: 68.5, z0: 67.5, z1: 72.5 }, 'w'), P = F.p, m = 2.5;
  kasten(t, 'band', F, m - 0.95, m + 0.95, 0, 0.16, 0, 0.5, STEIN, 'hu');
  for (const [a, sp] of [[m - 0.55, 0], [m, 1]]) tafel(t, 'tuer2', [P(a, 0.16, 0.095), P(a + 0.55, 0.16, 0.095), P(a + 0.55, 2.4, 0.095), P(a, 2.4, 0.095)], [0.12, 0.34, 0.58], { spiegel: !sp });
  for (const [a, b] of [[m - 0.8, m - 0.55], [m + 0.55, m + 0.8]]) kasten(t, 'gewaende', F, a, b, 0.16, 2.4, 0, 0.15, STEIN, 'hou');
  tafel(t, 'sturz', [P(m - 0.95, 2.38, 0.15), P(m + 0.95, 2.38, 0.15), P(m + 0.95, 2.83, 0.15), P(m - 0.95, 2.83, 0.15)], STEIN);
  lampe(k, F, m, 3.3);
  // Blitzableiter
  drehkoerper(t, [66, 23.42, 70], [[0.02, 0], [0.16, 0.08], [0.2, 0.2], [0.14, 0.33], [0.02, 0.38]], [0.75, 0.13, 0.09], 10);
  balken(t, 'eisen', [66, 23.75, 70], [66, 24.9, 70], 0.035, 0.035, EISEN);
}

// ---------- Container ----------

/** Seecontainer von außen (Maße aus parts.js): Trapezsicken als Geometrie, Beschriftung, Rostkanten */
export function kisteAussen(acc, [x, z, len, ax, y, c, door, logo]) {
  const w = BOX.w, H = BOX.h, t = acc(`teile_${gegend(x, z)}`);
  const R = ax ? { x0: x, x1: x + len, z0: z, z1: z + w } : { x0: x, x1: x + w, z0: z, z1: z + len };
  const col = mal(c, 1.15);
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s), P = F.p, lang = ax === (s === 'n' || s === 's');
    const tuer = !lang && (ax ? (s === 'e') === door > 0 : (s === 's') === door > 0);
    if (!tuer) {
      const n = Math.round(F.len / 0.28), p = F.len / n, tief = -0.036;
      for (let i = 0; i < n; i++) {
        const q = [[0, 0], [0.36, 0], [0.5, tief], [0.86, tief], [1, 0]];
        for (let j = 0; j < 4; j++) {
          const [a, wa] = q[j], [b, wb] = q[j + 1];
          const f = [1, 0.84, 0.9, 1.06][j];
          tafel(t, 'lack', [P((i + a) * p, y, wa), P((i + b) * p, y, wb), P((i + b) * p, y + H, wb), P((i + a) * p, y + H, wa)], [mal(col, f * 0.72), mal(col, f * 0.72), mal(col, f), mal(col, f)], { aus: [(i % 5) / 5, 0, (i % 5) / 5 + 0.05, 1] });
        }
      }
    }
    // Rückwand hinter den Türblättern: über ihnen sähe man sonst durch den Container hindurch
    if (tuer) tafel(t, 'lack', [P(0, y, 0), P(F.len, y, 0), P(F.len, y + H, 0), P(0, y + H, 0)], mal(col, 0.6));
    if (lang) {
      const L = Math.min(len * 0.62, 5.6), h = L * 0.13, u0 = len > 8 ? len * 0.2 : len * 0.12, k = logo % 2;
      tafel(t, 'kiste', [P(u0, y + 1.0, 0.006), P(u0 + L, y + 1.0, 0.006), P(u0 + L, y + 1.0 + h * 1.35, 0.006), P(u0, y + 1.0 + h * 1.35, 0.006)], [0.95, 0.95, 0.92], { aus: [0, 0.75 - k * 0.25, 1, 1 - k * 0.25] });
      tafel(t, 'kiste', [P(F.len - 2.05, y + 2.12, 0.006), P(F.len - 0.25, y + 2.12, 0.006), P(F.len - 0.25, y + 2.36, 0.006), P(F.len - 2.05, y + 2.36, 0.006)], [0.95, 0.95, 0.92], { aus: [0, 0.25, 1, 0.5] });
    }
    if (tuer) for (const [i, v] of [[0, 0.25], [1, 0]]) tafel(t, 'kiste', [P(1.28, y + 2.02 - i * 0.2, 0.05), P(2.28, y + 2.02 - i * 0.2, 0.05), P(2.28, y + 2.17 - i * 0.2, 0.05), P(1.28, y + 2.17 - i * 0.2, 0.05)], [0.95, 0.95, 0.92], { aus: [0, v, 1, v + 0.25] });
    // Rost an Unterkante, Sicken und Dachträger
    bahn(t, 'rost', F.len + 0.04, (q, v) => P(q - 0.02, y + v * 0.15, 0.034), [1, 1, 1], { ab: x + z + y * 3 });
    if (!tuer) bahn(t, 'rost', F.len, (q, v) => P(q, y + 0.14 + v * 0.34, 0.004), [1, 1, 1], { ab: x * 2 + z + y * 5 + 1.1 });
    bahn(t, 'rost', F.len + 0.04, (q, v) => P(q - 0.02, y + H - 0.14 + v * 0.1, 0.028), [0.9, 0.9, 0.9], { ab: x + z * 2 + y });
  }
  // Boden der oberen Kisten: Durch die Fuge darunter sähe man sonst von unten in sie hinein und hindurch
  if (y > 1) tafel(t, 'lack', [[R.x0, y, R.z0], [R.x1, y, R.z0], [R.x1, y, R.z1], [R.x0, y, R.z1]], mal(col, 0.35));
  // Dach
  vier(acc('sheet'), [[R.x0, y + H, R.z1], [R.x1, y + H, R.z1], [R.x1, y + H, R.z0], [R.x0, y + H, R.z0]], [[0, 0], [(R.x1 - R.x0) / 2.4, 0], [(R.x1 - R.x0) / 2.4, (R.z1 - R.z0) / 2.4], [0, (R.z1 - R.z0) / 2.4]], mal(c, 0.9));
}

/** Fischerboot am Steg: Rumpf aus Spanten, Steuerhaus, Mast; Heck bei z = 123, Bug bei z = 131 */
function boot(t, k) {
  const M = 4.4, Z = 11, BLAU = [0.1, 0.3, 0.55], WEISS = [0.95, 0.94, 0.9];
  // Spanten: z, halbe Breite oben, Höhe der Bordwand
  const sp = [[112, 0.8, -0.12], [113.2, 1.05, -0.2], [115, 1.18, -0.24], [116.8, 1.12, -0.18], [118.2, 0.86, -0.04], [119.3, 0.46, 0.14], [120.1, 0.03, 0.34]].map(([z, w, y]) => [z + Z, w, y]);
  const P = (i, seit, f, ein = 0) => {
    const [z, w, y] = sp[i], b = Math.max(0.01, w * [0.35, 0.82, 0.95, 1][f] - ein);
    return [M + seit * b, [-1.4, -0.95, y - 0.2, y][f], z - (f < 3 ? 0.12 * (3 - f) * (i / 6) : 0)];
  };
  for (let i = 0; i < 6; i++) for (const seit of [1, -1]) {
    for (let f = 0; f < 3; f++) tafel(t, 'lack', [P(i, seit, f), P(i + 1, seit, f), P(i + 1, seit, f + 1), P(i, seit, f + 1)], f === 1 ? WEISS : BLAU, { kehr: seit > 0, aus: [i / 6, 0.1, (i + 1) / 6, 0.9] });
    // Bordrand und Innenseite
    const o = P(i, seit, 3), p = P(i + 1, seit, 3), a = P(i, seit, 3, 0.09), b = P(i + 1, seit, 3, 0.09);
    tafel(t, 'bohle', [o, p, b, a], [0.8, 0.75, 0.7], { kehr: seit > 0, aus: [0, 0.2, 0.7, 0.8] });
    tafel(t, 'lack', [a, b, [b[0], -0.55, b[2]], [a[0], -0.55, a[2]]], mal(WEISS, 0.75), { kehr: seit > 0 });
    // Deck
    tafel(t, 'bohle', [[M, -0.52, o[2]], [M, -0.52, p[2]], [b[0], -0.52, p[2]], [a[0], -0.52, o[2]]], [0.9, 0.86, 0.8], { kehr: seit < 0, aus: [0, 0, 1, 1] });
  }
  tafel(t, 'lack', [P(0, -1, 0), P(0, 1, 0), P(0, 1, 3), P(0, -1, 3)], BLAU, { kehr: true });
  const R = { x0: 3.85, x1: 4.95, z0: 113.1 + Z, z1: 114.7 + Z };
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s);
    tafel(t, 'lack', [F.p(0, -0.52), F.p(F.len, -0.52), F.p(F.len, 1.2), F.p(0, 1.2)], WEISS);
    if (s === 'n') kasten(t, 'bohle', F, F.len / 2 - 0.3, F.len / 2 + 0.3, -0.5, 1.05, 0, 0.02, [0.7, 0.6, 0.5]);
    else tafel(t, 'glas', [F.p(0.16, 0.5, 0.012), F.p(F.len - 0.16, 0.5, 0.012), F.p(F.len - 0.16, 1.0, 0.012), F.p(0.16, 1.0, 0.012)], [0.55, 0.6, 0.65]);
  }
  balken(t, 'lack', [M, 1.24, 112.95 + Z], [M, 1.24, 114.95 + Z], 1.36, 0.08, BLAU);
  balken(t, 'bohle', [M, 1.25, 113.4 + Z], [M, 3.1, 113.4 + Z], 0.08, 0.08, [0.9, 0.8, 0.7]);
  for (const z of [112.2 + Z, 119.9 + Z]) seil(k, [M, 3.05, 113.4 + Z], [M, 0.05, z], 0.05, [0.5, 0.5, 0.5], 0.015);
  // Leinen zum Steg
  seil(k, [M - 0.75, -0.1, 112.3 + Z], [1.45, 0.42, 111.6 + Z], 0.15, [1.1, 1, 0.8], 0.03);
  seil(k, [M - 0.5, 0.1, 119.2 + Z], [1.45, 0.42, 120.3 + Z], 0.15, [1.1, 1, 0.8], 0.03);
}

/** Kaikante aus Stein, Netze, Taurollen und ein Rettungsring: flach oder an der Wand */
export function hafenZeug(t, k) {
  boot(t, k);
  const E = { p: (u, y, w = 0) => [u - 28, y, 98 + w] };
  bahn(t, 'band', 56, (q, v) => E.p(q, 0.035, -v * 0.62), STEIN, { skala: 1.4, kehr: false });
  bahn(t, 'band', 56, (q, v) => E.p(q, -0.3 + v * 0.335, 0.01), mal(STEIN, 0.8), { skala: 1.2 });
  const netz = (x, z, g, w, col) => {
    const c = Math.cos(w) * g, s = Math.sin(w) * g, y = 0.03 + g * 0.02;
    tafel(t, 'netz', [[x - c + s, y, z + s + c], [x + c + s, y, z - s + c], [x + c - s, y, z - s - c], [x - c - s, y, z + s - c]], col);
  };
  netz(-9, 94.2, 1.5, 0.4, [1, 1, 1]);
  netz(-10.1, 93.3, 1.2, 1.7, [1.1, 0.9, 0.6]);
  netz(15, 92.6, 1.4, 2.4, [1, 1, 1]);
  const rolle = (x, z, col) => {
    for (const [r, y] of [[0.36, 0.05], [0.33, 0.1], [0.29, 0.15]]) {
      const n = 14, P = (i) => [x + Math.cos((i / n) * 6.2832) * r, y, z + Math.sin((i / n) * 6.2832) * r];
      for (let i = 0; i < n; i++) balken(k, 'seil', P(i), P(i + 1), 0.055, 0.055, col, { enden: false });
    }
  };
  rolle(-15.1, 95.6, [1.1, 1, 0.8]);
  rolle(8.7, 95.9, [1.1, 1, 0.8]);
  rolle(17.2, 95.2, [0.5, 0.7, 0.9]);
}

/** Kraut am Mauerfuß entlang einer Wandseite, vor den Türen frei; steht flach an der Wand */
export function kraut(t, F, loecher, r, w = 0.05) {
  let c = 0;
  for (const [a, b] of [...loecher.filter((l) => l[2] < 0.1).map((l) => [l[0] - 0.7, l[1] + 0.7]), [F.len, F.len]]) {
    if (a - c > 0.3) {
      const u = c;
      bahn(t, 'kraut', a - c, (q, v) => F.p(u + q, -0.015 + v * 0.29, w + v * 0.05), [1.05, 1.02, 0.95], { ab: r() * 2.4 });
    }
    c = Math.max(c, b);
  }
}
void seil;
