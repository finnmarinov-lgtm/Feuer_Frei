import * as THREE from 'three';
import { CLEAR, clamp01, fbm, noise, REACH, smooth } from './landplan.js';
import { seeded } from './zufall.js';

// Kleinteile der Landschaft für die Luftansicht (seit 01.01.2027, Finns Wunsch: „die Grafiken drum herum mit dem Heli“):
// Körnung des Bodens mit Gestrüpp, Schneewehen und Felsschichten, Felsgruppen mit Geröll, Büsche, Trockenmauern an den
// Feldern, Hofmauern, geparkte Autos und Strommasten. world/landscape.js setzt sie ins Gelände, world/landpaint.js malt
// ihre Schatten. Der Plan (landplan.js) bleibt, wie er ist: Nach ihm ist das Rundbild am Boden gerechnet.
//
// Nichts davon ist fest, und nichts davon ragt höher als HOCH über den Boden: Tiefer als 9 m kommt der Hubschrauber
// außerhalb der Arena nicht herunter (OUTSIDE in game/heli.js), der Bomber erst recht nicht. Man kann also nirgends
// durch einen Felsen fliegen und an nichts Unsichtbarem abstürzen.

export const HOCH = 8;

// so viele Büsche und Felsgruppen zeigt jede Grafikstufe (die nächsten zuerst)
export const BUESCHE = [450, 900, 2200, 4200, 6000];
export const FELSEN = [110, 140, 240, 1e4, 1e4];

// ---------- Körnung des Bodens ----------

/** Rauschen auf einem Raster, in beiden Richtungen kachelbar; fx, fy = Felder je Kachel */
function rauschen(n, fx, fy, rand) {
  const g = new Float32Array(fx * fy).map(rand), out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const Y = (y / n) * fy, j = Math.floor(Y), v = Y - j, sv = v * v * (3 - 2 * v), r0 = j * fx, r1 = ((j + 1) % fy) * fx;
    for (let x = 0; x < n; x++) {
      const X = (x / n) * fx, i = Math.floor(X), u = X - i, su = u * u * (3 - 2 * u), k = (i + 1) % fx;
      const a = g[r0 + i] + (g[r0 + k] - g[r0 + i]) * su, b = g[r1 + i] + (g[r1 + k] - g[r1 + i]) * su;
      out[y * n + x] = a + (b - a) * sv;
    }
  }
  return out;
}

/**
 * Ein Bild, vier Werte (kachelbar, landscape.js liest es mehrfach in verschiedenen Größen):
 * R Körnung, G Gestrüpp (Höhe der Büschel), B Licht auf Wehen, Erdschollen und Büscheln samt ihren Schatten (0,5 = eben),
 * A Felsschichten, von der Seite gesehen (hell = Absatz, auf dem etwas liegen bleibt; dunkel = Fuge).
 * Die Sonne steht fest, deshalb darf ihr Licht schon im Bild stecken.
 */
export function bodenTextur(sun) {
  const n = 512, rand = seeded(4711), N = n * n;
  const r = (fx, fy = fx) => rauschen(n, fx, fy, rand);
  const a1 = r(16), a2 = r(46), a3 = r(122), a4 = r(256);
  // Wehen: lang gezogene Rücken quer zum Wind, dazu kleine Rippel
  const w1 = r(9, 22), w2 = r(26, 64), w3 = r(60, 150);
  const busch = new Float32Array(N), wehe = new Float32Array(N);
  for (let i = 0; i < N; i++) wehe[i] = 1.5 * (1 - Math.abs(w1[i] * 2 - 1)) + 0.6 * w2[i] + 0.3 * w3[i] + 0.35 * a2[i];
  for (let k = 0; k < 2600; k++) {
    const cx = rand() * n, cy = rand() * n, dicht = a1[(Math.floor(cy) % n) * n + (Math.floor(cx) % n)];
    if (rand() > dicht * 1.5 - 0.2) continue;
    const R = 1.6 + rand() ** 3 * 6, hoch = 0.45 + 0.55 * rand(), e = Math.ceil(R * 1.5), q = rand() * 3;
    for (let y = -e; y <= e; y++) {
      for (let x = -e; x <= e; x++) {
        const i = ((Math.floor(cy) + y + n) % n) * n + ((Math.floor(cx) + x + n) % n);
        // unrund und zerzaust
        const d = Math.hypot(x, y) / (R * (0.45 + 0.6 * a3[i] + 0.5 * a4[i] + 0.16 * Math.sin(3 * Math.atan2(y, x) + q * 2)));
        if (d < 1) busch[i] = Math.max(busch[i], hoch * (1 - d * d * d));
      }
    }
  }
  const s1 = r(5, 22), s2 = r(14, 55), s3 = r(64, 20), s4 = r(90, 128);
  const fels = new Float32Array(N);
  for (let i = 0; i < N; i++) fels[i] = 0.9 * s1[i] + 0.55 * s2[i] + 0.34 * Math.min(1, Math.abs(s3[i] * 2 - 1) * 3) + 0.25 * s4[i];
  const l = Math.hypot(sun.x, sun.z) || 1, sx = Math.round((sun.x / l) * 2), sy = Math.round((sun.z / l) * 2);
  const data = new Uint8Array(N * 4), at = (x, y) => ((y + n) % n) * n + ((x + n) % n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x, v = 0.42 * a1[i] + 0.28 * a2[i] + 0.18 * a3[i] + 0.12 * a4[i];
      // zur Sonne hin abfallend = hell; Büschel werfen einen kurzen Schatten von ihr weg
      const hang = wehe[at(x - sx, y - sy)] - wehe[at(x + sx, y + sy)] + 0.5 * (busch[at(x - sx, y - sy)] - busch[at(x + sx, y + sy)]);
      const schatten = Math.max(0, busch[at(x + sx * 2, y + sy * 2)], busch[at(x + sx * 3, y + sy * 3)] - 0.15) * (1 - busch[i]);
      const schicht = fels[at(x, y - 1)] - fels[at(x, y + 2)];
      data[i * 4] = 255 * clamp01(0.62 + 0.62 * (v - 0.5));
      data[i * 4 + 1] = 255 * clamp01(busch[i]);
      data[i * 4 + 2] = 255 * clamp01(0.5 + 1.1 * hang - 0.42 * schatten);
      data[i * 4 + 3] = 255 * clamp01(0.5 + 1.9 * schicht + 0.3 * (s2[i] - 0.5));
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ---------- Felsgruppen ----------

/** konvexer Körper als Liste ebener Vielecke; kappen schneidet ab, was jenseits der Ebene n·p = d liegt */
function kappen(flaechen, [nx, ny, nz], d) {
  const out = [], naht = [];
  const s = (p) => p[0] * nx + p[1] * ny + p[2] * nz - d;
  for (const f of flaechen) {
    const neu = [];
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length], sa = s(a), sb = s(b);
      if (sa <= 0) neu.push(a);
      if (sa < 0 !== sb < 0) {
        const t = sa / (sa - sb), p = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
        neu.push(p);
        naht.push(p);
      }
    });
    if (neu.length > 2) out.push(neu);
  }
  if (naht.length > 2) {
    // Schnittfläche: Punkte der Reihe nach um ihre Mitte
    const m = [0, 1, 2].map((k) => naht.reduce((v, p) => v + p[k], 0) / naht.length);
    const u = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny];
    const v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
    const w = (p) => Math.atan2((p[0] - m[0]) * v[0] + (p[1] - m[1]) * v[1] + (p[2] - m[2]) * v[2], (p[0] - m[0]) * u[0] + (p[1] - m[1]) * u[1] + (p[2] - m[2]) * u[2]);
    const ring = naht.map((p) => [w(p), p]).sort((a, b) => a[0] - b[0]).filter(([a], i, l) => !i || a - l[i - 1][0] > 1e-3).map(([, p]) => p);
    if (ring.length > 2) out.push(ring);
  }
  return out;
}

const KASTEN = (w, h, d) => {
  const [x, y, z] = [w / 2, h / 2, d / 2];
  return [
    [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]],
    [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]],
    [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]],
  ];
};

/**
 * Felsgruppe wie an trockenen Berghängen: Bänke aus gekipptem Kalk, auseinandergebrochene Blöcke und Geröll davor. Maße in
 * Metern, Fuß auf y = 0. art 0 Felsbank, 1 Blockhaufen, 2 Grat aus stehenden Platten, 3 ein großer Block mit Geröll.
 * grob: weniger Blöcke mit weniger Kanten, ohne Geröll (bis Mittel).
 */
export function felsGruppe(art, grob) {
  const rand = seeded(913 + art * 77), zw = (a, b) => a + rand() * (b - a);
  const pos = [], nor = [], col = [], uv = [], mid = [];
  // ein Block: Kasten mit abgeschlagenen Ecken, gekippt und gedreht
  const block = (x, y, z, w, h, d, { kipp = 0, quer = 0, dreh = zw(0, 6.3), kanten = 6, hell = 1 } = {}) => {
    let f = KASTEN(w, h, d);
    if (grob) kanten = 3;
    for (let k = 0; k < kanten; k++) {
      const a = (k / kanten) * Math.PI * 2 + zw(0, 0.9), ny = k % 2 ? zw(0.35, 1) : zw(-0.05, 0.4), q = Math.hypot(1, ny);
      const n = [Math.cos(a) / q, ny / q, Math.sin(a) / q];
      const reich = Math.abs(n[0]) * w / 2 + Math.abs(n[1]) * h / 2 + Math.abs(n[2]) * d / 2;
      f = kappen(f, n, reich * zw(0.62, 0.86));
    }
    const e = new THREE.Euler(kipp, dreh, quer, 'YXZ'), v = new THREE.Vector3();
    for (const roh of f) {
      const p = roh.map((q) => { v.set(q[0], q[1], q[2]).applyEuler(e); return [v.x + x, v.y + y, v.z + z]; });
      if (p.every((q) => q[1] < 0)) continue;
      const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], l = Math.hypot(...n) || 1;
      n.forEach((_, k) => { n[k] /= l; });
      const ton = hell * zw(0.86, 1.1);
      for (let i = 1; i + 1 < p.length; i++) {
        for (const k of [0, i, i + 1]) {
          const q = p[k];
          pos.push(...q);
          nor.push(...n);
          // unten und in den Fugen dunkel
          const s = ton * (0.62 + 0.38 * clamp01(q[1] / 1.3)) * (n[1] < -0.1 ? 0.7 : 1);
          col.push(s, s, s);
          const [s0, s1] = Math.abs(n[1]) > 0.7 ? [q[0], q[2]] : Math.abs(n[0]) > Math.abs(n[2]) ? [q[2], q[1]] : [q[0], q[1]];
          uv.push(s0 / 3.4, s1 / 3.4);
          mid.push(0, 0, 0);
        }
      }
    }
  };
  if (art === 0) {
    const kipp = 0.2;
    for (let k = 0; k < (grob ? 3 : 4); k++) block(zw(-1.5, 1.5) + (k % 2) * 3.4, 0.15 + k * 0.85, 1.6 - k * 1.25, 8.5 - k * 1.3, 1.5, 4.4 - k * 0.5, { kipp, dreh: zw(-0.16, 0.16), quer: 0.05, kanten: 7, hell: 0.9 + k * 0.05 });
    block(-5.2, 0.7, 2.2, 3, 2, 2.6, { kipp: 0.3 });
    block(5.6, 0.6, 2.9, 2.4, 1.7, 2.2, { kipp: -0.25 });
  } else if (art === 1) {
    for (let k = 0; k < (grob ? 5 : 7); k++) {
      const a = k * 2.3 + zw(0, 0.8), r = k ? 1.4 + k * 0.55 : 0, g = k < 3 ? zw(2.6, 3.7) : zw(1.4, 2.5);
      block(Math.cos(a) * r, g * 0.34, Math.sin(a) * r, g * zw(0.9, 1.4), g, g * zw(0.8, 1.2), { kipp: zw(-0.4, 0.4), quer: zw(-0.35, 0.35), kanten: 6 });
    }
  } else if (art === 2) {
    for (let k = 0; k < 6; k++) {
      const h = [2.6, 4.2, 5.4, 4.6, 3.3, 2][k];
      block((k - 2.5) * 2.3, h * 0.33, zw(-0.5, 0.5) + Math.sin(k) * 0.6, 2.9, h, zw(1.5, 2.3), { kipp: 0.34, dreh: zw(-0.2, 0.2), quer: zw(-0.12, 0.12), kanten: 7 });
    }
    block(-2.2, 0.4, 2.8, 2.7, 1.3, 1.9);
  } else {
    block(0, 1.35, 0, 5.2, 4.1, 4.2, { kipp: 0.16, quer: -0.1, kanten: 10 });
    block(3.5, 0.5, 1.4, 2.5, 1.9, 2, { kipp: 0.4 });
    block(-2.9, 0.4, 2.3, 1.9, 1.5, 1.6, { kipp: -0.3 });
  }
  if (!grob) {
    for (let k = 0; k < 11; k++) {
      const a = zw(0, 6.3), r = zw(3.2, 7.5), g = zw(0.35, 0.95) * (1.25 - r / 12);
      block(Math.cos(a) * r, g * 0.25, Math.sin(a) * r * 0.8 + 0.8, g * 1.5, g, g * 1.2, { kipp: zw(-0.4, 0.4), kanten: 1, hell: 0.95 });
    }
  }
  return netz({ position: pos, normal: nor, color: col, uv });
}

/**
 * Busch: runde Kuppel (Radius 1, Höhe 1) mit dem Bild einer Baumkrone von oben, aus dem Fernbild des Baums (baumvorlagen.js,
 * letzte Karte); der ausgefranste Rand der Krone wird zum Saum am Boden. Flache Karten sahen von schräg oben aus wie Schirme.
 */
export function buschNetz(fern, grob) {
  const t = fern.attributes.uv, [u0, v0, u1, v1] = [t.getX(8), t.getY(8), t.getX(10), t.getY(10)];
  const n = grob ? 6 : 8, ringe = grob ? [[1, 0.02, 0.55]] : [[0.6, 0.74, 0.95], [1, 0.02, 0.5]];
  const P = { position: [], normal: [], color: [], uv: [] };
  const ecke3 = (k, r) => {
    // ungleich gewachsen: Zweige stehen vor und zurück, dazwischen ist es dunkel
    const wirr = r < 0 ? 0 : Math.sin((k % n) * 2.4 + r * 1.7), [q0, y, c0] = r < 0 ? [0.12, 1, 1.15] : ringe[r], q = q0 * (1 + 0.16 * wirr), c = c0 * (1 + 0.28 * wirr);
    const a = (k / n) * Math.PI * 2, x = Math.cos(a) * q, z = Math.sin(a) * q, l = Math.hypot(x * 0.8, 0.7, z * 0.8);
    P.position.push(x, y * (1 + 0.16 * wirr), z);
    P.normal.push((x * 0.8) / l, 0.7 / l, (z * 0.8) / l);
    P.color.push(c, c, c);
    P.uv.push(u0 + (u1 - u0) * (0.5 + x * 0.48), v0 + (v1 - v0) * (0.5 + z * 0.48));
  };
  for (let k = 0; k < n; k++) {
    for (const [i, r] of [[0, -1], [k + 1, 0], [k, 0]]) ecke3(i, r);
    for (let r = 0; r + 1 < ringe.length; r++) for (const [i, s] of [[k, r], [k + 1, r], [k + 1, r + 1], [k, r], [k + 1, r + 1], [k, r + 1]]) ecke3(i, s);
  }
  return netz(P);
}

function netz(teile) {
  const g = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(teile)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'uv' ? 2 : 3));
  return g;
}

/** Sammler für kleine Netze aus ebenen Vierecken und Kästen (Farbe je Ecke) */
class Form {
  constructor() {
    this.position = [];
    this.normal = [];
    this.color = [];
  }

  flaeche(p, c) {
    const [a, b, d] = p, u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), v = new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const n = u.cross(v).normalize();
    for (let i = 1; i + 1 < p.length; i++) for (const k of [0, i, i + 1]) {
      this.position.push(...p[k]);
      this.normal.push(n.x, n.y, n.z);
      this.color.push(c, c, c);
    }
  }

  kasten(x, y0, z, w, h, d, c, deckel = true) {
    for (const f of KASTEN(w, h, d).slice(0, deckel ? 5 : 4)) this.flaeche(f.map((p) => [p[0] + x, p[1] + y0 + h / 2, p[2] + z]), c);
  }

  netz() {
    return netz({ position: this.position, normal: this.normal, color: this.color });
  }
}

/** Auto, 4,3 m lang in x: Umriss von der Seite, über die Breite gezogen, Scheiben und Räder dunkel (Lack = Farbe der Instanz) */
export function autoNetz() {
  const f = new Form(), b = 0.86;
  const r = [[2.15, 0.35], [2.15, 0.72], [1.15, 0.9], [0.45, 1.42], [-1.05, 1.44], [-1.85, 0.95], [-2.15, 0.9], [-2.15, 0.35]];
  const scheibe = { 2: 1, 4: 1 };
  f.flaeche(r.map(([x, y]) => [x, y, b]), 0.9);
  f.flaeche([...r].reverse().map(([x, y]) => [x, y, -b]), 0.9);
  for (let i = 0; i + 1 < r.length; i++) {
    const [x0, y0] = r[i], [x1, y1] = r[i + 1];
    f.flaeche([[x0, y0, b], [x0, y0, -b], [x1, y1, -b], [x1, y1, b]], scheibe[i] ? 0.06 : 1);
  }
  for (const s of [-1, 1]) {
    const q = (p) => f.flaeche((s > 0 ? p : [...p].reverse()).map(([x, y]) => [x, y, s * (b + 0.01)]), 0.06);
    q([[1, 0.93], [0.42, 1.35], [-1, 1.37], [-1.6, 0.97]]);
    for (const x of [1.35, -1.3]) q([[x + 0.34, 0.02], [x + 0.34, 0.55], [x - 0.34, 0.55], [x - 0.34, 0.02]]);
  }
  return f.netz();
}

/** Strommast aus Holz mit Traverse und Isolatoren, 8 m hoch */
export function mastNetz() {
  const f = new Form();
  f.kasten(0, -1, 0, 0.26, HOCH + 1 - 0.3, 0.26, 0.8);
  f.kasten(0, HOCH - 1.1, 0, 0.14, 0.14, 2.3, 0.7);
  for (const z of [-1, 0, 1]) f.kasten(0, HOCH - (z ? 0.96 : 0.3), z, 0.12, 0.28, 0.12, 2.2);
  return f.netz();
}

// ---------- Wo was steht ----------

/** Raster über dem Plan: was ist belegt (Straße, Bachbett, Feld, Hof, Haus)? 1 = frei halten, 2 = Feld */
class Belegung {
  constructor() {
    this.z = 5;
    this.n = Math.ceil((REACH * 2) / this.z);
    this.f = new Uint8Array(this.n * this.n);
  }

  _i(v) {
    return Math.floor((v + REACH) / this.z);
  }

  bei(x, z) {
    const i = this._i(x), j = this._i(z);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? 1 : this.f[j * this.n + i];
  }

  recht(x, z, yaw, hu, hv, was) {
    const c = Math.cos(yaw), s = Math.sin(yaw), R = Math.hypot(hu, hv), a = this.z;
    for (let pz = z - R; pz <= z + R; pz += a) {
      for (let px = x - R; px <= x + R; px += a) {
        const dx = px - x, dz = pz - z;
        if (Math.abs(dx * c + dz * s) > hu + 1 || Math.abs(-dx * s + dz * c) > hv + 1) continue;
        const i = this._i(px), j = this._i(pz);
        if (i >= 0 && j >= 0 && i < this.n && j < this.n) this.f[j * this.n + i] = was;
      }
    }
  }

  linie(pts, r, was) {
    for (const [x, z] of pts) this.recht(x, z, 0, r, r, was);
  }
}

const ecke = (o, u, v) => [o.x + u * Math.cos(o.yaw) - v * Math.sin(o.yaw), o.z + u * Math.sin(o.yaw) + v * Math.cos(o.yaw)];

/**
 * Lage der Kleinteile aus dem fertigen Plan P: { felsen, buesche, mauern, hoefe, autos, masten }. Gleicher Startwert für alle,
 * also bei jedem dieselbe Gegend. api wie in planLand.
 */
export function umlandPlan(kind, K, P, api) {
  const rand = seeded(K.seed * 613 + 5), zw = (a, b) => a + rand() * (b - a);
  const B = new Belegung(), U = { felsen: [], buesche: [], mauern: [], hoefe: [], autos: [], masten: [] };
  const wueste = kind === 'wueste', gruen = kind === 'gruen';
  const felder = [...P.fields, ...P.districts.flatMap((d) => d.fields)].filter((f) => !f.forest);
  const wald = P.districts.flatMap((d) => d.fields).filter((f) => f.forest);
  for (const f of felder) B.recht(f.x, f.z, f.yaw, f.hu, f.hv, 2);
  for (const p of P.pivots) B.recht(p.x, p.z, 0, p.r * 0.86, p.r * 0.86, 2);
  for (const b of P.beds) B.linie(b.pts, b.width / 2, 1);
  for (const t of P.tracks) B.linie(t, 3, 1);
  for (const r of P.roads) B.linie(r, 8, 1);
  for (const p of P.pads) B.recht(p.x, p.z, p.yaw, p.hu + 1, p.hv + 1, 1);
  for (const r of P.runways) B.recht(r.x, r.z, r.yaw, r.len / 2 + 12, r.wid / 2 + 14, 1);
  for (const h of P.houses) B.recht(h.x, h.z, h.yaw, h.w / 2 + 1, h.d / 2 + 1, 1);
  for (const t of P.towns) for (const b of t.blocks) B.recht(b.x, b.z, b.yaw, b.hu + 5, b.hv + 5, 1);
  const [mw, md] = api.size;
  B.recht(0, 0, 0, mw / 2 + 6, md / 2 + 6, 1);
  const land = (x, z) => api.land(x, z) > 0.97;
  const frei = (x, z) => B.bei(x, z) === 0 && land(x, z);

  // ---------- Felsen ----------
  const fels = (x, z, g, art = Math.floor(rand() * 4)) => U.felsen.push({ x, z, g, art, rot: rand() * 6.3, ton: zw(0.82, 1.16), q: zw(0.85, 1.2) });
  for (const r of P.rocks) fels(r.x, r.z, Math.min(1.45, 0.42 + Math.sqrt(r.h) * 0.19));
  // wo die Berge anfangen, liegt am Fuß der Hänge, was heruntergekommen ist
  for (let i = 0, k = 0; i < (wueste ? 130 : gruen ? 90 : 120) && k < 4000; k++) {
    const a = rand() * 6.3, d = zw(180, 1330), x = Math.cos(a) * d, z = Math.sin(a) * d, m = api.mount(x, z), h = api.hill(x, z);
    if (!frei(x, z) || (m < 4 && (wueste || h < (gruen ? 16 : 9) || rand() < 0.6))) continue;
    fels(x, z, zw(0.5, 1.45) * (m > 20 ? 1.15 : 1));
    i++;
  }
  if (kind === 'kueste') {
    // Klippen und Blöcke an der Wasserlinie
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let x = 86; x < 1000; x += zw(7, 17)) {
      let z = 20;
      while (z < 1200 && api.land(sx * x, sz * z) > 0.9) z += 1;
      if (rand() < 0.86) fels(sx * x, sz * (z + zw(-2.5, 2.5)), zw(0.45, 1.2), rand() < 0.5 ? 1 : 3);
    }
  }

  // ---------- Büsche ----------
  const busch = (x, z, h, breit = zw(1.2, 1.9)) => U.buesche.push({ x, z, h, w: h * breit, rot: rand() * 6.3, ton: zw(0.72, 1.12), warm: zw(-1, 1), p: Math.hypot(x, z) * (0.55 + 0.9 * rand()) });
  // an den Felsen und an den Bachbetten
  for (const f of U.felsen) for (let k = 0; k < 3; k++) {
    const a = rand() * 6.3, d = zw(3.5, 8) * f.g, x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
    if (frei(x, z) && rand() < 0.75) busch(x, z, zw(0.8, 1.8));
  }
  for (const b of P.beds) for (const [x, z] of b.pts) for (let k = 0; k < 2; k++) {
    const a = rand() * 6.3, d = b.width / 2 + zw(3, 15), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (frei(px, pz)) busch(px, pz, zw(0.9, 2.3));
  }
  // Feldraine: Streifen Gestrüpp zwischen den Feldern, in der grünen Gegend richtige Hecken
  for (const f of felder) {
    for (let s = 0; s < 4; s++) {
      const u = s % 2 === 0, len = u ? f.hu : f.hv, fest = s < 2 ? -1 : 1, n = noise(f.x / 60 + s * 7, f.z / 60, 31);
      const hecke = gruen && n > 0.57, rain = n > (wueste ? 0.42 : 0.5);
      if (!hecke && !rain) continue;
      for (let t = -len; t < len; t += hecke ? 2.3 : zw(3, 11)) {
        const [x, z] = u ? ecke(f, t, fest * (f.hv + 1.2)) : ecke(f, fest * (f.hu + 1.2), t);
        if (Math.hypot(x, z) < CLEAR - 45 || B.bei(x, z) === 1 || !land(x, z) || rand() < 0.08) continue;
        busch(x + zw(-0.6, 0.6), z + zw(-0.6, 0.6), hecke ? zw(1.9, 3.1) : zw(0.7, 1.7));
      }
    }
  }
  // Unterholz in den Hainen und am Waldrand
  for (const g of [...P.groves, ...wald]) for (let k = 0; k < (g.hu * g.hv) / 42; k++) {
    const rand2 = rand() < 0.5, [x, z] = rand2 ? ecke(g, zw(-g.hu, g.hu), (rand() < 0.5 ? -1 : 1) * (g.hv + zw(-3, 3))) : ecke(g, zw(-g.hu, g.hu) * 1.05, zw(-g.hv, g.hv) * 1.05);
    if (B.bei(x, z) !== 1 && land(x, z)) busch(x, z, zw(0.9, 2.4));
  }
  // Macchia und Dornpolster in Flecken
  for (let k = 0, i = 0; k < 30000 && i < (gruen ? 900 : 5200); k++) {
    const a = rand() * 6.3, d = 45 + rand() ** 0.75 * 900, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!frei(x, z) || fbm(x / 110, z / 110, K.seed + 207) < (wueste ? 0.42 : 0.25) + 0.24 * rand()) continue;
    busch(x, z, zw(0.6, kind === 'kueste' ? 2.6 : 1.7));
    i++;
  }
  U.buesche.sort((a, b) => a.p - b.p).splice(BUESCHE.at(-1));

  // ---------- Mauern ----------
  const stein = wueste ? [0.36, 0.28, 0.2] : gruen ? [0.3, 0.29, 0.26] : [0.4, 0.37, 0.31];
  // in Stücken, damit sie dem Boden folgen; lift negativ: der Fuß steckt im Boden
  const mauer = (ax, az, bx, bz, h, d, c, luecke = 0, wohin = U.mauern) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 11)), yaw = Math.atan2(bz - az, bx - ax);
    for (let k = 0; k < n; k++) {
      if (rand() < luecke) continue;
      const t = (k + 0.5) / n, hh = h * zw(0.82, 1.12);
      wohin.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, w: len / n + 0.15, d, h: hh + 1, lift: -1, yaw, c: c.map((v) => v * zw(0.88, 1.1)) });
    }
  };
  if (!gruen) for (const f of felder) {
    if (Math.hypot(f.x, f.z) < CLEAR - 20 || f.vine) continue;
    for (const s of [0, 1]) {
      if (noise(f.x / 90 + s * 9, f.z / 90, 57) < 0.44) continue;
      const [a, b] = s ? [ecke(f, -f.hu - 1.4, -f.hv - 1.4), ecke(f, f.hu + 1.4, -f.hv - 1.4)] : [ecke(f, -f.hu - 1.4, -f.hv - 1.4), ecke(f, -f.hu - 1.4, f.hv + 1.4)];
      mauer(...a, ...b, 0.95, 0.65, stein, 0.16);
    }
  }
  for (const t of P.towns) {
    const putz = K.walls[t.id % K.walls.length].map((v) => v * 0.68);
    for (const b of t.blocks) {
      if (b.type !== 'lots') continue;
      // Hofmauern hinter den Häusern: eine längs durch den Block, dazwischen Quermauern
      mauer(...ecke(b, -b.hu + 0.3, 0), ...ecke(b, b.hu - 0.3, 0), gruen ? 1.2 : 2.2, 0.3, putz, 0.04, U.hoefe);
      for (let u = -b.hu + zw(7, 13); u < b.hu - 5; u += zw(9, 15)) {
        const e = b.hv * zw(0.35, 0.6);
        mauer(...ecke(b, u, -e), ...ecke(b, u, e), gruen ? 1.1 : 2.1, 0.28, putz, 0, U.hoefe);
      }
      // Autos am Straßenrand
      for (const s of [-1, 1]) for (let u = -b.hu + 4; u < b.hu - 4; u += 5.6) {
        if (rand() > (t.big ? 0.17 : 0.1)) continue;
        const [x, z] = ecke(b, u, s * (b.hv + t.sw / 2 - 2.6));
        U.autos.push({ x, z, yaw: b.yaw + (rand() < 0.5 ? Math.PI : 0) + zw(-0.04, 0.04) });
      }
    }
  }
  // an den Häusern im Land steht meist eins
  for (const h of P.houses) if (!P.towns.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < t.r * 1.3) && Math.hypot(h.x, h.z) > CLEAR && rand() < 0.5) {
    const [x, z] = ecke(h, zw(-3, 3), h.d / 2 + 2.4);
    U.autos.push({ x, z, yaw: h.yaw + zw(-0.3, 0.3) });
  }
  const LACK = [[0.62, 0.62, 0.6], [0.62, 0.62, 0.6], [0.06, 0.06, 0.07], [0.36, 0.07, 0.05], [0.09, 0.16, 0.3], [0.36, 0.37, 0.38], [0.55, 0.48, 0.34], [0.13, 0.2, 0.14]];
  for (const a of U.autos) a.c = LACK[Math.floor(rand() * LACK.length)];

  // ---------- Strommasten ----------
  // an einer Seite der Hauptstraßen, nicht im Ort und nicht in den Bergen
  for (const r of P.roads) {
    if (r.near || r.length < 20) continue;
    for (let i = 4; i + 1 < r.length; i += 4) {
      const [x0, z0] = r[i], dx = r[i + 1][0] - r[i - 1][0], dz = r[i + 1][1] - r[i - 1][1], l = Math.hypot(dx, dz) || 1;
      const x = x0 - (dz / l) * 9.5, z = z0 + (dx / l) * 9.5;
      if (Math.hypot(x, z) < 70 || Math.hypot(x, z) > 620 || api.mount(x, z) > 1 || !land(x, z) || P.towns.some((t) => Math.hypot(t.x - x, t.z - z) < t.r * 0.9)) continue;
      if (U.masten.some((m) => Math.hypot(m.x - x, m.z - z) < 24) || P.houses.some((h) => Math.hypot(h.x - x, h.z - z) < 10)) continue;
      U.masten.push({ x, z, yaw: Math.atan2(dz, dx), h: 1, c: [0.16, 0.115, 0.08] });
    }
  }
  return U;
}

/** Werte je Ecke des Geländes für den Boden-Shader: Schneedecke (-1 dünn bis 1 dick) und wie dicht Gestrüpp wächst (0 bis 1) */
export function bodenOrt(K, x, z, out) {
  out[0] = Math.max(-1, Math.min(1, (fbm(x / 150, z / 150, K.seed + 201) - 0.47) * 4.2));
  out[1] = smooth(0.36, 0.62, fbm(x / 110, z / 110, K.seed + 207));
  return out;
}
