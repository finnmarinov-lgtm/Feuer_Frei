import { seeded } from './zufall.js';

// Karte des Inselbodens von oben (seit 25.12.2026): Wo ist die Wiese saftig, wo trocken, wo liegt nackte Erde, wo laufen
// Fahrspuren, was liegt unter den Bäumen. Sie wird beim Laden einmal gemalt (gut ein Bildpunkt je 25 cm) und gibt dem
// Boden (boden.js) und den Halmen (gras.js) dieselbe Farbe: So passt beides zusammen, und von weitem sieht man große,
// unregelmäßige Flecken statt einer Kachel. Nur Bild: Kollision und Höhe des Bodens bleiben, wie sie sind.
// Hier steht nur die Rechnung, ohne three.js: Meist läuft sie nebenher in einem Worker (bodenwerk.js), siehe bodenkarte.js.
//
// a: Farbe von weitem (sRGB), Alpha = wie kahl (0 Wiese, 1 nackte Erde, Weg oder Sand)
// b: rot = wie trocken, grün = Halme (Dichte und Höhe), blau = Blumen (über 0,5) oder Laub und Nadeln (darunter),
//    Alpha = bis 0,8 der Abstand zur Mitte des Fahrwegs / 5 m (gibt scharfe Fahrspuren, egal wie grob die Karte ist),
//    darüber, wie viel von der Erde Sand ist

export const KARTE = { n: 1024, span: 256 };

/** Farben des Bodens (linear); boden.js und gras.js rechnen mit denselben */
export const FARBE = {
  saft: [0.074, 0.110, 0.030], mittel: [0.142, 0.158, 0.054], stroh: [0.335, 0.275, 0.130],
  klee: [0.058, 0.098, 0.032], erde: [0.285, 0.208, 0.130], weg: [0.41, 0.33, 0.232], sand: [0.58, 0.50, 0.375],
  nadel: [0.215, 0.14, 0.078], tang: [0.085, 0.065, 0.045],
};
// Laub und dunkle Erde unter Olivenbäumen und Büschen
const LAUB = [0.15, 0.115, 0.06];

// weitester Abstand zum Weg, der gespeichert wird (m): im selben Kanal liegt darüber der Sand
const WEG_MAX = 4;

const R = 256;

/** linear (0 bis 4095) nach sRGB (0 bis 255) */
export const SRGB = new Uint8ClampedArray(4096).map((_, i) => {
  const v = i / 4095;
  return Math.round(255 * (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
});

/** kachelbares Rauschen (Mittel 0, Streuung 1) aus mehreren Gittern mit immer mehr Zellen */
export function rauschen(seed, gitter, abfall = 0.58) {
  const r = seeded(seed), out = new Float32Array(R * R);
  let amp = 1;
  for (const f of gitter) {
    const g = new Float32Array(f * f).map(() => r() * 2 - 1);
    for (let y = 0, k = 0; y < R; y++) {
      const v = (y / R) * f, j = v | 0, fy = v - j, wy = fy * fy * (3 - 2 * fy), a = j * f, b = ((j + 1) % f) * f;
      for (let x = 0; x < R; x++, k++) {
        const u = (x / R) * f, i = u | 0, fx = u - i, wx = fx * fx * (3 - 2 * fx), i1 = (i + 1) % f;
        const p = g[a + i], q = g[a + i1], s = g[b + i], t = g[b + i1];
        out[k] += amp * (p + (q - p) * wx + (s - p) * wy + (p - q - s + t) * wx * wy);
      }
    }
    amp *= abfall;
  }
  let m = 0, s = 0;
  for (const v of out) m += v;
  m /= out.length;
  for (const v of out) s += (v - m) ** 2;
  s = Math.sqrt(s / out.length);
  return out.map((v) => (v - m) / s);
}

/** Rauschen an der Stelle (x, z), wiederholt sich nach m Metern */
export function lies(F, x, z, m) {
  const u = (x / m + 64) * R, v = (z / m + 64) * R;
  const i = u | 0, j = v | 0, fx = u - i, fy = v - j;
  const a = (j & 255) * R, b = ((j + 1) & 255) * R, i0 = i & 255, i1 = (i + 1) & 255;
  const p = F[a + i0], q = F[a + i1], s = F[b + i0];
  return p + (q - p) * fx + (s - p) * fy + (p - q - s + F[b + i1]) * fx * fy;
}

/** wie Math.hypot, nur zehnmal so schnell (hier millionenfach gerufen) */
export const laenge = (x, y) => Math.sqrt(x * x + y * y);

/** weicher Übergang von 0 (bei a) nach 1 (bei b); a darf größer sein als b */
export const weich = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Funktion eines Winkels als Tabelle: Funktionen lassen sich nicht an einen Worker schicken */
export const rundum = (fn, n = 8192) => Float32Array.from({ length: n }, (_, i) => fn((i / n) * 2 * Math.PI));

/**
 * Bodenkarte malen. kueste = Abstand der Küste rundum (Tabelle, siehe rundum), boxes = Kästen der Karte, spec = Pflanzen, roads = Fahrwege, paths = Trampelpfade (Punktfolgen),
 * fields = [[x0, x1, z0, z1, Art]], yards = [[x0, x1, z0, z1, Rand, Stärke]] festgetretene Höfe,
 * platz = [[x0, x1, z0, z1]] Pflaster
 */
export function malen({ kueste, boxes, spec, roads, paths, fields, yards, platz = [] }) {
  const M = kueste.length;
  const coast = (a) => {
    const u = (a / (2 * Math.PI) + 1) * M, i = Math.floor(u), f = u - i;
    return kueste[i % M] * (1 - f) + kueste[(i + 1) % M] * f;
  };
  const N = KARTE.n, S = KARTE.span, px = S / N;
  const F = rauschen(71, [3, 6, 12, 24, 48]), G = rauschen(72, [3, 6, 12, 24, 48]);
  // feines Rauschen, dessen Stufen fast gleich stark sind: franst Ränder aus und gibt der Wiese Büschel
  const H = rauschen(73, [20, 40, 80, 128], 0.8);
  const wx = (i) => (i + 0.5) * px - S / 2;
  const ix = (x) => Math.floor((x + S / 2) / px);
  // fn(k, x, z) für alle Punkte in einem Rechteck
  const feld = (x0, x1, z0, z1, fn) => {
    const i0 = Math.max(0, ix(x0)), i1 = Math.min(N - 1, ix(x1)), j0 = Math.max(0, ix(z0)), j1 = Math.min(N - 1, ix(z1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * N + i, wx(i), wx(j));
  };
  // Abstand zu einer Punktfolge, leicht geschlängelt: gezogene Wege sehen gebaut aus
  const strecke = (pts, weit, fn) => {
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, az] = pts[s], [bx, bz] = pts[s + 1];
      const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
      feld(Math.min(ax, bx) - weit, Math.max(ax, bx) + weit, Math.min(az, bz) - weit, Math.max(az, bz) + weit, (k, x, z) => {
        const qx = x + 0.34 * lies(F, x, z, 41), qz = z + 0.34 * lies(G, x, z, 41);
        const t = Math.max(0, Math.min(1, ((qx - ax) * dx + (qz - az) * dz) / len2));
        const d = laenge(ax + dx * t - qx, az + dz * t - qz);
        if (d < weit) fn(k, d);
      });
    }
  };

  // Fahrwege: Abstand zum nächsten und zum zweitnächsten (Kreuzungen)
  const w1 = new Float32Array(N * N).fill(9), w2 = new Float32Array(N * N).fill(9), wer = new Int8Array(N * N).fill(-1);
  roads.forEach((pts, id) => strecke(pts, 5.4, (k, d) => {
    if (d < w1[k]) {
      if (wer[k] !== id) w2[k] = w1[k];
      w1[k] = d;
      wer[k] = id;
    } else if (wer[k] !== id && d < w2[k]) w2[k] = d;
  }));
  const pfad = new Float32Array(N * N).fill(9);
  for (const pts of paths) strecke(pts, 1.8, (k, d) => { if (d < pfad[k]) pfad[k] = d; });

  // Abstand zu Wänden, Mauern, Platten (alles, was am Boden steht); 0 = darunter
  const wand = new Float32Array(N * N).fill(9);
  for (const b of boxes) {
    // im Pflaster wächst Gras in den Fugen (gras.js)
    if (b.mat === 'ground' || b.mat === 'pflaster' || b.min[1] > 0.5 || b.max[1] < 0.01) continue;
    feld(b.min[0] - 1.6, b.max[0] + 1.6, b.min[2] - 1.6, b.max[2] + 1.6, (k, x, z) => {
      const d = laenge(Math.max(0, b.min[0] - x, x - b.max[0]), Math.max(0, b.min[2] - z, z - b.max[2]));
      if (d < wand[k]) wand[k] = d;
    });
  }

  // unter Bäumen und Büschen: Nadeln, Laub, dunklere Erde (art: 1 Nadeln, 2 Laub) und wie stark
  const streu = new Float32Array(N * N), nadeln = new Float32Array(N * N), fuss = new Float32Array(N * N);
  for (const [x0, z0, s = 1, kind] of spec.trees || []) {
    const rad = (kind === 'pinie' ? 3.5 : kind === 'zypresse' ? 1.6 : 2.6) * s;
    feld(x0 - rad, x0 + rad, z0 - rad, z0 + rad, (k, x, z) => {
      const d = laenge(x - x0, z - z0);
      const v = weich(rad, rad * 0.25, d + 0.4 * lies(F, x, z, 13)) * (kind === 'pinie' ? 1 : 0.7);
      if (kind === 'pinie') nadeln[k] = Math.max(nadeln[k], v);
      streu[k] = Math.max(streu[k], v);
      fuss[k] = Math.max(fuss[k], weich(1.1, 0.5, d));
    });
  }
  for (const [x0, z0, s = 1] of spec.bushes || []) {
    const rad = 1.5 * s;
    feld(x0 - rad, x0 + rad, z0 - rad, z0 + rad, (k, x, z) => {
      streu[k] = Math.max(streu[k], 0.55 * weich(rad, rad * 0.4, laenge(x - x0, z - z0)));
    });
  }

  const A = new Uint8Array(N * N * 4), B = new Uint8Array(N * N * 4);
  const C = FARBE;
  // Wiese (w) und nackte Erde (e) werden getrennt gemalt und erst am Ende nach kahl gemischt: Der Boden rechnet aus
  // der Nähe genau diese Mischung wieder auseinander, sonst gäbe es dunkle Umrisse um jede kahle Stelle
  const w = [0, 0, 0], e = [0, 0, 0];
  const zu = (c, q, t) => { for (let i = 0; i < 3; i++) c[i] += (q[i] - c[i]) * t; };
  const mal = (c, t) => { c[0] *= t; c[1] *= t; c[2] *= t; };
  const eins = (v) => Math.max(0, Math.min(1, v));

  // Eine Zeile je Aufruf: So übersetzt der Browser den großen Block früh, in einer einzigen Schleife dauerte es dreimal so
  // lang. Aus demselben Grund laufen die Listen hier ohne "for of" (rechnet eine Million Mal).
  let nah = 999;
  for (let a = -3.15; a < 3.15; a += 0.05) nah = Math.min(nah, coast(a) - 16);
  const zeile = (j) => {
    const z = wx(j);
    let k = j * N;
    for (let i = 0; i < N; i++, k++) {
      const x = wx(i), r = laenge(x, z), o = k * 4;
      if (r > 134) {
        // Meeresgrund, liegt unter Wasser
        for (let q = 0; q < 3; q++) A[o + q] = SRGB[Math.round(C.sand[q] * 0.5 * 4095)];
        A[o + 3] = B[o] = 255;
        B[o + 2] = 128;
        B[o + 3] = 255;
        continue;
      }
      // Flecken in allen Größen: 70 m bis hinunter zu 25 cm
      const n1 = lies(F, x, z, 230), n2 = lies(G, 0.83 * x + 0.56 * z, 0.83 * z - 0.56 * x, 74), n3 = lies(F, 0.6 * x - 0.8 * z, 0.6 * z + 0.8 * x, 21), n4 = lies(G, z, x, 7.3);
      const m2 = lies(F, z + 31, x, 61), m3 = lies(G, x + 17, z, 17);
      const f1 = lies(H, x, z, 32), f2 = lies(H, z + 11, x - 7, 23);
      const dorf = weich(40, 20, laenge(x * 0.9, z + 6));

      let dry = 0.40 + 0.15 * n1 + 0.12 * n2 + 0.10 * n3 + 0.05 * n4 + 0.035 * f1 + 0.22 * weich(84, 104, r) + 0.10 * dorf;
      // nackte Erde: kleine Flecken, meist wo es trocken ist
      let kahl = 0.9 * weich(1.3, 1.85, 0.62 * m2 + 0.62 * m3 + 0.28 * n4 + 0.30 * f1 + 0.35 * (dry - 0.42) * 4);
      // boden: 0 lockere Erde, 1 festgefahrener Weg
      let boden = 0;
      if (dorf > 0) kahl = Math.max(kahl, dorf * Math.max(0, Math.min(0.85, 0.30 + 0.22 * m3 + 0.16 * n4 + 0.12 * f1)));
      for (let q = 0; q < yards.length; q++) {
        const h = yards[q], rim = h[4], amt = h[5];
        if (x <= h[0] - rim || x >= h[1] + rim || z <= h[2] - rim || z >= h[3] + rim) continue;
        const d = Math.max(h[0] - x, x - h[1], h[2] - z, z - h[3]);
        const v = weich(rim, 0, d + 0.8 * n3 + 0.3 * f1);
        kahl = Math.max(kahl, v * eins(amt + 0.2 * m3 + 0.1 * n4 + 0.12 * f1));
        boden = Math.max(boden, 0.75 * v);
      }
      let bloom = 0.5 + 0.5 * weich(0.4, 1.35, 0.85 * m2 + 0.45 * n3 - 0.3 * n1) * (1 - weich(0.15, 0.45, kahl));
      let halm = 0.62 + 0.13 * m3 + 0.06 * n4 + 0.05 * f2 - 0.15 * Math.max(0, dry - 0.6);

      // Wiese: von saftig über oliv nach strohig, dazu Klee
      dry = Math.max(0, Math.min(0.95, dry));
      if (dry < 0.5) for (let q = 0; q < 3; q++) w[q] = C.saft[q] + (C.mittel[q] - C.saft[q]) * dry * 2;
      else for (let q = 0; q < 3; q++) w[q] = C.mittel[q] + (C.stroh[q] - C.mittel[q]) * (dry * 2 - 1);
      const klee = weich(1.0, 1.6, 0.8 * lies(G, z - 40, x + 9, 33) + 0.4 * n4 + 0.25 * f2) * (1 - weich(0.45, 0.75, dry));
      if (klee > 0) zu(w, C.klee, 0.6 * klee);
      const hell = 1 + 0.08 * n4 + 0.05 * n3 + 0.085 * f1, stich = 0.045 * m3 + 0.04 * f2;
      w[0] *= hell * (1 + stich);
      w[1] *= hell;
      w[2] *= hell * (1 - stich);

      // Trampelpfade, Fahrwege
      const p = pfad[k];
      if (p < 1.8) {
        const v = weich(0.85 + 0.2 * n4 + 0.1 * f1, 0.25, p) * 0.92;
        kahl = Math.max(kahl, v);
        boden = Math.max(boden, v * 0.6);
      }
      let spur = WEG_MAX;
      if (w1[k] < 5.4) {
        const d = w1[k], kreuz = weich(3.6, 1.6, w2[k]);
        // am Mittelstreifen wächst Gras, an Kreuzungen ist alles abgefahren
        spur = Math.min(WEG_MAX, Math.max(d, 0.7 * kreuz));
        const mitte = weich(0.62, 0.3, spur + 0.05 * n4 + 0.04 * f1) * (0.62 + 0.18 * n3);
        const rand = weich(2.95 + 0.3 * n3 + 0.2 * n4 + 0.16 * f1, 1.35 + 0.15 * n4, d);
        kahl = Math.max(kahl * (1 - rand), rand * (1 - Math.max(0, Math.min(0.85, mitte))));
        boden = Math.max(boden, rand);
        // höheres Gras und Mohn am Wegrand
        if (d > 1.7 && d < 3.8) halm = Math.max(halm, 0.97 * weich(3.8, 2.7, d));
        bloom = 0.5 + (bloom - 0.5) * (1 - rand);
        if (d > 2.1 && d < 4.8) bloom = Math.max(bloom, 0.5 + 0.42 * weich(2.1, 2.7, d) * weich(4.8, 3.5, d) * weich(-0.1, 1.0, n3 + 0.3 * f1));
      }
      // am Fuß von Wänden: ausgewaschene Erde, davor höheres Gras; am Baumstamm ebenso
      const nahe = wand[k];
      if (nahe < 1.6) {
        kahl = Math.max(kahl, weich(0.55, 0.1, nahe + 0.08 * f1) * 0.7);
        if (nahe > 0.25) halm = Math.max(halm, 1.0 * weich(1.5, 0.6, nahe));
      }
      if (fuss[k] > 0) halm = Math.max(halm, 0.9 * fuss[k]);

      kahl = eins(kahl);
      const ton = 1 + 0.06 * n3 + 0.05 * n4 + 0.05 * f1;
      for (let q = 0; q < 3; q++) e[q] = (C.erde[q] + (C.weg[q] - C.erde[q]) * boden) * ton;
      // Fahrspuren hell und fest, dazwischen und in Mulden dunkler
      if (boden > 0.5 && spur < WEG_MAX) mal(e, 1 + 0.1 * weich(0.5, 0.2, Math.abs(spur - 0.95)) - 0.26 * weich(1.25, 1.9, m3 + 0.35 * n4) * weich(0.7, 0.3, Math.abs(spur - 0.95)));

      // unter Bäumen und Büschen
      const st = streu[k];
      if (st > 0) {
        const q = nadeln[k] > 0 ? C.nadel : LAUB, t = st * (nadeln[k] > 0 ? 0.62 : 0.42);
        zu(w, q, t);
        zu(e, q, t);
        halm *= 1 - st * 0.45;
        bloom = 0.5 - 0.5 * st;
      }
      halm *= 1 - weich(0.35, 0.85, kahl);

      // unter dem Pflaster Erde; am Rand fehlen Platten, dort wächst Gras herein
      let innen = -9;
      for (let q = 0; q < platz.length; q++) innen = Math.max(innen, Math.min(x - platz[q][0], platz[q][1] - x, z - platz[q][2], platz[q][3] - z));
      if (innen > -1.4) {
        kahl = Math.max(kahl, weich(-1.4, 0.3, innen + 0.25 * f1) * (innen > 1 ? 0.9 : eins(0.42 + 0.22 * f1)));
        halm = innen > 0 ? 0.8 : Math.max(halm, 0.78);
        bloom = 0.5;
      }

      // Felder: [Art] lavendel oder stoppeln, Reihen in x-Richtung
      for (let u = 0; u < fields.length; u++) {
        const h = fields[u];
        if (x < h[0] - 1 || x > h[1] + 1 || z < h[2] - 1 || z > h[3] + 1) continue;
        const [x0, x1, z0, z1, art, abstand] = h, d = Math.max(x0 - x, x - x1, z0 - z, z - z1);
        const lav = art === 'lavendel', f = weich(1, 0, d + 0.2 * n4 + 0.15 * f1);
        const reihe = Math.abs(((((z - z0) / abstand) % 1) + 1) % 1 - 0.5) * abstand;
        const mitte = weich(abstand * 0.36, abstand * 0.1, reihe + 0.04 * f1);
        const grund = lav ? [0.36, 0.27, 0.175] : [0.30, 0.215, 0.13], oben = lav ? [0.14, 0.125, 0.10] : [0.45, 0.36, 0.185];
        const q = grund.map((v, a) => (v * (1 - mitte) + oben[a] * mitte) * (1 + 0.07 * n3 + 0.06 * n4 + 0.06 * f1));
        zu(w, q, f);
        zu(e, q, f);
        kahl += ((lav ? 1 : 1 - 0.75 * mitte) - kahl) * f;
        halm += ((lav ? 0 : 0.8 * mitte) - halm) * f;
        // ganz trocken heißt hier: Stoppeln (gras.js)
        dry += (1 - dry) * f;
        bloom += (0.5 - bloom) * f;
      }

      // Strand: Übergang mit Büscheln, trockener Sand, Spülsäume aus Seegras, nasser Sand
      const ck = r > nah ? coast(Math.atan2(z, x)) : 999;
      const sand = weich(ck - 10, ck - 4, r + 1.1 * n3 + 0.5 * n4 + 0.45 * f1);
      let anteil = 0;
      if (sand > 0) {
        const alles = 1 - (1 - kahl) * (1 - sand), t = 1 + 0.035 * n3 + 0.04 * n4 + 0.03 * f1;
        anteil = sand / alles;
        zu(e, C.sand.map((v) => v * t), anteil);
        kahl = alles;
        dry = Math.max(dry, 0.55 + 0.3 * sand);
        halm = Math.max(halm * (1 - sand), 0.62 * weich(0.12, 0.45, sand) * weich(-0.1, 0.7, n3 + 0.4 * n4) * weich(ck - 1.5, ck - 4.5, r));
        bloom = 0.5;
        // jede Flut lässt eine Linie liegen: durchgehend, aber mal dichter und mal dünner
        for (let q = 0; q < 3; q++) {
          const quer = Math.abs(r - ck - 0.5 - 1.25 * q - 0.55 * lies(q & 1 ? G : F, x + 40 * q, z, 26));
          const breit = 0.2 + 0.16 * lies(F, z, x + 30 * q, 19);
          if (quer < 1.2) zu(e, C.tang, weich(breit + 0.28, breit * 0.4, quer + 0.13 * f1) * (0.78 - 0.17 * q) * weich(-1.5, 0.5, n4 + 0.6 * f2));
        }
        mal(e, 1 - 0.45 * weich(ck + 2.2, ck + 4.4, r + 0.25 * n3));
      }

      for (let q = 0; q < 3; q++) A[o + q] = SRGB[Math.max(0, Math.min(4095, ((w[q] + (e[q] - w[q]) * kahl) * 4095) | 0))];
      A[o + 3] = kahl * 255;
      B[o] = dry * 255;
      // Unter Kästen (Betonplatten, Häuser) heißt ganz trocken ohne Halme: hier liegt auch kein Stein (gras.js)
      if (nahe === 0) B[o] = 255;
      // unter und dicht an Kästen wächst nichts
      B[o + 1] = nahe < 0.2 ? 0 : eins(halm) * 255;
      B[o + 2] = eins(bloom) * 255;
      B[o + 3] = spur < WEG_MAX ? (spur / 5) * 255 : 204 + 51 * anteil;
    }
  };
  for (let j = 0; j < N; j++) zeile(j);
  return { A, B };
}
