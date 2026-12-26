import { STEIN, haeuserFertig, fluegel, lampe, seil } from './haeuser.js';
import { drehkoerper, kraut } from './orte.js';
import { auxNach, bahn, balken, flaeche, kasten, mal, misch, seite, tafel, vier } from './hausbau.js';
import { doppelt, seecontainer } from './stahlbau.js';
import { seeded } from './zufall.js';

// Innenhof einer alten Stadt am Mittelmeer: Die Außenmauern sind die Rückseiten der Häuser ringsum (Kalkputz, der den
// Bruchstein freigibt, Läden, Gewände, Traufe aus Hohlziegeln), dazwischen gekalkte Mauern mit Ziegelkrone. Kollision und Maße
// stehen in map.js (dort form: LEER). Alles unter 2,2 m trägt höchstens wenige Zentimeter auf und bleibt auf Kopfhöhe ruhig,
// damit man Gegner davor gut sieht. Haufen teile_/klein_ wie auf der Insel (haeuser.js, haeuserFertig).

const OCKER = [0.84, 0.6, 0.34], ROSA = [0.84, 0.56, 0.44], KALK = [0.9, 0.87, 0.8], SAND = [0.88, 0.76, 0.57], GELB = [0.88, 0.71, 0.42];
const GRUEN = [0.16, 0.3, 0.22], BLAU = [0.17, 0.33, 0.45], BRAUN = [0.36, 0.2, 0.11], TUERKIS = [0.22, 0.42, 0.42];
const WEISS = [0.93, 0.92, 0.88], ZIEGEL = [1.08, 0.98, 0.92], HOCH = 7;

export function hofBauen(arena) {
  const M = arena.byMat;
  const acc = (key) => (M[key] ||= { pos: [], nrm: [], uv: [], col: [], idx: [] });
  const K = acc('kalk'), T = acc('teile_hof'), Z = acc('klein_hof'), Q = acc('quader'), D = acc('ziegel');
  K.aux ||= [];
  auxNach(K);
  acc('kasten').aux ||= [];
  auxNach(M.kasten);
  acc('bau');
  acc('fliesen');
  doppelt(M, () => {
    haeuserzeile(K, T, Z);
    aussen(K, D, T);
    mauern(K, D, T, Z);
    podest(K, T, Q, acc('fliesen'));
    seecontainer(acc('kasten'), acc('bau'), { x0: -3, x1: 3, z0: 15, z1: 17.5 }, 0, [0.36, 0.12, 0.075], { ax: true, door: 1, nr: 4 });
    ketten(Z);
  });
  mitte(K, D, T, Z);
  turm(T, Q);
}

export const hofFertig = haeuserFertig;

// ---------- Häuser ringsum ----------

/** Bogen aus Werksteinen um (u, y), von Winkel a bis b */
function bogen(T, F, u, y, ri, ra, w, col, a = 0, b = Math.PI, n = 10) {
  const p = (r, t) => F.p(u + Math.cos(t) * r, y + Math.sin(t) * r, w);
  for (let i = 0; i < n; i++) {
    const s = a + ((b - a) * i) / n, e = a + ((b - a) * (i + 1)) / n, v = (i * 0.13) % 0.8;
    tafel(T, 'gewaende', [p(ri, s), p(ra, s), p(ra, e), p(ri, e)], mal(col, 0.92 + 0.13 * Math.abs(Math.sin(i * 7.3 + u))), { aus: [0, v, 1, v + 0.17] });
  }
}

/** Rahmen aus Stein oder Putz um eine Öffnung, oben ein Sturz */
function rahmen(T, F, a, b, y0, y1, stein, w = 0.03) {
  const P = F.p, B = stein ? 0.17 : 0.11, c = stein ? STEIN : WEISS, name = stein ? 'gewaende' : 'lack';
  for (const [u0, u1] of [[a - B, a], [b, b + B]]) {
    bahn(T, name, y1 - y0, (q, v) => P(u0 + v * (u1 - u0), y0 + q, w), c, { hoch: true, ab: u0 });
    bahn(T, name, y1 - y0, (q, v) => P(u0, y0 + q, v * w), c, { hoch: true, t1: 0.2 });
    bahn(T, name, y1 - y0, (q, v) => P(u1, y0 + q, w - v * w), c, { hoch: true, t1: 0.2 });
  }
  if (stein) {
    const m = (a + b) / 2, g = (b - a + 0.46) / 2;
    tafel(T, 'sturz', [P(m - g, y1 - 0.01, w + 0.004), P(m + g, y1 - 0.01, w + 0.004), P(m + g, y1 + 0.37, w + 0.004), P(m - g, y1 + 0.37, w + 0.004)], STEIN);
  } else kasten(T, 'lack', F, a - B, b + B, y1, y1 + 0.12, 0, w, c);
}

/** Fenster ohne Raum dahinter: Scheiben, Gewände, Bank und Läden (offen oder zu) */
function fenster(T, F, u, y, b, h, { stein, laden, col, zu = false, r }) {
  const P = F.p, a = u - b / 2, e = u + b / 2;
  if (!zu) tafel(T, 'fenster', [P(a, y, 0.014), P(e, y, 0.014), P(e, y + h, 0.014), P(a, y + h, 0.014)], [0.5, 0.52, 0.55]);
  rahmen(T, F, a, e, y, y + h, stein);
  kasten(T, 'gesims', F, a - 0.14, e + 0.14, y - 0.07, y + 0.03, 0, y > 2.2 ? 0.1 : 0.05, STEIN);
  if (zu) for (const l of [0, 1]) tafel(T, laden, [P(l ? u : a, y + 0.03, 0.03), P(l ? e : u, y + 0.03, 0.03), P(l ? e : u, y + h, 0.03), P(l ? u : a, y + h, 0.03)], col, { spiegel: l > 0 });
  else for (const l of [1, 0]) fluegel(T, F, laden, l ? a - 0.015 : e + 0.015, l ? -1 : 1, Math.min(0.55, b / 2), y + 0.02, y + h - 0.01, 0.03 + r() * 0.14, col);
}

/** Haustür aus Blättern von je 55 cm, y: Schwelle, dazu Gewände */
function tuer(T, F, u, y, n, h, col, stein) {
  const P = F.p, b = n * 0.55, a = u - b / 2;
  for (let i = 0; i < n; i++) tafel(T, 'tuer2', [P(a + i * 0.55, y, 0.016), P(a + (i + 1) * 0.55, y, 0.016), P(a + (i + 1) * 0.55, y + h, 0.016), P(a + i * 0.55, y + h, 0.016)], col, { spiegel: i % 2 > 0 });
  rahmen(T, F, a, a + b, y, y + h, stein, 0.035);
  kasten(T, 'band', F, a - 0.2, a + b + 0.2, y, y + 0.05, 0, 0.07, STEIN);
}

/** ein Haus der Zeile von u0 bis u1 */
function hausfront(K, T, Z, F, u0, u1, o, nr) {
  const r = seeded(97 + nr * 31), ton = o.nackt ? STEIN : o.ton, ab = [Math.floor(r() * 16) / 16, Math.floor(r() * 16) / 16];
  const wunden = [];
  if (!o.nackt) for (let i = 0; i < 3; i++) wunden.push([u0 + 0.5 + r() * (u1 - u0 - 1), i ? 2.6 + r() * 3.8 : r() * 0.5, 0.7 + r() * 0.9, 0.55 + r() * 0.4]);
  const fuss = 0.25 + 0.25 * r(), ph = r() * 6, su = [], sy = [0.3, 0.95, 2.2, HOCH - 0.45];
  for (const [u, y, g] of wunden) { su.push(u - g, u, u + g); sy.push(y - g * 0.8, y, y + g * 0.8); }
  const fe = o.fenster || [];
  for (const [u, y, b] of fe) { su.push(u - b / 2 - 0.32, u - b / 2 - 0.06, u + b / 2 + 0.06, u + b / 2 + 0.32); sy.push(y - 0.95); }
  flaeche(K, F, u0, u1, 0, HOCH, [], {
    su, sy, ab,
    farbe: (u, y) => mal(ton, 0.96 + 0.05 * Math.sin(u * 0.9 + ph) + 0.03 * Math.sin(y * 1.7 + u * 0.4 + ph)),
    schaden: (u, y) => {
      let a = o.nackt ? 1 : y < 0.01 ? fuss : y < 0.31 ? fuss * 0.6 : 0;
      for (const [wu, wy, wr, wk] of wunden) a = Math.max(a, wk * (1 - Math.hypot(u - wu, (y - wy) * 1.2) / wr));
      let s = y < 0.01 ? 0.85 : y < 0.31 ? 0.5 : y < 0.96 ? 0.15 : y > HOCH - 0.46 ? 0.35 : 0.06;
      for (const [q, yf, b] of fe) if (y <= yf + 0.01 && Math.min(Math.abs(u - q + b / 2 + 0.06), Math.abs(u - q - b / 2 - 0.06)) < 0.05) s = Math.max(s, 0.9 * (1 - (yf - y) / 0.95));
      return [Math.min(1, Math.max(0, a)), s];
    },
  });
  const stil = { stein: o.stein ?? nr % 2 === 0, laden: nr % 3 ? 'laden_l' : 'laden_b', col: o.laden || GRUEN, r };
  for (const [u, y, b, h, zu] of fe) fenster(T, F, u, y, b, h, { ...stil, zu });
  for (const [u, y, n, h, c] of o.tueren || []) {
    tuer(T, F, u, y, n, h, c || stil.col, true);
    if (o.tor) tafel(T, 'tympanon', [F.p(u - 1.45, y + h + 0.02, 0.05), F.p(u + 1.45, y + h + 0.02, 0.05), F.p(u + 1.45, y + h + 1.5, 0.05), F.p(u - 1.45, y + h + 1.5, 0.05)], [1.05, 1.02, 0.97]);
    else lampe(Z, F, u + n * 0.275 + 0.55, y + 2.55);
  }
  if (o.schild !== undefined) {
    const [u, i] = o.schild, y = 2.72;
    kasten(T, 'bohle', F, u - 0.98, u + 0.98, y - 0.03, y + 0.39, 0, 0.04, [0.5, 0.47, 0.45]);
    tafel(T, 'schilder', [F.p(u - 0.95, y, 0.045), F.p(u + 0.95, y, 0.045), F.p(u + 0.95, y + 0.36, 0.045), F.p(u - 0.95, y + 0.36, 0.045)], [1, 1, 1], { aus: [0, 0.75 - i * 0.25, 1, 1 - i * 0.25] });
  }
  // Ecksteine an der Fuge zum Nachbarn oder ein Fallrohr
  if (o.nackt || nr % 2) bahn(T, 'ecke', HOCH - 0.3, (q, v) => F.p(u0 + v * 0.46, 0.02 + q, 0.016), STEIN, { hoch: true });
  else balken(T, 'rinne', F.p(u0 + 0.12, 0.05, 0.045), F.p(u0 + 0.12, 6.75, 0.045), 0.075, 0.075, [0.72, 0.6, 0.5], { enden: false });
  if (o.ranke) ranke(T, F, o.ranke, r);
  // Génoise: Hohlziegel unter der Traufe
  bahn(T, 'genoise', u1 - u0, (q, v) => F.p(u0 + q, HOCH - 0.27 + v * 0.28, 0.012 + v * 0.14), mal(misch(ton, WEISS, 0.5), 1.1), { ab: r() });
}

/**
 * Bougainvillea an der Hauswand: Stamm vom Boden, der sich über Kopfhöhe teilt und unter den Fenstern entlangzieht, daran
 * Büschel aus gedrehten Blättertafeln: bis Kopfhöhe flach an der Wand, darüber nach vorn geneigt (höchstens 45 cm)
 */
function ranke(T, F, u, r) {
  const holz = [0.42, 0.36, 0.3], ast = (p, q, d) => balken(T, 'bohle', F.p(...p), F.p(...q), d, d, holz, { enden: false, ab: p[0], skala: 0.5 });
  const S = [[0.12, 0, 0.05], [0.05, 0.8, 0.04], [0.14, 1.6, 0.05], [0.04, 2.5, 0.06], [0.1, 3.3, 0.08]].map(([a, y, w]) => [u + a, y, w]);
  for (let i = 0; i < 4; i++) ast(S[i], S[i + 1], 0.07 - i * 0.009);
  ast([u + 0.16, 0, 0.09], [u + 0.02, 1.5, 0.05], 0.05);
  ast(S[3], [u - 0.9, 3.55, 0.07], 0.035);
  ast(S[3], [u + 1.3, 3.15, 0.08], 0.04);
  ast([u + 1.3, 3.15, 0.08], [u + 2.4, 3.6, 0.07], 0.03);
  ast(S[4], [u - 0.1, 4.5, 0.08], 0.03);
  for (const [du, y, g, w] of [[-0.05, 1.35, 0.5, 0.03], [0.25, 1.85, 0.7, 0.03], [-0.1, 2.35, 0.85, 0.05], [0.5, 2.75, 1.0, 0.1], [-0.5, 2.95, 0.85, 0.08], [1.1, 3.05, 1.0, 0.1], [0.1, 3.25, 1.1, 0.2], [-0.9, 3.45, 0.75, 0.07], [1.75, 3.3, 0.9, 0.09], [0.7, 3.5, 1.0, 0.14], [2.35, 3.55, 0.7, 0.06], [-0.35, 3.95, 0.9, 0.1], [1.35, 2.75, 0.6, 0.2], [0.1, 4.45, 0.7, 0.06]]) {
    const a = (r() - 0.5) * 2.4, c = Math.cos(a) * g / 2, s = Math.sin(a) * g / 2, hell = 0.78 + 0.6 * w + r() * 0.1;
    const P = (x, z) => F.p(u + du + x * c - z * s, y + x * s + z * c, w + (y < 2.4 ? 0.02 : 0.14 - 0.12 * ((x * s + z * c) / g) + x * 0.05));
    tafel(T, 'ranke', [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], mal([0.95, 1, 0.9], hell), { spiegel: r() < 0.5 });
  }
}

/** Süd- und Westseite des Hofs (Nord und Ost sind ihre Gegenstücke) */
function haeuserzeile(K, T, Z) {
  const S = seite({ x0: -31, x1: 31, z0: 20, z1: 21 }, 'n'), W = seite({ x0: -31, x1: -30, z0: -20, z1: 20 }, 'e');
  const X = (x) => S.u(x, 20), q = (l) => l.map(([x, ...o]) => [X(x), ...o]);
  const HAUS = [
    // über dem Balkon: Türen auf Höhe des Podests
    [-30, -18, { ton: SAND, laden: BLAU, tueren: [[-26, 2.42, 2, 2.1], [-21, 2.42, 2, 2.1]], fenster: [[-28.4, 5.2, 0.9, 1.1], [-26, 5.2, 0.9, 1.1], [-23.5, 5.2, 0.9, 1.1], [-21, 5.2, 0.9, 1.1]] }],
    [-18, -10, { ton: ROSA, laden: GRUEN, fenster: [[-16, 4.0, 1.0, 1.4], [-13.9, 4.0, 1.0, 1.4], [-11.6, 4.0, 1.0, 1.4]] }],
    [-10, -2, { ton: KALK, laden: TUERKIS, tueren: [[-3.7, 0, 2, 2.15, BRAUN]], schild: [-3.7, 1], fenster: [[-8.3, 4.2, 1.0, 1.3], [-6, 4.2, 1.0, 1.3], [-3.7, 4.2, 1.0, 1.3]] }],
    [-2, 7, { ton: OCKER, laden: GRUEN, ranke: 5.6, fenster: [[-0.5, 4.0, 1.0, 1.4], [2.4, 4.0, 1.0, 1.4], [2.4, 0.95, 1.0, 1.15, true]] }],
    [7, 14, { nackt: true, tor: true, tueren: [[10.5, 0, 4, 2.35, BRAUN]], fenster: [[8.4, 4.6, 0.8, 1.1], [12.6, 4.6, 0.8, 1.1]] }],
    [14, 22.5, { ton: SAND, laden: BRAUN, tueren: [[17.2, 0, 2, 2.15, GRUEN]], schild: [17.2, 2], fenster: [[15.4, 4.2, 1.0, 1.3], [18.2, 4.2, 1.0, 1.3], [21, 4.2, 1.0, 1.3], [21, 0.95, 1.0, 1.15, true]] }],
    [22.5, 30, { ton: ROSA, laden: BLAU, fenster: [[24.4, 4.0, 1.0, 1.4], [28, 4.0, 1.0, 1.4]] }],
  ];
  HAUS.forEach(([a, b, o], i) => hausfront(K, T, Z, S, X(b), X(a), { ...o, tueren: q(o.tueren || []), fenster: q(o.fenster || []), schild: o.schild && [X(o.schild[0]), o.schild[1]], ranke: o.ranke && X(o.ranke) }, i));
  const V = (z) => W.u(-30, z), v = (l) => l.map(([z, ...o]) => [V(z), ...o]);
  const WEST = [
    [-20, -12, { ton: GELB, laden: GRUEN, fenster: [[-18, 4.2, 1.0, 1.3], [-14.5, 4.2, 1.0, 1.3]], tueren: [[-14.5, 0, 2, 2.15, BRAUN]] }],
    [-12, -3.5, { ton: KALK, laden: BLAU, fenster: [[-10, 4.0, 1.0, 1.4], [-7.7, 4.0, 1.0, 1.4], [-5.4, 4.0, 1.0, 1.4], [-10, 0.95, 1.0, 1.15, true]], ranke: -4.9 }],
    [-3.5, 3.5, { nackt: true, tor: true, tueren: [[0, 0, 4, 2.35, BRAUN]], fenster: [[-2.4, 4.7, 0.8, 1.1], [2.4, 4.7, 0.8, 1.1]] }],
    [3.5, 14.5, { ton: OCKER, laden: TUERKIS, fenster: [[5.4, 4.0, 1.0, 1.4], [8, 4.0, 1.0, 1.4], [10.6, 4.0, 1.0, 1.4], [13, 4.0, 1.0, 1.4]], tueren: [[10.6, 0, 2, 2.15, GRUEN]] }],
    [14.5, 20, { ton: SAND, laden: BLAU, fenster: [[17.2, 5.0, 0.9, 1.1]] }],
  ];
  WEST.forEach(([a, b, o], i) => hausfront(K, T, Z, W, Math.min(V(a), V(b)), Math.max(V(a), V(b)), { ...o, tueren: v(o.tueren || []), fenster: v(o.fenster || []), ranke: o.ranke && V(o.ranke) }, i + 7));
  kraut(Z, S, [[X(-6.5), X(-14), 0, 2], [X(-14), X(-30), 0, 2], [X(12), X(9), 0, 2]].map(([a, b, ...o]) => [Math.min(a, b) + 0.7, Math.max(a, b) - 0.7, ...o]).sort((a, b) => a[0] - b[0]), seeded(5), 0.085);
}

/** Außenseite der Mauern (nur aus der Luft zu sehen) und die Dächer: Ziegel, zur Traufe geneigt */
function aussen(K, D, T) {
  for (const [R, s, F] of [[{ x0: -31, x1: 31, z0: 20, z1: 21 }, 's'], [{ x0: -31, x1: -30, z0: -20, z1: 20 }, 'w']].map(([R, s]) => [R, s, seite(R, s)])) {
    flaeche(K, F, 0, F.len, 0, HOCH, [], { su: [F.len * 0.21, F.len * 0.4, F.len * 0.62, F.len * 0.8], sy: [0.6], farbe: (u) => mal(SAND, 0.9 + 0.1 * Math.sin(u)), schaden: (u, y) => [y < 0.1 ? 0.6 : 0.25 + 0.25 * Math.sin(u * 3), y < 0.1 ? 0.8 : 0.3] });
    krone(D, T, R, HOCH + 0.02, HOCH + 0.34, 0.17, s === 's');
  }
}

/** Mauerkrone aus Ziegeln: zwei Schrägen und ein First; R: Mauer, y0: Traufe, y1: First, ue: Überstand */
function krone(D, T, R, y0, y1, ue, X, f0 = 0, f1 = 0) {
  const K = 1 / 2.4, a0 = (X ? R.x0 : R.z0) - f0, a1 = (X ? R.x1 : R.z1) + f1, c0 = (X ? R.z0 : R.x0) - ue, c1 = (X ? R.z1 : R.x1) + ue, m = (c0 + c1) / 2;
  const W = (s, q, y) => (X ? [s, y, q] : [q, y, s]), L = (a1 - a0) * K, h = Math.hypot(y1 - y0, m - c0) * K, tief = mal(ZIEGEL, 0.85);
  vier(D, [W(a0, c1, y0), W(a1, c1, y0), W(a1, m, y1), W(a0, m, y1)], [[0, 0], [L, 0], [L, h], [0, h]], [tief, tief, ZIEGEL, ZIEGEL], !X);
  vier(D, [W(a1, c0, y0), W(a0, c0, y0), W(a0, m, y1), W(a1, m, y1)], [[0, 0], [L, 0], [L, h], [0, h]], [tief, tief, ZIEGEL, ZIEGEL], !X);
  for (const [c, g] of [[c1, 1], [c0, -1]]) {
    const len = a1 - a0, vor = (g > 0) === X, at = (s, y) => W(vor ? a0 + s : a1 - s, c + g * 0.004, y);
    bahn(T, 'stirn', len, (s, t) => at(s, y0 - 0.09 + t * 0.12), [0.95, 0.9, 0.85]);
    // Unterseite des Überstands
    vier(D, [W(a0, c, y0 - 0.06), W(a1, c, y0 - 0.06), W(a1, c - g * ue, y0 - 0.06), W(a0, c - g * ue, y0 - 0.06)], [[0, 0], [L, 0], [L, 0.05], [0, 0.05]], mal(ZIEGEL, 0.35), (g > 0) === X);
  }
  for (const [s, g] of [[a0, -1], [a1, 1]]) vier(D, [W(s, c0, y0 - 0.06), W(s, c1, y0 - 0.06), W(s, m, y1), W(s, m, y1)], [[0, 0], [0.3, 0], [0.15, 0.1], [0.15, 0.1]], mal(ZIEGEL, 0.6), (g < 0) !== X);
  const n = 0.1;
  for (const [g, t0] of [[1, 0], [-1, 0.5]]) bahn(T, 'first', a1 - a0, (s, t) => { const v = (g > 0) === X ? a0 + s : a1 - s, w = (1 - t) * Math.PI / 2; return W(v, m + g * Math.sin(w) * n, y1 - 0.04 + Math.cos(w) * 0.07); }, [1.02, 0.97, 0.92], { t0, t1: t0 + 0.5 });
}

// ---------- Mauern zwischen Mitte und Gassen ----------

function mauern(K, D, T, Z) {
  for (const [z0, z1, d0, d1, ton, nr] of [[-8.3, -7.7, -16, -14, KALK, 1], [7.7, 8.3, -11, -9, SAND, 2]]) {
    const R = { x0: -22, x1: -6, z0, z1 }, r = seeded(41 + nr);
    for (const s of ['n', 's', 'w', 'e']) {
      const F = seite(R, s), lang = s === 'n' || s === 's', zm = s === 'n' ? z0 : z1;
      const L = lang ? [[F.u(d0, zm), F.u(d1, zm)].sort((a, b) => a - b)].map(([a, b]) => [a, b, 0, 2.7]) : [];
      const wunden = lang ? [0, 1, 2, 3].map((i) => [F.len * (0.1 + 0.27 * i) + r() * 0.8, i % 2 ? 3.1 + r() * 0.6 : 0.2 + r() * 0.4, 0.6 + r() * 0.8, 0.55 + 0.4 * r()]) : [];
      const su = [], sy = [0.3, 0.95, 3.6];
      for (const [u, y, g] of wunden) { su.push(u - g, u, u + g); sy.push(y - g * 0.8, y, y + g * 0.8); }
      flaeche(K, F, 0, F.len, 0, 4, L, {
        su, sy, ab: [nr * 0.31, 0], farbe: (u, y) => mal(ton, 0.97 + 0.05 * Math.sin(u * 0.8 + nr) + 0.02 * Math.sin(y * 2)),
        schaden: (u, y) => {
          let a = y < 0.01 ? 0.4 : y < 0.31 ? 0.25 : 0;
          for (const [wu, wy, wr, wk] of wunden) a = Math.max(a, wk * (1 - Math.hypot(u - wu, (y - wy) * 1.2) / wr));
          return [Math.max(0, a), y < 0.31 ? 0.6 : y < 0.96 ? 0.15 : y > 3.59 ? 0.3 : 0.05];
        },
      });
      if (lang) {
        const [a, b] = L[0];
        rahmen(T, F, a, b, 0.3, 2.7, true);
        lampe(Z, F, b + 0.75, 2.75);
        for (const u of [0, F.len - 0.46]) bahn(T, 'ecke', 3.7, (q, v) => F.p(u + (u ? 1 - v : v) * 0.46 + (u ? 0.016 : -0.016), 0.3 + q, 0.016), STEIN, { hoch: true, kehr: u > 0 });
      }
    }
    // Laibung des Durchgangs, oben Balken
    const c = misch(ton, WEISS, 0.5), q = (p, l, h) => vier(K, p, [[0, 0], [l / 3, 0], [l / 3, h / 3], [0, h / 3]], c);
    q([[d0, 0, z1], [d0, 0, z0], [d0, 2.7, z0], [d0, 2.7, z1]], 0.6, 2.7);
    q([[d1, 0, z0], [d1, 0, z1], [d1, 2.7, z1], [d1, 2.7, z0]], 0.6, 2.7);
    for (let i = 0; i < 3; i++) balken(T, 'bohle', [d0, 2.79, z0 + 0.1 + i * 0.2], [d1, 2.79, z0 + 0.1 + i * 0.2], 0.2, 0.18, [0.6, 0.55, 0.5], { enden: false, ab: i });
    krone(D, T, R, 4.03, 4.16, 0.1, true, 0.08, 0.08);
  }
}

/** Lichterketten von den Mauern zu den Häusern, in über 4 m Höhe */
function ketten(Z) {
  for (const [a, b] of [[[-16, 4.1, -8.3], [-14, 5.9, -19.8]], [[-9, 4.1, -8.3], [-10, 5.9, -19.8]], [[-14, 4.1, 8.3], [-11, 5.9, 19.8]], [[-6.5, 4.1, 7.8], [-4, 4.8, 4.9]]]) {
    seil(Z, a, b, 0.4);
    const n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.15);
    for (let i = 1; i < n; i++) {
      const f = i / n, m = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - 1.6 * f * (1 - f) - 0.16, a[2] + (b[2] - a[2]) * f];
      drehkoerper(Z, m, [[0.01, 0], [0.05, 0.035], [0.05, 0.075], [0.02, 0.12]], [1.7, 1.45, 0.95], 6);
      drehkoerper(Z, m, [[0.022, 0.12], [0.022, 0.16]], [0.12, 0.12, 0.12], 5);
    }
  }
}

// ---------- Balkon ----------

function podest(K, T, Q, B) {
  const R = { x0: -30, x1: -18, z0: 14.5, z1: 20 }, F = seite(R, 'n'), E = seite(R, 'e');
  const ton = (u, y) => mal([0.98, 0.93, 0.84], y < 0.1 ? 0.7 : 1);
  flaeche(Q, F, 0, F.len, 0, 2.4, [], { farbe: ton, sy: [0.4] });
  flaeche(Q, E, E.len - 1.8, E.len, 0, 2.4, [], { farbe: ton, sy: [0.4] });
  // vier zugemauerte Bögen: Bruchstein, nur oben im Schatten der Leibung (davor soll man Gegner gut sehen), davor der Bogen
  for (let i = 0; i < 4; i++) {
    const u = 1.5 + i * 3, r = 0.95, y = 1.15, ax = [[1, 0.3], [1, 0.3], [1, 0.3], [1, 0.3]], uv = (a, b) => [a / 3 + i * 0.3, b / 3];
    const w = 0.012, hell = mal(STEIN, 1.0), dunkel = mal(STEIN, 0.6), fuss = mal(STEIN, 0.84);
    vier(K, [F.p(u - r, 0, w), F.p(u + r, 0, w), F.p(u + r, y, w), F.p(u - r, y, w)], [uv(-r, 0), uv(r, 0), uv(r, y), uv(-r, y)], [fuss, fuss, hell, hell], false, ax);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 8, b = ((k + 1) * Math.PI) / 8, p = (t) => [Math.cos(t) * r, y + Math.sin(t) * r], [q0, q1] = [p(a), p(b)];
      vier(K, [F.p(u, y, w), F.p(u + q0[0], q0[1], w), F.p(u + q1[0], q1[1], w), F.p(u + q1[0], q1[1], w)], [uv(0, y), uv(...q0), uv(...q1), uv(...q1)], [hell, dunkel, dunkel, dunkel], false, ax);
    }
    bogen(T, F, u, y, r - 0.02, r + 0.2, 0.03, STEIN);
    for (const g of [-1, 1]) {
      const a = u + g * (r + 0.09);
      bahn(T, 'gewaende', y, (q, v) => F.p(a - 0.11 + v * 0.22, q, 0.03), STEIN, { hoch: true, ab: i });
      kasten(T, 'gesims', F, a - 0.15, a + 0.15, y - 0.08, y, 0, 0.05, STEIN);
    }
  }
  for (const [G, a, b] of [[F, 0, F.len], [E, E.len - 1.8, E.len]]) bahn(T, 'gesims', b - a, (s, t) => G.p(a + s, 2.26 + t * 0.16, 0.012 + t * 0.03), STEIN, { ab: a });
  vier(B, [[-30, 2.404, 20], [-18, 2.404, 20], [-18, 2.404, 14.5], [-30, 2.404, 14.5]], [[0, 0], [5, 0], [5, 2.29], [0, 2.29]], [1.1, 1.0, 0.9]);
  // Brüstung: verputztes Bruchsteinmäuerchen in der Farbe des Hauses, Deckplatten
  for (const r of [{ x0: -30, x1: -18, z0: 14.5, z1: 14.8 }, { x0: -18.3, x1: -18, z0: 14.8, z1: 16.3 }]) {
    for (const s of ['n', 's', 'w', 'e']) {
      const G = seite(r, s), n = Math.max(1, Math.round(G.len / 0.75)), su = Array.from({ length: n }, (_, i) => (i * G.len) / n);
      const loch = (u) => { const q = Math.sin(u * 1.13 + r.z0 + (s === 'n' ? 0 : 2)) + 0.6 * Math.sin(u * 2.9 + 1); return Math.max(0, q - 0.55); };
      flaeche(K, G, 0, G.len, 2.4, 3.4, [], {
        su, sy: [2.52, 2.9, 3.2], ab: [0.13, 0.41], farbe: (u, y) => mal(SAND, (y < 2.45 ? 0.82 : 1) * (0.98 + 0.05 * Math.sin(u * 0.9))),
        schaden: (u, y) => [Math.min(1, (y < 2.45 ? 0.55 : y > 3.3 ? 0.35 : 0) + loch(u) * (y < 3 ? 0.75 : 0.3)), y < 2.45 ? 0.6 : y > 3.3 ? 0.45 : 0.12],
      });
    }
    for (const s of ['n', 's', 'w', 'e']) { const G = seite(r, s); bahn(T, 'band', G.len + 0.05, (q, t) => G.p(q - 0.025, 3.36 + t * 0.095, 0.025), STEIN, { t1: 0.35 }); }
    const X = r.x1 - r.x0 > 1, len = X ? r.x1 - r.x0 : r.z1 - r.z0;
    bahn(T, 'band', len, (s, t) => (X ? [r.x0 + s, 3.455, r.z1 + 0.025 - t * 0.35] : [r.x1 + 0.025 - t * 0.35, 3.455, r.z1 - s]), STEIN, { kehr: !X });
  }
}

// ---------- Haus in der Mitte ----------

function mitte(K, D, T, Z) {
  const R = { x0: -4, x1: 4, z0: -5, z1: 5 }, ton = [0.92, 0.84, 0.68], r = seeded(77);
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s), quer = s === 'w' || s === 'e', L = quer ? [[3.6, 6.4, 0, 3]] : [];
    const wunden = quer ? [[1.4, 0.3, 1.0, 0.8], [8.6, 4.1, 0.9, 0.7]] : [[1.0, 0.4, 0.9, 0.75], [4.2, 4.4, 0.8, 0.6], [7, 0.2, 0.8, 0.7]];
    const su = [], sy = [0.3, 0.95, 4.5];
    for (const [u, y, g] of wunden) { su.push(u - g, u, u + g); sy.push(y - g * 0.8, y, y + g * 0.8); }
    flaeche(K, F, 0, F.len, 0, 5, L, {
      su, sy, farbe: (u) => mal(ton, 0.97 + 0.05 * Math.sin(u + 2)),
      schaden: (u, y) => {
        let a = y < 0.01 ? 0.4 : y < 0.31 ? 0.25 : 0;
        for (const [wu, wy, wr, wk] of wunden) a = Math.max(a, wk * (1 - Math.hypot(u - wu, (y - wy) * 1.2) / wr));
        return [Math.max(0, a), y < 0.31 ? 0.6 : y < 0.96 ? 0.15 : y > 4.49 ? 0.35 : 0.05];
      },
    });
    for (const u of [0, F.len - 0.46]) bahn(T, 'ecke', 4.45, (q, v) => F.p(u + (u ? 1 - v : v) * 0.46 + (u ? 0.016 : -0.016), 0.3 + q, 0.016), STEIN, { hoch: true, kehr: u > 0, ab: quer ? 0.42 : 0 });
    bahn(T, 'genoise', F.len + 0.3, (q, v) => F.p(-0.15 + q, 4.73 + v * 0.28, 0.012 + v * 0.14), misch(ton, WEISS, 0.5).map((v) => v * 1.1), { ab: r() });
    if (quer) {
      // Tunnel: Gewände und gerader Bogen aus Keilsteinen
      for (const [a, b] of [[3.35, 3.6], [6.4, 6.65]]) bahn(T, 'gewaende', 2.7, (q, v) => F.p(a + v * (b - a), 0.3 + q, 0.035), STEIN, { hoch: true, ab: a });
      tafel(T, 'sturz', [F.p(3.2, 2.99, 0.04), F.p(6.8, 2.99, 0.04), F.p(6.8, 3.62, 0.04), F.p(3.2, 3.62, 0.04)], STEIN);
      lampe(Z, F, 2.6, 2.9);
      lampe(Z, F, 7.4, 2.9);
      for (const u of [1.7, 8.3]) fenster(T, F, u, 3.1, 0.9, 1.15, { stein: true, laden: 'laden_l', col: BLAU, r });
    } else for (const x of [-2.2, 2.2]) fenster(T, F, F.u(x, 0), 3.1, 1.15, 1.2, { stein: true, laden: 'laden_l', col: BLAU, r });
  }
  // Durchgang: gekalkt, unten dunkler Anstrich, Balkendecke
  for (const s of ['s', 'n']) {
    const F = seite({ x0: -4, x1: 4, z0: s === 's' ? -5 : 1.4, z1: s === 's' ? -1.4 : 5 }, s);
    flaeche(K, F, 0, 8, 0, 1.2, [], { farbe: () => misch(ton, BLAU, 0.35), schaden: (u, y) => [y < 0.1 ? 0.35 : 0, y < 0.1 ? 0.7 : 0.2], sy: [0.3] });
    flaeche(K, F, 0, 8, 1.2, 3, [], { farbe: () => [0.9, 0.87, 0.79], schaden: () => [0, 0.12] });
  }
  vier(K, [[-4, 3, -1.4], [4, 3, -1.4], [4, 3, 1.4], [-4, 3, 1.4]], [[0, 0], [2.7, 0], [2.7, 0.93], [0, 0.93]], [0.7, 0.66, 0.58]);
  for (let x = -3.6; x < 3.7; x += 0.9) balken(T, 'bohle', [x, 2.92, -1.4], [x, 2.92, 1.4], 0.15, 0.17, [0.62, 0.57, 0.52], { enden: false, ab: x + 5, seiten: [1, 1, 0, 1] });
  // Dachrand: Ziegelreihe rings um das flache Dach
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s), k = 1 / 2.4, L = F.len;
    vier(D, [F.p(-0.18, 5.02, 0.18), F.p(L + 0.18, 5.02, 0.18), F.p(L - 0.35, 5.16, -0.35), F.p(0.35, 5.16, -0.35)], [[-0.18 * k, 0], [(L + 0.18) * k, 0], [(L - 0.35) * k, 0.55 * k], [0.35 * k, 0.55 * k]], [mal(ZIEGEL, 0.85), mal(ZIEGEL, 0.85), ZIEGEL, ZIEGEL]);
    bahn(T, 'stirn', L + 0.36, (q, t) => F.p(-0.18 + q, 4.94 + t * 0.12, 0.184), [0.95, 0.9, 0.85]);
  }
}

// ---------- Uhrturm ----------

function turm(T, Q) {
  const seiten = (h, fn) => { for (const s of ['n', 's', 'w', 'e']) fn(seite({ x0: -h, x1: h, z0: -h, z1: h }, s), s); };
  const PATINA = [0.075, 0.25, 0.18];
  // Schaft: Rundbogenfenster, zwei Gurtgesimse, Zahnschnitt unter dem Uhrgeschoss
  seiten(2.2, (F) => {
    const u = 2.2, P = F.p;
    tafel(T, 'fenster', [P(u - 0.32, 7.7, 0.02), P(u + 0.32, 7.7, 0.02), P(u + 0.32, 10.1, 0.02), P(u - 0.32, 10.1, 0.02)], [0.4, 0.42, 0.45], { aus: [0, 0, 0.5, 1] });
    for (let k = 0; k < 6; k++) {
      const p = (t) => P(u + Math.cos(t) * 0.32, 10.1 + Math.sin(t) * 0.32, 0.02), a = (k * Math.PI) / 6, b = ((k + 1) * Math.PI) / 6;
      tafel(T, 'lack', [P(u, 10.1, 0.02), p(a), p(b), p(b)], [0.03, 0.034, 0.04]);
    }
    for (const [a, b] of [[u - 0.5, u - 0.3], [u + 0.3, u + 0.5]]) bahn(T, 'gewaende', 2.4, (q, v) => P(a + v * (b - a), 7.7 + q, 0.05), STEIN, { hoch: true, ab: a });
    bogen(T, F, u, 10.1, 0.3, 0.52, 0.05, STEIN, 0, Math.PI, 8);
    kasten(T, 'gesims', F, u - 0.62, u + 0.62, 7.56, 7.7, 0, 0.12, STEIN);
    bahn(T, 'genoise', 3.8, (q, v) => P(0.3 + q, 12.32 + v * 0.29, 0.01 + v * 0.13), [0.95, 0.88, 0.8]);
  });
  for (const y of [6.7, 11.3]) seiten(2.32, (F) => { bahn(T, 'gesims', F.len + 0.1, (q, t) => F.p(q - 0.05, y + t * 0.18, 0.01 + t * 0.04), STEIN); bahn(T, 'gesims', F.len + 0.1, (q, t) => F.p(q - 0.05, y + 0.18, 0.05 - t * 0.2), STEIN); });
  // Uhrgeschoss: Ecksteine, Steinring um das Zifferblatt, Kragsteine
  seiten(2.35, (F) => {
    for (const u of [0, F.len - 0.46]) bahn(T, 'ecke', 3.2, (q, v) => F.p(u + (u ? 1 - v : v) * 0.46 + (u ? 0.016 : -0.016), 12.9 + q, 0.016), STEIN, { hoch: true, kehr: u > 0 });
    bogen(T, F, 2.35, 14.5, 1.27, 1.52, 0.055, mal(STEIN, 0.96), 0, Math.PI * 2, 24);
    bahn(T, 'genoise', F.len, (q, v) => F.p(q, 15.84 + v * 0.28, 0.01 + v * 0.08), [1, 0.95, 0.86]);
  });
  // Glockenstube: flache Bögen zwischen den Pfeilern (nur oben in den Ecken, die Glocke bleibt frei)
  seiten(2.3, (F) => {
    const b = 1.75, y0 = 18.45, h = 0.85, n = 8, u = 2.3, y = (x) => y0 + h * Math.sqrt(Math.max(0, 1 - (x / b) ** 2));
    for (let i = 0; i < n; i++) {
      const p = -b + (2 * b * i) / n, q = -b + (2 * b * (i + 1)) / n, c = [0.98, 0.93, 0.84];
      for (const [w, kehr] of [[0, false], [-0.4, true]]) vier(Q, [F.p(u + p, y(p), w), F.p(u + q, y(q), w), F.p(u + q, 19.4, w), F.p(u + p, 19.4, w)], [[p / 3, y(p) / 3], [q / 3, y(q) / 3], [q / 3, 6.47], [p / 3, 6.47]], c, kehr);
      vier(Q, [F.p(u + p, y(p), -0.4), F.p(u + q, y(q), -0.4), F.p(u + q, y(q), 0), F.p(u + p, y(p), 0)], [[p / 3, 0], [q / 3, 0], [q / 3, 0.13], [p / 3, 0.13]], mal(c, 0.6));
    }
    bahn(T, 'gesims', F.len + 0.1, (q, t) => F.p(q - 0.05, 18.3 + t * 0.14, t * 0.07), STEIN, { t1: 0.7 });
  });
  seiten(2.55, (F) => {
    bahn(T, 'gesims', F.len + 0.2, (q, t) => F.p(q - 0.1, 19.6 + t * 0.21, 0.01 + t * 0.09), STEIN);
    // Falze im Kupferdach, Grate
    const S = [2.55, 22.62, -2.55], e = (u) => F.p(u, 19.84, 0.13);
    for (let i = 1; i < 8; i++) {
      const u = -0.13 + (i * 5.36) / 8, d = Math.abs(u - 2.55) / 2.68, a = e(u), top = F.p(2.55 + (u - 2.55) * 1, 19.84 + 2.8 * (1 - d), 0.13 - 2.68 * (1 - d));
      balken(T, 'lack', a, top, 0.05, 0.06, PATINA, { enden: false, skala: 6 });
    }
    balken(T, 'lack', e(-0.13), F.p(...S), 0.1, 0.1, mal(PATINA, 1.15), { enden: false, skala: 6 });
  });
}
