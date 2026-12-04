// Plan der Umgebung, die man aus dem Bomber sieht: Orte mit Straßenraster und Häusern, Hauptstraßen,
// Felder, Haine, Wälder, Wadi oder Fluss, Flugplatz oder Containermole. Hier entstehen nur Zahlen:
// world/landscape.js baut daraus Dreiecke, world/landpaint.js malt den Rest ins Luftbild. Der Zufall hat
// einen festen Startwert, die Gegend ist für alle gleich und bei jedem Flug dieselbe.
//
// Gedrehte Rechtecke: Mitte (x, z), Winkel yaw; u läuft längs (cos yaw, sin yaw), v quer (-sin yaw, cos yaw).

export const ROAD = 8.5;
export const ROAD_STEP = 9;
// so weit reicht der Plan; dahinter nur Gelände und Berge
export const REACH = 1450;
// so weit um die Karte herum bleibt alles frei
export const CLEAR = 125;

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(ix, iy, s), hash(ix + 1, iy, s), u), mix(hash(ix, iy + 1, s), hash(ix + 1, iy + 1, s), u), v);
}
export function fbm(x, y, s, oct = 4) {
  let v = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    v += a * noise(x, y, s + i);
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return v;
}

// Wände und Dächer als Farbwerte wie im Spiel (linear), alles Gemalte als CSS-Farbe
export const KIND = {
  wueste: {
    seed: 11, hills: 34, peaks: 210, style: 'flach', beds: 2, rocks: 170,
    low: [0.36, 0.235, 0.125], high: [0.45, 0.32, 0.18], rock: [0.2, 0.135, 0.09], road: [0.2, 0.17, 0.14],
    walls: [[0.62, 0.47, 0.32], [0.7, 0.57, 0.42], [0.5, 0.37, 0.26], [0.68, 0.63, 0.55], [0.76, 0.72, 0.64], [0.58, 0.5, 0.4]],
    roofs: [[0.5, 0.43, 0.34], [0.6, 0.57, 0.52], [0.43, 0.36, 0.28]],
    towns: [{ r: 230, big: true }, { r: 105 }, { r: 95 }, { r: 82 }],
  },
  gruen: {
    seed: 23, hills: 40, peaks: 150, style: 'giebel', beds: 1, farms: 12,
    low: [0.088, 0.108, 0.05], high: [0.128, 0.14, 0.066], rock: [0.15, 0.145, 0.13], road: [0.075, 0.075, 0.08],
    // Bergwald (Boden unter den Bäumen); ab welcher Steigung und welcher Höhe (Meter) der Fels durchkommt
    woods: [0.034, 0.056, 0.026], steepAt: [0.55, 1.3], rockAt: [115, 235],
    walls: [[0.6, 0.58, 0.52], [0.66, 0.6, 0.5], [0.72, 0.7, 0.64], [0.55, 0.42, 0.33], [0.62, 0.62, 0.6], [0.7, 0.62, 0.46]],
    roofs: [[0.33, 0.1, 0.06], [0.27, 0.11, 0.07], [0.13, 0.13, 0.15], [0.4, 0.15, 0.07], [0.2, 0.17, 0.16]],
    towns: [{ r: 150, big: true }, { r: 95 }, { r: 85 }, { r: 75 }],
  },
  kueste: {
    seed: 37, hills: 36, peaks: 170, style: 'mittelmeer', beds: 0, ships: 9,
    low: [0.095, 0.112, 0.056], high: [0.135, 0.145, 0.072], rock: [0.165, 0.158, 0.142], road: [0.1, 0.1, 0.105], beach: [0.36, 0.29, 0.19],
    walls: [[0.8, 0.78, 0.72], [0.78, 0.7, 0.56], [0.72, 0.56, 0.42], [0.84, 0.84, 0.82], [0.66, 0.5, 0.38], [0.8, 0.74, 0.62]],
    roofs: [[0.42, 0.15, 0.07], [0.5, 0.2, 0.1], [0.36, 0.13, 0.08]],
    flatRoofs: [[0.62, 0.6, 0.56], [0.56, 0.52, 0.47]],
    towns: [{ r: 185, big: true, x: 400, z: 30 }, { r: 95, x: -640, z: 150 }],
  },
};

// Bergwald (grün): wächst, wo woodAt über WOOD liegt; landscape.js färbt dort auch den Boden dunkler
export const WOOD = 0.53;
export const woodAt = (x, z, K) => fbm(x / 300, z / 300, K.seed + 71);

// Feldfrüchte fürs Luftbild
export const CROPS = {
  wueste: ['#4f6a2a', '#5d7731', '#75823a', '#8a7a4a', '#6c5638', '#46632a'],
  gruen: ['#5d6d34', '#6c733a', '#857a46', '#968652', '#4e6230', '#465a2c', '#5e4a33', '#53672f', '#9c8f40'],
  kueste: ['#727440', '#8c7e50', '#6a573a', '#7c7446'],
};
const PIVOT = ['#486f27', '#567f2c', '#668a33', '#958655', '#80744a'];

// Pflanzen: Höhe von/bis (Meter) und Breite der Krone im Verhältnis zur Höhe
export const PLANTS = {
  palm: [9, 15, 0.55],
  leaf: [8, 15, 0.72],
  fir: [12, 22, 0.42],
  olive: [4.5, 6.5, 0.95],
  pine: [10, 16, 0.8],
};

/** Punkte in einem Raster: schnell prüfen, ob etwas zu nah an Straße oder Wadi liegt */
class PointGrid {
  constructor(cell) {
    this.cell = cell;
    this.cells = new Map();
    this.maxR = 0;
  }

  _key(i, j) {
    return (i + 2048) * 4096 + (j + 2048);
  }

  add(x, z, r = 0) {
    const k = this._key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let l = this.cells.get(k);
    if (!l) this.cells.set(k, (l = []));
    l.push(x, z, r);
    this.maxR = Math.max(this.maxR, r);
  }

  /** liegt ein Punkt (samt seinem Radius) näher als d an (x, z)? */
  near(x, z, d) {
    const c = this.cell, n = Math.ceil((d + this.maxR) / c);
    const i0 = Math.floor(x / c), j0 = Math.floor(z / c);
    for (let i = i0 - n; i <= i0 + n; i++) {
      for (let j = j0 - n; j <= j0 + n; j++) {
        const l = this.cells.get(this._key(i, j));
        if (!l) continue;
        for (let k = 0; k < l.length; k += 3) if (Math.hypot(l[k] - x, l[k + 1] - z) < d + l[k + 2]) return true;
      }
    }
    return false;
  }
}

// Vieleck auf die Seite der Halbebene beschneiden, die von (mx, mz) aus gegen n liegt
function clipHalf(poly, mx, mz, nx, nz) {
  const out = [];
  const side = (p) => (p[0] - mx) * nx + (p[1] - mz) * nz;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const sa = side(a), sb = side(b);
    if (sa <= 0) out.push(a);
    if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** liegt (x, z) im konvexen Vieleck? */
export function insidePoly(poly, x, z) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const c = Math.sign((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]));
    if (!c) continue;
    if (sign && c !== sign) return false;
    sign = c;
  }
  return true;
}

function distPoly(poly, x, z) {
  if (insidePoly(poly, x, z)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length];
    const dx = bx - ax, dz = bz - az;
    const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

/**
 * Plan für eine Art Gegend. api.hill(x, z): Hügelhöhe ohne geebnete Flächen, api.mount(x, z): Höhe der Berge
 * im Ring um die Karte (ohne die Täler), api.land(x, z): 1 an Land, 0 im Meer, api.water: Höhe des Wassers.
 */
export function planLand(kind, K, api) {
  let seed = K.seed * 7919 + 101;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const range = (a, b) => a + rand() * (b - a);
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  const P = {
    towns: [], houses: [], specials: [], solids: [], fields: [], pivots: [], groves: [], trees: [], tracks: [], beds: [],
    roads: [], pads: [], runways: [], districts: [], flats: [], rocks: [], piers: [], ships: [], pools: [],
  };
  // Punkte, die eine Zufahrt brauchen (Flugplatz, Hafen), und Ziele für Feldwege
  const hubs = [];
  const ends = [];
  // belegte Kreise [x, z, r, wer]
  const busy = [];
  const free = (x, z, r, own) => busy.every((b) => (own !== undefined && b[3] === own) || Math.hypot(b[0] - x, b[1] - z) > b[2] + r);
  const dry = (x, z) => api.land(x, z) > 0.98;
  // An den Bergen wird nichts gebaut und nichts gemalt (sah im Flug aus wie auf den Hang geklebt). Gefragt wird
  // die Höhe ohne Täler, also eher zu vorsichtig: in den Tälern der Straßen steht auch nichts.
  const mount = api.mount || (() => 0);
  const low = (x, z, r, max = 2) => {
    if (mount(x, z) > max) return false;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (mount(x + Math.cos(a) * r, z + Math.sin(a) * r) > max) return false;
    }
    return true;
  };
  const roadGrid = new PointGrid(24);
  const bedGrid = new PointGrid(32);
  const onRoad = (x, z, pad) => roadGrid.near(x, z, ROAD / 2 + ROAD_STEP / 2 + pad);
  const inBed = (x, z, pad) => bedGrid.near(x, z, pad);
  const at = (x, z, yaw, u, v) => [x + u * Math.cos(yaw) - v * Math.sin(yaw), z + u * Math.sin(yaw) + v * Math.cos(yaw)];
  const inTown = (x, z, pad) => P.towns.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + pad);
  const flatten = (x, z, hu, hv, yaw, margin, round = false) => {
    P.flats.push({ x, z, hu, hv, yaw, margin, round, level: api.hill(x, z), reach: Math.hypot(hu, hv) + margin });
  };
  const plant = (x, z, k, scale = 1) => {
    const [a, b, wr] = PLANTS[k];
    const h = range(a, b) * scale;
    P.trees.push({ x, z, k, h, w: h * wr * range(0.85, 1.15), rot: rand() * Math.PI * 2, tint: range(0.8, 1.15) });
  };
  const townTree = () => (K.style === 'giebel' ? 'leaf' : K.style === 'mittelmeer' ? (rand() < 0.55 ? 'palm' : 'pine') : 'palm');
  const addRoad = (pts) => {
    P.roads.push(pts);
    for (const [x, z] of pts) roadGrid.add(x, z);
  };
  const forestAt = (x, z) => kind === 'gruen' && fbm(x / 340, z / 340, K.seed + 70) * 0.85 + smooth(8, 34, api.hill(x, z)) * 0.35 > 0.67;

  // ---------- Wadis (Wüste) oder ein Fluss (grün) ----------
  function meander(n) {
    const R = REACH + 200;
    const a0 = rand() * Math.PI * 2;
    let x = Math.cos(a0) * R, z = Math.sin(a0) * R;
    // Ziel gegenüber, seitlich versetzt: so geht es an der Karte vorbei
    const a1 = a0 + Math.PI + (rand() < 0.5 ? -1 : 1) * range(0.45, 0.85);
    const tx = Math.cos(a1) * R, tz = Math.sin(a1) * R;
    let dir = Math.atan2(tz - z, tx - x);
    const s = 300 + n * 17 + Math.floor(rand() * 500);
    const pts = [];
    for (let i = 0; i < 800; i++) {
      pts.push([x, z]);
      // am Ziel oder schon jenseits des Geländes (früher nur bei 20 m: wer das Ziel knapp verfehlte, kreiste
      // bis zum Ende der Schleife und zog Schlangenlinien über die Berge)
      if (Math.hypot(tx - x, tz - z) < 60 || (i > 60 && Math.hypot(x, z) > R + 120)) break;
      dir += wrapA(Math.atan2(tz - z, tx - x) - dir) * 0.04 + (noise(i / 8, 0.5, s) - 0.5) * 0.2;
      const r = Math.hypot(x, z);
      if (r < 320) dir += wrapA(Math.atan2(z, x) - dir) * 0.12 * (1 - r / 320);
      // in den Bergen wie Wasser etwas zur niedrigeren Seite, aber nie weg vom Ziel (das Tal wird ohnehin noch
      // ausgeschnitten)
      if (r < REACH && Math.abs(wrapA(Math.atan2(tz - z, tx - x) - dir)) < 0.9) {
        const fx = x + Math.cos(dir) * 40, fz = z + Math.sin(dir) * 40, nx = -Math.sin(dir) * 45, nz = Math.cos(dir) * 45;
        const side = mount(fx + nx, fz + nz) - mount(fx - nx, fz - nz);
        if (side) dir -= Math.max(-0.08, Math.min(0.08, side * 0.003));
      }
      x += Math.cos(dir) * 12;
      z += Math.sin(dir) * 12;
    }
    return pts;
  }
  for (let i = 0; i < K.beds; i++) {
    const water = kind === 'gruen';
    const width = water ? range(15, 19) : range(26, 38);
    const pts = meander(i);
    P.beds.push({ pts, width, water });
    for (const [x, z] of pts) bedGrid.add(x, z, width / 2);
  }

  // ---------- Straßen, die an der Karte vorbeiführen (wie bisher) ----------
  const line = (fn, a, b) => {
    const pts = [];
    for (let t = a; t <= b; t += ROAD_STEP) pts.push(fn(t));
    return pts;
  };
  // Hauptstraße westlich der Karte (Nord-Süd) und südlich davon (Ost-West); die Zufahrten zur Karte (unten)
  // zweigen von ihnen ab
  const westX = (z) => -62 - Math.sin(z / 130) * 24;
  const southZ = (x) => 74 + Math.sin(x / 150) * 26;
  if (kind === 'kueste') {
    for (const s of [-1, 1]) addRoad(line((t) => [s * t, Math.sin(t / 110) * 16], 50, REACH + 120));
  } else {
    addRoad(line((z) => [westX(z), z], -REACH - 120, REACH + 120));
    addRoad(line((x) => [x, southZ(x)], -REACH - 120, REACH + 120));
  }

  // ---------- Orte ----------
  for (const spec of K.towns) {
    for (let tries = 0; tries < 400; tries++) {
      let x, z;
      if (spec.x !== undefined && tries < 40) {
        x = spec.x + (tries ? range(-120, 120) : 0);
        z = spec.z + (tries ? range(-80, 80) : 0);
      } else {
        const a = rand() * Math.PI * 2, d = spec.big ? range(320, 640) : range(330, 980);
        x = Math.cos(a) * d;
        z = Math.sin(a) * d;
      }
      const r = spec.r;
      if (Math.hypot(x, z) - r < CLEAR + 60 || !free(x, z, r + 70) || inBed(x, z, r * 0.55)) continue;
      let ok = dry(x, z) && low(x, z, r + 30);
      for (let k = 0; k < 16 && ok; k++) {
        const a = (k / 16) * Math.PI * 2;
        ok = dry(x + Math.cos(a) * r, z + Math.sin(a) * r);
      }
      if (!ok) continue;
      const t = { x, z, r, big: !!spec.big, yaw: rand() * Math.PI, blocks: [], sw: spec.big ? 11 : 8, id: P.towns.length };
      P.towns.push(t);
      busy.push([x, z, r + 25, 'ort' + t.id]);
      flatten(x, z, r + 20, r + 20, 0, 150, true);
      break;
    }
  }

  // ---------- Flugplatz (Wüste) ----------
  if (kind === 'wueste') {
    for (let tries = 0; tries < 500; tries++) {
      const a = rand() * Math.PI * 2, d = range(600, 1000);
      const x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = rand() * Math.PI;
      const len = 560, wid = 24;
      let ok = true;
      for (let u = -300; u <= 300 && ok; u += 40) {
        for (let v = -24; v <= 140 && ok; v += 32) {
          const [px, pz] = at(x, z, yaw, u, v);
          // höchstens am Fuß der Berge: die geebnete Fläche nimmt die Berge darunter weg
          ok = Math.hypot(px, pz) < REACH - 60 && !inBed(px, pz, 8) && !onRoad(px, pz, 12) && free(px, pz, 4) && mount(px, pz) < 12;
        }
      }
      if (!ok) continue;
      P.runways.push({ x, z, yaw, len, wid });
      const pad = (type, u, v, hu, hv) => {
        const [px, pz] = at(x, z, yaw, u, v);
        P.pads.push({ type, x: px, z: pz, yaw, hu, hv });
      };
      pad('apron', 0, 72, 84, 28);
      pad('taxi', -64, 28, 8, 17);
      pad('taxi', 64, 28, 8, 17);
      for (const k of [-1, 0, 1]) {
        const [hx, hz] = at(x, z, yaw, k * 54, 122);
        P.specials.push({ type: 'hangar', x: hx, z: hz, yaw, w: 40, d: 30, h: 9 });
      }
      const [cx, cz] = at(x, z, yaw, 116, 64);
      P.specials.push({ type: 'ctower', x: cx, z: cz, yaw, h: 17 });
      const [fx, fz] = at(x, z, yaw, 0, 60);
      flatten(fx, fz, 305, 88, yaw, 140);
      busy.push([fx, fz, 320, 'flugplatz']);
      hubs.push(at(x, z, yaw, 96, 100));
      break;
    }
  }

  // ---------- Containermole und Leuchtturm (Küste) ----------
  if (kind === 'kueste') {
    const side = rand() < 0.5 ? -1 : 1;
    const coast = (x, s) => {
      for (let z = 0; Math.abs(z) < 1200; z += s * 4) if (api.land(x, z) < 0.5) return z;
      return null;
    };
    for (let tries = 0; tries < 80; tries++) {
      const x = -range(400, 620);
      const zc = coast(x, side);
      if (zc === null) continue;
      const len = 290, hu = 37;
      const z0 = zc - side * 55;
      const z1 = z0 + side * len;
      const zm = (z0 + z1) / 2;
      if (!free(x, zm, len / 2 + 20)) continue;
      const top = api.water + 1.8;
      P.piers.push({ x, z: zm, hu, hv: len / 2, top });
      busy.push([x, zm, len / 2 + 30, 'hafen']);
      hubs.push([x - 8, z0 - side * 20]);
      // Container in Blöcken: je 6 nebeneinander und 4 hintereinander, bis zu 4 hoch
      const COLORS = [[0.42, 0.07, 0.04], [0.06, 0.16, 0.36], [0.08, 0.28, 0.13], [0.62, 0.3, 0.05], [0.42, 0.42, 0.4], [0.7, 0.68, 0.62], [0.3, 0.1, 0.32], [0.5, 0.12, 0.05]];
      const cl = 12.19, cw = 2.44, ch = 2.59;
      for (let bx = x - hu + 4; bx + cw * 6 <= x + hu - 18; bx += cw * 6 + 7) {
        for (let k = 0; ; k++) {
          const zs = z0 + side * (42 + k * (cl * 4 + 6));
          if (Math.abs(zs + side * cl * 4 - z0) > len - 10) break;
          for (let col = 0; col < 6; col++) {
            for (let row = 0; row < 4; row++) {
              const n = Math.floor(rand() * rand() * 5.5);
              for (let lvl = 0; lvl < n; lvl++) {
                P.solids.push({ x: bx + cw * (col + 0.5), y: top + lvl * ch, z: zs + side * cl * (row + 0.5), w: cw - 0.14, h: ch - 0.06, d: cl - 0.3, yaw: 0, c: pick(COLORS), base: top });
              }
            }
          }
        }
      }
      // Containerbrücken an der Seeseite, mit dem Ausleger übers Wasser
      const blue = rand() < 0.5;
      const paint = blue ? [0.07, 0.2, 0.45] : [0.55, 0.2, 0.05];
      for (const k of [0, 1, 2]) {
        const cz = z0 + side * (80 + k * 72);
        const cx = x + hu - 8;
        const box = (bx, by, bz, w, h, d) => P.solids.push({ x: bx, y: by, z: bz, w, h, d, yaw: 0, c: paint, base: top, mx: cx, mz: cz });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(cx + sx * 7, top, cz + sz * 8, 1.3, 36, 1.3);
        for (const sz of [-1, 1]) box(cx, top + 36, cz + sz * 8, 17, 2.4, 1.6);
        box(cx + 14, top + 38.4, cz, 66, 2.6, 3.2);
        box(cx - 3, top + 38.4, cz, 8, 5, 6);
        box(cx - 15, top + 38.4, cz, 6, 3, 3.2);
      }
      P.ships.push({ x: x + hu + 16, z: zm + side * 20, len: 150, rot: 0 });
      // Lagerhallen am Land
      for (const k of [-1, 1]) P.specials.push({ type: 'shed', x: x + k * 19, z: z0 + side * 16, yaw: Math.PI / 2, w: 26, d: 17, h: 8 });
      break;
    }
    for (let tries = 0; tries < 60; tries++) {
      const x = range(620, 1000);
      const zc = coast(x, -side);
      if (zc === null) continue;
      const z = zc + side * 16;
      if (!free(x, z, 30) || !dry(x, z)) continue;
      P.specials.push({ type: 'lighthouse', x, z, h: 27, r: 3.4 });
      busy.push([x, z, 25, 'leuchtturm']);
      break;
    }
  }

  // ---------- Straßen zwischen den Orten und hinaus ----------
  function curve(a, b, bend = range(-0.12, 0.12)) {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const w = rand() * 6, n = Math.max(2, Math.ceil(len / ROAD_STEP));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, e = Math.sin(Math.PI * t);
      const off = e * (bend * len + Math.sin((t * len) / 160 + w) * 10);
      let x = a[0] + dx * t + nx * off, z = a[1] + dz * t + nz * off;
      const r = Math.hypot(x, z);
      if (r < CLEAR) {
        x *= CLEAR / r;
        z *= CLEAR / r;
      }
      pts.push([x, z]);
    }
    return pts;
  }
  // geht die Straße über die Rollbahn?
  const crossesRunway = (pts) => P.runways.some((r) => pts.some(([x, z]) => {
    const dx = x - r.x, dz = z - r.z, c = Math.cos(r.yaw), s = Math.sin(r.yaw);
    return Math.abs(dx * c + dz * s) < r.len / 2 + 30 && Math.abs(-dx * s + dz * c) < r.wid / 2 + 30;
  }));
  const nodes = [...P.towns.map((t) => [t.x, t.z]), ...hubs];
  if (kind === 'kueste') {
    // Orte und Hafen bekommen eine Zufahrt zur Küstenstraße
    for (const [x, z] of nodes) {
      const zz = Math.sin(Math.abs(x) / 110) * 16;
      if (Math.abs(z - zz) > 30) addRoad(curve([x, z], [x + range(-40, 40), zz], range(-0.06, 0.06)));
    }
  } else {
    // kürzeste Verbindungen zwischen allen Orten (Prim), dazu von jedem Ort eine Straße hinaus
    const linked = [0];
    while (linked.length < nodes.length) {
      let best = null;
      for (const i of linked) {
        for (let j = 0; j < nodes.length; j++) {
          if (linked.includes(j)) continue;
          const d = Math.hypot(nodes[i][0] - nodes[j][0], nodes[i][1] - nodes[j][1]);
          if (!best || d < best[2]) best = [i, j, d];
        }
      }
      linked.push(best[1]);
      const pts = curve(nodes[best[0]], nodes[best[1]]);
      if (!crossesRunway(pts) || best[1] >= P.towns.length) addRoad(pts);
    }
    for (const t of P.towns) {
      // hinaus durch die niedrigste Stelle der Berge (dort wird das Tal am wenigsten tief)
      const a0 = Math.atan2(t.z, t.x) + range(-0.5, 0.5);
      let a = a0, pass = Infinity;
      for (let k = -5; k <= 5; k++) {
        const b = a0 + k * 0.1, ex = Math.cos(b) * (REACH + 160), ez = Math.sin(b) * (REACH + 160);
        let top = 0;
        for (let f = 0; f <= 1; f += 0.02) top = Math.max(top, mount(t.x + (ex - t.x) * f, t.z + (ez - t.z) * f));
        if (top + Math.abs(k) * 4 < pass) {
          pass = top + Math.abs(k) * 4;
          a = b;
        }
      }
      const pts = curve([t.x, t.z], [Math.cos(a) * (REACH + 160), Math.sin(a) * (REACH + 160)], range(-0.04, 0.04));
      if (!crossesRunway(pts)) addRoad(pts);
    }
  }

  // ---------- Häuser in den Orten ----------
  for (const t of P.towns) town(t);

  function town(t) {
    const g = K.style === 'giebel';
    const bu = g ? 66 : 54, bv = g ? 46 : 38, sw = t.sw;
    const n = Math.ceil(t.r / Math.min(bu, bv)) + 1;
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const u = i * (bu + sw), v = j * (bv + sw);
        const [x, z] = at(t.x, t.z, t.yaw, u, v);
        const edge = t.r * (0.78 + 0.42 * noise(x / 80, z / 80, 7));
        if (Math.hypot(u, v) > edge) continue;
        if (Math.hypot(x, z) < CLEAR + 40 || inBed(x, z, Math.max(bu, bv) * 0.5)) continue;
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(x, z, t.yaw, (a * bu) / 2, (b * bv) / 2));
        if (!corners.every(([cx, cz]) => dry(cx, cz))) continue;
        t.blocks.push({ x, z, u, v, hu: bu / 2, hv: bv / 2, yaw: t.yaw, type: 'lots' });
      }
    }
    if (!t.blocks.length) return;
    const byDist = [...t.blocks].sort((a, b) => Math.hypot(a.u, a.v) - Math.hypot(b.u, b.v));
    byDist[0].type = 'plaza';
    const outer = byDist.filter((b) => Math.hypot(b.u, b.v) > t.r * 0.45 && !onRoad(b.x, b.z, b.hu));
    if (outer.length > 3) pick(outer).type = 'pitch';
    for (const b of t.blocks) if (b.type === 'lots' && rand() < (t.big ? 0.05 : 0.035)) b.type = 'park';
    for (const b of t.blocks) block(t, b);
    // Allee an der Hauptstraße durch den Ort
    for (const pts of P.roads) {
      for (let i = 1; i + 1 < pts.length; i += 2) {
        const [x, z] = pts[i];
        if (Math.hypot(x - t.x, z - t.z) > t.r * 0.82) continue;
        const dx = pts[i + 1][0] - pts[i - 1][0], dz = pts[i + 1][1] - pts[i - 1][1], l = Math.hypot(dx, dz) || 1;
        for (const s of [-1, 1]) {
          if (rand() < 0.25) continue;
          plant(x - (dz / l) * s * (ROAD / 2 + 3), z + (dx / l) * s * (ROAD / 2 + 3), townTree(), 0.85);
        }
      }
    }
    // Wasserturm am Rand (Wüste)
    if (K.style === 'flach') {
      for (let tries = 0; tries < 30; tries++) {
        const a = rand() * Math.PI * 2;
        const x = t.x + Math.cos(a) * (t.r + 14), z = t.z + Math.sin(a) * (t.r + 14);
        if (onRoad(x, z, 8) || !free(x, z, 10, 'ort' + t.id) || Math.hypot(x, z) < CLEAR + 30) continue;
        P.specials.push({ type: 'tower', x, z, h: 19, r: 4.6, c: [0.6, 0.58, 0.55] });
        break;
      }
    }
  }

  function block(t, b) {
    if (b.type === 'plaza') return plaza(t, b);
    if (b.type === 'park') {
      for (let k = 0; k < 12; k++) {
        const [x, z] = at(b.x, b.z, b.yaw, range(-b.hu + 4, b.hu - 4), range(-b.hv + 4, b.hv - 4));
        plant(x, z, townTree());
      }
      return;
    }
    if (b.type === 'pitch') {
      for (const s of [-1, 1]) {
        const [x, z] = at(b.x, b.z, b.yaw, 0, s * (b.hv - 2.2));
        P.solids.push({ x, z, w: b.hu * 1.3, d: 3.6, h: 3, yaw: b.yaw, c: [0.42, 0.42, 0.44] });
      }
      return;
    }
    const center = Math.hypot(b.u, b.v) / t.r;
    for (const side of [-1, 1]) {
      let u0 = -b.hu + (K.style === 'giebel' ? 2 : 0);
      while (u0 < b.hu - 6) {
        let lw = K.style === 'giebel' ? range(13, 19) : K.style === 'mittelmeer' ? range(8, 13) : range(9, 15);
        if (t.big && center < 0.35 && K.style !== 'giebel') lw = range(15, 24);
        if (b.hu - u0 - lw < 7) lw = b.hu - u0;
        lot(t, b, side, u0 + lw / 2, lw, center);
        u0 += lw;
      }
    }
  }

  function lot(t, b, side, um, lw, center) {
    let w, d, front, floors;
    if (K.style === 'giebel') {
      w = Math.min(lw - 3, range(8, 11));
      d = range(8.5, 11.5);
      front = range(3, 6.5);
      floors = rand() < 0.4 ? 2 : 1;
    } else {
      w = lw - range(0.2, 1);
      d = b.hv * range(0.55, 0.92);
      front = rand() < 0.8 ? 0.3 : range(1, 3);
      floors = 1 + (rand() < 0.55 ? 1 : 0) + (rand() < 0.2 ? 1 : 0);
      if (t.big && center < 0.35) floors += 1 + Math.floor(rand() * 3);
      if (K.style === 'mittelmeer' && rand() < 0.4) floors++;
    }
    const vm = side * (b.hv - front - d / 2);
    const [x, z] = at(b.x, b.z, b.yaw, um, vm);
    if (onRoad(x, z, Math.hypot(w, d) / 2 + 1)) return;
    const wall = pick(K.walls).map((c) => c * range(0.9, 1.07));
    const flat = K.style === 'flach' || (K.style === 'mittelmeer' && rand() < 0.42);
    const house = { x, z, w, d, yaw: b.yaw, h: floors * 3.4, wall };
    if (flat) {
      house.roof = 'flat';
      house.par = range(0.6, 1.1);
      house.top = pick(K.flatRoofs || K.roofs).map((c) => c * range(0.92, 1.06));
      house.extras = rooftop(w, d);
    } else {
      house.roof = rand() < 0.62 ? 'gable' : 'hip';
      house.top = pick(K.roofs).map((c) => c * range(0.9, 1.08));
      house.pitch = range(0.5, 0.72);
    }
    P.houses.push(house);
    const yard = b.hv - front - d;
    // Anbau im Hof
    if (flat && rand() < 0.3 && yard > 5) {
      const ww = range(3.5, Math.min(6, w * 0.5)), wd = yard * range(0.5, 0.85);
      const [ax, az] = at(b.x, b.z, b.yaw, um + (rand() < 0.5 ? -1 : 1) * (w / 2 - ww / 2), side * (b.hv - front - d - wd / 2));
      P.houses.push({ x: ax, z: az, w: ww, d: wd, yaw: b.yaw, h: 3.4, wall, roof: 'flat', par: house.par, top: house.top, extras: [] });
    }
    // Baum im Hof oder Garten
    if (yard > 4.5 && rand() < (K.style === 'giebel' ? 0.6 : 0.22)) {
      const [tx, tz] = at(b.x, b.z, b.yaw, um + range(-w / 3, w / 3), side * (b.hv - front - d - yard / 2));
      plant(tx, tz, townTree(), 0.8);
    }
  }

  // Wassertank, Treppenhaus, Klimagerät auf dem Flachdach (Lage im Haus: u längs, v quer)
  function rooftop(w, d) {
    const out = [];
    if (rand() < 0.7) out.push({ u: range(-w / 2 + 1.5, w / 2 - 1.5), v: range(-d / 2 + 1.5, d / 2 - 1.5), w: 1.3, d: 1.3, h: 1.5, c: rand() < 0.5 ? [0.05, 0.05, 0.05] : [0.7, 0.7, 0.68] });
    if (rand() < 0.4 && w > 7 && d > 7) out.push({ u: range(-w / 2 + 2.2, w / 2 - 2.2), v: range(-d / 2 + 2.2, d / 2 - 2.2), w: 3, d: 2.6, h: 2.5, c: null });
    if (rand() < 0.35) out.push({ u: range(-w / 2 + 1, w / 2 - 1), v: range(-d / 2 + 1, d / 2 - 1), w: 1.1, d: 0.8, h: 0.7, c: [0.55, 0.55, 0.54] });
    return out;
  }

  function plaza(t, b) {
    b.paved = true;
    if (K.style === 'flach') {
      if (t.big) P.specials.push({ type: 'dome', x: b.x, z: b.z, yaw: b.yaw, w: 24, d: 24, h: 9, r: 9.5, wall: [0.78, 0.74, 0.66], cap: [0.16, 0.38, 0.4] });
      else P.specials.push({ type: 'tower', x: b.x, z: b.z, h: 17, r: 4.4, c: [0.62, 0.6, 0.57] });
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + 0.3;
        const [x, z] = at(b.x, b.z, b.yaw, Math.cos(a) * (b.hu - 3.5), Math.sin(a) * (b.hv - 3.5));
        plant(x, z, 'palm');
      }
    } else {
      const white = K.style === 'mittelmeer';
      P.specials.push({ type: 'church', x: b.x, z: b.z, yaw: b.yaw, w: 26, d: 12, h: 10, tower: 30, wall: white ? [0.84, 0.82, 0.78] : [0.64, 0.61, 0.55], roof: K.roofs[0] });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.3;
        const [x, z] = at(b.x, b.z, b.yaw, Math.cos(a) * (b.hu - 4), Math.sin(a) * (b.hv - 4));
        plant(x, z, townTree());
      }
    }
  }

  // ---------- Höfe mit Mauer an den Straßen (Wüste), Villen mit Pool (Küste) ----------
  function roadside(count, build) {
    for (let i = 0, tries = 0; i < count && tries < count * 40; tries++) {
      const pts = pick(P.roads);
      const k = 1 + Math.floor(rand() * (pts.length - 2));
      const [x0, z0] = pts[k];
      const dx = pts[k + 1][0] - pts[k - 1][0], dz = pts[k + 1][1] - pts[k - 1][1], l = Math.hypot(dx, dz) || 1;
      const s = rand() < 0.5 ? -1 : 1, off = range(30, 50);
      const x = x0 - (dz / l) * s * off, z = z0 + (dx / l) * s * off;
      const yaw = Math.atan2(dz, dx);
      if (Math.hypot(x, z) < CLEAR + 60 || Math.hypot(x, z) > REACH - 30 || !dry(x, z) || inTown(x, z, 50) || onRoad(x, z, 18) || inBed(x, z, 25) || !free(x, z, 24) || !low(x, z, 26, 1.5)) continue;
      busy.push([x, z, 22, 'hof']);
      build(x, z, yaw);
      ends.push([x, z, 0]);
      i++;
    }
  }
  if (K.style === 'flach') {
    roadside(16, (x, z, yaw) => {
      const hw = range(13, 18), hd = range(11, 15);
      const wallC = pick(K.walls).map((c) => c * 0.92);
      const side = (u, v, w, d) => {
        const [px, pz] = at(x, z, yaw, u, v);
        P.solids.push({ x: px, z: pz, w, d, h: 2.3, yaw, c: wallC, mx: x, mz: z });
      };
      side(0, -hd, hw * 2, 0.5);
      side(0, hd, hw * 2, 0.5);
      side(-hw, 0, 0.5, hd * 2);
      side(hw, 0, 0.5, hd * 2);
      P.pads.push({ type: 'yard', x, z, yaw, hu: hw, hv: hd });
      const [hx, hz] = at(x, z, yaw, range(-3, 3), range(-2, 2));
      P.houses.push({ x: hx, z: hz, w: hw * 1.1, d: hd * 0.9, yaw, h: 3.4 * (rand() < 0.5 ? 1 : 2), wall: pick(K.walls), roof: 'flat', par: 0.8, top: pick(K.roofs), extras: rooftop(hw * 1.1, hd * 0.9) });
      for (let k = 0; k < 2; k++) {
        const [px, pz] = at(x, z, yaw, (k ? 1 : -1) * (hw - 3), (k ? -1 : 1) * (hd - 3));
        plant(px, pz, 'palm', 0.9);
      }
    });
  }
  if (K.style === 'mittelmeer') {
    roadside(14, (x, z, yaw) => {
      P.pads.push({ type: 'garden', x, z, yaw, hu: 20, hv: 15 });
      const [hx, hz] = at(x, z, yaw, -6, 0);
      P.houses.push({ x: hx, z: hz, w: 13, d: 10, yaw, h: 6.8, wall: pick(K.walls), roof: 'hip', top: pick(K.roofs), pitch: 0.5 });
      const [px, pz] = at(x, z, yaw, 9, 1);
      P.pools.push({ x: px, z: pz, yaw, hu: 5, hv: 3 });
      for (let k = 0; k < 3; k++) {
        const [tx, tz] = at(x, z, yaw, range(-17, 17), (rand() < 0.5 ? -1 : 1) * range(11, 14));
        plant(tx, tz, rand() < 0.6 ? 'palm' : 'pine', 0.9);
      }
    });
  }

  // ---------- Bewässerte Felder, Kreisfelder und Palmenhaine (Wüste) ----------
  function fieldsAround(t) {
    const fu = range(42, 56), fv = range(30, 40), gap = 3;
    const n = Math.ceil((t.r + 240) / Math.min(fu, fv));
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const u = i * (fu + gap) + fu / 2, v = j * (fv + gap) + fv / 2;
        const d = Math.hypot(u, v);
        if (d < t.r + 22 || d > t.r + 110 + 120 * noise(u / 70 + t.x / 50, v / 70, 9)) continue;
        if (rand() < 0.26) continue;
        const [x, z] = at(t.x, t.z, t.yaw, u, v);
        const rr = Math.hypot(fu, fv) / 2;
        if (Math.hypot(x, z) < CLEAR + rr || !dry(x, z) || onRoad(x, z, rr * 0.7) || inBed(x, z, rr * 0.6) || !free(x, z, rr * 0.5, 'ort' + t.id) || !low(x, z, rr)) continue;
        P.fields.push({ x, z, yaw: t.yaw, hu: fu / 2, hv: fv / 2, crop: pick(CROPS[kind]), rows: rand() < 0.5 ? 0 : 1 });
      }
    }
    busy.push([t.x, t.z, t.r + 200, 'felder' + t.id]);
  }
  function groves(count, type) {
    for (let i = 0, tries = 0; i < count && tries < 600; tries++) {
      let x, z;
      if (P.beds.length && rand() < 0.6) {
        const bed = pick(P.beds);
        const [bx, bz] = pick(bed.pts);
        const a = rand() * Math.PI * 2;
        x = bx + Math.cos(a) * (bed.width / 2 + 45);
        z = bz + Math.sin(a) * (bed.width / 2 + 45);
      } else {
        const a = rand() * Math.PI * 2, d = range(300, 1200);
        x = Math.cos(a) * d;
        z = Math.sin(a) * d;
      }
      const hu = range(30, 48), hv = range(22, 34), yaw = rand() * Math.PI;
      const rr = Math.hypot(hu, hv);
      if (Math.hypot(x, z) < CLEAR + rr || Math.hypot(x, z) > REACH - rr || !dry(x, z) || !free(x, z, rr) || onRoad(x, z, rr * 0.8) || inBed(x, z, rr * 0.7) || !low(x, z, rr)) continue;
      if (type === 'olive' && ![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => dry(...at(x, z, yaw, a * hu, b * hv)))) continue;
      busy.push([x, z, rr, 'hain']);
      P.groves.push({ x, z, yaw, hu, hv, type });
      ends.push([x, z, rr * 0.7]);
      const step = type === 'palm' ? range(7, 8.5) : range(6.2, 7.5);
      for (let u = -hu + step / 2; u < hu; u += step) {
        for (let v = -hv + step / 2; v < hv; v += step) {
          if (rand() < 0.08) continue;
          const [px, pz] = at(x, z, yaw, u + range(-0.8, 0.8), v + range(-0.8, 0.8));
          plant(px, pz, type);
        }
      }
      i++;
    }
  }
  if (kind === 'wueste') {
    for (const t of P.towns) if (!t.big) fieldsAround(t);
    for (let i = 0, tries = 0; i < 4 && tries < 500; tries++) {
      const a = rand() * Math.PI * 2, d = range(420, 1250);
      const x = Math.cos(a) * d, z = Math.sin(a) * d, r = range(50, 88);
      if (!free(x, z, r + 20) || onRoad(x, z, r + 8) || inBed(x, z, r + 15) || !dry(x, z) || d + r > REACH || !low(x, z, r + 10)) continue;
      busy.push([x, z, r + 10, 'kreis']);
      const n = 1 + Math.floor(rand() * 3);
      const a0 = rand() * Math.PI * 2;
      const cuts = Array.from({ length: n }, (_, k) => a0 + (k * Math.PI * 2) / n + (k ? range(-0.4, 0.4) : 0));
      P.pivots.push({ x, z, r, cuts, crops: cuts.map(() => pick(PIVOT)), arm: rand() * Math.PI * 2 });
      flatten(x, z, r + 4, r + 4, 0, 70, true);
      ends.push([x, z, r]);
      i++;
    }
    groves(5, 'palm');
    // Palmen und Büsche einzeln an den Wadis
    for (const bed of P.beds) {
      for (let i = 0; i < bed.pts.length; i += 3) {
        if (rand() < 0.55) continue;
        const [x, z] = bed.pts[i];
        const a = rand() * Math.PI * 2, r = bed.width / 2 + range(2, 12);
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (Math.hypot(px, pz) < CLEAR || onRoad(px, pz, 3) || inTown(px, pz, 5) || !free(px, pz, 2)) continue;
        plant(px, pz, 'palm', range(0.6, 1));
      }
    }
    for (let i = 0; i < K.rocks; i++) {
      const a = rand() * Math.PI * 2, r = 140 + rand() * 1200;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = 3 + rand() * rand() * 26;
      if (onRoad(x, z, h) || !free(x, z, h) || inBed(x, z, h) || inTown(x, z, h + 10)) continue;
      P.rocks.push({ x, z, h, w: h * range(0.8, 1.6), d: h * range(0.8, 1.6), rot: rand() * 6, tint: range(0.75, 1.15) });
    }
  }

  // ---------- Höfe, Flickenteppich aus Feldern, Wälder, Hecken (grün) ----------
  if (kind === 'gruen') {
    for (let i = 0, tries = 0; i < K.farms && tries < 800; tries++) {
      const a = rand() * Math.PI * 2, d = range(260, 1300);
      const x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = rand() * Math.PI;
      if (!free(x, z, 45) || onRoad(x, z, 26) || inBed(x, z, 40) || forestAt(x, z) || !low(x, z, 45, 1.5)) continue;
      busy.push([x, z, 42, 'hof']);
      P.pads.push({ type: 'yard', x, z, yaw, hu: 30, hv: 20 });
      const H = (u, v, w, d, h, wall, top) => {
        const [hx, hz] = at(x, z, yaw, u, v);
        P.houses.push({ x: hx, z: hz, w, d, yaw, h, wall, top, roof: 'gable', pitch: range(0.6, 0.8) });
      };
      H(-15, -6, 11, 9, 6.8, pick(K.walls), pick(K.roofs));
      H(7, 4, 24, 14, 7.5, rand() < 0.5 ? [0.3, 0.1, 0.07] : [0.36, 0.34, 0.3], [0.17, 0.17, 0.18]);
      for (let k = 0; k < 1 + Math.floor(rand() * 2); k++) {
        const [sx, sz] = at(x, z, yaw, 24 + k * 7.6, -10);
        P.specials.push({ type: 'silo', x: sx, z: sz, r: 3.2, h: range(11, 15) });
      }
      for (let k = 0; k < 5; k++) {
        const [tx, tz] = at(x, z, yaw, range(-34, 34), (rand() < 0.5 ? -1 : 1) * range(22, 28));
        plant(tx, tz, 'leaf');
      }
      ends.push([x, z, 25]);
      i++;
    }
    const seeds = [];
    for (let i = 0; i < 18; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (REACH + 100);
      seeds.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, yaw: rand() * Math.PI, fu: range(70, 120), fv: range(42, 72), fields: [] });
    }
    const E = REACH + 60;
    for (const s of seeds) {
      let poly = [[-E, -E], [E, -E], [E, E], [-E, E]];
      for (const o of seeds) if (o !== s) poly = clipHalf(poly, (s.x + o.x) / 2, (s.z + o.z) / 2, o.x - s.x, o.z - s.z);
      if (poly.length < 3) continue;
      s.poly = poly;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
      for (const [px, pz] of poly) {
        const dx = px - s.x, dz = pz - s.z;
        const u = dx * c + dz * sn, v = -dx * sn + dz * c;
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        v0 = Math.min(v0, v);
        v1 = Math.max(v1, v);
      }
      const half = Math.hypot(s.fu, s.fv) / 2;
      for (let i = Math.floor(u0 / s.fu) - 1; i <= Math.ceil(u1 / s.fu); i++) {
        for (let j = Math.floor(v0 / s.fv) - 1; j <= Math.ceil(v1 / s.fv); j++) {
          const [x, z] = at(s.x, s.z, s.yaw, (i + 0.5) * s.fu, (j + 0.5) * s.fv);
          if (Math.hypot(x, z) < CLEAR - 20 || distPoly(poly, x, z) > half) continue;
          // auf den Bergen keine Felder, nur Wiese, Fels und Bergwald (unten)
          if (mount(x, z) > 3 || [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([a, b]) => mount(...at(x, z, s.yaw, (a * s.fu) / 2, (b * s.fv) / 2)) > 6)) continue;
          const f = { x, z, yaw: s.yaw, hu: s.fu / 2 - 1.3, hv: s.fv / 2 - 1.3, crop: pick(CROPS.gruen), rows: rand() < 0.5 ? 1 : 0 };
          if (forestAt(x, z)) {
            f.forest = true;
            if (insidePoly(poly, x, z) && Math.hypot(x, z) < REACH - 40) {
              for (let u = -f.hu + 5; u < f.hu; u += 12.5) {
                for (let v = -f.hv + 5; v < f.hv; v += 12.5) {
                  const [px, pz] = at(x, z, s.yaw, u + range(-4, 4), v + range(-4, 4));
                  if (!insidePoly(poly, px, pz) || onRoad(px, pz, 4) || inBed(px, pz, 5) || inTown(px, pz, 6) || !free(px, pz, 2)) continue;
                  plant(px, pz, noise(px / 120, pz / 120, 44) < 0.5 ? 'fir' : 'leaf');
                }
              }
            }
          } else if (rand() < 0.1 && insidePoly(poly, x, z)) {
            // Hecke mit Bäumen an einer Seite
            f.hedge = Math.floor(rand() * 4);
            const edge = [[0, -1], [1, 0], [0, 1], [-1, 0]][f.hedge];
            for (let k = -1; k <= 1; k += 0.2) {
              if (rand() < 0.45) continue;
              const u = edge[0] ? edge[0] * f.hu : k * f.hu, v = edge[1] ? edge[1] * f.hv : k * f.hv;
              const [px, pz] = at(x, z, s.yaw, u, v);
              if (onRoad(px, pz, 3) || inTown(px, pz, 4) || !free(px, pz, 2)) continue;
              plant(px, pz, 'leaf', 0.9);
            }
          }
          s.fields.push(f);
        }
      }
      P.districts.push(s);
    }
    // Bergwald mit weichem Rand statt Rechtecken, zur Baumgrenze hin lichter; den Boden darunter färbt
    // landscape.js dunkler
    for (let gx = -REACH; gx <= REACH; gx += 27) {
      for (let gz = -REACH; gz <= REACH; gz += 27) {
        const x = gx + range(-10, 10), z = gz + range(-10, 10), m = mount(x, z);
        if (m < 3 || m > 125 || woodAt(x, z, K) < WOOD || Math.hypot(x, z) > REACH - 20 || onRoad(x, z, 6) || inBed(x, z, 8) || !free(x, z, 3)) continue;
        if (m > 85 && rand() < (m - 85) / 40) continue;
        plant(x, z, rand() < 0.7 ? 'fir' : 'leaf');
      }
    }
    // Bäume am Fluss
    for (const bed of P.beds) {
      for (let i = 0; i < bed.pts.length; i++) {
        if (rand() < 0.6) continue;
        const [x, z] = bed.pts[i];
        const a = rand() * Math.PI * 2, r = bed.width / 2 + range(3, 9);
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (Math.hypot(px, pz) < CLEAR || onRoad(px, pz, 3) || inTown(px, pz, 4) || inBed(px, pz, 1.5) || !free(px, pz, 2)) continue;
        plant(px, pz, 'leaf');
      }
    }
  }

  // ---------- Olivenhaine, Weinberge, Pinien (Küste) ----------
  if (kind === 'kueste') {
    groves(6, 'olive');
    for (let i = 0, tries = 0; i < 20 && tries < 900; tries++) {
      const a = rand() * Math.PI * 2, d = range(220, 1300);
      const x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = rand() * Math.PI, hu = range(28, 55), hv = range(18, 36);
      const rr = Math.hypot(hu, hv);
      if (!dry(x, z) || !free(x, z, rr) || onRoad(x, z, rr * 0.8) || d + rr > REACH || !low(x, z, rr)) continue;
      if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([p, q]) => dry(...at(x, z, yaw, p * hu, q * hv)))) continue;
      busy.push([x, z, rr * 0.9, 'feld']);
      const vine = rand() < 0.5;
      P.fields.push({ x, z, yaw, hu, hv, crop: vine ? '#6f5d42' : pick(CROPS.kueste), rows: 0, vine, step: vine ? 2.3 : 2.8 });
      ends.push([x, z, rr * 0.6]);
      i++;
    }
    for (let i = 0; i < 420; i++) {
      const a = rand() * Math.PI * 2, d = range(140, 1350);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (api.hill(x, z) < 5 && rand() < 0.7) continue;
      if (!dry(x, z) || onRoad(x, z, 4) || inTown(x, z, 4) || !free(x, z, 3)) continue;
      plant(x, z, 'pine');
    }
  }

  // ---------- Feldwege: zur nächsten Straße, dazu ein paar lange hinaus bis an die Berge ----------
  const nearestRoad = (x, z) => {
    let best = null, bd = Infinity;
    for (const pts of P.roads) {
      for (let i = 0; i < pts.length; i += 2) {
        const d = Math.hypot(pts[i][0] - x, pts[i][1] - z);
        if (d < bd) {
          bd = d;
          best = pts[i];
        }
      }
    }
    return [best, bd];
  };
  for (const [x, z, r] of ends) {
    const [best, bd] = nearestRoad(x, z);
    if (!best || bd > 650 || bd < r + 10) continue;
    const a = Math.atan2(best[1] - z, best[0] - x);
    const pts = curve([x + Math.cos(a) * r, z + Math.sin(a) * r], best, range(-0.15, 0.15));
    // nicht über einen Berg (gemalt sähe das am Hang aus wie aufgeklebt)
    if (pts.every(([px, pz]) => mount(px, pz) <= 2.5)) P.tracks.push(pts);
  }
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2, d0 = range(220, 700), a2 = a + range(-0.7, 0.7), bend = range(-0.2, 0.2);
    // zweigt von einer Straße ab (bis 04.12.2026 fing er irgendwo im Gelände an, ein Weg aus dem Nichts)
    const [from, bd] = nearestRoad(Math.cos(a) * d0, Math.sin(a) * d0);
    if (!from || bd > 260) continue;
    const pts = curve(from, [Math.cos(a2) * (REACH + 60), Math.sin(a2) * (REACH + 60)], bend);
    // endet am Fuß der Berge oder am Ufer, dort steht eine Hütte (bis 04.12.2026 hörte er einfach auf); wer bis
    // hinaus kommt, läuft am Rand des Geländes weiter
    const end = pts.findIndex(([px, pz]) => mount(px, pz) > 2.5 || !dry(px, pz));
    let kept = end < 0 ? pts : pts.slice(0, end);
    let hut = null;
    while (end >= 0 && kept.length > 8 && !(hut = hutAt(kept))) kept = kept.slice(0, -1);
    if (kept.length <= 8 || (end >= 0 && !hut)) continue;
    P.tracks.push(kept);
    if (!hut) continue;
    const [hx, hz, yaw] = hut;
    const roof = K.style === 'flach' ? { roof: 'flat', par: 0.6, extras: [] } : { roof: 'gable', pitch: range(0.55, 0.7) };
    P.houses.push({ x: hx, z: hz, w: 6.5, d: 5, yaw, h: 3.4, wall: pick(K.walls), top: pick(K.roofs), ...roof });
    busy.push([hx, hz, 10, 'hütte']);
    const [tx, tz] = at(hx, hz, yaw, range(-2, 2), (rand() < 0.5 ? -1 : 1) * range(6, 8));
    plant(tx, tz, townTree(), 0.85);
  }
  // Platz für die Hütte am Ende eines Weges: gleich dahinter, in Richtung des Weges
  function hutAt(pts) {
    const [x1, z1] = pts[pts.length - 1], [x0, z0] = pts[pts.length - 2];
    const yaw = Math.atan2(z1 - z0, x1 - x0);
    const x = x1 + Math.cos(yaw) * 6, z = z1 + Math.sin(yaw) * 6;
    if (!dry(x, z) || !low(x, z, 8, 2.5) || !free(x, z, 10) || onRoad(x, z, 8) || inTown(x, z, 10) || inBed(x, z, 10) || Math.hypot(x, z) > REACH - 40) return null;
    return [x, z, yaw];
  }

  // ---------- Die Karte in der Mitte gehört dazu ----------
  // Bis 04.12.2026 lag sie als Kasten allein im Gelände, keine Straße führte hin. Jetzt: Zufahrt von der
  // nächsten Hauptstraße, Vorplatz und Tor, drumherum, was zur Karte passt. Steht hier am Schluss, damit der
  // Zufall für alles davor gleich bleibt (die Gegend sieht sonst überall anders aus). Im roten Abwurfkreis
  // (90 m) nur Flaches und Niedriges: Aus dem Bomber soll man das Ziel gut sehen.
  aroundMap();

  P.style = K.style;
  return P;

  function aroundMap() {
    const map = api.map || { gruen: 'halle', kueste: 'hafen' }[kind] || 'hof';
    const before = new Set(P.trees);
    const solid = (x, z, w, d, h, c, more = {}) => P.solids.push({ x, z, w, d, h, yaw: 0, c, ...more });
    // gerade Stücke durch die Ecken, alle step Meter ein Punkt
    const polyline = (corners, step) => {
      const pts = [];
      for (let i = 0; i + 1 < corners.length; i++) {
        const [ax, az] = corners[i], [bx, bz] = corners[i + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
        for (let k = i ? 1 : 0; k <= n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
      }
      return pts;
    };
    // Zufahrt (gepflastert, w breit): darf bis an die Karte heran (near), liegt 2 cm über der Hauptstraße
    const drive = (corners, w) => {
      const pts = polyline(corners, ROAD_STEP);
      pts.near = true;
      pts.w = w;
      addRoad(pts);
    };
    // Fahrzeuge aus Kästen, das reicht von oben: [u längs, v quer, Länge, Breite, Höhe über dem Boden, Höhe, Farbe]
    const vehicle = (x, z, yaw, parts) => {
      for (const [u, v, len, wid, lift, h, c] of parts) {
        const [px, pz] = at(x, z, yaw, u, v);
        P.solids.push({ x: px, z: pz, w: len, d: wid, h, yaw, c, lift, mx: x, mz: z });
      }
    };
    const dark = [0.06, 0.06, 0.07];
    const car = (x, z, yaw, c) => vehicle(x, z, yaw, [[0, 0, 4.4, 1.8, 0.3, 0.75, c], [-0.3, 0, 2.3, 1.62, 1.05, 0.55, c.map((k) => k * 0.82)]]);
    const pickup = (x, z, yaw, c) => vehicle(x, z, yaw, [[0, 0, 5.2, 1.9, 0.35, 0.8, c], [0.9, 0, 2.2, 1.75, 1.15, 0.7, c.map((k) => k * 0.85)], [-1.4, 0, 2.2, 1.6, 1.15, 0.12, dark]]);
    const truck = (x, z, yaw, c, load) => vehicle(x, z, yaw, [
      [0, 0, 15.6, 2.2, 0.35, 0.75, dark], [-1.1, 0, 13.4, 2.5, 1.1, 2.7, load], [6.9, 0, 2.2, 2.5, 0.5, 2.9, c],
    ]);
    const COLORS = [[0.62, 0.62, 0.6], [0.08, 0.08, 0.09], [0.42, 0.1, 0.07], [0.12, 0.2, 0.36], [0.45, 0.45, 0.46], [0.66, 0.6, 0.48], [0.18, 0.28, 0.2]];
    // Bäume, die schon vorher hier standen (Hecken, Wald), weg; die eben gepflanzten bleiben (am Objekt
    // erkannt, nicht an der Stelle in der Liste: die verschiebt sich, sobald ein alter Baum fehlt)
    const clear = (x0, x1, z0, z1) => {
      const out = (t) => t.x < x0 || t.x > x1 || t.z < z0 || t.z > z1;
      P.trees = P.trees.filter((t) => !before.has(t) || out(t));
      P.rocks = P.rocks.filter(out);
    };

    if (map === 'hof') {
      // Hof: Mauern bei x ±30..31 und z ±20..21, 7 m hoch (world/map.js). Tore in West- und Ostmauer,
      // vorn ein Vorplatz mit Zufahrt von der Straße im Westen, hinten Gärten mit Palmen und ein Feldweg zur
      // Straße im Süden, Anbauten an den langen Mauern: ein Gehöft an einer Oase
      const stone = [0.6, 0.48, 0.34], wood = [0.2, 0.12, 0.07];
      for (const s of [-1, 1]) {
        solid(s * 31.11, 0, 0.18, 4.4, 4.5, wood, { y: 0 });
        solid(s * 31.2, 0, 0.36, 4.9, 0.8, stone, { y: 4.5 });
        for (const k of [-1, 1]) solid(s * 31.45, k * 3.05, 0.95, 1.3, 8.1, stone, { y: 0 });
      }
      P.pads.push({ type: 'court', x: -42, z: 0, yaw: 0, hu: 9, hv: 12 });
      drive([[westX(0) + ROAD / 2, 0], [-33.4, 0]], 6);
      for (const k of [-1, 1]) plant(-36.5, k * 8.2, 'palm', 0.9);
      pickup(-45.5, -8.4, Math.PI / 2 + 0.08, [0.66, 0.64, 0.6]);
      pickup(-41, 8.6, -Math.PI / 2 - 0.12, [0.42, 0.12, 0.08]);
      // Anbauten außen an der Nord- und Südmauer (flach, niedriger als die Mauer)
      const wall = K.walls[0].map((c) => c * 0.95), top = K.roofs[0];
      for (const s of [-1, 1]) {
        P.houses.push({ x: s * 17, z: s * 23.6, w: 14, d: 5, yaw: 0, h: 3.6, base: -0.4, wall, roof: 'flat', par: 0.6, top, extras: [] });
      }
      // Palmen an den langen Mauern
      for (const s of [-1, 1]) {
        for (let x = -26; x <= 26; x += 8.7) if (rand() < 0.8) plant(x + range(-1.2, 1.2), s * (29 + range(-1, 1)), 'palm', range(0.75, 1));
      }
      // Gärten hinter dem Osttor, Palmen in Reihen dazwischen, Feldweg zur Straße im Süden
      for (const x of [45, 64]) {
        for (const z of [-13.5, 13.5]) P.fields.push({ x, z, yaw: 0, hu: 8, hv: 10, crop: pick(CROPS.wueste.slice(0, 3)), rows: rand() < 0.5 ? 0 : 1 });
      }
      for (const x of [35, 54.5, 74]) {
        for (let z = -24; z <= 24; z += 6) {
          if (Math.abs(z) > 4 && rand() < 0.8) plant(x + range(-0.8, 0.8), z + range(-0.8, 0.8), 'palm', range(0.7, 1));
        }
      }
      P.tracks.push(polyline([[31.5, 0], [74, 0], [88, 22], [88, southZ(88) - 2]], 6));
    } else if (map === 'halle') {
      // Lagerhalle: Halle bis x ±17,3, Höfe bis x ±31 mit 6 m hohen Mauern (world/map.js). Rundherum ein
      // Betriebshof mit Zaun: Lkw-Stellplätze im Norden, Parkplatz im Süden, Pförtnerhaus und Verwaltung an der
      // Einfahrt von der Straße im Westen; Tore in den Hofmauern; im Osten eine Werkstraße zur Straße im Süden
      // und zu einer zweiten Halle
      const X0 = -44, X1 = 46, Z0 = -46, Z1 = 36;
      P.pads.push({ type: 'hard', x: (X0 + X1) / 2, z: (Z0 + Z1) / 2, yaw: 0, hu: (X1 - X0) / 2, hv: (Z1 - Z0) / 2 });
      P.pads.push({ type: 'bays', x: 0, z: -37, yaw: 0, hu: 26.4, hv: 9, step: 4.4, back: -1 });
      P.pads.push({ type: 'bays', x: 2.6, z: 32.6, yaw: 0, hu: 37.8, hv: 3.4, step: 2.7, back: 1 });
      for (const s of [-1, 1]) {
        solid(s * 31.11, 0, 0.18, 8, 4.8, [0.24, 0.3, 0.28], { y: 0 });
        for (const k of [-1, 1]) solid(s * 31.3, k * 4.3, 0.55, 0.55, 6.4, [0.55, 0.55, 0.52], { y: 0 });
      }
      const fence = (x0, z0, x1, z1) => solid((x0 + x1) / 2, (z0 + z1) / 2, Math.max(0.1, Math.abs(x1 - x0)), Math.max(0.1, Math.abs(z1 - z0)), 2.2, [0.16, 0.19, 0.17]);
      fence(X0, Z0, X1, Z0);
      fence(X0, Z1, X1, Z1);
      for (const x of [X0, X1]) {
        fence(x, Z0, x, -6.5);
        fence(x, 6.5, x, Z1);
      }
      const white = [0.7, 0.7, 0.68], flat = [0.3, 0.3, 0.32];
      P.houses.push({ x: X0 + 3.6, z: -10.5, w: 5, d: 4, yaw: 0, h: 3.2, wall: white, roof: 'flat', par: 0.4, top: flat, extras: [] });
      P.houses.push({ x: -36.5, z: -40, w: 13, d: 10, yaw: 0, h: 6.8, wall: [0.66, 0.65, 0.6], roof: 'flat', par: 0.8, top: flat, extras: rooftop(13, 10) });
      for (let k = 0; k < 12; k++) {
        if (rand() < 0.45) continue;
        truck(-24.2 + k * 4.4, -37.6, Math.PI / 2, pick(COLORS), rand() < 0.6 ? [0.72, 0.72, 0.7] : pick(COLORS));
      }
      for (let k = 0; k < 28; k++) {
        if (rand() < 0.35) continue;
        car(-33.85 + k * 2.7, 32.7, (rand() < 0.5 ? 1 : -1) * Math.PI / 2, pick(COLORS));
      }
      const xs = 62;
      drive([[westX(0) + ROAD / 2, 0], [-33.4, 0]], 7);
      drive([[33.4, 0], [xs - 3.4, 0]], 7);
      drive([[xs, southZ(xs) - ROAD / 2], [xs, -48]], 7);
      // zweite Halle mit eigenem Hof am Ende der Werkstraße (außerhalb des Abwurfkreises)
      P.pads.push({ type: 'hard', x: 95, z: -48, yaw: 0, hu: 37, hv: 18 });
      P.specials.push({ type: 'shed', x: 106, z: -48, yaw: 0, w: 36, d: 22, h: 9 });
      truck(76, -60, 0, pick(COLORS), [0.72, 0.72, 0.7]);
      truck(78, -35, Math.PI, pick(COLORS), pick(COLORS));
      // Bäume: am Zaun im Süden und Westen, an der Werkstraße, hinter der zweiten Halle
      for (let x = X0 + 3; x <= X1 - 2; x += 9.5) if (rand() < 0.85) plant(x + range(-1, 1), Z1 + 5 + range(-1, 1), 'leaf', range(0.75, 1));
      for (const z of [14, 24, 34]) plant(X0 - 6 + range(-1, 1), z, 'leaf', range(0.75, 1));
      for (let z = -21; z <= 76; z += 9.5) if (Math.abs(z) > 8 && rand() < 0.85) plant(xs + 7 + range(-1, 1), z, 'leaf', range(0.75, 1));
      for (let x = 62; x <= 128; x += 11) if (rand() < 0.8) plant(x + range(-1.5, 1.5), -71 + range(-1.5, 1.5), 'leaf', range(0.8, 1));
      clear(X0 - 3, X1 + 3, Z0 - 3, Z1 + 3);
      clear(56, 134, -68, -28);
      clear(56, 72, -28, 82);
    } else if (map === 'hafen') {
      // Hafen: Mole x ±47, z ±30, an den Enden die Backsteinwand des Speichers bei x ±44..47, 11 m hoch
      // (world/hafen.js). Die Mole geht als Kaiplatte an Land weiter, darauf der Speicher selbst (die Wand der
      // Karte ist seine Traufseite), dahinter ein Hafenhof mit Zaun und Tor, durch das die Küstenstraße kommt
      const brick = [0.46, 0.22, 0.15], slate = [0.2, 0.21, 0.23];
      const X0 = 79, X1 = 117, Z0 = -26, Z1 = 34;
      for (const s of [-1, 1]) {
        P.piers.push({ x: s * 63, z: 0, hu: 16, hv: 30.35, top: 0, edge: 'z' });
        P.houses.push({ x: s * 58.1, z: 0, w: 22, d: 60.8, yaw: 0, h: 11, base: 0, wall: brick, roof: 'gable', top: slate, pitch: 0.5, noShadow: true });
        P.pads.push({ type: 'quay', x: (s * (X0 + X1)) / 2, z: (Z0 + Z1) / 2, yaw: 0, hu: (X1 - X0) / 2, hv: (Z1 - Z0) / 2 });
        const fence = (x0, z0, x1, z1) => solid(s * ((x0 + x1) / 2), (z0 + z1) / 2, Math.max(0.1, Math.abs(x1 - x0)), Math.max(0.1, Math.abs(z1 - z0)), 2.2, [0.16, 0.18, 0.18]);
        fence(X0, Z0, X1, Z0);
        fence(X0, Z1, X1, Z1);
        fence(X1, Z0, X1, 5);
        fence(X1, 23, X1, Z1);
        P.houses.push({ x: s * 113.5, z: 27.5, w: 5, d: 4, yaw: 0, h: 3.2, wall: [0.8, 0.79, 0.75], roof: 'flat', par: 0.4, top: [0.3, 0.3, 0.32], extras: [] });
        // Container in zwei Blöcken (12-m-Container längs, ein bis drei hoch)
        const CONT = [[0.42, 0.07, 0.04], [0.06, 0.16, 0.36], [0.08, 0.28, 0.13], [0.62, 0.3, 0.05], [0.42, 0.42, 0.4], [0.7, 0.68, 0.62]];
        for (const [cx0, cz0, rows] of [[83, -24, 4], [97, -24, 4], [83, 25, 3], [97, 25, 2]]) {
          for (let r = 0; r < rows; r++) {
            const levels = 1 + Math.floor(rand() * rand() * 3.5);
            for (let lv = 0; lv < levels; lv++) {
              P.solids.push({ x: s * (cx0 + 6.1), z: cz0 + r * 2.5 + 1.22, w: 12.1, d: 2.38, h: 2.53, yaw: 0, c: pick(CONT), lift: 0.2 + lv * 2.59 });
            }
          }
        }
        truck(s * 92, 4, s < 0 ? 0 : Math.PI, pick(COLORS), pick(CONT));
        truck(s * 104, -6, s < 0 ? Math.PI : 0, pick(COLORS), [0.72, 0.72, 0.7]);
        // Lichtmasten
        for (const z of [-8, 21]) {
          solid(s * 81, z, 0.45, 0.45, 19, [0.5, 0.5, 0.5]);
          solid(s * 81, z, 2.4, 0.9, 0.7, [0.25, 0.25, 0.26], { lift: 19 });
        }
        for (let x = X0 + 3; x <= X1 - 2; x += 8.5) {
          for (const z of [Z0 - 5, Z1 + 5]) if (rand() < 0.75) plant(s * (x + range(-1, 1)), z + range(-1.5, 1.5), 'pine', range(0.7, 0.95));
        }
      }
    }
  }
}
