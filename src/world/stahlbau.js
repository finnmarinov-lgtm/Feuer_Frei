import { TEIL, bahn, balken, kasten, mal, seite, tafel, vier } from './hausbau.js';
import { BOX } from './parts.js';

// Bauteile für Halle und Hafen: Seecontainer, Stahlträger, Rohre, Räder, Lastwagen, Gabelstapler. Texturen aus
// blender/arenen.py, geschrieben wird wie bei den Häusern direkt in die gesammelten Geometrien der Karte (hausbau.js):
// K = Blech mit Sicken (Material kasten), T = Bauteile vom Blatt (Material bau). Kollision hat davon nichts, die steht in
// der Karte; die Formen hier bleiben darin oder tragen nur wenige Zentimeter auf.

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const eins = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** nach dem Zusammensetzen (map.js, fertig): Fallrohre, Verbände, Antennen und hohe Geländer erst ab Niedrig */
export function stahlFertig(arena) {
  const fein = arena.group.children.find((o) => o.name === 'Arena_bau_fein');
  if (!fein) return;
  arena.onDetail((level) => {
    fein.visible = level > 0;
    // dünne Stangen werfen auf gröberen Schattenkarten nur gezackte Striche
    fein.castShadow = level >= 3;
  });
}

export const GUMMI = [1, 1, 1], WEISS = [0.86, 0.86, 0.84], DUNKEL = [0.1, 0.103, 0.11], STAHL = [0.36, 0.375, 0.39], ZINK = [0.6, 0.62, 0.63], WARNGELB = [0.72, 0.44, 0.045];

/** alles, was fn baut, ein zweites Mal um die Mitte der Karte gedreht (die Arenen sind punktsymmetrisch) */
export function doppelt(M, fn) {
  const ab = new Map(Object.entries(M).map(([k, a]) => [k, a.pos.length / 3]));
  const ib = new Map(Object.entries(M).map(([k, a]) => [k, a.idx.length]));
  fn();
  for (const [k, a] of Object.entries(M)) {
    const v0 = ab.get(k) ?? 0, v1 = a.pos.length / 3, i0 = ib.get(k) ?? 0, i1 = a.idx.length;
    for (let i = v0; i < v1; i++) {
      a.pos.push(-a.pos[i * 3], a.pos[i * 3 + 1], -a.pos[i * 3 + 2]);
      a.nrm.push(-a.nrm[i * 3], a.nrm[i * 3 + 1], -a.nrm[i * 3 + 2]);
      a.uv.push(a.uv[i * 2], a.uv[i * 2 + 1]);
      a.col.push(a.col[i * 3], a.col[i * 3 + 1], a.col[i * 3 + 2]);
      if (a.aux) a.aux.push(a.aux[i * 2], a.aux[i * 2 + 1]);
    }
    for (let i = i0; i < i1; i++) a.idx.push(a.idx[i] - v0 + v1);
  }
}

// ---------- Grundformen ----------

/** freistehender Kasten [x0, x1, y0, y1, z0, z1]; ohne: Seiten weglassen (v = +z, h = -z, r = +x, l = -x, o, u) */
export function klotz(T, [x0, x1, y0, y1, z0, z1], col, name = 'lackb', ohne = '') {
  kasten(T, name, seite({ x0, x1, z0, z1 }, 's'), 0, x1 - x0, y0, y1, z0 - z1, 0, col, ohne || ' ');
}

/** Kasten mit gebrochenen Kanten oben und an den Ecken (f Meter) */
export function fase(T, [x0, x1, y0, y1, z0, z1], col, f = 0.06, name = 'lackb') {
  const u = [[x0 + f, z1], [x1 - f, z1], [x1, z1 - f], [x1, z0 + f], [x1 - f, z0], [x0 + f, z0], [x0, z0 + f], [x0, z1 - f]];
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, k = 1 - (2 * f) / Math.min(x1 - x0, z1 - z0);
  const o = u.map(([x, z]) => [mx + (x - mx) * k, mz + (z - mz) * k]);
  for (let i = 0; i < 8; i++) {
    const a = u[i], b = u[(i + 1) % 8], c = o[(i + 1) % 8], d = o[i];
    tafel(T, name, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1 - f, b[1]], [a[0], y1 - f, a[1]]], col);
    tafel(T, name, [[a[0], y1 - f, a[1]], [b[0], y1 - f, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]]], mal(col, 1.06));
  }
  for (let i = 1; i < 7; i += 2) {
    vier(T, [o[0], o[i], o[i + 1], o[i + 2]].map(([x, z]) => [x, y1, z]), [0, 1, 2, 3].map(() => mitte(name)), mal(col, 1.04));
  }
}
const mitte = (name) => { const [a, b, c, d] = TEIL[name]; return [(a + c) / 2, (b + d) / 2]; };

/** Rohr von a nach b */
export function rohr(T, a, b, r, col, { n = 8, name = 'lackb', skala = 4, enden = false } = {}) {
  const d = minus(b, a), len = Math.hypot(...d), dir = eins(d);
  const q = eins(kreuz(dir, Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), h = kreuz(q, dir);
  const at = (s, w) => [0, 1, 2].map((i) => a[i] + dir[i] * s + (q[i] * Math.cos(w) + h[i] * Math.sin(w)) * r);
  for (let i = 0; i < n; i++) {
    const w = (i / n) * Math.PI * 2, dw = (Math.PI * 2) / n;
    bahn(T, name, len, (s, t) => at(s, w + t * dw), col, { skala, t0: i / n, t1: (i + 1) / n });
    if (enden) {
      const m = mitte(name), uv = [m, m, m, m];
      vier(T, [a, at(0, w + dw), at(0, w), at(0, w)], uv, col);
      vier(T, [b, at(len, w), at(len, w + dw), at(len, w + dw)], uv, col);
    }
  }
}

/** Fachwerkträger: Obergurt und Untergurt von a nach b (Achse dazwischen in Metern hoch), Pfosten und Streben je feld Meter */
export function fachwerk(T, a, b, hoch, feld, col, { gurt = 0.16, stab = 0.08 } = {}) {
  const d = minus(b, a), n = Math.max(2, Math.round(Math.hypot(...d) / feld));
  const P = (f, y) => [a[0] + d[0] * f, a[1] + d[1] * f + y, a[2] + d[2] * f];
  for (const y of [gurt / 2, hoch - gurt / 2]) balken(T, 'lackb', P(0, y), P(1, y), gurt, gurt, col, { skala: 4 });
  for (let i = 0; i <= n; i++) {
    if (i) balken(T, 'lackb', P((i - 1) / n, i % 2 ? gurt : hoch - gurt), P(i / n, i % 2 ? hoch - gurt : gurt), stab, stab, mal(col, 0.94), { enden: false, skala: 3 });
    balken(T, 'lackb', P(i / n, gurt), P(i / n, hoch - gurt), stab * 0.8, stab * 0.8, mal(col, 0.94), { enden: false, skala: 3 });
  }
}

/** Geländer entlang einer Linie von Punkten [x, y, z] (Fußpunkte): Pfosten, Handlauf, Knieleiste */
export function gelaender(Z, pts, col, { h = 1.05, feld = 1.5, dick = 0.045 } = {}) {
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1], d = minus(b, a), n = Math.max(1, Math.round(Math.hypot(...d) / feld));
    const P = (f, y) => [a[0] + d[0] * f, a[1] + d[1] * f + y, a[2] + d[2] * f];
    for (const y of [h, h * 0.52]) balken(Z, 'lackb', P(0, y), P(1, y), dick, dick, col, { skala: 5, enden: false });
    for (let i = k ? 1 : 0; i <= n; i++) balken(Z, 'lackb', P(i / n, 0), P(i / n, h), dick, dick, col, { enden: false, skala: 2 });
  }
}

/** Leiter an einer Wandseite, von beiden Seiten zu sehen; korb: ab dieser Höhe Rückenschutz */
export function leiter(Z, F, u, y0, y1, w, col, korb = 0) {
  const P = F.p, b = 0.25;
  bahn(Z, 'leiter', y1 - y0, (s, t) => P(u - b + t * 2 * b, y0 + s, w), col, { hoch: true });
  bahn(Z, 'leiter', y1 - y0, (s, t) => P(u + b - t * 2 * b, y0 + s, w - 0.012), col, { hoch: true });
  for (let y = y0 + 0.4; y < y1; y += 2.4) for (const g of [-b, b]) kasten(Z, 'lackb', F, u + g - 0.02, u + g + 0.02, y, y + 0.05, 0, w, col, 'hv');
  if (!korb) return;
  const n = 6, K = (i) => { const a = (i / n) * Math.PI; return [u + 0.36 * Math.cos(a), w + 0.08 + 0.62 * Math.sin(a)]; };
  for (let y = korb; y <= y1 + 0.9; y += 1.1) for (let i = 0; i < n; i++) balken(Z, 'lackb', P(K(i)[0], y, K(i)[1]), P(K(i + 1)[0], y, K(i + 1)[1]), 0.02, 0.05, col, { enden: false });
  for (let i = 1; i < n; i++) balken(Z, 'lackb', P(K(i)[0], korb, K(i)[1]), P(K(i)[0], y1 + 0.9, K(i)[1]), 0.02, 0.035, col, { enden: false, skala: 5 });
}

/** Form für die glatten Kästen der Karte (map.js, form): derselbe Kasten, aber mit abgegriffenem Lack */
export function stahlkasten(T, b, col) {
  const d = [0, 1, 2].map((i) => b.max[i] - b.min[i]), m = [0, 1, 2].map((i) => (b.max[i] + b.min[i]) / 2);
  const l = d.indexOf(Math.max(...d)), a = [...m], e = [...m];
  a[l] = b.min[l];
  e[l] = b.max[l];
  // balken: breit ist quer (waagerecht), hoch die andere Richtung
  const [q, h] = l === 1 ? [d[2], d[0]] : [d[l === 0 ? 2 : 0], d[1]];
  balken(T, 'lackb', a, e, q, h, col, { ab: m[0] * 1.7 + m[2] * 2.3, skala: Math.max(2, Math.min(5, Math.max(q, h) / 0.3)) });
}

/** Rückwand im Regal: dünnes Blech mit Sicken, von beiden Seiten zu sehen */
export function rueckwand(K, b, col) {
  K.aux ||= [];
  const R = { x0: b.min[0], x1: b.max[0], z0: b.min[2], z1: b.max[2] }, y0 = b.min[1], y1 = b.max[1];
  for (const s of ['n', 's']) {
    const F = seite(R, s), P = F.p, L = F.len;
    sickenblech(K, [P(0, y0, 0), P(L, y0, 0), P(L, y1, 0), P(0, y1, 0)], L, y1 - y0, col, [0.3, SAUBER[0], 0.3 + L / 24, SAUBER[1]], [b.min[0] * 0.37, 0]);
  }
}

/** Regalständer: gelochtes Profil, senkrecht */
export function staender(T, b, col) {
  const R = { x0: b.min[0], x1: b.max[0], z0: b.min[2], z1: b.max[2] };
  for (const s of ['n', 's', 'w', 'e']) { const F = seite(R, s); bahn(T, 'loch', b.max[1] - b.min[1], (q, t) => F.p(t * F.len, b.min[1] + q, 0), col, { hoch: true, ab: 0.02 }); }
}

/** Form für Ware im Regal: Kartons oder eine gewickelte Palette statt eines glatten Kastens */
export const warenform = (art) => (T, b) => ware(T, [b.min[0], b.max[0], b.min[1], b.max[1], b.min[2], b.max[2]], art);

/** Stufe einer Stahltreppe (längs zu X, oben nach -X): Trittfläche aus Gitterrost, Setzstufe und Wangen aus Blech */
export function stufe(T, b, col) {
  const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max, L = z1 - z0;
  tafel(T, 'gitterrost', [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [1, 1, 1], { aus: [0, 0, Math.min(1, x1 - x0), Math.min(1, L)] });
  for (const s of ['w', 'e']) {
    const F = seite({ x0, x1, z0, z1 }, s), P = F.p, u = Math.max(y0, y1 - 0.32);
    tafel(T, 'lackb', [P(0, u, 0), P(L, u, 0), P(L, y1, 0), P(0, y1, 0)], mal(col, 0.75));
    tafel(T, 'warn', [P(0, y1 - 0.05, 0.004), P(L, y1 - 0.05, 0.004), P(L, y1, 0.004), P(0, y1, 0.004)], [1, 1, 1], { aus: [0, 0.4, 1, 0.6] });
  }
  for (const s of ['n', 's']) {
    const F = seite({ x0, x1, z0, z1 }, s), P = F.p;
    bahn(T, 'platte', y1 - y0, (q, t) => P((x1 - x0) * (1 - t), y0 + q, 0), col, { t0: 0.1, t1: 0.6, ab: x0 * 0.7 });
  }
}

// ---------- Seecontainer ----------

// Zeile im Bild der ganzen Seiten (kasten/arm): v von unten
const zeile = (r) => [1 - (r + 1) / 8 + 0.0016, 1 - r / 8 - 0.0016];
const SAUBER = zeile(7);

/** Blech mit Sicken: Viereck p (breit x hoch Meter), m: Ausschnitt [u0, v0, u1, v1] im Bild der ganzen Seiten */
export function sickenblech(K, p, breit, hoch, col, m, ab = [0, 0]) {
  const u0 = ab[0], u1 = ab[0] + breit / 2.8, v0 = ab[1], v1 = ab[1] + hoch / 2.6;
  vier(K, p, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], col, false, [[m[0], m[1]], [m[2], m[1]], [m[2], m[3]], [m[0], m[3]]]);
}

/**
 * Seecontainer auf der Grundfläche R, Unterkante y: Sickenblech zurückgesetzt zwischen Eckpfosten und Holmen, Türen, Nummern.
 * ax: längs zu X, door: Türen am größeren (1) oder kleineren Ende (-1), nr: Aufschrift und Verwitterung, unten: auch der Boden
 */
export function seecontainer(K, T, R, y, c, { ax = true, door = 1, nr = 0, unten = false } = {}) {
  const H = BOX.h, len = ax ? R.x1 - R.x0 : R.z1 - R.z0, lang = len > 8, w = 0.03, rahmen = mal(c, 0.84);
  const hell = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 0.34, schrift = hell ? [0.05, 0.08, 0.15] : [1, 1, 0.96];
  const ab = [(nr * 3) % 10 / 10, (nr * 0.37) % 1];
  let m;
  if (lang) m = [0, zeile(nr % 4)[0], 1, zeile(nr % 4)[1]];
  else {
    // kurze: zwei je Zeile, die ganz kurzen ohne Aufschrift
    const k = len > 4 ? nr % 6 : 3 + (nr % 2) * 2, h = (k % 2) * 0.5, [a, b] = zeile(4 + (k >> 1));
    m = [h + 0.001, a, h + 0.499 * Math.min(1, len / 6.06), b];
  }
  const ende = [0.501, zeile(6)[0], 0.501 + 0.2, zeile(6)[1]];
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s), P = F.p, L = F.len, laengs = ax === (s === 'n' || s === 's');
    const tuer = !laengs && (ax ? s === 'e' : s === 's') === door > 0;
    const V = (a, b, y0, y1, q) => [P(a, y0, q), P(b, y0, q), P(b, y1, q), P(a, y1, q)];
    if (tuer) tafel(T, 'tuer_c', V(0.13, L - 0.13, y + 0.14, y + H - 0.12, 0.014), c);
    else sickenblech(K, V(0, L, y, y + H, 0), L, H, c, laengs ? m : ende, ab);
    // Pfosten mit Eckbeschlägen, dazu ihre schmale Innenseite
    tafel(T, 'pfosten', V(-w, 0.13, y, y + H, w), rahmen);
    tafel(T, 'pfosten', V(L - 0.13, L + w, y, y + H, w), rahmen);
    tafel(T, 'pfosten', [P(0.13, y, w), P(0.13, y, 0), P(0.13, y + H, 0), P(0.13, y + H, w)], mal(rahmen, 0.8), { aus: [0, 0.1, 0.2, 0.9] });
    tafel(T, 'pfosten', [P(L - 0.13, y, 0), P(L - 0.13, y, w), P(L - 0.13, y + H, w), P(L - 0.13, y + H, 0)], mal(rahmen, 0.8), { aus: [0, 0.1, 0.2, 0.9] });
    const o = { skala: 2.6, ab: nr * 1.3 }, B = L - 0.26;
    bahn(T, 'holm', B, (q, t) => P(0.13 + q, y + t * 0.14, 0.024), rahmen, o);
    bahn(T, 'holm', B, (q, t) => P(0.13 + q, y + 0.14, 0.024 - t * 0.024), mal(rahmen, 0.9), { ...o, t0: 0.4, t1: 0.6 });
    bahn(T, 'holm', B, (q, t) => P(0.13 + q, y + H - 0.12 + t * 0.12, 0.024), rahmen, o);
    bahn(T, 'holm', B, (q, t) => P(0.13 + q, y + H - 0.12, t * 0.024), mal(rahmen, 0.6), { ...o, t0: 0.4, t1: 0.6 });
    const zeileIso = (i, a, b, y0, q) => tafel(T, 'iso', V(a, b, y0, y0 + (b - a) * 0.1, q), schrift, { aus: [0, 1 - (i + 1) / 5, 1, 1 - i / 5] });
    if (laengs) zeileIso(nr % 3, L - 1.75, L - 0.25, y + 2.24, 0.004);
    if (tuer) {
      zeileIso(nr % 3, 1.30, 2.24, y + 2.19, 0.03);
      zeileIso(3, 1.42, 2.14, y + 2.10, 0.03);
      zeileIso(4, 1.42, 2.14, y + 2.02, 0.03);
    }
  }
  const X0 = R.x0 - w, X1 = R.x1 + w, Z0 = R.z0 - w, Z1 = R.z1 + w, Y = y + H;
  const dach = ax ? [[X0, Y, Z1], [X1, Y, Z1], [X1, Y, Z0], [X0, Y, Z0]] : [[X1, Y, Z1], [X1, Y, Z0], [X0, Y, Z0], [X0, Y, Z1]];
  sickenblech(K, dach, len, BOX.w, mal(c, 0.92), [0, SAUBER[0], len / 12.2, SAUBER[1]], ab);
  if (unten) sickenblech(K, [[X0, y, Z0], [X1, y, Z0], [X1, y, Z1], [X0, y, Z1]], len, BOX.w, mal(c, 0.4), [0, SAUBER[0], len / 12.2, SAUBER[1]], ab);
}

// ---------- Fahrzeuge ----------

/** Rad mit Achse längs z um m (quer: längs x), Felge nach hin (1 oder -1) */
export function rad(T, m, r, breit, hin, felge = [0.62, 0.63, 0.64], n = 14, quer = false) {
  const y = m[1], b = breit / 2, Q = (dx, h, dz) => (quer ? [m[0] + dz, h, m[2] - dx] : [m[0] + dx, h, m[2] + dz]);
  for (const g of [1, -1]) {
    tafel(T, 'rad', [Q(-g * r, y - r, g * b), Q(g * r, y - r, g * b), Q(g * r, y + r, g * b), Q(-g * r, y + r, g * b)], g === hin ? felge : mal(felge, 0.35));
  }
  const P = (i, g) => { const w = (i / n) * Math.PI * 2; return Q(Math.cos(w) * r * 0.985, y + Math.sin(w) * r * 0.985, g * b); };
  const u = (Math.PI * 2 * r) / n;
  for (let i = 0; i < n; i++) tafel(T, 'profil', [P(i, -1), P(i + 1, -1), P(i + 1, 1), P(i, 1)], GUMMI, { aus: [(i % 3) / 3, 0, (i % 3) / 3 + Math.min(0.33, u), 1] });
}

/** Sattelzug: Auflieger ab x0, Zugmaschine nach +X, Breite z0 bis z0 + 2,5 (Kästen dazu in hafen.js) */
export function sattelzug(T, x0, z0, farbe) {
  const z1 = z0 + 2.5, m = (z0 + z1) / 2, D = DUNKEL;
  // Rahmen des Aufliegers: zwei Träger, Querträger, Kopfstücke mit Containerverriegelung
  for (const z of [m - 0.45, m + 0.45]) balken(T, 'platte', [x0, 1.02, z], [x0 + 12.2, 1.02, z], 0.16, 0.34, mal(D, 1.5));
  for (const x of [x0 + 0.1, x0 + 3.9, x0 + 6.1, x0 + 8.3, x0 + 12.1]) balken(T, 'lackb', [x, 1.14, z0 + 0.02], [x, 1.14, z1 - 0.02], 0.2, 0.2, mal(D, 1.5), { skala: 3 });
  klotz(T, [x0 - 0.03, x0 + 0.02, 0.62, 0.86, z0 + 0.25, z1 - 0.25], mal(D, 1.3));
  klotz(T, [x0 - 0.05, x0 + 0.03, 0.66, 0.8, z0 + 0.3, z0 + 0.6], [0.75, 0.06, 0.04]);
  klotz(T, [x0 - 0.05, x0 + 0.03, 0.66, 0.8, z1 - 0.6, z1 - 0.3], [0.75, 0.06, 0.04]);
  tafel(T, 'warn', [[x0 - 0.035, 0.63, z0 + 0.7], [x0 - 0.035, 0.63, z1 - 0.7], [x0 - 0.035, 0.84, z1 - 0.7], [x0 - 0.035, 0.84, z0 + 0.7]], [1, 1, 1]);
  for (const x of [x0 + 0.7, x0 + 1.75, x0 + 2.8]) {
    rohr(T, [x, 0.5, z0 + 0.3], [x, 0.5, z1 - 0.3], 0.07, D, { n: 5 });
    for (const [z, g] of [[z0 + 0.2, -1], [z1 - 0.2, 1]]) {
      rad(T, [x, 0.49, z], 0.49, 0.38, g);
      balken(T, 'lackb', [x - 0.42, 1.0, z], [x + 0.42, 1.0, z], 0.42, 0.03, D);
    }
  }
  for (const z of [z0 + 0.55, z1 - 0.55]) {
    balken(T, 'lackb', [x0 + 8.65, 0.04, z], [x0 + 8.65, 0.95, z], 0.11, 0.11, mal(D, 2), { skala: 2 });
    klotz(T, [x0 + 8.52, x0 + 8.78, 0, 0.05, z - 0.13, z + 0.13], mal(D, 2));
  }
  // Zugmaschine: Rahmen, Sattelplatte, Tanks, Batteriekasten, Luftkessel
  const k = x0 + 10.6, K1 = x0 + 15;
  klotz(T, [k, K1 - 0.4, 0.55, 0.92, m - 0.42, m + 0.42], D);
  klotz(T, [k + 0.55, k + 1.5, 0.92, 0.98, m - 0.5, m + 0.5], mal(D, 1.6));
  for (const z of [z0 + 0.42, z1 - 0.42]) {
    rohr(T, [k + 1.72, 0.64, z], [k + 2.75, 0.64, z], 0.27, ZINK, { n: 10, enden: true });
    for (const x of [k + 1.95, k + 2.5]) rohr(T, [x, 0.64, z], [x + 0.05, 0.64, z], 0.28, D, { n: 10 });
  }
  for (const [x, g] of [[x0 + 11.6, 0], [x0 + 14.25, 1]]) {
    for (const [z, s] of [[z0 + 0.22, -1], [z1 - 0.22, 1]]) {
      rad(T, [x, 0.5, z], 0.5, g ? 0.34 : 0.44, s, g ? [0.7, 0.71, 0.72] : [0.5, 0.51, 0.52]);
      if (!g) balken(T, 'lackb', [x - 0.5, 1.03, z], [x + 0.5, 1.03, z], 0.46, 0.03, D);
    }
  }
  // Fahrerhaus: vorn oben leicht zurück
  const a = x0 + 12.4, y0 = 0.45, y1 = 3.35, v = K1 - 0.13;
  tafel(T, 'seite', [[a, y0, z1], [K1, y0, z1], [v, y1, z1], [a, y1, z1]], farbe);
  tafel(T, 'seite', [[K1, y0, z0], [a, y0, z0], [a, y1, z0], [v, y1, z0]], farbe, { spiegel: true });
  tafel(T, 'front', [[K1, y0, z1], [K1, y0, z0], [v, y1, z0], [v, y1, z1]], farbe);
  tafel(T, 'lackb', [[a, y0, z0], [a, y0, z1], [a, y1, z1], [a, y1, z0]], mal(farbe, 0.8));
  tafel(T, 'lackb', [[a, y1, z1], [v, y1, z1], [v, y1, z0], [a, y1, z0]], farbe);
  for (const g of [-1, 1]) {
    const z = g > 0 ? z1 : z0;
    balken(T, 'lackb', [K1 - 0.45, 2.75, z], [K1 - 0.25, 2.78, z + g * 0.24], 0.03, 0.03, D);
    klotz(T, [K1 - 0.31, K1 - 0.2, 2.2, 2.8, z + g * 0.13 - 0.1, z + g * 0.13 + 0.1], D);
    // Auspuff und Ansaugrohr hinter dem Haus
    rohr(T, [a - 0.12, 1.0, z - g * 0.32], [a - 0.12, 3.3, z - g * 0.32], 0.07, g > 0 ? ZINK : D, { n: 7 });
  }
}

/** Gabelstapler um (cx, cz), Gabel nach +X; bleibt in den Kästen aus parts.js (forklift) */
export function stapler(T, cx, cz, farbe = WARNGELB) {
  const X = (x) => cx + x, D = DUNKEL;
  fase(T, [X(-1.0), X(0.6), 0.25, 0.78, cz - 0.6, cz + 0.6], farbe, 0.05);
  // Motorhaube unter dem Sitz, Trittstufe vorn frei
  fase(T, [X(-1.0), X(-0.12), 0.76, 1.25, cz - 0.56, cz + 0.56], farbe, 0.09);
  klotz(T, [X(-0.12), X(0.6), 0.78, 0.8, cz - 0.56, cz + 0.56], mal(D, 1.4), 'gitterrost', 'u');
  klotz(T, [X(0.42), X(0.6), 0.78, 1.25, cz - 0.56, cz + 0.56], farbe);
  // Gegengewicht
  fase(T, [X(-1.32), X(-0.96), 0.27, 1.1, cz - 0.62, cz + 0.62], mal(D, 1.5), 0.13);
  tafel(T, 'warn', [[X(-1.325), 0.4, cz - 0.42], [X(-1.325), 0.4, cz + 0.42], [X(-1.325), 0.61, cz + 0.42], [X(-1.325), 0.61, cz - 0.42]], [1, 1, 1]);
  for (const [z, g] of [[cz - 0.64, -1], [cz + 0.64, 1]]) {
    rad(T, [X(-0.75), 0.25, z], 0.25, 0.2, g, farbe, 12);
    rad(T, [X(0.3), 0.3, z], 0.3, 0.22, g, farbe, 12);
    // Schutzdach auf vier Pfosten, vorn schräg
    balken(T, 'lackb', [X(-0.8), 1.2, z - g * 0.14], [X(-0.78), 2.22, z - g * 0.14], 0.07, 0.07, D, { skala: 2 });
    balken(T, 'lackb', [X(0.46), 1.2, z - g * 0.14], [X(0.33), 2.22, z - g * 0.14], 0.07, 0.07, D, { skala: 2 });
    balken(T, 'lackb', [X(-0.9), 2.24, z - g * 0.12], [X(0.45), 2.24, z - g * 0.12], 0.07, 0.08, D, { skala: 2 });
    // Mast: zwei Schienen, Zylinder, Kette
    klotz(T, [X(0.62), X(0.72), 0.1, 2.5, cz + g * 0.37 - 0.05, cz + g * 0.37 + 0.05], mal(D, 1.6));
    rohr(T, [X(0.67), 0.2, cz + g * 0.24], [X(0.67), 2.2, cz + g * 0.24], 0.035, ZINK, { n: 6 });
    klotz(T, [X(0.72), X(1.9), 0.08, 0.125, cz + g * 0.31 - 0.06, cz + g * 0.31 + 0.06], mal(D, 1.8));
  }
  for (let i = 0; i < 6; i++) balken(T, 'lackb', [X(-0.84 + i * 0.24), 2.25, cz - 0.5], [X(-0.84 + i * 0.24), 2.25, cz + 0.5], 0.05, 0.05, D, { enden: false });
  for (const y of [0.32, 1.35, 2.42]) klotz(T, [X(0.63), X(0.71), y, y + 0.1, cz - 0.34, cz + 0.34], mal(D, 1.6));
  klotz(T, [X(0.72), X(0.77), 0.12, 0.62, cz - 0.48, cz + 0.48], mal(D, 1.5));
  for (const z of [-0.4, -0.15, 0.15, 0.4]) klotz(T, [X(0.73), X(0.76), 0.6, 1.05, cz + z - 0.02, cz + z + 0.02], mal(D, 1.5));
  // Sitz, Lenkrad, Leuchte
  fase(T, [X(-0.62), X(-0.2), 1.25, 1.36, cz - 0.24, cz + 0.24], mal(D, 0.7), 0.03);
  balken(T, 'lackb', [X(-0.56), 1.3, cz], [X(-0.68), 1.72, cz], 0.44, 0.09, mal(D, 0.7));
  balken(T, 'lackb', [X(0.42), 1.2, cz], [X(0.2), 1.5, cz], 0.05, 0.05, D);
  rohr(T, [X(0.2), 1.49, cz], [X(0.18), 1.52, cz], 0.17, D, { n: 10, enden: true });
  klotz(T, [X(-0.85), X(-0.75), 2.28, 2.36, cz - 0.05, cz + 0.05], [1.1, 0.4, 0.03]);
}

/** Palette mit Ware in den Grenzen [x0, x1, y0, y1, z0, z1]: art 'karton' oder 'wickel' */
export function ware(T, [x0, x1, y0, y1, z0, z1], art, col = [1, 1, 1], palette = true) {
  const p = palette ? 0.144 : 0, R = { x0, x1, z0, z1 };
  const I = { x0: x0 + 0.02, x1: x1 - 0.02, z0: z0 + 0.02, z1: z1 - 0.02 };
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(I, s), G = seite(R, s), h = Math.min(1, (y1 - y0 - p) / 1.1);
    const n = Math.max(1, Math.round(F.len / 1.2)), b = F.len / n, aus = Math.min(1, b / 1.2);
    for (let i = 0; i < n; i++) tafel(T, art, [F.p(i * b, y0 + p, 0), F.p((i + 1) * b, y0 + p, 0), F.p((i + 1) * b, y1, 0), F.p(i * b, y1, 0)], mal(col, 0.94 + 0.09 * ((i * 7 + x0 * 3) % 1)), { aus: [0, 0, aus, h] });
    if (palette) {
      const k = Math.max(1, Math.round(G.len / 1.2));
      for (let i = 0; i < k; i++) tafel(T, 'palette', [G.p((i * G.len) / k, y0, 0), G.p(((i + 1) * G.len) / k, y0, 0), G.p(((i + 1) * G.len) / k, y0 + p, 0), G.p((i * G.len) / k, y0 + p, 0)], [1, 1, 1]);
    }
  }
  const aus = art === 'karton' ? [0.02, 0.36, 0.45, 0.64] : [0.1, 0.1, 0.6, 0.6];
  tafel(T, art, [[I.x0, y1, I.z1], [I.x1, y1, I.z1], [I.x1, y1, I.z0], [I.x0, y1, I.z0]], col, { aus });
}
