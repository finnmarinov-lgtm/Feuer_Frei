import { auxNach, bahn, balken, kasten, mal, seite, tafel } from './hausbau.js';
import { drehkoerper } from './orte.js';
import { DUNKEL, STAHL, WEISS, ZINK, doppelt, fachwerk, fase, gelaender, klotz, leiter, rohr, sattelzug, seecontainer, sickenblech, stapler } from './stahlbau.js';

// Hafen: alles, was mehr ist als ein glatter Kasten. Die Kästen in hafen.js tragen weiter Kollision, Radar und
// Schattierung, gezeichnet wird hier (dort form: LEER). Gebaut wird die Westhälfte, doppelt() dreht sie in die Osthälfte.

const GELB = [0.74, 0.47, 0.055], ROT = [0.48, 0.058, 0.045], LICHT = [2.6, 2.5, 2.2];

export function hafenBauen(arena, kisten) {
  const M = arena.byMat;
  const acc = (key) => (M[key] ||= { pos: [], nrm: [], uv: [], col: [], idx: [] });
  const K = acc('kasten'), T = acc('bau'), Z = acc('bau_fein'), W = acc('kalk');
  K.aux ||= [];
  W.aux ||= [];
  auxNach(W);
  for (const k of kisten) {
    const bauen = () => seecontainer(K, T, k.R, k.y, k.c, k);
    if (k.beide) doppelt(M, bauen);
    else bauen();
  }
  doppelt(M, () => {
    speicher(T, Z);
    meisterei(T, Z);
    kai(T);
    sattelzug(T, -22.5, 4.4, ROT);
    stapler(T, -16, -15.5);
    for (const [x, z] of [[-36, 23.5], [-14, 23.5], [0, 21.6], [-28, -25], [-9, -25]]) lichtmast(T, x, z);
    kranbein(T, Z);
  });
  laufkatze(T, Z, K);
}

/** Flutlichtmast: Betonfuß, konischer Mast, zwei Reihen Strahler */
function lichtmast(T, x, z) {
  fase(T, [x - 0.3, x + 0.3, 0, 0.45, z - 0.3, z + 0.3], [0.78, 0.78, 0.78], 0.04, 'betonb');
  klotz(T, [x - 0.2, x + 0.2, 0.45, 0.48, z - 0.2, z + 0.2], STAHL);
  drehkoerper(T, [x, 0.48, z], [[0.135, 0], [0.13, 1.2], [0.085, 12.6]], ZINK, 8, 'lackb');
  tafel(T, 'schalt', [[x - 0.09, 1.0, z + 0.136], [x + 0.09, 1.0, z + 0.136], [x + 0.09, 1.4, z + 0.13], [x - 0.09, 1.4, z + 0.13]], ZINK);
  balken(T, 'lackb', [x - 0.9, 13.02, z], [x + 0.9, 13.02, z], 0.12, 0.12, STAHL);
  for (const g of [-1, 1]) {
    for (const q of [-0.62, 0, 0.62]) {
      // Strahler, zur Seite nach unten geneigt
      const a = [x + q, 13.24, z + g * 0.08], b = [x + q, 13.02, z + g * 0.42];
      balken(T, 'lackb', a, b, 0.42, 0.13, mal(DUNKEL, 1.4));
      const u = g > 0 ? 1 : -1;
      tafel(T, 'lackb', [[x + q - u * 0.19, 12.93, z + g * 0.13], [x + q + u * 0.19, 12.93, z + g * 0.13], [x + q + u * 0.19, 12.9 + 0.02, z + g * 0.40], [x + q - u * 0.19, 12.92, z + g * 0.40]].reverse(), LICHT, { aus: [0.4, 0.4, 0.5, 0.5] });
    }
  }
}

/** Kaikante: Poller, Fender aus Lkw-Reifen, Steigleitern */
function kai(T) {
  for (let x = -40; x <= 40; x += 8) {
    drehkoerper(T, [x, 0.2, 30.07], [[0.25, 0], [0.25, 0.04], [0.16, 0.08], [0.14, 0.34], [0.23, 0.44], [0.25, 0.54], [0.17, 0.64], [0.01, 0.66]], [0.17, 0.175, 0.19], 12, 'lackb');
  }
  for (const x of [-32, -8, 16]) bahn(T, 'leiter', 2.4, (s, t) => [x - 0.25 + t * 0.5, -2.3 + s, 30.4], GELB, { hoch: true });
}

/** Speicher aus Backstein: Fenster mit Stichbogen, Ladetor, Fallrohre, Lampen */
function speicher(T, Z) {
  const F = seite({ x0: -47, x1: -44, z0: -30.4, z1: 30.4 }, 'e'), P = F.p, U = (z) => F.u(-44, z);
  for (const z of [-22.5, -13.5, -4.5, 4.5, 13.5, 22.5]) {
    for (const y of [4.3, 7.7]) {
      if (y < 7 && Math.abs(z) < 6) continue;
      const u = U(z);
      tafel(T, 'fabrik', [P(u - 1.2, y, 0.03), P(u + 1.2, y, 0.03), P(u + 1.2, y + 2.05, 0.03), P(u - 1.2, y + 2.05, 0.03)], [0.78, 0.78, 0.78]);
      kasten(T, 'betonb', F, u - 1.28, u + 1.28, y - 0.04, y + 0.12, 0, 0.12, [0.85, 0.83, 0.8], 'h');
    }
  }
  // Rolltor mit Rahmen, Kasten und Schild
  const a = U(3.2), b = U(-3.2);
  for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) {
    const q = (b - a) / 3, h = 1.1;
    tafel(T, 'rolltor', [P(a + k * q, j * h, 0.03), P(a + (k + 1) * q, j * h, 0.03), P(a + (k + 1) * q, (j + 1) * h, 0.03), P(a + k * q, (j + 1) * h, 0.03)], [0.2, 0.29, 0.26]);
  }
  bahn(T, 'warn', b - a, (s, t) => P(a + s, t * 0.3, 0.036), [1, 1, 1]);
  for (const u of [a - 0.2, b]) {
    kasten(T, 'platte', F, u, u + 0.2, 0, 4.4, 0, 0.12, STAHL, 'h');
    kasten(T, 'warn', F, u + 0.01, u + 0.19, 0.1, 1.3, 0, 0.128, [1, 1, 1], 'hlrou');
  }
  kasten(T, 'platte', F, a - 0.35, b + 0.35, 4.4, 5.05, 0, 0.42, mal(STAHL, 1.1), 'h');
  const m = (a + b) / 2;
  tafel(T, 'schild', [P(m - 2.4, 5.4, 0.05), P(m + 2.4, 5.4, 0.05), P(m + 2.4, 6.0, 0.05), P(m - 2.4, 6.0, 0.05)], [1, 1, 1], { aus: [0, 0, 1, 0.25] });
  kasten(T, 'lackb', F, m - 2.45, m + 2.45, 5.35, 6.05, 0, 0.045, STAHL, 'h');
  for (const u of [m - 3.0, m + 3.0]) wandlampe(T, F, u, 5.6);
  tafel(T, 'tuer_b', [P(U(6.9), 0, 0.03), P(U(5.8), 0, 0.03), P(U(5.8), 2.2, 0.03), P(U(6.9), 2.2, 0.03)], [0.2, 0.29, 0.26]);
  kasten(T, 'lackb', F, U(6.95), U(5.75), 2.35, 2.42, 0, 0.6, STAHL, 'h');
  // Flachdach: Bahnen aus Dachpappe zwischen den Abdeckplatten, Entlüfter, Ausstieg (vom Kran und aus der Luft zu sehen)
  for (let i = 0; i < 60; i++) {
    const z = -30 + i, k = 0.2 + 0.05 * Math.abs(Math.sin(i * 7.7)), v = (i * 0.37) % 0.6;
    bahn(T, 'betonb', 2.5, (s, t) => [-46.75 + s, 11.158 + (t > 0.5 ? 0.008 : 0), z + 1 - t], [k * 1.05, k, k * 0.96], { ab: i * 0.7, t0: v * 0.5, t1: v * 0.5 + 0.5 });
  }
  for (const z of [-24.4, -11.3, 7.8, 20.6]) {
    rohr(T, [-45.3, 11.15, z], [-45.3, 11.6, z], 0.11, ZINK, { n: 8 });
    rohr(T, [-45.3, 11.6, z], [-45.3, 11.68, z], 0.19, mal(ZINK, 0.8), { n: 8, enden: true });
  }
  klotz(T, [-46.3, -45.3, 11.15, 11.5, 0.6, 1.6], mal(ZINK, 0.7));
  for (const z of [-26.45, -8.45, 9.55, 27.55]) {
    const q = P(U(z), 0, 0.07);
    rohr(Z, [q[0], 0.05, q[2]], [q[0], 10.6, q[2]], 0.055, ZINK, { n: 6 });
    for (const y of [0.9, 3.6, 6.9, 9.8]) kasten(Z, 'lackb', F, U(z) - 0.08, U(z) + 0.08, y, y + 0.05, 0, 0.135, STAHL, 'h');
  }
}

export function wandlampe(T, F, u, y) {
  const P = F.p;
  balken(T, 'lackb', P(u, y, 0), P(u, y + 0.12, 0.5), 0.05, 0.05, DUNKEL);
  kasten(T, 'lackb', F, u - 0.2, u + 0.2, y + 0.03, y + 0.12, 0.38, 0.78, mal(DUNKEL, 1.4), '');
  tafel(T, 'lackb', [P(u + 0.16, y + 0.025, 0.42), P(u + 0.16, y + 0.025, 0.74), P(u - 0.16, y + 0.025, 0.74), P(u - 0.16, y + 0.025, 0.42)].reverse(), LICHT, { aus: [0.4, 0.4, 0.5, 0.5] });
}

/** Hafenmeisterei: verputzter Flachbau mit Fenstern, blauem Sockelstreifen, Vordächern, Antenne */
function meisterei(T, Z) {
  const R = { x0: -27, x1: -20, z0: -22, z1: -17 }, BLAU = [0.06, 0.14, 0.26];
  for (const s of ['n', 's', 'e', 'w']) {
    const F = seite(R, s), P = F.p;
    // gemalter Streifen über dem Sockel (im Westen endet er an der Treppe), oben ein schmales Gesims
    if (s === 'w') bahn(T, 'betonb', F.len - 2.0, (q, t) => P(2 + q, t * 0.55, 0.012), BLAU, { skala: 2 });
    else bahn(T, 'betonb', F.len, (q, t) => P(q, t * 0.55, 0.012), BLAU, { skala: 2 });
    bahn(T, 'lackb', F.len, (q, t) => P(q, 0.55, 0.012 - t * 0.012), BLAU, { skala: 5 });
    const oben = seite({ x0: -27.1, x1: -19.9, z0: -22.1, z1: -16.9 }, s);
    bahn(T, 'betonb', oben.len, (q, t) => oben.p(q, 3.45 + t * 0.15, 0.012), [0.7, 0.7, 0.7], { skala: 2, t1: 0.15 });
  }
  const fenster = (F, u, b) => {
    const P = F.p;
    tafel(T, 'fenster_b', [P(u - b / 2, 1.1, 0.03), P(u + b / 2, 1.1, 0.03), P(u + b / 2, 2.4, 0.03), P(u - b / 2, 2.4, 0.03)], [0.75, 0.76, 0.76], { aus: [0, 0, b / 1.6, 1] });
    kasten(T, 'betonb', F, u - b / 2 - 0.08, u + b / 2 + 0.08, 1.02, 1.1, 0, 0.09, [0.95, 0.94, 0.9], 'h');
    kasten(T, 'lackb', F, u - b / 2 - 0.05, u + b / 2 + 0.05, 2.42, 2.62, 0, 0.12, mal(ZINK, 0.8), 'h');
  };
  const S = seite(R, 's'), N = seite(R, 'n'), E = seite(R, 'e');
  for (const x of [-25.4, -22.2]) {
    fenster(S, S.u(x, -17), 1.6);
    fenster(N, N.u(x, -22), 1.6);
  }
  fenster(E, E.u(-20, -20.7), 1.2);
  const u = E.u(-20, -18.5), P = E.p;
  tafel(T, 'tuer_b', [P(u - 0.6, 0, 0.03), P(u + 0.6, 0, 0.03), P(u + 0.6, 2.2, 0.03), P(u - 0.6, 2.2, 0.03)], [0.1, 0.2, 0.34]);
  kasten(T, 'lackb', E, u - 0.8, u + 0.8, 2.36, 2.42, 0, 0.75, mal(ZINK, 0.8), 'h');
  tafel(T, 'schild', [P(0.5, 2.62, 0.03), P(4.5, 2.62, 0.03), P(4.5, 3.12, 0.03), P(0.5, 3.12, 0.03)], [1, 1, 1], { aus: [0, 0.75, 1, 1] });
  tafel(T, 'schild', [S.p(1.8, 2.72, 0.03), S.p(5.2, 2.72, 0.03), S.p(5.2, 3.145, 0.03), S.p(1.8, 3.145, 0.03)], [1, 1, 1], { aus: [0, 0.75, 1, 1] });
  // Klimagerät, Kabelrohr, Fallrohr
  klotz(T, [-24.3, -23.4, 2.5, 3.15, -22.36, -22.02], WEISS);
  rohr(T, [-23.68, 2.82, -22.36], [-23.68, 2.82, -22.38], 0.25, DUNKEL, { n: 12, enden: true });
  rohr(Z, [-26.85, 0.05, -16.94], [-26.85, 3.45, -16.94], 0.045, ZINK, { n: 6 });
  // Abdeckblech auf der Brüstung, Antennen an der Ecke
  for (const [x0, x1, z0, z1] of [[-27.13, -19.87, -17.13, -16.87], [-27.13, -19.87, -22.13, -21.87], [-20.13, -19.87, -21.87, -17.13], [-27.13, -26.87, -20.15, -17.13]]) klotz(T, [x0, x1, 4.88, 4.905, z0, z1], ZINK);
  rohr(Z, [-20, 4.9, -17], [-20, 8.6, -17], 0.03, ZINK, { n: 5 });
  for (const [y, l] of [[8.3, 0.5], [7.9, 0.7], [7.5, 0.35]]) balken(Z, 'lackb', [-20 - l, y, -17], [-20 + l, y, -17], 0.025, 0.025, ZINK);
}

/** ein Portal des Krans: zwei Beine auf Fahrwerken, Querträger, Streben; dazu der Längsträger mit Fachwerk über x = -6 */
function kranbein(T, Z) {
  const G = GELB, z0 = 8.4, z1 = 9.4, zm = 8.9;
  for (const x of [-6.5, 5.5]) {
    const R = { x0: x, x1: x + 1, z0, z1 };
    for (const s of ['n', 's', 'w', 'e']) {
      const F = seite(R, s), P = F.p;
      bahn(T, 'stuetze', 14.7, (q, t) => P(t, 0.9 + q, 0), G, { hoch: true, ab: s === 'n' || s === 's' ? 0.05 : 1.25 });
      for (const y of [1.0, 1.3]) tafel(T, 'warn', [P(0, y, 0.022), P(1, y, 0.022), P(1, y + 0.3, 0.022), P(0, y + 0.3, 0.022)], [1, 1, 1], { aus: [0, 0, 0.8333, 1] });
      if (s === 'n' || s === 's') {
        tafel(T, 'schild', [P(0.03, 2.35, 0.03), P(0.97, 2.35, 0.03), P(0.97, 2.62, 0.03), P(0.03, 2.62, 0.03)], [1, 1, 1], { aus: [0, 0.25, 1, 0.5] });
        // Knagge oben unter dem Querträger
        const g = x < 0 ? 1 : -1, c = x + 0.5;
        if (s === 's') balken(T, 'platte', [c + g * 0.3, 12.2, zm], [c + g * 3.4, 15.75, zm], 0.5, 0.45, G);
      }
    }
    klotz(T, [x - 0.06, x + 1.06, 0.9, 0.97, z0 - 0.06, z1 + 0.06], mal(G, 0.8));
    // Fahrwerk: Kasten auf vier Rädern, zwischen den Rädern Schürze
    const a = x - 0.8, b = x + 1.8;
    fase(T, [a, b, 0.34, 0.9, z0 - 0.1, z1 + 0.1], mal(DUNKEL, 1.7), 0.07);
    klotz(T, [a + 0.03, b - 0.03, 0.04, 0.36, z0 + 0.04, z1 - 0.04], mal(DUNKEL, 0.8), 'lackb', 'ou');
    for (const q of [a + 0.42, a + 0.95, b - 0.95, b - 0.42]) for (const g of [-1, 1]) {
      const z = zm + g * 0.55;
      rohr(T, [q, 0.27, z - 0.045], [q, 0.27, z + 0.045], 0.26, [0.3, 0.29, 0.28], { n: 12, enden: true });
      rohr(T, [q, 0.27, z + g * 0.045], [q, 0.27, z + g * 0.06], 0.09, G, { n: 8, enden: true });
    }
    for (const g of [-1, 1]) {
      const F = seite({ x0: a, x1: b, z0: z0 - 0.1, z1: z1 + 0.1 }, g > 0 ? 's' : 'n');
      tafel(T, 'warn', [F.p(0.2, 0.5, 0.008), F.p(1.4, 0.5, 0.008), F.p(1.4, 0.8, 0.008), F.p(0.2, 0.8, 0.008)], [1, 1, 1]);
      const e = g > 0 ? b : a;
      rohr(T, [e - g * 0.02, 0.6, zm], [e + g * 0.015, 0.6, zm], 0.13, ROT, { n: 10, enden: true });
    }
    // Strebe in der anderen Richtung, unter den Längsträger
    balken(T, 'platte', [x + 0.5, 12.6, z0 + 0.1], [x + 0.5, 16.0, 5.3], 0.4, 0.36, G);
  }
  // Schienen im Asphalt (bündig, nur eine dunkle Rille mit blankem Kopf)
  bahn(T, 'lackb', 32, (s, t) => [-16 + s, 0.012, zm + 0.07 - t * 0.14], [0.13, 0.13, 0.13], { skala: 5 });
  bahn(T, 'lackb', 32, (s, t) => [-16 + s, 0.016, zm + 0.032 - t * 0.064], [0.62, 0.6, 0.57], { skala: 5 });
  // Querträger mit Traglast, Laufsteg und Strahler
  balken(T, 'platte', [-6.5, 16.2, zm], [6.5, 16.2, zm], 1.0, 1.2, G, { ab: 0.6 });
  for (const s of ['n', 's']) {
    const F = seite({ x0: -6.5, x1: 6.5, z0, z1 }, s), P = F.p;
    tafel(T, 'schild', [P(4.3, 15.86, 0.03), P(8.7, 15.86, 0.03), P(8.7, 16.52, 0.03), P(4.3, 16.52, 0.03)], [1, 1, 1], { aus: [0, 0.5, 1, 0.75] });
  }
  for (const x of [-4, -1.5, 1.5, 4]) {
    fase(T, [x - 0.25, x + 0.25, 15.3, 15.6, 8.55, 8.95], mal(DUNKEL, 1.5), 0.05);
    tafel(T, 'lackb', [[x - 0.2, 15.29, 8.6], [x + 0.2, 15.29, 8.6], [x + 0.2, 15.29, 8.9], [x - 0.2, 15.29, 8.9]], LICHT, { aus: [0.4, 0.4, 0.5, 0.5] });
  }
  gelaender(Z, [[-6.4, 16.8, 9.35], [6.4, 16.8, 9.35]], G);
  // Längsträger, darunter Fachwerk; außen ein Laufsteg aus Gitterrost
  balken(T, 'platte', [-6, 17.2, -9.4], [-6, 17.2, 9.4], 0.6, 0.8, G);
  fachwerk(T, [-6, 15.5, -8.4], [-6, 15.5, 8.4], 1.32, 1.4, G, { gurt: 0.2, stab: 0.11 });
  for (const [y, kehr] of [[17.46, false], [17.42, true]]) bahn(T, 'gitterrost', 18.8, (s, t) => [-6.3 - t * 0.75, y, -9.4 + s], [0.9, 0.9, 0.9], { kehr: !kehr, t1: 0.75 });
  for (let z = -9; z <= 9; z += 3) balken(T, 'lackb', [-6.3, 17.0, z], [-7.0, 17.4, z], 0.08, 0.1, G, { enden: false });
  gelaender(Z, [[-7.02, 17.46, -9.4], [-7.02, 17.46, 9.4]], G);
  // Leiter mit Rückenschutz am Bein, Kabeltrommel darüber
  const F = seite({ x0: -6.5, x1: -5.5, z0, z1 }, 'w');
  leiter(Z, F, 0.5, 2.6, 17.4, 0.2, G, 5.2);
  const N = seite({ x0: -6.5, x1: -5.5, z0, z1 }, 'n');
  tafel(T, 'schalt', [N.p(0.12, 1.65, 0.026), N.p(0.88, 1.65, 0.026), N.p(0.88, 2.3, 0.026), N.p(0.12, 2.3, 0.026)], [0.55, 0.56, 0.56]);
  rohr(T, [5.42, 4.6, zm], [5.0, 4.6, zm], 0.16, STAHL, { n: 8 });
  for (const x of [5.34, 5.0]) rohr(T, [x, 4.6, zm], [x + 0.05, 4.6, zm], 1.05, G, { n: 18, enden: true });
  rohr(T, [5.05, 4.6, zm], [5.34, 4.6, zm], 0.86, [0.045, 0.045, 0.047], { n: 16 });
  // Leitungen in Schlaufen unter dem Längsträger
  for (let z = -8; z < 8; z += 1.6) {
    const n = 5, S = (f) => [-5.55, 15.42 - 0.85 * 4 * f * (1 - f), z + 1.6 * f];
    for (let i = 0; i < n; i++) balken(Z, 'lackb', S(i / n), S((i + 1) / n), 0.05, 0.03, [0.04, 0.04, 0.042], { enden: false, skala: 2 });
  }
}

/** Laufkatze mit Maschinenhaus und Kabine, Seile, Greifrahmen mit dem hängenden Container */
function laufkatze(T, Z, K) {
  const G = GELB, X = 6.5;
  for (const z of [-1.2, 1.2]) balken(T, 'platte', [-X, 18.05, z], [X, 18.05, z], 0.6, 0.9, G);
  for (const x of [-6.1, -3.2, 0, 3.2, 6.1]) balken(T, 'platte', [x, 18.05, -0.9], [x, 18.05, 0.9], 0.5, 0.6, G, { enden: false });
  bahn(T, 'gitterrost', 13, (s, t) => [-X + s, 18.51, 1.5 - t * 3], [0.9, 0.9, 0.9], { skala: 1.5 });
  bahn(T, 'gitterrost', 13, (s, t) => [-X + s, 18.44, -0.9 + t * 1.8], [0.7, 0.7, 0.7], { skala: 1.5 });
  gelaender(Z, [[-6.4, 18.5, -1.45], [6.4, 18.5, -1.45], [6.4, 18.5, 1.45], [-6.4, 18.5, 1.45], [-6.4, 18.5, -1.45]], G);
  // Maschinenhaus
  const R = { x0: 1.3, x1: 5.3, z0: -1.15, z1: 1.15 };
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s), P = F.p;
    sickenblech(K, [P(0, 18.52, 0), P(F.len, 18.52, 0), P(F.len, 20.6, 0), P(0, 20.6, 0)], F.len, 2.08, [0.62, 0.64, 0.64], [0, 0.004, F.len / 12, 0.1], [0, 0]);
  }
  klotz(T, [1.15, 5.45, 20.6, 20.72, -1.3, 1.3], mal(STAHL, 1.2));
  klotz(T, [2.4, 3.6, 20.72, 21.05, -0.5, 0.5], ZINK);
  tafel(T, 'tuer_b', [[1.28, 18.52, -0.45], [1.28, 18.52, 0.45], [1.28, 20.4, 0.45], [1.28, 20.4, -0.45]], G);
  // Seiltrommel mit Motor, Umlenkrollen über den Seilen
  rohr(T, [-1.6, 19.05, -0.85], [-1.6, 19.05, 0.85], 0.42, [0.24, 0.24, 0.25], { n: 14 });
  for (const z of [-0.9, 0.85]) rohr(T, [-1.6, 19.05, z], [-1.6, 19.05, z + 0.05], 0.55, G, { n: 14, enden: true });
  fase(T, [-3.2, -2.2, 18.52, 19.25, -0.4, 0.4], [0.12, 0.25, 0.4], 0.08);
  for (const x of [-4.5, 4.5]) {
    for (const z of [-0.9, 0.9]) {
      rohr(T, [x, 18.75, z - 0.05], [x, 18.75, z + 0.05], 0.3, STAHL, { n: 12, enden: true });
      for (const q of [-0.13, 0.13]) balken(T, 'lackb', [x + q, 9.5, z], [x + q, 18.7, z], 0.028, 0.028, [0.09, 0.09, 0.095], { skala: 6, enden: false });
      fase(T, [x - 0.24, x + 0.24, 9.3, 9.62, z - 0.16, z + 0.16], G, 0.05);
    }
  }
  // Kabine: unten Blech, ringsum Scheiben, Dach mit Überstand
  klotz(T, [-1.1, 1.1, 15.2, 17.6, -1, 1], [0.72, 0.72, 0.7]);
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite({ x0: -1.1, x1: 1.1, z0: -1, z1: 1 }, s), P = F.p, L = F.len;
    tafel(T, 'fenster_b', [P(0.08, 15.72, 0.025), P(L - 0.08, 15.72, 0.025), P(L - 0.08, 17.1, 0.025), P(0.08, 17.1, 0.025)], [0.4, 0.4, 0.4], { aus: [0.02, 0.02, 0.98, 0.98] });
    bahn(T, 'warn', L, (q, t) => P(q, 15.2 + t * 0.2, 0.02), [1, 1, 1]);
  }
  klotz(T, [-1.2, 1.2, 17.3, 17.42, -1.1, 1.1], mal(STAHL, 1.2));
  // Greifrahmen: Mittelträger, Kopfträger mit Führungen
  balken(T, 'platte', [-5.9, 9.17, 0], [5.9, 9.17, 0], 0.8, 0.26, G);
  for (const x of [-4.5, 4.5]) balken(T, 'platte', [x, 9.17, -1.2], [x, 9.17, 1.2], 0.6, 0.26, G);
  for (const x of [-6.0, 6.0]) {
    balken(T, 'platte', [x, 9.16, -1.3], [x, 9.16, 1.3], 0.34, 0.27, G);
    for (const z of [-1.2, 1.2]) klotz(T, [x - 0.14, x + 0.14, 8.86, 9.3, z + Math.sign(z) * 0.05 - 0.02, z + Math.sign(z) * 0.05 + 0.02], ROT);
  }
}
