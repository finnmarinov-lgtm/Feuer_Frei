import { auxNach, bahn, balken, flaeche, kasten, mal, seite, tafel } from './hausbau.js';
import { wandlampe } from './hafenbau.js';
import { DUNKEL, STAHL, WEISS, ZINK, doppelt, fachwerk, klotz, rad, rohr, seecontainer, sickenblech, stapler, ware } from './stahlbau.js';

// Lagerhalle: Stahlbau aus Stützen, Fachwerkbindern und Pfetten, Wände und Dach aus Blech mit Sicken, dazu Leitungen, Tore,
// Ware und die beiden Höfe. Die Kästen in map.js tragen weiter Kollision, Radar und Schattierung (dort form: LEER). Was hier
// unter 2,2 m vorsteht, bleibt über dem Betonsockel (15 cm) oder ist nur wenige Zentimeter dick.

const AUSSEN = [0.47, 0.53, 0.58], INNEN = [0.66, 0.68, 0.67], DACH = [0.62, 0.63, 0.62], TRAG = [0.2, 0.3, 0.38], ROHR = [0.55, 0.06, 0.045], GELB = [0.7, 0.42, 0.045];
// saubere Zeile im Bild der ganzen Seiten (blender/arenen.py, makro)
const V0 = 0.0016, V1 = 0.125 - 0.0016;

/** Blechwand auf einer Seite: Sicken an der Welt ausgerichtet, Rost und Schmutz über die ganze Höhe */
function blechwand(K, F, y0, y1, loecher, col, u0 = 0, u1 = F.len) {
  const teile = [];
  for (let u = 6; u < F.len; u += 6) teile.push(u);
  const hin = (u) => { const q = (u / 12) % 2; return q > 1 ? 2 - q : q; };
  flaeche(K, F, u0, u1, y0, y1, loecher, { farbe: () => col, schaden: (u, y) => [hin(u), V0 + ((y - y0) / (y1 - y0)) * (V1 - V0)], su: teile, kachel: 2.8 });
}

export function halleBauen(arena) {
  const M = arena.byMat;
  const acc = (key) => (M[key] ||= { pos: [], nrm: [], uv: [], col: [], idx: [] });
  const K = acc('kasten'), T = acc('bau'), Z = acc('bau_fein');
  K.aux ||= [];
  auxNach(K);
  doppelt(M, () => {
    laengswand(K, T, Z);
    giebel(K, T, Z);
    regale(T);
    hof(K, T);
    steg(T);
    stapler(T, -9.2, -14.2);
  });
  dach(K, T);
  buero(K, T);
}

/** Südwand (die Nordwand ist ihr Gegenstück): Stützen, Riegel, Verbände, Fensterband, Trasse, Lüftung */
function laengswand(K, T, Z) {
  const R = { x0: -17.3, x1: 17.3, z0: 20, z1: 21 }, A = seite(R, 's'), I = seite(R, 'n'), P = I.p, U = (x) => I.u(x, 20);
  blechwand(K, A, 0, 9.3, [], AUSSEN);
  blechwand(K, I, 1.1, 9, [], INNEN, U(16.7), U(-16.7));
  bahn(T, 'platte', A.len, (s, t) => A.p(s, 9.3, 0.04 - t * 1.04), mal(STAHL, 0.9));
  bahn(T, 'holm', A.len, (s, t) => A.p(s, 9.02 + t * 0.28, 0.04), mal(AUSSEN, 0.6), { skala: 2 });
  for (const x of [-14, -7, 0, 7, 14]) {
    const u = U(x);
    balken(T, 'platte', P(u, 1.1, 0.075), P(u, 7.9, 0.075), 0.3, 0.15, TRAG, { enden: false });
    kasten(T, 'lackb', I, u - 0.2, u + 0.2, 1.1, 1.13, 0, 0.15, mal(TRAG, 0.8), 'h');
    // Knagge unter dem Binder
    balken(T, 'platte', P(u, 6.6, 0.12), P(u, 7.95, 1.4), 0.2, 0.2, TRAG);
    if (x === -7 || x === 14) tafel(T, 'feuer', [P(u - 0.17, 1.2, 0.156), P(u + 0.18, 1.2, 0.156), P(u + 0.18, 2.1, 0.156), P(u - 0.17, 2.1, 0.156)], [1, 1, 1]);
  }
  for (const y of [3.45, 5.7, 8.0]) balken(T, 'platte', P(U(16.7), y, 0.05), P(U(-16.7), y, 0.05), 0.1, 0.18, TRAG, { enden: false, skala: 1.5 });
  // Verbände in den Randfeldern: gekreuzte Rundstähle
  for (const x of [-14, 7]) for (const [a, b] of [[x + 0.15, x + 6.85], [x + 6.85, x + 0.15]]) balken(Z, 'lackb', P(U(a), 1.25, 0.1), P(U(b), 7.9, 0.1), 0.035, 0.035, mal(TRAG, 1.2), { enden: false, skala: 5 });
  // Fensterband innen und außen
  for (const x of [-10.5, -3.5, 3.5, 10.5]) for (const q of [-1.62, 0, 1.62]) {
    for (const F of [I, A]) {
      const u = F.u(x + q, 0), p = F.p;
      tafel(T, 'fenster_b', [p(u - 0.8, 6.35, 0.03), p(u + 0.8, 6.35, 0.03), p(u + 0.8, 7.55, 0.03), p(u - 0.8, 7.55, 0.03)], [0.7, 0.71, 0.71], { aus: [0.02, 0.45, 0.98, 0.98] });
    }
  }
  // Kabeltrasse mit Auslegern, Schaltschrank, Leerrohre
  bahn(T, 'trasse', 33.4, (s, t) => P(U(16.7) + s, 5.02 + t * 0.3, 0.34), [1, 1, 1]);
  bahn(T, 'lackb', 33.4, (s, t) => P(U(16.7) + s, 5.02, 0.02 + t * 0.32), ZINK, { skala: 5 });
  for (let x = -16; x <= 16; x += 2) kasten(Z, 'lackb', I, U(x) - 0.02, U(x) + 0.02, 4.94, 5.02, 0, 0.36, mal(ZINK, 0.7), 'h');
  for (const x of [-1.6, 10.2]) {
    const u = U(x);
    kasten(T, 'schalt', I, u - 0.4, u + 0.4, 1.14, 2.34, 0, 0.14, [0.6, 0.61, 0.6], 'h');
    for (const q of [-0.2, 0, 0.2]) rohr(Z, P(u + q, 2.34, 0.06), P(u + q, 5.05, 0.06), 0.022, ZINK, { n: 5 });
  }
  // Lüftungsrohr mit Auslässen, hängt an den Bindern
  rohr(T, [-16.4, 6.95, 18.5], [16.4, 6.95, 18.5], 0.36, ZINK, { n: 12, name: 'platte', skala: 0.7 });
  for (let x = -15; x <= 15; x += 3.75) {
    rohr(T, [x, 6.95, 18.5], [x + 0.06, 6.95, 18.5], 0.385, mal(ZINK, 0.85), { n: 12 });
    kasten(T, 'lackb', seite({ x0: x + 0.7, x1: x + 1.3, z0: 18.3, z1: 18.54 }, 'n'), 0, 0.6, 6.7, 6.95, 0, 0.18, mal(ZINK, 0.7), 'h');
  }
  for (const x of [-14, -7, 0, 7, 14]) balken(Z, 'lackb', [x, 7.3, 18.5], [x, 8.1, 18.5], 0.03, 0.03, DUNKEL, { enden: false });
  // Löschwasserleitung mit Sprinklern
  rohr(T, [-16.6, 7.55, 13.4], [16.6, 7.55, 13.4], 0.055, ROHR, { n: 7 });
  for (let x = -15; x <= 15; x += 3) balken(Z, 'lackb', [x, 7.5, 13.4], [x, 7.36, 13.4], 0.03, 0.03, ZINK);
  // Regenrohre außen
  for (const x of [-16.6, -5.6, 5.6, 16.6]) rohr(Z, [x, 0.05, 21.08], [x, 9.0, 21.08], 0.06, mal(AUSSEN, 0.8), { n: 6 });
}

/** westliche Stirnwand mit den drei Toren, von beiden Seiten */
function giebel(K, T, Z) {
  const R = { x0: -17.3, x1: -16.7, z0: -20, z1: 20 }, A = seite(R, 'w'), I = seite(R, 'e');
  const TORE = [[-13, -9.5], [-1.8, 1.8], [9.5, 13]];
  const ZARGE = mal(ZINK, 0.62), KASTEN = [0.5, 0.53, 0.55];
  for (const [z0, z1] of TORE) {
    for (const [z, k] of [[z0, 1], [z1, -1]]) {
      const quer = (p, q) => (k > 0 ? [z + p, z + q] : [z - q, z - p]);
      // Zarge aus Stahl über dem gelben Anfahrschutz, davor die Schiene, in der das Rolltor läuft
      klotz(T, [-17.39, -16.61, 1.28, 4.32, ...quer(-0.12, 0.02)], ZARGE, 'platte', 'u');
      for (const x of [-17.11, -16.95]) klotz(T, [x, x + 0.06, 0.01, 4.2, ...quer(0.02, 0.085)], STAHL, 'lackb', 'u');
    }
    // Schwelle: Stahlplatte über dem Wechsel von Asphalt zu Beton, davor die Regenrinne
    klotz(T, [-17.4, -16.6, 0, 0.014, z0 + 0.04, z1 - 0.04], [0.1, 0.105, 0.11], 'platte', 'u');
    tafel(T, 'rolltor', [[-17.72, 0.013, z1 - 0.02], [-17.5, 0.013, z1 - 0.02], [-17.5, 0.013, z0 + 0.02], [-17.72, 0.013, z0 + 0.02]], [0.045, 0.048, 0.05]);
  }
  for (const [F, col, x] of [[A, AUSSEN, -17.3], [I, INNEN, -16.7]]) {
    const L = TORE.map(([a, b]) => [F.u(x, a), F.u(x, b)].sort((p, q) => p - q)).map(([a, b]) => [a, b, 0, 4.2]);
    const P = F.p, aussen = F === A;
    blechwand(K, F, 1.1, 9.2, L.map(([a, b, , d]) => [a, b, 1.1, d]), col);
    for (const [a, b] of L) {
      // Rolltor: Lamellen, Gummikante, Kasten über der Öffnung (innen), Rahmen
      const n = 2, q = (b - a) / n;
      for (let i = 0; i < n; i++) tafel(T, 'rolltor', [P(a + i * q, 3.0, -0.18), P(a + (i + 1) * q, 3.0, -0.18), P(a + (i + 1) * q, 4.24, -0.18), P(a + i * q, 4.24, -0.18)], [0.2, 0.27, 0.36]);
      if (aussen) {
        bahn(T, 'lackb', b - a, (s, t) => P(a + s, 3.0, -0.42 + t * 0.24), DUNKEL);
        bahn(T, 'platte', b - a, (s, t) => P(a + s, 4.2, -0.6 + t * 0.6), STAHL);
      }
      bahn(T, 'warn', b - a, (s, t) => P(a + s, 3.0 + t * 0.12, -0.175), [1, 1, 1], { t1: 0.4 });
      if (aussen) {
        kasten(T, 'platte', F, a - 0.3, b + 0.3, 4.35, 4.45, 0, 0.9, mal(AUSSEN, 0.55), 'h');
        for (const u of [a - 0.15, b + 0.15]) balken(Z, 'lackb', P(u, 5.15, 0), P(u, 4.45, 0.85), 0.03, 0.03, STAHL, { enden: false });
        for (const u of [a - 0.9, b + 0.9]) wandlampe(T, F, u, 4.9);
      } else {
        // Rollkasten: schließt oben an die Öffnung an, daneben der Motor und unten der Schalter
        kasten(T, 'platte', F, a - 0.2, b + 0.2, 4.2, 4.96, 0, 0.6, KASTEN, 'h');
        for (const u of [a - 0.24, b + 0.2]) kasten(T, 'lackb', F, u, u + 0.04, 4.14, 5.02, 0, 0.66, STAHL, 'h');
        kasten(T, 'lackb', F, b + 0.24, b + 0.56, 4.36, 4.78, 0.1, 0.44, mal(GELB, 0.8), '');
        kasten(T, 'lackb', F, b + 0.42, b + 0.62, 1.32, 1.66, 0.04, 0.16, GELB, 'h');
        kasten(Z, 'lackb', F, b + 0.5, b + 0.54, 1.66, 4.36, 0.04, 0.08, STAHL, 'h');
      }
      // Warnstreifen auf dem Anfahrschutz (er selbst steht in map.js)
      for (const u of [a - 0.05, b + 0.05]) {
        const w = 0.125, h = 1.2, s = [u - 0.09, u + 0.09];
        tafel(T, 'warn', [P(s[0], 0.05, w), P(s[1], 0.05, w), P(s[1], 0.05 + h, w), P(s[0], 0.05 + h, w)], [1, 1, 1], { aus: [0, 0, 0.15, 1] });
      }
    }
    const [a, b] = [L[1][0], L[1][1]], m = (a + b) / 2;
    tafel(T, 'schild', [P(m - 2.0, 5.55, 0.05), P(m + 2.0, 5.55, 0.05), P(m + 2.0, 6.05, 0.05), P(m - 2.0, 6.05, 0.05)], [1, 1, 1], { aus: [0, 0, 1, 0.25] });
    kasten(T, 'lackb', F, m - 2.06, m + 2.06, 5.49, 6.11, 0, 0.045, STAHL, 'h');
    if (aussen) {
      bahn(T, 'holm', F.len, (s, t) => P(s, 8.95 + t * 0.32, 0.05), mal(AUSSEN, 0.6), { skala: 2 });
      // Tropfblech auf dem Sockel, nur neben den Toren: bis 01.01.2027 lief es quer durch die Öffnungen
      const kanten = [0, ...L.flatMap(([a, b]) => [a - 0.14, b + 0.14]).sort((p, q) => p - q), F.len];
      for (let i = 0; i < kanten.length; i += 2) bahn(T, 'holm', kanten[i + 1] - kanten[i], (s, t) => P(kanten[i] + s, 1.1 + t * 0.06, 0.085 - t * 0.08), mal(AUSSEN, 0.6), { skala: 2 });
      for (const z of [-19.3, -7.2, 7.2, 19.3]) rohr(Z, P(F.u(x, z), 0.05, 0.14), P(F.u(x, z), 9.0, 0.14), 0.055, mal(AUSSEN, 0.8), { n: 6 });
      // Lüftungsgitter im Giebel
      for (const z of [-15.5, 15.5]) kasten(T, 'rolltor', F, F.u(x, z) - 0.8, F.u(x, z) + 0.8, 6.6, 7.6, 0, 0.06, mal(AUSSEN, 0.8), 'h');
    } else {
      for (const z of [-18.2, -14.2, -8.4, -3.0, 3.0, 8.4, 14.2, 18.2]) balken(T, 'platte', P(F.u(x, z), 1.1, 0.04), P(F.u(x, z), 9.0, 0.04), 0.22, 0.08, TRAG, { enden: false });
      for (const y of [5.25, 7.4]) balken(T, 'platte', P(0.1, y, 0.05), P(F.len - 0.1, y, 0.05), 0.1, 0.2, TRAG, { enden: false, skala: 1.5 });
    }
  }
}

/** Dach: Blech von oben und unten, Fachwerkbinder, Pfetten, Sprossen in den offenen Lichtbändern */
function dach(K, T) {
  const blech = (x0, x1, z0, z1) => {
    const B = x1 - x0, H = z1 - z0, m = [0, V0, B / 40, V1];
    sickenblech(K, [[x0, 9.3, z1], [x1, 9.3, z1], [x1, 9.3, z0], [x0, 9.3, z0]], B, H, mal(DACH, 0.7), m);
    sickenblech(K, [[x0, 9, z0], [x1, 9, z0], [x1, 9, z1], [x0, 9, z1]], B, H, DACH, m);
    const F = { x0, x1, z0, z1 };
    for (const s of ['n', 's', 'w', 'e']) {
      const S = seite(F, s);
      if (S.len > 1) bahn(T, 'holm', S.len, (q, t) => S.p(q, 9 + t * 0.3, 0.004), mal(STAHL, 1.1), { skala: 2 });
    }
  };
  for (const [z0, z1] of [[-20, -12], [-9, -1.5], [1.5, 9], [12, 20]]) blech(-17.4, 17.4, z0, z1);
  for (const [z0, z1] of [[-12, -9], [-1.5, 1.5], [9, 12]]) { blech(-17.4, -15, z0, z1); blech(15, 17.4, z0, z1); }
  for (const x of [-14, -7, 0, 7, 14]) fachwerk(T, [x, 7.88, -19.9], [x, 7.88, 19.9], 1.0, 2.2, TRAG, { gurt: 0.2, stab: 0.09 });
  // Pfetten
  for (const z of [-19.4, -17.2, -14.8, -12.12, -8.88, -6.4, -4, -1.62, 1.62, 4, 6.4, 8.88, 12.12, 14.8, 17.2, 19.4]) balken(T, 'platte', [-16.7, 8.93, z], [16.7, 8.93, z], 0.1, 0.14, mal(TRAG, 1.1), { enden: false, skala: 1.6, seiten: [1, 1, 0, 1] });
  // Sprossen der Lichtbänder: ihr Schatten teilt die Sonnenflecken auf dem Boden
  for (const m of [-10.5, 0, 10.5]) {
    for (let x = -13.5; x <= 13.5; x += 1.5) if (Math.abs(x % 7) > 0.1) balken(T, 'lackb', [x, 9.12, m - 1.5], [x, 9.12, m + 1.5], 0.06, 0.1, mal(STAHL, 1.3), { enden: false });
    balken(T, 'lackb', [-15, 9.16, m], [15, 9.16, m], 0.08, 0.1, mal(STAHL, 1.3), { enden: false, skala: 5 });
  }
}

/** Ware in den leeren Fächern (die Regale sind für Kugeln und Blicke ohnehin zu), Verbände an den Stirnseiten */
function regale(T) {
  const S = [-6.45, -5.55], N = [5.55, 6.45];
  for (const [x0, x1, y, h, [z0, z1], art] of [
    [-12.2, -10.4, 1.59, 0.95, S, 'karton'], [-8.1, -6.1, 1.59, 1.0, S, 'wickel'], [-6.4, -4.4, 3.14, 0.75, S, 'karton'],
    [-14.3, -13.1, 1.59, 0.9, N, 'karton'], [-9.8, -8.55, 1.59, 0.95, N, 'wickel'], [-8.3, -6.8, 3.14, 0.72, N, 'karton'],
  ]) ware(T, [x0, x1, y, y + h, z0, z1], art);
  for (const [x0, x1, z0, z1] of [[-14.5, -10, -6.6, -5.4], [-8.4, -4, -6.6, -5.4], [-14.5, -11.6, 5.4, 6.6], [-10, -6.5, 5.4, 6.6]]) {
    for (const x of [x0 + 0.04, x1 - 0.04]) for (let i = 0; i < 4; i++) {
      const y0 = 0.15 + i, a = i % 2 ? z1 - 0.07 : z0 + 0.07, b = i % 2 ? z0 + 0.07 : z1 - 0.07;
      balken(T, 'lackb', [x, y0, a], [x, y0 + 0.95, b], 0.03, 0.04, [0.13, 0.27, 0.5], { enden: false });
    }
  }
}

/** Laufsteg: Träger unter der Platte, Warnkante, Fußplatten der Stützen */
function steg(T) {
  bahn(T, 'warn', 8.7, (s, t) => [-8 - s, 2.9 + t * 0.3, 16.192], [1, 1, 1]);
  for (const x of [-16.35, -12.3, -8.35]) {
    balken(T, 'platte', [x, 2.78, 16.4], [x, 2.78, 19.9], 0.2, 0.24, TRAG);
    klotz(T, [x - 0.22, x + 0.22, 0, 0.025, 16.23, 16.67], STAHL);
  }
}

/** Bürocontainer in der Mitte */
function buero(K, T) {
  const R = { x0: -3, x1: 3, z0: -2.4, z1: 2.4 }, W = [0.78, 0.78, 0.75], B = [0.12, 0.22, 0.36];
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s), P = F.p, L = F.len;
    sickenblech(K, [P(0, 0, 0), P(L, 0, 0), P(L, 3, 0), P(0, 3, 0)], L, 3, W, [0.1, V0, 0.1 + L / 12, V1]);
    for (const [a, b] of [[-0.03, 0.14], [L - 0.14, L + 0.03]]) bahn(T, 'lackb', 3, (q, t) => P(a + t * (b - a), q, 0.03), B, { hoch: true, skala: 4 });
    for (const [y, h] of [[0, 0.16], [2.82, 0.18]]) bahn(T, 'holm', L - 0.28, (q, t) => P(0.14 + q, y + t * h, 0.025), B, { skala: 2 });
    if (s === 'n' || s === 's') {
      for (const x of [-1.6, 1.6]) {
        const u = F.u(x, 0);
        tafel(T, 'fenster_b', [P(u - 0.66, 1.05, 0.035), P(u + 0.66, 1.05, 0.035), P(u + 0.66, 2.15, 0.035), P(u - 0.66, 2.15, 0.035)], [0.75, 0.76, 0.76]);
        kasten(T, 'lackb', F, u - 0.72, u + 0.72, 1.0, 1.05, 0, 0.06, B, 'h');
      }
      const u = F.u(0, 0);
      tafel(T, 'schild', [P(u - 0.8, 2.42, 0.03), P(u + 0.8, 2.42, 0.03), P(u + 0.8, 2.62, 0.03), P(u - 0.8, 2.62, 0.03)], [1, 1, 1], { aus: [0, 0, 1, 0.25] });
    } else {
      const u = L / 2;
      tafel(T, 'tuer_b', [P(u - 0.55, 0.02, 0.035), P(u + 0.55, 0.02, 0.035), P(u + 0.55, 2.2, 0.035), P(u - 0.55, 2.2, 0.035)], B);
      tafel(T, 'schalt', [P(u + 0.85, 1.3, 0.03), P(u + 1.35, 1.3, 0.03), P(u + 1.35, 2.05, 0.03), P(u + 0.85, 2.05, 0.03)], WEISS);
      wandlampe(T, F, u, 2.55);
    }
  }
}

/** westlicher Hof: Sattelauflieger an der Mauer, Container, Mauer aus Betonplatten */
function hof(K, T) {
  const x0 = -29.6, x1 = -27.1, z0 = 7, z1 = 19, y0 = 1.05, y1 = 3.9, W = [0.74, 0.74, 0.71], R = { x0, x1, z0, z1 };
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s), P = F.p, L = F.len;
    // Längsseiten mit Schriftzug (Zeile 1), vorn glatt, hinten Türen
    if (s === 'n') tafel(T, 'tuer_c', [P(0.08, y0 + 0.05, 0.012), P(L - 0.08, y0 + 0.05, 0.012), P(L - 0.08, y1 - 0.08, 0.012), P(0.08, y1 - 0.08, 0.012)], W);
    else sickenblech(K, [P(0, y0, 0), P(L, y0, 0), P(L, y1, 0), P(0, y1, 0)], L, y1 - y0, W, L > 8 ? [0, 0.75 + 0.0016, 1, 0.875 - 0.0016] : [0.1, V0, 0.3, V1]);
    const F2 = [0.09, 0.18, 0.32];
    for (const [y, h] of [[y0, 0.14], [y1 - 0.1, 0.1]]) bahn(T, 'holm', L + 0.04, (q, t) => P(q - 0.02, y + t * h, 0.024), F2, { skala: 2 });
    for (const [a, b] of [[-0.024, 0.1], [L - 0.1, L + 0.024]]) bahn(T, 'lackb', y1 - y0, (q, t) => P(a + t * (b - a), y0 + q, 0.024), F2, { hoch: true, skala: 4 });
  }
  sickenblech(K, [[x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [x0, y1, z1]], z1 - z0, x1 - x0, W, [0, V0, 1, V1]);
  const m = (x0 + x1) / 2, D = DUNKEL;
  for (const g of [-0.45, 0.45]) balken(T, 'platte', [m + g, 0.9, z0], [m + g, 0.9, z1], 0.16, 0.3, mal(D, 1.5));
  for (const z of [z1 - 3.2, z1 - 1.9]) {
    rohr(T, [x0 + 0.3, 0.48, z], [x1 - 0.3, 0.48, z], 0.07, D, { n: 5 });
    for (const [x, g] of [[x0 + 0.26, -1], [x1 - 0.26, 1]]) rad(T, [x, 0.48, z], 0.48, 0.4, g, undefined, 14, true);
  }
  for (const g of [-0.7, 0.7]) {
    balken(T, 'lackb', [m + g, 0.03, z0 + 1.3], [m + g, 0.8, z0 + 1.3], 0.12, 0.12, mal(D, 2));
    klotz(T, [m + g - 0.14, m + g + 0.14, 0, 0.04, z0 + 1.16, z0 + 1.44], mal(D, 2));
  }
  tafel(T, 'warn', [[x1 - 0.2, 0.62, z0 - 0.01], [x0 + 0.2, 0.62, z0 - 0.01], [x0 + 0.2, 0.86, z0 - 0.01], [x1 - 0.2, 0.86, z0 - 0.01]], [1, 1, 1]);
  seecontainer(K, T, { x0: -24.5, x1: -22.1, z0: -19.6, z1: -13.6 }, 0, [0.42, 0.1, 0.065], { ax: false, door: 1, nr: 2 });
  // Mauer: Fertigteile zwischen flachen Pfeilern
  const F = seite({ x0: -31, x1: -30, z0: -20, z1: 20 }, 'e'), S = seite({ x0: -31, x1: -17.3, z0: 20, z1: 21 }, 'n'), N = seite({ x0: -31, x1: -17.3, z0: -21, z1: -20 }, 's');
  for (const G of [F, S, N]) {
    const n = Math.round(G.len / 5);
    for (let i = 1; i < n; i++) {
      const u = (i * G.len) / n;
      bahn(T, 'betonb', 6, (q, t) => G.p(u - 0.2 + t * 0.4, q, 0.045), [0.92, 0.9, 0.86], { hoch: true, skala: 1.5, t1: 0.4 });
      for (const [a, g] of [[u - 0.2, 0], [u + 0.2, 1]]) bahn(T, 'betonb', 6, (q, t) => G.p(a, q, g ? 0.045 - t * 0.045 : t * 0.045), [0.7, 0.68, 0.65], { hoch: true, skala: 1.5, t1: 0.05 });
    }
    bahn(T, 'betonb', G.len, (q, t) => G.p(q, t * 0.28, 0.02), [0.6, 0.58, 0.54], { skala: 2, t1: 0.3 });
    for (let i = 0; i < n; i += 2) wandlampe(T, G, ((i + 0.5) * G.len) / n, 4.4);
  }
}
