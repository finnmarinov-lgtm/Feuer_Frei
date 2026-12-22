import * as THREE from 'three';

// Pflanzen und Felsen der Insel (insel.js, seit 11.12.2026): Büsche, Olivenbäume, Pinien, Zypressen und
// Felsbrocken. Finn wollte die Battle-Royale-Karte „so mit Büschen, so ein bisschen".
//
// - Blätter sind viele kleine Karten mit einem Bild aus Blättern (Alphatest, keine Transparenz). Ihre
//   Normalen zeigen von der Mitte des Buschs weg, so wirkt er von allen Seiten rund und weich beleuchtet.
// - Alles steht fest: pro Gebiet (64 x 64 m) ein Mesh je Material, das spart Aufrufe und die Kamera lässt
//   weg, was nicht im Bild ist.
// - Büsche halten weder Kugeln noch Spieler auf, verdecken aber die Sicht: wer darin hockt, ist von
//   weitem nicht zu sehen. Die KI sieht nicht hindurch (throughBush, bot.js), Menschen sowieso nicht.
// - Baumstämme und Felsen haben Kollision (Zylinder bzw. konvexe Hülle).

const CHUNK = 64;
const BUSH_CELL = 8;

/** kleiner Zufallsgenerator mit festem Startwert: auf jedem Rechner dieselbe Insel */
export function seeded(seed) {
  let s = Math.floor(seed) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------- Texturen ----------

/**
 * Blätterbild als Textur mit eigenen Mipmaps: in den kleineren Stufen wird der Alphakanal verstärkt,
 * sonst würden Büsche aus der Ferne durchsichtig (der Mittelwert fällt unter die Schwelle). Bildpunkte
 * ohne Blatt bekommen die mittlere Blattfarbe, sonst gäbe es schwarze Ränder beim Filtern.
 */
function leafTexture({ size = 256, count, spread, len, palette, seed, needles = false }) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const r = seeded(seed);
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.7) * spread * (size / 2);
    const px = size / 2 + Math.cos(a) * d, py = size / 2 + Math.sin(a) * d;
    const L = len * (0.7 + 0.6 * r()) * (size / 256);
    const col = palette[Math.floor(r() * palette.length)];
    const k = 0.72 + 0.45 * r();
    const rgb = `rgb(${Math.round(Math.min(1, col[0] * k) * 255)},${Math.round(Math.min(1, col[1] * k) * 255)},${Math.round(Math.min(1, col[2] * k) * 255)})`;
    x.save();
    x.translate(px, py);
    x.rotate(needles ? a + (r() - 0.5) * 0.8 : r() * Math.PI * 2);
    if (needles) {
      // Nadelbüschel: feine Striche von einem Punkt aus
      x.strokeStyle = rgb;
      x.lineWidth = Math.max(1, size / 160);
      for (let n = 0; n < 7; n++) {
        const b = (n / 6 - 0.5) * 1.1;
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(Math.cos(b) * L, Math.sin(b) * L);
        x.stroke();
      }
    } else {
      const W = L * (0.3 + 0.14 * r());
      x.fillStyle = rgb;
      x.beginPath();
      x.moveTo(-L / 2, 0);
      x.quadraticCurveTo(0, -W, L / 2, 0);
      x.quadraticCurveTo(0, W, -L / 2, 0);
      x.fill();
      x.strokeStyle = 'rgba(235, 240, 200, 0.22)';
      x.lineWidth = Math.max(1, W * 0.12);
      x.beginPath();
      x.moveTo(-L * 0.42, 0);
      x.lineTo(L * 0.42, 0);
      x.stroke();
    }
    x.restore();
  }
  const img = x.getImageData(0, 0, size, size).data;
  // mittlere Blattfarbe für die leeren Stellen
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < img.length; i += 4) {
    if (img[i + 3] > 200) {
      sr += img[i];
      sg += img[i + 1];
      sb += img[i + 2];
      n++;
    }
  }
  const fill = n ? [sr / n, sg / n, sb / n] : [60, 80, 40];
  const base = new Uint8Array(img.length);
  for (let i = 0; i < img.length; i += 4) {
    const a = img[i + 3] / 255;
    base[i] = Math.round(img[i] * a + fill[0] * (1 - a));
    base[i + 1] = Math.round(img[i + 1] * a + fill[1] * (1 - a));
    base[i + 2] = Math.round(img[i + 2] * a + fill[2] * (1 - a));
    base[i + 3] = img[i + 3];
  }
  const mips = [{ data: base, width: size, height: size }];
  let prev = base, w = size, level = 0;
  while (w > 1) {
    const h = w >> 1;
    const out = new Uint8Array(h * h * 4);
    level++;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < h; i++) {
        const o = (j * h + i) * 4;
        for (let ch = 0; ch < 4; ch++) {
          const s = prev[((2 * j) * w + 2 * i) * 4 + ch] + prev[((2 * j) * w + 2 * i + 1) * 4 + ch]
            + prev[((2 * j + 1) * w + 2 * i) * 4 + ch] + prev[((2 * j + 1) * w + 2 * i + 1) * 4 + ch];
          // Alpha je Stufe um 30 % kräftiger: aus der Ferne ein dichter Busch statt Fransen
          out[o + ch] = ch === 3 ? Math.min(255, Math.round((s / 4) * 1.3)) : Math.round(s / 4);
        }
      }
    }
    mips.push({ data: out, width: h, height: h });
    prev = out;
    w = h;
  }
  const tex = new THREE.DataTexture(base, size, size, THREE.RGBAFormat);
  tex.mipmaps = mips;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Rinde: Längsrillen in Braun-Grau */
function barkTexture() {
  const W = 64, H = 128;
  const data = new Uint8Array(W * H * 4);
  const r = seeded(91);
  const cols = new Float32Array(W);
  for (let i = 0; i < W; i++) cols[i] = 0.75 + 0.35 * r();
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const groove = 0.5 + 0.5 * Math.sin((i / W) * Math.PI * 2 * 7 + Math.sin(j / 9) * 0.8);
      const k = cols[i] * (0.62 + 0.38 * groove) * (0.9 + 0.2 * r());
      const o = (j * W + i) * 4;
      data[o] = Math.round(Math.min(1, 0.42 * k) * 255);
      data[o + 1] = Math.round(Math.min(1, 0.37 * k) * 255);
      data[o + 2] = Math.round(Math.min(1, 0.31 * k) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ---------- Geometrie ----------

const acc = () => ({ pos: [], nrm: [], uv: [], col: [], idx: [] });
const _u = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
const _p = new THREE.Vector3(), _c = new THREE.Vector3();

/**
 * Blätterkarten in einer Ellipse um (cx, cy, cz), Halbachsen rx, ry, rz. size: Kantenlänge einer Karte,
 * tint: Farbe, mit der das Blätterbild eingefärbt wird, shell: wie weit außen die Karten sitzen (0..1).
 */
function leaves(o, r, n, cx, cy, cz, rx, ry, rz, size, tint, shell = 0.55) {
  for (let k = 0; k < n; k++) {
    // Richtung: gleichmäßig auf der Kugel, etwas nach oben gezogen (unten sind Büsche lichter)
    const z0 = r() * 2 - 1, phi = r() * Math.PI * 2;
    const s0 = Math.sqrt(1 - z0 * z0);
    _u.set(Math.cos(phi) * s0, z0 * 0.85 + 0.12, Math.sin(phi) * s0).normalize();
    const t = shell + (1 - shell) * Math.sqrt(r());
    _c.set(cx + _u.x * rx * t, cy + _u.y * ry * t, cz + _u.z * rz * t);
    // Karte steht ungefähr quer zur Richtung nach außen, mit Zufall
    _n.set(_u.x + (r() - 0.5) * 1.2, _u.y + (r() - 0.5) * 1.2, _u.z + (r() - 0.5) * 1.2).normalize();
    _a.set(0, 1, 0);
    if (Math.abs(_n.y) > 0.95) _a.set(1, 0, 0);
    _a.cross(_n).normalize();
    _b.copy(_n).cross(_a).normalize();
    const rot = r() * Math.PI * 2;
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const half = (size * (0.75 + 0.5 * r())) / 2;
    const base = o.pos.length / 3;
    for (const [su, sv, uu, vv] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
      const du = (su * ca - sv * sa) * half, dv = (su * sa + sv * ca) * half;
      _p.copy(_c).addScaledVector(_a, du).addScaledVector(_b, dv);
      o.pos.push(_p.x, _p.y, _p.z);
      // Normale der Ellipse an dieser Stelle, etwas nach oben: weich und rund beleuchtet
      const nx = (_p.x - cx) / (rx * rx), ny = (_p.y - cy) / (ry * ry), nz = (_p.z - cz) / (rz * rz);
      const l = Math.hypot(nx, ny, nz) || 1;
      _n.set(nx / l, ny / l + 0.25, nz / l).normalize();
      o.nrm.push(_n.x, _n.y, _n.z);
      o.uv.push(uu, vv);
      // innen und unten dunkler (Blätter verdecken sich gegenseitig)
      const out = clamp01((Math.hypot((_p.x - cx) / rx, (_p.y - cy) / ry, (_p.z - cz) / rz) - 0.25) / 0.85);
      const up = clamp01(((_p.y - cy) / ry + 1) / 2);
      const ao = 0.42 + 0.58 * out * (0.62 + 0.38 * up);
      o.col.push(tint[0] * ao, tint[1] * ao, tint[2] * ao);
    }
    o.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/** Stamm oder Ast: Kegelstumpf von a nach b (Radien r0, r1), sides Seiten, Rinde längs */
function limb(o, ax, ay, az, bx, by, bz, r0, r1, sides, tint) {
  _u.set(bx - ax, by - ay, bz - az);
  const len = _u.length();
  _u.normalize();
  _a.set(1, 0, 0);
  if (Math.abs(_u.x) > 0.9) _a.set(0, 0, 1);
  _a.cross(_u).normalize();
  _b.copy(_u).cross(_a).normalize();
  const base = o.pos.length / 3;
  for (let ring = 0; ring < 2; ring++) {
    const rr = ring ? r1 : r0;
    const cx = ring ? bx : ax, cy = ring ? by : ay, cz = ring ? bz : az;
    for (let s = 0; s <= sides; s++) {
      const t = (s / sides) * Math.PI * 2;
      const nx = _a.x * Math.cos(t) + _b.x * Math.sin(t);
      const ny = _a.y * Math.cos(t) + _b.y * Math.sin(t);
      const nz = _a.z * Math.cos(t) + _b.z * Math.sin(t);
      o.pos.push(cx + nx * rr, cy + ny * rr, cz + nz * rr);
      o.nrm.push(nx, ny, nz);
      o.uv.push((s / sides) * 2, (ring ? len : 0) / 1.2);
      const k = ring ? 1 : 0.8;
      o.col.push(tint[0] * k, tint[1] * k, tint[2] * k);
    }
  }
  for (let s = 0; s < sides; s++) {
    const a = base + s, b = base + s + 1, c = base + sides + 1 + s, d = c + 1;
    o.idx.push(a, c, b, b, c, d);
  }
}

/** Felsbrocken: verbeulter Zwanzigflächner, flach schattiert; gibt die Eckpunkte für die Kollision zurück */
function rockGeo(o, r, x, z, w, h, d, yaw, tint, sink) {
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const p = ico.attributes.position;
  // verbeulen: gleiche Punkte gleich verschieben (die Geometrie hat doppelte Punkte an den Nähten)
  const bump = new Map();
  const pts = [];
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const key = `${vx.toFixed(3)},${vy.toFixed(3)},${vz.toFixed(3)}`;
    let k = bump.get(key);
    if (k === undefined) bump.set(key, (k = 0.78 + 0.4 * r()));
    // unten flacher (liegt auf), oben runder
    const lx = vx * k * w * 0.5, ly = (vy < 0 ? vy * 0.55 : vy) * k * h * 0.5, lz = vz * k * d * 0.5;
    pts.push(x + lx * cy + lz * sy, ly + h * 0.5 - sink, z - lx * sy + lz * cy);
  }
  const idx = ico.index ? ico.index.array : null;
  const tri = idx ? idx.length : p.count;
  const base = o.pos.length / 3;
  for (let t = 0; t < tri; t += 3) {
    const ia = idx ? idx[t] : t, ib = idx ? idx[t + 1] : t + 1, ic = idx ? idx[t + 2] : t + 2;
    const A = pts.slice(ia * 3, ia * 3 + 3), Bp = pts.slice(ib * 3, ib * 3 + 3), C = pts.slice(ic * 3, ic * 3 + 3);
    _a.set(Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]);
    _b.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]);
    _n.copy(_a).cross(_b).normalize();
    // Textur von der Seite, auf die die Fläche am meisten zeigt
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
    const shade = 0.86 + 0.22 * r();
    for (const v of [A, Bp, C]) {
      o.pos.push(v[0], v[1], v[2]);
      o.nrm.push(_n.x, _n.y, _n.z);
      if (ay >= ax && ay >= az) o.uv.push(v[0] / 2.2, v[2] / 2.2);
      else if (ax >= az) o.uv.push(v[2] / 2.2, v[1] / 2.2);
      else o.uv.push(v[0] / 2.2, v[1] / 2.2);
      // Moos und Schmutz unten etwas dunkler
      const low = clamp01(v[1] / Math.max(0.5, h * 0.6));
      const k = shade * (0.7 + 0.3 * low);
      o.col.push(tint[0] * k, tint[1] * k, tint[2] * k);
    }
  }
  const n = (o.pos.length / 3) - base;
  for (let i = 0; i < n; i++) o.idx.push(base + i);
  ico.dispose();
  return pts;
}

function geometry(o) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
  g.setIndex(o.idx);
  g.computeBoundingSphere();
  return g;
}

/** Laub beidseitig, aber ohne die Normalen der Rückseite umzudrehen (sonst wären halbe Büsche schwarz) */
function foliageMaterial(map, extra = {}) {
  const m = new THREE.MeshStandardMaterial({
    name: 'leaves', map, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.86, metalness: 0, ...extra,
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/g, ''),
    );
  };
  m.customProgramCacheKey = () => 'laub';
  return m;
}

// ---------- Arten ----------

// Blätter: Farben des Blätterbilds (linear), Einfärbung pro Art
const GREEN = [[0.16, 0.26, 0.07], [0.22, 0.33, 0.09], [0.12, 0.2, 0.06], [0.28, 0.36, 0.12]];
const OLIVE = [[0.32, 0.36, 0.24], [0.4, 0.43, 0.3], [0.26, 0.3, 0.2], [0.46, 0.48, 0.36]];
const PINE = [[0.12, 0.2, 0.08], [0.16, 0.25, 0.1], [0.1, 0.16, 0.07]];

/**
 * Baut alle Pflanzen und Felsen in die Arena (arena.group, Kollision über arena._collider).
 * spec: { bushes: [[x, z, Größe, Art]], trees: [[x, z, Größe, Art]], rocks: [[x, z, w, h, d, Drehung]] }
 * Art der Büsche: 0 rund, 1 breit, 2 hoch; Bäume: 'olive', 'pinie', 'zypresse'.
 * Liefert die Büsche als Kugeln { x, y, z, r } für die Sicht der KI (arena.bushes).
 */
export function buildFlora(arena, spec, seed = 5) {
  const r = seeded(seed);
  const physics = arena.physics;
  const T = arena.assets.textures;
  const mats = {
    bush: foliageMaterial(leafTexture({ count: 150, spread: 0.86, len: 30, palette: GREEN, seed: 3 })),
    olive: foliageMaterial(leafTexture({ count: 170, spread: 0.86, len: 26, palette: OLIVE, seed: 4 })),
    pine: foliageMaterial(leafTexture({ count: 120, spread: 0.84, len: 40, palette: PINE, seed: 6, needles: true })),
    bark: new THREE.MeshStandardMaterial({ name: 'bark', map: barkTexture(), vertexColors: true, roughness: 0.95, metalness: 0 }),
    rock: new THREE.MeshStandardMaterial({
      name: 'rock', map: T.concrete_floor_worn_001.diff, normalMap: T.concrete_floor_worn_001.nor,
      vertexColors: true, roughness: 0.92, metalness: 0, flatShading: false,
    }),
  };
  for (const m of Object.values(mats)) arena.materials.push(m);
  // eigene Texturen (die Felsen nutzen die geteilte Betontextur, die bleibt)
  for (const k of ['bush', 'olive', 'pine', 'bark']) arena.textures?.push(mats[k].map);
  const chunks = new Map();
  const at = (x, z, kind) => {
    const key = `${kind}|${Math.floor(x / CHUNK)}|${Math.floor(z / CHUNK)}`;
    let o = chunks.get(key);
    if (!o) chunks.set(key, (o = Object.assign(acc(), { kind })));
    return o;
  };
  const bushes = [];
  // Für breakables.js: welche Ecken (und Dreiecke) gehören zu diesem Baum oder Busch? mark() vor dem Bauen,
  // ranges() danach; die Meshes dazu gibt es erst am Ende (o.mesh)
  const breakables = arena.map?.tanks ? arena.breakables : null;
  const mark = (x, z, kinds) => kinds.map((kind) => {
    const o = at(x, z, kind);
    return { o, from: o.pos.length / 3, i0: o.idx.length };
  });
  const ranges = (marks) => marks.map((m) => ({ ...m, to: m.o.pos.length / 3, i1: m.o.idx.length })).filter((m) => m.to > m.from);
  const pending = [];

  // Büsche: rund, breit (Hecke) oder hoch. Seit 14.12.2026 aus mehreren Ballen mit Zweigen (Finn: „Die Büsche …
  // sehen noch ein bisschen komisch aus“; vorher war jeder eine glatte Ellipse aus großen Blattkarten und wirkte wie
  // ein grüner Ball): unten breit, oben unregelmäßig, kleinere Karten, darunter ein paar Stämmchen. Mal sattgrün
  // (Myrte, Lorbeer), mal graugrün (Mastix, Zistrose), wie in der Macchia der Mittelmeerinseln
  for (const [x, z, s = 1, kind = 0] of spec.bushes || []) {
    const marks = mark(x, z, ['bush', 'bark']);
    const first = bushes.length;
    const w = (kind === 1 ? 1.6 : kind === 2 ? 0.85 : 1.05) * s;
    const h = (kind === 2 ? 1.75 : kind === 1 ? 1.15 : 1.25) * s;
    const d = (kind === 1 ? 0.9 : kind === 2 ? 0.85 : 1.05) * s;
    const yaw = r() * Math.PI;
    const cu = Math.cos(yaw), su = Math.sin(yaw);
    // örtlich: u entlang yaw (die lange Seite der Hecke), v quer dazu
    const at2 = (u, v) => [x + cu * u - su * v, z + su * u + cu * v];
    const o = at(x, z, 'bush');
    const base = r() < 0.4 ? [1.2 + 0.08 * r(), 1.0, 1.15 + 0.1 * r()] : [0.97 + 0.12 * r(), 0.97 + 0.1 * r(), 0.82 + 0.16 * r()];
    // Ballen: [u, v, Höhe der Mitte, Halbachsen x, y, z]
    const lobes = [];
    if (kind === 1) {
      // Hecke: fünf Ballen nebeneinander, die mittleren höher
      for (let k = 0; k < 5; k++) {
        const f = k / 4 - 0.5;
        const hk = h * (0.78 + 0.22 * (1 - Math.abs(f) * 2) + 0.1 * (r() - 0.5));
        lobes.push([f * w * 1.5 + (r() - 0.5) * 0.12 * w, (r() - 0.5) * 0.2 * d, hk * 0.5, w * (0.36 + 0.08 * r()), hk * 0.52, d * (0.78 + 0.15 * r())]);
      }
    } else if (kind === 2) {
      // hoch: drei Ballen übereinander, oben schmaler, dazu einer seitlich
      lobes.push([0, 0, h * 0.27, w * 0.92, h * 0.3, d * 0.92]);
      lobes.push([(r() - 0.5) * 0.3 * w, (r() - 0.5) * 0.3 * d, h * 0.56, w * 0.74, h * 0.27, d * 0.74]);
      lobes.push([(r() - 0.5) * 0.3 * w, (r() - 0.5) * 0.3 * d, h * 0.82, w * 0.48, h * 0.18, d * 0.48]);
      const a = r() * Math.PI * 2;
      lobes.push([Math.cos(a) * 0.55 * w, Math.sin(a) * 0.55 * d, h * 0.4, w * 0.5, h * 0.24, d * 0.5]);
    } else {
      // rund: ein großer Ballen unten, drei kleinere rundherum, einer obendrauf
      lobes.push([0, 0, h * 0.38, w * 0.8, h * 0.4, d * 0.8]);
      const a0 = r() * Math.PI * 2;
      for (let k = 0; k < 3; k++) {
        const a = a0 + (k / 3) * Math.PI * 2 + (r() - 0.5) * 0.8;
        const q = 0.85 + 0.3 * r();
        lobes.push([Math.cos(a) * 0.46 * w, Math.sin(a) * 0.46 * d, h * (0.34 + 0.12 * r()), w * 0.54 * q, h * 0.36 * q, d * 0.54 * q]);
      }
      lobes.push([(r() - 0.5) * 0.3 * w, (r() - 0.5) * 0.3 * d, h * 0.7, w * 0.5, h * 0.3, d * 0.5]);
    }
    for (const [lu, lv, ly, rx, ry, rz] of lobes) {
      const [px, pz] = at2(lu, lv);
      // unten dunkler (im Schatten der oberen Ballen), jeder Ballen etwas anders getönt
      const k = (0.8 + 0.3 * Math.min(1, ly / h)) * (0.93 + 0.14 * r());
      const n = Math.max(6, Math.round((rx * ry + rx * rz + ry * rz) * 14));
      leaves(o, r, n, px, ly, pz, rx, ry, rz, 0.62 * Math.sqrt(s), [base[0] * k, base[1] * k, base[2] * k], 0.58);
    }
    // drei bis vier dünne Stämmchen vom Boden in den Busch
    const ob = at(x, z, 'bark');
    const stems = 3 + Math.floor(r() * 2);
    for (let k = 0; k < stems; k++) {
      const a = r() * Math.PI * 2, rr = 0.35 * Math.min(w, d);
      const [bx, bz] = at2(Math.cos(a) * rr * 0.4, Math.sin(a) * rr * 0.4);
      const [tx, tz] = at2(Math.cos(a) * rr * 1.3, Math.sin(a) * rr * 1.3);
      limb(ob, bx, -0.05, bz, tx, h * (0.42 + 0.15 * r()), tz, 0.035 * s, 0.015 * s, 4, [0.75, 0.68, 0.6]);
    }
    // für die Sicht der KI wie bisher: eine Kugel, bei der Hecke zwei
    const parts = kind === 1 ? 2 : 1;
    for (let k = 0; k < parts; k++) {
      const [px, pz] = at2(parts > 1 ? (k - 0.5) * w * 0.9 : 0, 0);
      const rx = parts > 1 ? w * 0.62 : w;
      bushes.push({ x: px, y: h * 0.5, z: pz, r: Math.max(rx, d) * 0.92, h });
    }
    pending.push({ kind: 'bush', x, z, hx: d * 0.6, hz: d * 0.6, h, parts: ranges(marks), bush: bushes.slice(first) });
  }

  // Bäume
  for (const [x, z, s = 1, kind = 'olive'] of spec.trees || []) {
    const marks = mark(x, z, ['bark', kind === 'olive' ? 'olive' : 'pine']);
    const ob = at(x, z, 'bark');
    const yaw = r() * Math.PI * 2;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    let trunkR = 0.2, trunkH = 2;
    if (kind === 'olive') {
      // knorriger, schiefer Stamm, darüber vier bis fünf graugrüne Ballen
      const lean = 0.35 * s;
      trunkR = 0.24 * s;
      trunkH = 1.7 * s;
      limb(ob, x, -0.1, z, x + dx * lean * 0.5, 1.0 * s, z + dz * lean * 0.5, 0.3 * s, 0.22 * s, 7, [1, 1, 1]);
      limb(ob, x + dx * lean * 0.5, 1.0 * s, z + dz * lean * 0.5, x + dx * lean, 1.9 * s, z + dz * lean, 0.22 * s, 0.15 * s, 7, [1, 1, 1]);
      const tx = x + dx * lean, tz = z + dz * lean;
      for (let k = 0; k < 4; k++) {
        const a = yaw + (k / 4) * Math.PI * 2 + r() * 0.6;
        limb(ob, tx, 1.8 * s, tz, tx + Math.cos(a) * 1.0 * s, (2.5 + r() * 0.5) * s, tz + Math.sin(a) * 1.0 * s, 0.11 * s, 0.05 * s, 5, [1, 1, 1]);
      }
      const ol = at(x, z, 'olive');
      const tint = [0.95 + 0.1 * r(), 1, 0.92 + 0.12 * r()];
      leaves(ol, r, Math.round(36 * s), tx, 3.0 * s, tz, 1.7 * s, 0.95 * s, 1.7 * s, 1.0 * s, tint, 0.45);
      for (let k = 0; k < 4; k++) {
        const a = yaw + (k / 4) * Math.PI * 2 + 0.4;
        leaves(ol, r, Math.round(16 * s), tx + Math.cos(a) * 1.25 * s, (2.6 + r() * 0.5) * s, tz + Math.sin(a) * 1.25 * s,
          1.05 * s, 0.7 * s, 1.05 * s, 0.85 * s, tint, 0.4);
      }
    } else if (kind === 'pinie') {
      // Schirmpinie: hoher, leicht gebogener Stamm, flacher, breiter Schirm
      trunkR = 0.26 * s;
      trunkH = 6 * s;
      const bend = 0.6 * s;
      limb(ob, x, -0.1, z, x + dx * bend * 0.4, 3.4 * s, z + dz * bend * 0.4, 0.3 * s, 0.24 * s, 8, [1, 0.95, 0.9]);
      limb(ob, x + dx * bend * 0.4, 3.4 * s, z + dz * bend * 0.4, x + dx * bend, 6.6 * s, z + dz * bend, 0.24 * s, 0.14 * s, 8, [1, 0.95, 0.9]);
      const tx = x + dx * bend, tz = z + dz * bend;
      for (let k = 0; k < 5; k++) {
        const a = yaw + (k / 5) * Math.PI * 2;
        limb(ob, tx, 6.3 * s, tz, tx + Math.cos(a) * 2.2 * s, 7.4 * s, tz + Math.sin(a) * 2.2 * s, 0.1 * s, 0.05 * s, 5, [1, 0.95, 0.9]);
      }
      const pl = at(x, z, 'pine');
      const tint = [0.95 + 0.1 * r(), 1, 0.95];
      leaves(pl, r, Math.round(64 * s), tx, 7.6 * s, tz, 3.6 * s, 1.05 * s, 3.6 * s, 1.35 * s, tint, 0.35);
    } else {
      // Zypresse: schmal und hoch, Stamm kaum zu sehen
      trunkR = 0.18 * s;
      trunkH = 1.2 * s;
      limb(ob, x, -0.1, z, x, 1.4 * s, z, 0.2 * s, 0.16 * s, 6, [0.9, 0.85, 0.8]);
      const pl = at(x, z, 'pine');
      const tint = [0.75, 0.85, 0.72];
      for (let k = 0; k < 4; k++) {
        const y = (1.6 + k * 1.55) * s;
        const w = (0.95 - k * 0.17) * s;
        leaves(pl, r, Math.round(22 * s), x, y, z, w, 1.15 * s, w, 0.9 * s, tint, 0.3);
      }
    }
    const c = arena._collider(physics.addCylinder({ x, y: trunkH / 2, z }, trunkH / 2, trunkR, 'wood'));
    pending.push({
      kind: 'tree', tree: kind, x, z, hx: trunkR, hz: trunkR, h: (kind === 'olive' ? 4 : 8.6) * s, colliders: [c], parts: ranges(marks),
    });
  }

  // Felsen
  for (const [x, z, w, h, d, yaw = 0] of spec.rocks || []) {
    const o = at(x, z, 'rock');
    const g = 0.92 + 0.16 * r();
    // heller Kalkstein (die Betontextur allein wäre fast schwarz)
    const pts = rockGeo(o, r, x, z, w, h, d, yaw, [2.3 * g, 2.2 * g, 1.95 * g], h * 0.22);
    const c = physics.addHull?.(pts, 'stone');
    if (c) arena._collider(c);
  }

  const byKind = { bush: mats.bush, olive: mats.olive, pine: mats.pine, bark: mats.bark, rock: mats.rock };
  for (const o of chunks.values()) {
    if (!o.idx.length) continue;
    const mesh = new THREE.Mesh(geometry(o), byKind[o.kind]);
    mesh.name = `Insel_${o.kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const m = byKind[o.kind];
    if (m.alphaTest) {
      // Schatten mit Blattlücken (auch wenn die sparsame Grafik ein anderes Material zeigt)
      mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: m.map, alphaTest: 0.5, side: THREE.DoubleSide });
      arena.materials.push(mesh.customDepthMaterial);
    }
    arena.group.add(mesh);
    o.mesh = mesh;
  }
  if (breakables) {
    for (const b of pending) breakables.add({ ...b, parts: b.parts.map(({ o, from, to, i0, i1 }) => ({ mesh: o.mesh, from, to, i0, i1 })) });
  }

  // Büsche fürs Raster der Sichtprüfung
  const grid = new Map();
  for (const b of bushes) {
    const i0 = Math.floor((b.x - b.r) / BUSH_CELL), i1 = Math.floor((b.x + b.r) / BUSH_CELL);
    const j0 = Math.floor((b.z - b.r) / BUSH_CELL), j1 = Math.floor((b.z + b.r) / BUSH_CELL);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = i * 4096 + j;
        let l = grid.get(k);
        if (!l) grid.set(k, (l = []));
        l.push(b);
      }
    }
  }
  arena.bushes = bushes;
  arena.bushGrid = grid;
  return bushes;
}

/**
 * Verdeckt ein Busch die Sicht von a nach b? Nur Büsche, die nicht direkt am Betrachter stehen (aus dem
 * eigenen Busch heraus sieht man), und die Linie muss deutlich durch den Busch gehen. Geprüft werden nur
 * die Rasterfelder entlang der Linie.
 */
export function throughBush(arena, a, b) {
  const grid = arena?.bushGrid;
  if (!grid) return false;
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(len / (BUSH_CELL * 0.5)));
  let lastKey = null;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const k = Math.floor((a.x + dx * t) / BUSH_CELL) * 4096 + Math.floor((a.z + dz * t) / BUSH_CELL);
    if (k === lastKey) continue;
    lastKey = k;
    const list = grid.get(k);
    if (!list) continue;
    for (const bu of list) {
      // vom Panzer niedergewalzt: versteckt niemanden mehr
      if (bu.flat) continue;
      // aus dem eigenen Busch heraus sieht man
      if (Math.hypot(bu.x - a.x, bu.z - a.z) < bu.r + 0.3) continue;
      const d = segDist(a, b, bu);
      if (d < bu.r * 0.8) {
        // nur, wenn die Linie auf dieser Höhe auch durch den Busch geht (über ihn hinweg sieht man)
        const tt = projT(a, b, bu);
        const y = a.y + (b.y - a.y) * tt;
        if (y < bu.h * 0.95) return true;
      }
    }
  }
  return false;
}

function projT(a, b, p) {
  const abx = b.x - a.x, abz = b.z - a.z;
  const len2 = abx * abx + abz * abz || 1;
  return Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / len2));
}

function segDist(a, b, p) {
  const t = projT(a, b, p);
  return Math.hypot(a.x + (b.x - a.x) * t - p.x, a.z + (b.z - a.z) * t - p.z);
}
