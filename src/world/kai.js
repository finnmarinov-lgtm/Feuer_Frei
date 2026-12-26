import * as THREE from 'three';
import { FARBE, SRGB, laenge, lies, rauschen, weich } from './bodenkarte.js';
import { seeded } from './zufall.js';

// Belag der Häfen (26.12.2026), auf der Insel und auf der Karte "Hafen": gegossene Betonfelder mit Teerfugen, die
// Fahrwege aus altem Asphalt, an der Kaikante Decksteine. Wie bei der Bodenkarte wird alles Große beim Laden einmal gemalt (Ton der Felder, Öl, Reifenspuren, Rost,
// Risse, geflickte Gräben, Salz, hereingetragene Erde), hier mit gut 5 cm je Bildpunkt. Die Betontextur steuert nur das
// Korn aus der Nähe bei, die Fugen rechnet der Shader, sonst wären sie unscharf.

const gespiegelt = (list) => [...list, ...list.map(([x, z, ...rest]) => [-x, -z, ...rest])];
/**
 * flaeche [x0, x1, z0, z1], n Bildpunkte, feld Größe der Betonfelder (x, z), deck: davor und dahinter liegen Decksteine (z),
 * asphalt und flicken (geflickte Stellen darin) [x0, x1, z0, z1], graben zugeteerte Leitungsgräben, land: an den anderen
 * Seiten schließt Erde an, oel [x, z, Streuung (m), Zahl], rost [x, z], spuren der Reifen (Mitte als Punktfolge)
 */
export const KAI = {
  flaeche: [-28, 28, 72, 98], n: [1024, 476], feld: [4, 3.125], deck: [-1e3, 97], land: true, risse: 46,
  asphalt: [[-5.2, 12.4, 71, 83.6]], flicken: [[5.2, 7.9, 75.2, 77.3], [-3.6, -2.5, 72, 80.4], [8.8, 11.6, 80.2, 82]], graben: [[11.6, 12.3, 83.6, 97]],
  // vor den Toren und zwischen den Containern
  oel: [[-13, 90.5, 3.5, 9], [-13, 74, 2.5, 6], [6, 80, 6, 11], [9, 89, 5, 8], [20, 92, 5, 5], [-3, 95, 8, 5]],
  rost: [[-6.2, 84.6], [6.2, 84.7], [-6.1, 87.4], [6.2, 87.3], [21.7, 83.4], [24.3, 89.6], [0, 92.3], [6, 92.3], [-24, 88.4], [-6.2, 88.3]],
  spuren: [
    [[0, 72], [-1, 78], [-4.2, 82], [-9, 89], [-12.6, 91.4], [-13, 88]], [[2, 72], [5, 78], [10.5, 84], [13, 90], [12, 95], [4, 95.4], [-12, 94.4], [-26, 93.6]],
    [[-13, 76], [-12.6, 73.6], [-8, 73.2], [0, 74.6], [8, 73.8]], [[12, 95], [18, 93.4], [20, 88]],
  ],
};
/** Mole der Karte "Hafen": in der Mitte die Kranbahn aus Asphalt, zu beiden Seiten Beton */
export const MOLE = {
  flaeche: [-47, 47, -30, 30], n: [1024, 654], feld: [4.7, 58 / 14], deck: [-29, 29], land: false, risse: 90,
  asphalt: [[-48, 48, -9.4, 9.4]], flicken: [[-31, -26.5, 2.2, 5.4], [26.5, 31, -5.4, -2.2], [-12, -10.8, -9.4, 9.4], [15, 19.4, 5, 8], [-19.4, -15, -8, -5]],
  graben: [[-3.1, -2.2, 9.4, 29], [2.2, 3.1, -29, -9.4]],
  oel: gespiegelt([[-8, -16, 6, 9], [-20, -3, 9, 9], [-34, 0, 8, 7], [-24, 20, 8, 7], [-38, 22, 6, 5], [-6, 24, 8, 6]]),
  rost: gespiegelt([[-15, -19.6], [-22, 12], [-6.1, 12.4], [-31, 17], [-38.5, -13], [-12.4, 24.2], [-27, 26], [-3, -21.3], [-19, -12.6]]),
  spuren: [1, -1].flatMap((s) => [
    [[-46, 3], [-30, 4.6], [-12, 5.4], [6, 4.4], [24, 5.6], [46, 4]], [[-40, -4], [-31, -7], [-27, -13], [-28, -26], [-14, -27], [4, -26.6], [22, -27]],
    [[-10, 5], [-7.6, 11], [-9, 19], [-16, 26.6], [-34, 26.4]],
  ].map((pts) => pts.map(([x, z]) => [x * s, z * s]))),
};
/**
 * Lagerhalle: innen geschliffener Beton mit Schnittfugen, Fahrspuren der Stapler und aufgemalten Flächen (farbe [x0, x1, z0, z1,
 * Art]: 'gelb', 'weiss', 'schraffur'), davor Höfe aus Asphalt. ton: Farbstich des Betons, trocken: kein Wasser daneben
 */
export const HALLE = {
  flaeche: [-33, 33, -23, 23], n: [1280, 892], feld: [5.5, 5.75], deck: [-1e3, 1e3], land: false, trocken: true, risse: 46, ton: [0.94, 1.0, 1.1],
  asphalt: [[-40, -17.0, -30, 30], [17.0, 40, -30, 30]], flicken: gespiegelt([[-28, -25.4, -6, -2.6], [-21.4, -19.8, 3, 9]]).map(([a, b, c, d]) => [Math.min(a, b), Math.max(a, b), Math.min(c, d), Math.max(c, d)]),
  graben: [[-19.0, -18.5, -20, 20], [18.5, 19.0, -20, 20]],
  oel: gespiegelt([[-9, -14, 5, 9], [-13, 1, 3, 6], [-24, 10, 5, 9], [-26, -4, 4, 6], [-3, -10, 5, 6]]),
  rost: gespiegelt([[-22.2, -13.4], [-24.4, -13.4], [-28.6, 6.9], [-10.2, -5.2], [-4.2, -6.8]]),
  spuren: [1, -1].flatMap((s) => [
    [[-30, 0.4], [-22, 0.2], [-16, 0], [-10.5, -0.6], [-5.4, -3.8], [0, -4.2], [6, -3.9]], [[-19, -11.2], [-15, -11.2], [-10, -12.6], [-6, -9.4], [0, -9], [6, -11], [15, -11.4], [20, -11]],
    [[-28, 6], [-24, 4], [-20, -2], [-21, -9], [-17, -11.2]], [[-16, 0], [-15.6, 5], [-15.4, 9], [-11, 10], [-4, 9.4]],
  ].map((pts) => pts.map(([x, z]) => [x * s, z * s]))),
  farbe: gespiegelt([[-16.4, -14.6, -13, -9.5, 'schraffur'], [-16.4, -14.6, -1.8, 1.8, 'schraffur'], [-16.4, -14.6, 9.5, 13, 'schraffur'], [-29.9, -26.8, 6.4, 6.56, 'weiss'], [-26.9, -26.74, 6.4, 19.6, 'weiss'],
    [-25.2, -25.05, -19.9, -13, 'weiss'], [-21.6, -21.45, -19.9, -13, 'weiss'], [-26.6, -26.45, -20, -12, 'weiss']]).map(([a, b, c, d, k]) => [Math.min(a, b), Math.max(a, b), Math.min(c, d), Math.max(c, d), k]),
};
/** Kantenlänge der Betontextur (m) */
export const KORN = 2.2;
// Farben (linear)
const OEL = [0.045, 0.042, 0.038], ROST = [0.22, 0.105, 0.045], TEER = [0.064, 0.062, 0.059], SALZ = [0.42, 0.40, 0.36], MOOS = [0.13, 0.14, 0.07];

/** Werte für den Shader: Lage des Bildes, Ursprung und Größe der Felder, Decksteine */
export function kaiWerte({ flaeche: [x0, x1, z0, z1], feld, deck }) {
  return {
    uKaiLage: { value: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) },
    uKaiFeld: { value: new THREE.Vector4(x0, Math.max(z0, deck[0]), feld[0], feld[1]) },
    uKaiDeck: { value: new THREE.Vector2(deck[0] - 0.1, deck[1] + 0.1) },
  };
}

export const KAI_GLSL = /* glsl */ `
uniform sampler2D uKai;
uniform vec4 uKaiLage;
uniform vec4 uKaiFeld;
uniform vec2 uKaiDeck;
// korn: Helligkeit der Betontextur, im Mittel 1
vec3 kaiFarbe(vec2 p, float korn) {
  vec4 c = texture2D(uKai, (p - uKaiLage.xy) * uKaiLage.zw);
  vec2 breit = fwidth(p), d = abs(fract((p - uKaiFeld.xy) / uKaiFeld.zw + 0.5) - 0.5) * uKaiFeld.zw;
  // von weitem ist eine Fuge schmaler als ein Bildpunkt: dann nur noch anteilig dunkel
  vec2 fuge = (1.0 - smoothstep(vec2(0.012), vec2(0.018) + breit, d)) * min(vec2(1.0), 0.03 / breit);
  if (p.y < uKaiDeck.x || p.y > uKaiDeck.y) fuge = vec2(0.0);
  return mix(c.rgb * mix(1.0, korn, 0.85), vec3(0.045, 0.043, 0.04), max(fuge.x, fuge.y) * c.a * 0.85);
}`;

/** Bild des Hafenbodens: Farbe (sRGB), Alpha = hier gibt es Fugen */
export function kaiKarte(plan) {
  const [w, h] = plan.n, [x0, x1, z0, z1] = plan.flaeche, px = (x1 - x0) / w, FELD = plan.feld, [deck0, deck1] = plan.deck;
  const oz = Math.max(z0, deck0), { asphalt, flicken, graben, spuren, rost, land } = plan;
  const F = rauschen(81, [3, 6, 12, 24, 48]), G = rauschen(82, [3, 6, 12, 24, 48]), H = rauschen(83, [24, 48, 96, 128], 0.85);
  const r = seeded(815);
  // je Feld ein eigener Ton
  const nx = Math.ceil((x1 - x0) / FELD[0]) + 1, zahl = nx * (Math.ceil((z1 - z0) / FELD[1]) + 2);
  const ton = new Float32Array(zahl).map(() => r()), art = new Float32Array(zahl).map(() => r());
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
  for (let k = 0; k < plan.risse; k++) linie(x0 + r() * (x1 - x0), z0 + r() * (z1 - z0 - 1), r() * 6.3, 0.8 + 2.6 * r(), 0.55, 0.36);
  // der Asphalt ist netzartig gerissen
  for (const [a0, a1, b0, b1] of asphalt) for (let k = (a1 - a0) * (b1 - b0) * 0.24; k > 0; k--) linie(a0 + r() * (a1 - a0), b0 + r() * (b1 - b0), r() * 6.3, 0.4 + 1.5 * r(), 0.9, 0.34);
  // Ölflecken: [x, z, Halbmesser, Stärke]
  const oel = [];
  for (const [ox, oy, streu, wie] of plan.oel) {
    for (let k = 0; k < wie; k++) oel.push([ox + (r() - 0.5) * 2 * streu, oy + (r() - 0.5) * 1.4 * streu, 0.12 + 0.55 * r() * r(), 0.35 + 0.5 * r()]);
  }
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
  for (const [ox, oy, rad, stark] of oel) {
    feld(ox - rad * 1.6, ox + rad * 1.6, oy - rad * 1.6, oy + rad * 1.6, (k, x, z) => {
      const v = stark * weich(rad * 1.15, rad * 0.45, laenge(x - ox, z - oy) + rad * 0.34 * rand(x, z));
      schwarz[k] += (1 - schwarz[k]) * v;
    });
  }
  // Rost läuft unter den Containern heraus
  for (const [ox, oy] of rost) {
    feld(ox - 1.1, ox + 1.1, oy - 1.3, oy + 1.3, (k, x, z) => {
      rot[k] = Math.max(rot[k], 0.6 * weich(0.95, 0.1, laenge(x - ox, (z - oy) * 0.8) + 0.3 * rand(x, z)));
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
      const fx = (x - x0) / FELD[0], fz = (z - oz) / FELD[1], id = Math.max(0, Math.floor(fz)) * nx + Math.floor(fx);
      // Abstand zur Wasserkante
      const kante = z > deck1 || z < deck0, wasser = plan.trocken ? 99 : Math.min(z1 - z, deck0 > z0 ? z - z0 : 99);
      let fugen = 1;
      if (kante) {
        // Decksteine aus Granit, je 1,3 m lang
        const s = (x - x0) / 1.3, t = ton[Math.floor(s) % ton.length], d = Math.abs(s - Math.round(s)) * 1.3;
        c[0] = 0.33; c[1] = 0.315; c[2] = 0.29;
        mal((0.86 + 0.28 * t) * (1 + 0.05 * n3 + 0.08 * f1) * (1 - 0.6 * weich(0.05, 0.015, d)) * (1 - 0.35 * weich(0.25, 0, wasser)));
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
        if (plan.ton) for (let q = 0; q < 3; q++) c[q] *= plan.ton[q];
      }
      // Salz und Möwen an der Wasserseite, Feuchte und Moos an der Landseite
      zu(SALZ, 0.30 * weich(4.5, 0.5, wasser - 0.8 * n3) * weich(-0.4, 1.4, n2 + 0.5 * f1));
      if (land) zu(MOOS, 0.35 * weich(75, 72.4, z + 0.5 * n3) * weich(0.1, 1.3, n3 + 0.6 * f1));

      // Zufahrt aus Asphalt, mit der Säge gerade geschnitten, an den Rändern ausgebrochen
      let saum = -9;
      for (let u = 0; u < asphalt.length; u++) saum = Math.max(saum, Math.min(x - asphalt[u][0], asphalt[u][1] - x, z - asphalt[u][2], asphalt[u][3] - z) + 0.05 * n3 + 0.045 * f1);
      if (saum > -0.05) {
        const m = weich(-0.05, 0.03, saum), hell = weich(-0.8, 1.6, n2 + 0.6 * n1);
        zu([0.105 + 0.075 * hell, 0.10 + 0.068 * hell, 0.094 + 0.058 * hell], m);
        if (saum < 0.5) mal(1 - 0.16 * m * weich(0.5, 0, saum));
        mal(1 + m * (0.05 * n3 + 0.09 * f1));
        // geflickte Stellen: frischer, dunkler
        for (let u = 0; u < flicken.length; u++) {
          const a = flicken[u], q = Math.min(x - a[0], a[1] - x, z - a[2], a[3] - z) + 0.03 * f1;
          if (q > 0) zu(TEER, 0.85 * weich(0, 0.06, q));
          else if (q > -0.06) mal(0.7);
        }
        fugen *= 1 - m;
      }
      for (let u = 0; u < graben.length; u++) {
        const a = graben[u], q = Math.min(x - a[0], a[1] - x, z - a[2], a[3] - z) + 0.03 * f1 + 0.02 * n3;
        if (q <= 0) continue;
        zu(TEER, 0.8 * weich(0, 0.05, q));
        mal(1 + 0.08 * f1);
        fugen = 0;
      }

      // Reifen: dunkler Abrieb, unterbrochen
      const sp = spur[k] + 0.03 * n3;
      if (sp < 0.3) mal(1 - 0.30 * weich(0.24, 0.05, sp) * weich(-1.2, 0.8, n2 + 0.4 * f1));
      // gelbe Linie vor der Kante, abgelaufen
      const gelb = weich(0.075, 0.055, Math.abs(wasser - 1.8)) * weich(-0.5, 0.35, 0.8 * n3 + 0.8 * f1 + 0.4);
      if (gelb > 0) zu([0.50, 0.32, 0.045], 0.75 * gelb);
      // aufgemalte Flächen und Linien (Halle), von Rädern abgefahren
      if (plan.farbe) for (let u = 0; u < plan.farbe.length; u++) {
        const a = plan.farbe[u], q = Math.min(x - a[0], a[1] - x, z - a[2], a[3] - z) + 0.012 * f1;
        if (q < -0.02) continue;
        const da = weich(-0.02, 0.02, q) * weich(-1.0, 0.5, 0.7 * n3 + 0.7 * f1 + 0.5) * (sp < 0.3 ? 0.45 : 0.85);
        if (a[4] === 'schraffur') zu([0.52, 0.34, 0.045], da * Math.max(weich(0.16, 0.12, q), weich(0.03, 0.0, Math.abs((((x + z) / 0.9) % 1 + 1) % 1 - 0.5) - 0.2)));
        else zu(a[4] === 'gelb' ? [0.52, 0.34, 0.045] : [0.5, 0.49, 0.46], da);
      }
      if (schwarz[k]) zu(OEL, schwarz[k]);
      if (rot[k]) zu(ROST, rot[k]);
      if (riss[k]) mal(1 - riss[k]);
      // (nur auf der Insel) Erde vom Weg, hereingetragen und angeweht: So endet der Belag nicht wie abgeschnitten
      const innen = Math.min(x - x0, x1 - x, z - z0), staub = !land ? 0 : weich(2.1, -0.2, innen + 0.26 * n3 + 0.2 * n2 + 0.14 * f1);
      if (staub > 0) {
        mal(1 + staub * (0.06 * n3 + 0.05 * f1));
        zu(FARBE.weg, 0.94 * staub);
        fugen *= 1 - staub;
      }
      // auf der Zufahrt läuft die Fahrspur des Weges aus
      const weg = !land ? 0 : weich(6.5, 0, (z - z0) + 0.8 * n3 + 0.7 * n2) * weich(0.5, 0.15, Math.abs(Math.abs(x + 0.15 * n2) - 0.95) + 0.08 * f1);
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
