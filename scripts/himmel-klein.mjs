// Verkleinert das HDR-Bild des Himmels auf die halbe Breite: node scripts/himmel-klein.mjs <Original.hdr> [Ziel.hdr]
// Seit 26.12.2026 zeichnet src/world/himmel.js den Himmel selbst, das Bild gibt nur noch Umgebungslicht und Spiegelungen
// (PMREM). Dafür reichen 1024 x 512: 1,4 statt 5,5 MB Ladezeit und ein Viertel des Grafikspeichers.
// Sonne und Lichtrichtungen rechnet das Skript aus dem Original und schreibt sie nach src/world/himmelslicht.js: Das Spiel
// brauchte dafür bei jedem Laden eine Viertelsekunde, und aus dem kleinen Bild käme die Sonne nur halb so hell heraus.
// Original: npm run assets (Poly Haven) oder die Fassung vor dem 26.12.2026 aus Git; blender/himmel.py braucht es auch.
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';

const [von, nach = 'public/assets/hdri/sky.hdr'] = process.argv.slice(2);
const b = readFileSync(von);
let p = b.indexOf('\n\n') + 2;
const ende = b.indexOf('\n', p);
const [, h, w] = b.toString('latin1', p, ende).match(/-Y (\d+) \+X (\d+)/).map(Number);
p = ende + 1;

// Drehung des Himmels im Spiel (SKY_ROTATION in src/world/environment.js)
const DREHUNG = 0.9;

/**
 * Den HDR-Himmel einmal durchgehen: sun = Richtung der hellsten Stelle (Sonne), mean = mittlere
 * Helligkeit (Farbe), dir = je Farbkanal, aus welcher Richtung wie viel kommt. mean und dir zusammen
 * sind das Umgebungslicht als grobe Näherung (Kugelfunktionen erster Ordnung): Licht auf eine Fläche
 * mit Normale n = mean + dir · n. Die Sonnenscheibe selbst ist dafür viel zu hell (die Gegenseite würde
 * dunkler als schwarz): Was über SUN_LIMIT liegt, zählt extra als glare (Licht · max(0, n · sun)).
 */
const SUN_LIMIT = 4;
function readSky(width, height, data, turn) {
  let best = -1, bx = 0, by = 0;
  const sum = [0, 0, 0];
  const glare = [0, 0, 0];
  const d = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  // Licht aus allen Richtungen als neun Kugelfunktionen je Farbkanal (für die Lichtsonde, environment.js), schon gedreht
  const sh = Array.from({ length: 9 }, () => new THREE.Vector3());
  const ca = Math.cos(turn), sa = Math.sin(turn);
  const step = 2;
  const dPhi = (Math.PI * 2 * step) / width, dTheta = (Math.PI * step) / height;
  // Spalten sind für jede Zeile gleich: Winkelfunktionen einmal rechnen
  const cosPhi = [], sinPhi = [];
  for (let x = 0; x < width; x += step) {
    const phi = ((x + 0.5) / width - 0.5) * Math.PI * 2;
    cosPhi.push(Math.cos(phi));
    sinPhi.push(Math.sin(phi));
  }
  for (let y = 0; y < height; y += step) {
    const theta = (0.5 - (y + 0.5) / height) * Math.PI;
    const ct = Math.cos(theta), st = Math.sin(theta);
    const area = dPhi * dTheta * ct;
    for (let x = 0, k = 0; x < width; x += step, k++) {
      const i = (y * width + x) * 3;
      let c0 = data[i], c1 = data[i + 1], c2 = data[i + 2];
      const lum = c0 * 0.2126 + c1 * 0.7152 + c2 * 0.0722;
      const hx = ct * (cosPhi[k] * ca + sinPhi[k] * sa), hz = ct * (sinPhi[k] * ca - cosPhi[k] * sa);
      const basis = [0.282095, 0.488603 * st, 0.488603 * hz, 0.488603 * hx, 1.092548 * hx * st, 1.092548 * st * hz, 0.315392 * (3 * hz * hz - 1), 1.092548 * hx * hz, 0.546274 * (hx * hx - st * st)];
      for (let b = 0; b < 9; b++) {
        const w = basis[b] * area;
        sh[b].x += c0 * w;
        sh[b].y += c1 * w;
        sh[b].z += c2 * w;
      }
      if (lum > best) { best = lum; bx = x; by = y; }
      if (lum > SUN_LIMIT) {
        const k = SUN_LIMIT / lum;
        glare[0] += c0 * (1 - k) * area; glare[1] += c1 * (1 - k) * area; glare[2] += c2 * (1 - k) * area;
        c0 *= k; c1 *= k; c2 *= k;
      }
      const dx = ct * cosPhi[k], dz = ct * sinPhi[k];
      const w0 = c0 * area, w1 = c1 * area, w2 = c2 * area;
      sum[0] += w0; sum[1] += w1; sum[2] += w2;
      d[0][0] += w0 * dx; d[0][1] += w0 * st; d[0][2] += w0 * dz;
      d[1][0] += w1 * dx; d[1][1] += w1 * st; d[1][2] += w1 * dz;
      d[2][0] += w2 * dx; d[2][1] += w2 * st; d[2][2] += w2 * dz;
    }
  }
  const u = (bx + 0.5) / width;
  const v = 1 - (by + 0.5) / height;
  const dirFrom = (vv) => {
    const phi = (u - 0.5) * Math.PI * 2;
    const theta = (vv - 0.5) * Math.PI;
    return new THREE.Vector3(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi));
  };
  let sun = dirFrom(v);
  if (sun.y < 0) sun = dirFrom(1 - v);
  // Faktoren: Umgebungslicht durch Pi (so rechnen die Materialien weiter)
  return {
    sh,
    sun: sun.normalize(),
    mean: new THREE.Vector3(...sum).multiplyScalar(0.0795775),
    dir: d.map((v3) => new THREE.Vector3(...v3).multiplyScalar(0.159155)),
    glare: new THREE.Vector3(...glare).multiplyScalar(1 / Math.PI),
  };
}

// Zeilen auspacken (RGBE, jede Zeile vier Kanäle mit Lauflängen)
const bild = new Float32Array(w * h * 3);
const zeile = new Uint8Array(w * 4);
for (let y = 0; y < h; y++) {
  if (b[p] !== 2 || b[p + 1] !== 2) throw new Error('nur Dateien mit Lauflängen');
  p += 4;
  for (let c = 0; c < 4; c++) {
    for (let x = 0; x < w;) {
      const n = b[p++];
      if (n > 128) { zeile.fill(b[p++], c * w + x, c * w + x + n - 128); x += n - 128; } else { zeile.set(b.subarray(p, p + n), c * w + x); p += n; x += n; }
    }
  }
  for (let x = 0; x < w; x++) {
    const e = zeile[3 * w + x], f = e ? 2 ** (e - 136) : 0;
    // das Spiel rechnet mit halber Genauigkeit, mehr als 65504 geht dort nicht
    for (let c = 0; c < 3; c++) bild[(y * w + x) * 3 + c] = Math.min(65504, zeile[c * w + x] * f);
  }
}

const W = w >> 1, H = h >> 1, teile = [Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${H} +X ${W}\n`, 'latin1')];
for (let y = 0; y < H; y++) {
  const z = new Uint8Array(W * 4);
  for (let x = 0; x < W; x++) {
    const v = [0, 1, 2].map((c) => { const k = (2 * y * w + 2 * x) * 3 + c; return (bild[k] + bild[k + 3] + bild[k + w * 3] + bild[k + w * 3 + 3]) / 4; });
    const m = Math.max(...v);
    if (m < 1e-32) continue;
    const e = Math.floor(Math.log2(m)) + 1, f = 256 / 2 ** e;
    for (let c = 0; c < 3; c++) z[c * W + x] = Math.min(255, Math.floor(v[c] * f));
    z[3 * W + x] = e + 128;
  }
  const out = [2, 2, W >> 8, W & 255];
  for (let c = 0; c < 4; c++) {
    for (let x = 0; x < W;) {
      const a = c * W;
      let n = 1;
      while (x + n < W && n < 127 && z[a + x + n] === z[a + x]) n++;
      if (n > 2) { out.push(128 + n, z[a + x]); x += n; continue; }
      let s = x;
      while (x < W && x - s < 128 && !(x + 2 < W && z[a + x] === z[a + x + 1] && z[a + x] === z[a + x + 2])) x++;
      out.push(x - s, ...z.subarray(a + s, a + x));
    }
  }
  teile.push(Buffer.from(out));
}
const fertig = Buffer.concat(teile);
writeFileSync(nach, fertig);
console.log(`${w} x ${h} -> ${W} x ${H}, ${(b.length / 1e6).toFixed(2)} -> ${(fertig.length / 1e6).toFixed(2)} MB`);

const { sh, sun, mean, dir, glare } = readSky(w, h, bild, DREHUNG);
const z = (v) => `[${v.toArray().map((n) => +n.toFixed(6)).join(', ')}]`;
writeFileSync('src/world/himmelslicht.js', `// Licht des Himmels, ausgerechnet von scripts/himmel-klein.mjs (nicht von Hand ändern). sun: Richtung zur Sonne vor der
// Drehung, mean und dir: Umgebungslicht als grobe Näherung (Licht auf eine Fläche mit Normale n = mean + dir · n je
// Farbkanal), glare: die Sonnenscheibe selbst, sh: neun Kugelfunktionen für die Lichtsonde (schon gedreht)
export const HIMMELSLICHT = {
  sun: ${z(sun)},
  mean: ${z(mean)},
  glare: ${z(glare)},
  dir: [${dir.map(z).join(', ')}],
  sh: [
${sh.map((v) => '    ' + z(v)).join(',\n')},
  ],
};
`);
