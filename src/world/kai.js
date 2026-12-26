import * as THREE from 'three';
import { FARBE, SRGB, laenge, lies, rauschen, weich } from './bodenkarte.js';
import { seeded } from './zufall.js';

// Belag des Hafens (26.12.2026): gegossene Betonfelder mit Teerfugen, vorn eine Zufahrt aus altem Asphalt, an der Kante
// Decksteine. Wie bei der Bodenkarte wird alles Große beim Laden einmal gemalt (Ton der Felder, Öl, Reifenspuren, Rost,
// Risse, geflickte Gräben, Salz, hereingetragene Erde), hier mit gut 5 cm je Bildpunkt. Die Betontextur steuert nur das
// Korn aus der Nähe bei, die Fugen rechnet der Shader, sonst wären sie unscharf.

/** Fläche [x0, x1, z0, z1] und Größe der Betonfelder (x, z); vor der Kaikante liegt ein Meter Decksteine */
export const KAI = [-28, 28, 72, 98];
const FELD = [4, 3.125];
/** Kantenlänge der Betontextur (m) */
export const KORN = 2.2;
// Zufahrt aus Asphalt [x0, x1, z0, z1]
const ASPHALT = [-5.2, 12.4, 72, 83.6];
const N = [1024, 476];
// geflickte Stellen im Asphalt [x0, x1, z0, z1]
const FLICKEN = [[5.2, 7.9, 75.2, 77.3], [-3.6, -2.5, 72, 80.4], [8.8, 11.6, 80.2, 82]];
// Farben (linear)
const OEL = [0.045, 0.042, 0.038], ROST = [0.22, 0.105, 0.045], TEER = [0.064, 0.062, 0.059], SALZ = [0.42, 0.40, 0.36], MOOS = [0.13, 0.14, 0.07];

const f = (v) => v.toFixed(6);
export const KAI_GLSL = /* glsl */ `
uniform sampler2D uKai;
// korn: Helligkeit der Betontextur, im Mittel 1
vec3 kaiFarbe(vec2 p, float korn) {
  vec4 c = texture2D(uKai, (p - vec2(${f(KAI[0])}, ${f(KAI[2])})) / vec2(${f(KAI[1] - KAI[0])}, ${f(KAI[3] - KAI[2])}));
  vec2 q = (p - vec2(${f(KAI[0])}, ${f(KAI[2])})) / vec2(${f(FELD[0])}, ${f(FELD[1])});
  vec2 breit = fwidth(p), d = abs(fract(q + 0.5) - 0.5) * vec2(${f(FELD[0])}, ${f(FELD[1])});
  // von weitem ist eine Fuge schmaler als ein Bildpunkt: dann nur noch anteilig dunkel
  vec2 fuge = (1.0 - smoothstep(vec2(0.012), vec2(0.018) + breit, d)) * min(vec2(1.0), 0.03 / breit);
  if (p.y > 97.1) fuge.x = 0.0;
  return mix(c.rgb * mix(1.0, korn, 0.85), vec3(0.045, 0.043, 0.04), max(fuge.x, fuge.y) * c.a * 0.85);
}`;

/** Bild des Hafenbodens: Farbe (sRGB), Alpha = hier gibt es Fugen */
export function kaiKarte() {
  const [w, h] = N, [x0, x1, z0, z1] = KAI, px = (x1 - x0) / w;
  const F = rauschen(81, [3, 6, 12, 24, 48]), G = rauschen(82, [3, 6, 12, 24, 48]), H = rauschen(83, [24, 48, 96, 128], 0.85);
  const r = seeded(815);
  // je Feld ein eigener Ton
  const nx = Math.ceil((x1 - x0) / FELD[0]) + 1, ton = new Float32Array(nx * 12).map(() => r()), art = new Float32Array(nx * 12).map(() => r());
  // Risse und Kratzer: dünne Linien, vorab in ein eigenes Feld gezeichnet
  const riss = new Float32Array(w * h);
  const linie = (x, z, a, lang, krumm, stark) => {
    for (let s = 0; s < lang; s += px * 0.6) {
      a += (r() - 0.5) * krumm;
      if (r() < 0.01) a += (r() - 0.5) * 1.6;
      x += Math.cos(a) * px * 0.6;
      z += Math.sin(a) * px * 0.6;
      const i = Math.floor((x - x0) / px), j = Math.floor((z - z0) / px);
      if (i >= 0 && j >= 0 && i < w && j < h) riss[j * w + i] = Math.max(riss[j * w + i], stark * (0.6 + 0.4 * r()));
    }
  };
  for (let k = 0; k < 46; k++) linie(x0 + r() * (x1 - x0), z0 + r() * 25, r() * 6.3, 0.8 + 2.6 * r(), 0.55, 0.36);
  // der Asphalt ist netzartig gerissen
  for (let k = 0; k < 52; k++) linie(ASPHALT[0] + r() * (ASPHALT[1] - ASPHALT[0]), ASPHALT[2] + r() * 11, r() * 6.3, 0.4 + 1.5 * r(), 0.9, 0.34);
  // Ölflecken: [x, z, Halbmesser, Stärke], gehäuft vor den Toren und zwischen den Containern
  const oel = [];
  for (const [ox, oz, streu, zahl] of [[-13, 90.5, 3.5, 9], [-13, 74, 2.5, 6], [6, 80, 6, 11], [9, 89, 5, 8], [20, 92, 5, 5], [-3, 95, 8, 5]]) {
    for (let k = 0; k < zahl; k++) oel.push([ox + (r() - 0.5) * 2 * streu, oz + (r() - 0.5) * 1.4 * streu, 0.12 + 0.55 * r() * r(), 0.35 + 0.5 * r()]);
  }
  // Rost läuft unter den Containern heraus
  const rost = [[-6.2, 84.6], [6.2, 84.7], [-6.1, 87.4], [6.2, 87.3], [21.7, 83.4], [24.3, 89.6], [0, 92.3], [6, 92.3], [-24, 88.4], [-6.2, 88.3]];
  // Reifenspuren: Mitte der Fahrspur als Punktfolge
  const spuren = [
    [[0, 72], [-1, 78], [-4.2, 82], [-9, 89], [-12.6, 91.4], [-13, 88]], [[2, 72], [5, 78], [10.5, 84], [13, 90], [12, 95], [4, 95.4], [-12, 94.4], [-26, 93.6]],
    [[-13, 76], [-12.6, 73.6], [-8, 73.2], [0, 74.6], [8, 73.8]], [[12, 95], [18, 93.4], [20, 88]],
  ];
  // fn(k, x, z) für alle Bildpunkte in einem Rechteck: Einzelnes wird vorab nur dort gezeichnet, wo es liegt
  const feld = (ax, bx, az, bz, fn) => {
    const i0 = Math.max(0, Math.floor((ax - x0) / px)), i1 = Math.min(w - 1, Math.floor((bx - x0) / px));
    const j0 = Math.max(0, Math.floor((az - z0) / px)), j1 = Math.min(h - 1, Math.floor((bz - z0) / px));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * w + i, x0 + (i + 0.5) * px, z0 + (j + 0.5) * px);
  };
  // Abstand zur Reifenspur, Stärke von Öl und Rost
  const spur = new Float32Array(w * h).fill(9), schwarz = new Float32Array(w * h), rot = new Float32Array(w * h);
  for (const pts of spuren) {
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, az] = pts[s], [bx, bz] = pts[s + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      feld(Math.min(ax, bx) - 1.3, Math.max(ax, bx) + 1.3, Math.min(az, bz) - 1.3, Math.max(az, bz) + 1.3, (k, x, z) => {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const d = Math.abs(laenge(ax + dx * t - x, az + dz * t - z) - 0.86);
        if (d < spur[k]) spur[k] = d;
      });
    }
  }
  const rand = (x, z) => 0.6 * lies(F, z, x, 4.1) + 0.5 * lies(H, x, z, 13);
  for (const [ox, oz, rad, stark] of oel) {
    feld(ox - rad * 1.6, ox + rad * 1.6, oz - rad * 1.6, oz + rad * 1.6, (k, x, z) => {
      const v = stark * weich(rad * 1.15, rad * 0.45, laenge(x - ox, z - oz) + rad * 0.34 * rand(x, z));
      schwarz[k] += (1 - schwarz[k]) * v;
    });
  }
  for (const [ox, oz] of rost) {
    feld(ox - 1.1, ox + 1.1, oz - 1.3, oz + 1.3, (k, x, z) => {
      rot[k] = Math.max(rot[k], 0.6 * weich(0.95, 0.1, laenge(x - ox, (z - oz) * 0.8) + 0.3 * rand(x, z)));
    });
  }

  const out = new Uint8Array(w * h * 4), c = [0, 0, 0];
  const zu = (q, t) => { for (let i = 0; i < 3; i++) c[i] += (q[i] - c[i]) * t; };
  const mal = (t) => { c[0] *= t; c[1] *= t; c[2] *= t; };
  // eine Zeile je Aufruf, das ist deutlich schneller als eine große Schleife (bodenkarte.js)
  const zeile = (j) => {
    const z = z0 + (j + 0.5) * px;
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * px, k = j * w + i;
      const n1 = lies(F, x, z, 38), n2 = lies(G, 0.8 * x + 0.6 * z, 0.8 * z - 0.6 * x, 13), n3 = lies(F, z, x, 4.1), f1 = lies(H, x, z, 13);
      const fx = (x - x0) / FELD[0], fz = (z - z0) / FELD[1], id = Math.floor(fz) * nx + Math.floor(fx);
      const kante = z > 97;
      let fugen = 1;
      if (kante) {
        // Decksteine aus Granit, je 1,3 m lang
        const s = (x - x0) / 1.3, t = ton[Math.floor(s) % ton.length], d = Math.abs(s - Math.round(s)) * 1.3;
        c[0] = 0.33; c[1] = 0.315; c[2] = 0.29;
        mal((0.86 + 0.28 * t) * (1 + 0.05 * n3 + 0.08 * f1) * (1 - 0.6 * weich(0.05, 0.015, d)) * (1 - 0.35 * weich(97.75, 98, z)));
      } else {
        const t = ton[id], a = art[id];
        c[0] = 0.305; c[1] = 0.28; c[2] = 0.236;
        // manche Felder sind neu gegossen (heller, kühler), andere alt und dunkel
        if (a < 0.13) { c[0] = 0.375; c[1] = 0.362; c[2] = 0.33; } else if (a > 0.86) { c[0] = 0.235; c[1] = 0.21; c[2] = 0.172; }
        // Schmutz sammelt sich an den Fugen
        const dx = Math.abs(fx - Math.round(fx)) * FELD[0], dz = Math.abs(fz - Math.round(fz)) * FELD[1], d = Math.min(dx, dz);
        mal((0.90 + 0.20 * t) * (1 - weich(0.16, 0.01, d) * (0.16 + 0.07 * n3) - 0.10 * weich(0.8, 0.1, d + 0.12 * n3)));
        // abgebrochene Ecken, dort liegt Kies
        const ecke = dx + dz + 0.10 * f1;
        if (ecke < 0.34 && art[(id * 7 + (fx % 1 > 0.5 ? 3 : 1)) % art.length] < 0.3) zu(FARBE.erde, 0.8 * weich(0.34, 0.2, ecke));
        mal(1 + 0.09 * n1 + 0.10 * n2 + 0.07 * n3 + 0.05 * f1);
      }
      // Salz und Möwen an der Wasserseite, Feuchte und Moos an der Landseite
      zu(SALZ, 0.30 * weich(93.5, 97.5, z + 0.8 * n3) * weich(-0.4, 1.4, n2 + 0.5 * f1));
      zu(MOOS, 0.35 * weich(75, 72.4, z + 0.5 * n3) * weich(0.1, 1.3, n3 + 0.6 * f1));

      // Zufahrt aus Asphalt, mit der Säge gerade geschnitten, an den Rändern ausgebrochen
      const saum = Math.min(x - ASPHALT[0], ASPHALT[1] - x, ASPHALT[3] - z) + 0.05 * n3 + 0.045 * f1;
      if (saum > -0.05) {
        const m = weich(-0.05, 0.03, saum), hell = weich(-0.8, 1.6, n2 + 0.6 * n1);
        zu([0.105 + 0.075 * hell, 0.10 + 0.068 * hell, 0.094 + 0.058 * hell], m);
        if (saum < 0.5) mal(1 - 0.16 * m * weich(0.5, 0, saum));
        mal(1 + m * (0.05 * n3 + 0.09 * f1));
        // geflickte Stellen: frischer, dunkler
        for (let u = 0; u < FLICKEN.length; u++) {
          const a = FLICKEN[u], q = Math.min(x - a[0], a[1] - x, z - a[2], a[3] - z) + 0.03 * f1;
          if (q > 0) zu(TEER, 0.85 * weich(0, 0.06, q));
          else if (q > -0.06) mal(0.7);
        }
        fugen *= 1 - m;
      }
      // zugeteerter Leitungsgraben vom Büro zur Kaikante
      const graben = Math.min(x - 11.6, 12.3 - x, z - 83.6, 97 - z) + 0.03 * f1 + 0.02 * n3;
      if (graben > 0) {
        zu(TEER, 0.8 * weich(0, 0.05, graben));
        mal(1 + 0.08 * f1);
        fugen = 0;
      }

      // Reifen: dunkler Abrieb, unterbrochen
      const sp = spur[k] + 0.03 * n3;
      if (sp < 0.3) mal(1 - 0.30 * weich(0.24, 0.05, sp) * weich(-1.2, 0.8, n2 + 0.4 * f1));
      // gelbe Linie vor der Kante, abgelaufen
      const gelb = weich(0.075, 0.055, Math.abs(z - 96.2)) * weich(-0.5, 0.35, 0.8 * n3 + 0.8 * f1 + 0.4);
      if (gelb > 0) zu([0.50, 0.32, 0.045], 0.75 * gelb);
      if (schwarz[k]) zu(OEL, schwarz[k]);
      if (rot[k]) zu(ROST, rot[k]);
      if (riss[k]) mal(1 - riss[k]);
      // Erde vom Weg, hereingetragen und angeweht: So endet der Belag nicht wie abgeschnitten
      const innen = Math.min(x - x0, x1 - x, z - z0), staub = weich(2.1, -0.2, innen + 0.26 * n3 + 0.2 * n2 + 0.14 * f1);
      if (staub > 0) {
        mal(1 + staub * (0.06 * n3 + 0.05 * f1));
        zu(FARBE.weg, 0.94 * staub);
        fugen *= 1 - staub;
      }
      // auf der Zufahrt läuft die Fahrspur des Weges aus
      const weg = weich(6.5, 0, (z - z0) + 0.8 * n3 + 0.7 * n2) * weich(0.5, 0.15, Math.abs(Math.abs(x + 0.15 * n2) - 0.95) + 0.08 * f1);
      if (weg > 0) zu(FARBE.weg, 0.6 * weg);

      const o = k * 4;
      for (let q = 0; q < 3; q++) {
        out[o + q] = SRGB[Math.max(0, Math.min(4095, (c[q] * 4095) | 0))];
      }
      out[o + 3] = 255 * fugen;
    }
  };
  for (let j = 0; j < h; j++) zeile(j);
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
