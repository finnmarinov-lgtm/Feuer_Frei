import * as THREE from 'three';
import { GROUP } from '../engine/physics.js';
import { BOX, T, container, spawns } from './parts.js';
import { buildFlora, seeded } from './flora.js';
import { bodenKarte } from './bodenkarte.js';
import { PLATZ } from './bodenglsl.js';
import { pflasterStufe } from './boden.js';
import { buildFields } from './feld.js';

// "Insel" (seit 11.12.2026): große Karte für das Battle Royale (Finn: „eine große vierte Map als Battle
// Royale Map … mit Büschen … ein oder zwei Panzer, die man fahren kann"). Eine runde Mittelmeerinsel,
// gut 210 m im Durchmesser, rundherum Strand und Meer. Anders als die anderen Karten nicht gespiegelt
// (noMirror): jeder Ort gibt es nur einmal.
//
// In der Mitte ein Dorf mit Kirche und Brunnen. Sternförmig führen Feldwege zu den Orten am Rand:
// Militärbasis (Nordosten, Panzer in der Halle), Funkstation (Osten), Leuchtturm (Südosten), Hafen
// (Süden), Kontrollposten mit dem zweiten Panzer (Südwesten), Bauernhof mit Feldern (Westen) und Burgruine
// (Norden). Dazwischen Olivenhaine, Pinienwald, Felsen, Trockenmauern und viele Büsche (flora.js).
// Der Boden ist flach (das Wegenetz der KI kennt nur eine Ebene); Dächer mit Treppe sind begehbar.
// Nach außen hält eine unsichtbare Wand im Kreis (nur für Spieler) alle am Strand.

const R_WALL = 106;
const R_NAV = 104.5;

// Farben (linear, wie T in parts.js)
const C = {
  white: [0.9, 0.88, 0.84], cream: [0.88, 0.8, 0.64], ochre: [0.86, 0.66, 0.42], rose: [0.86, 0.68, 0.6],
  sky: [0.72, 0.84, 0.92], sill: [0.86, 0.85, 0.82], floor: [1.9, 1.7, 1.45], roof: [0.8, 0.78, 0.74], pave: [1.75, 1.62, 1.4],
  quay: [1.5, 1.48, 1.42], slab: [1.6, 1.6, 1.55],
  blue: [0.1, 0.3, 0.55], green: [0.15, 0.35, 0.22], teal: [0.1, 0.42, 0.45], ox: [0.45, 0.14, 0.08],
  olive: [0.36, 0.4, 0.27], khaki: [0.55, 0.49, 0.34], straw: [0.8, 0.66, 0.34], wood: [0.36, 0.25, 0.15], base: [0.74, 0.73, 0.7],
  tile: [0.62, 0.27, 0.15], tileDark: [0.48, 0.2, 0.12], slate: [0.3, 0.32, 0.35], barn: [0.42, 0.13, 0.08],
  grey: [0.6, 0.6, 0.58], stone: [1.0, 0.97, 0.9], red: [0.72, 0.12, 0.08],
};

// Öffnungen in Wänden: von bis (Höhe in Metern)
const HOLE = { door: [0, 2.25], win: [1.0, 2.1], gate: [0, 4.3], high: [3.6, 5.8], slit: [1.35, 1.85], belfry: [11.2, 13.6] };

// beim Bauen gesammelt (layout läuft bei jedem Laden der Karte neu): Satteldächer, Turmdächer, Beute,
// Rampen über den Treppen
let ROOFS = [];
let SPIRES = [];
// Sonnenkollektoren auf Flachdächern: { x, z, y }
let HEATERS = [];
const RAMPS = [];
const LOOT = [];

/**
 * Wand von a0 bis a1 entlang axis ('x' oder 'z'), quer von c0 bis c1, Höhe h. holes: [Mitte ab a0,
 * Breite, Art oder [y0, y1]]. out: Außenseite (-1 kleinere, +1 größere Koordinate) für Fensterläden.
 */
function wallRun(B, axis, a0, a1, c0, c1, h, holes, mat, opts, out = 0, shutter = null) {
  // Sockel (seit 14.12.2026): dunklerer Streifen unten an verputzten Außenwänden, wie bei echten Häusern
  const plinth = out && mat === 'kalk';
  const ptint = (opts.tint || C.white).map((v) => v * 0.74);
  const box = (u0, u1, y0, y1, m = mat, o = opts) => {
    if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
    if (axis === 'x') B(u0, u1, y0, y1, c0, c1, m, o);
    else B(c0, c1, y0, y1, u0, u1, m, o);
    if (plinth && y0 === 0 && m === mat) {
      const q0 = out < 0 ? c0 - 0.025 : c1, q1 = out < 0 ? c0 : c1 + 0.025;
      flat(u0, u1, 0, 0.38, q0, q1, 'kalk', { tint: ptint, collider: 'none' });
    }
  };
  const flat = (u0, u1, y0, y1, q0, q1, m, o) => (axis === 'x' ? B(u0, u1, y0, y1, q0, q1, m, o) : B(q0, q1, y0, y1, u0, u1, m, o));
  const list = holes.map(([u, w, kind = 'win']) => {
    const [y0, y1] = Array.isArray(kind) ? kind : HOLE[kind];
    return [a0 + u - w / 2, a0 + u + w / 2, y0, Math.min(y1, h)];
  }).sort((p, q) => p[0] - q[0]);
  let cur = a0;
  for (const [h0, h1, y0, y1] of list) {
    box(cur, h0, 0, h);
    box(h0, h1, 0, y0);
    box(h0, h1, y1, h);
    // Rahmen um Fenster und Türen der Wohnhäuser (seit 14.12.2026)
    if (shutter && out && mat === 'kalk' && y1 - y0 > 0.3) {
      const q0 = out < 0 ? c0 - 0.03 : c1, q1 = out < 0 ? c0 : c1 + 0.03;
      const fr = { collider: 'none', tint: C.sill };
      flat(h0 - 0.07, h0, y0, Math.min(h, y1 + 0.07), q0, q1, 'kalk', fr);
      flat(h1, h1 + 0.07, y0, Math.min(h, y1 + 0.07), q0, q1, 'kalk', fr);
      if (y1 + 0.07 <= h) flat(h0, h1, y1, y1 + 0.07, q0, q1, 'kalk', fr);
    }
    if (y0 > 0.3) {
      // Sims unter dem Fenster
      flat(h0 - 0.08, h1 + 0.08, y0 - 0.05, y0 + 0.03, c0 - 0.06, c1 + 0.06, 'kalk', { collider: 'none', tint: C.sill });
      // Fensterläden, aufgeklappt an der Außenwand
      if (shutter && out && y1 - y0 < 1.6) {
        const q = out < 0 ? c0 - 0.06 : c1 + 0.02;
        const w = Math.min(0.55, (h1 - h0) / 2);
        flat(h0 - w - 0.04, h0 - 0.04, y0 + 0.02, y1 - 0.02, q, q + 0.04, 'paint', { collider: 'none', tint: shutter });
        flat(h1 + 0.04, h1 + w + 0.04, y0 + 0.02, y1 - 0.02, q, q + 0.04, 'paint', { collider: 'none', tint: shutter });
      }
    }
    cur = h1;
  }
  box(cur, a1, 0, h);
}

/**
 * Haus mit Wänden (30 cm), Fußboden und Dach. holes: Öffnungen je Seite { n, s, w, e } (siehe wallRun).
 * o: mat, tint, shutter (Farbe der Läden), Dach: gable (Höhe des Satteldachs), hip (Walmdach), sheet (flaches
 * Blechdach), sonst flach mit Brüstung (parapet: false ohne, crenel: Zinnen, walk: Durchgang für die Treppe, siehe
 * parapet; chimney: [x, z] Kamin, solar: [x, z] Sonnenkollektor); ridge ('x'/'z'), roofColor, roof (Farbe des
 * flachen Dachs bzw. des Blechs), inner ([axis, Lage, Türmitte]), loot (Beute drinnen).
 */
function house(B, x0, x1, z0, z1, h, holes, o = {}) {
  const t = 0.3;
  const mat = o.mat || 'kalk';
  const wo = o.tint ? { tint: o.tint } : {};
  const sh = o.shutter || null;
  wallRun(B, 'x', x0, x1, z0, z0 + t, h, holes.n || [], mat, wo, -1, sh);
  wallRun(B, 'x', x0, x1, z1 - t, z1, h, holes.s || [], mat, wo, 1, sh);
  wallRun(B, 'z', z0 + t, z1 - t, x0, x0 + t, h, holes.w || [], mat, wo, -1, sh);
  wallRun(B, 'z', z0 + t, z1 - t, x1 - t, x1, h, holes.e || [], mat, wo, 1, sh);
  for (const [axis, at, door] of o.inner || []) {
    if (axis === 'z') wallRun(B, 'z', z0 + t, z1 - t, at - 0.1, at + 0.1, h, [[door, 1.0, 'door']], mat, wo);
    else wallRun(B, 'x', x0 + t, x1 - t, at - 0.1, at + 0.1, h, [[door, 1.0, 'door']], mat, wo);
  }
  B(x0 + t, x1 - t, 0, 0.025, z0 + t, z1 - t, 'concrete', { collider: 'none', tint: o.floor || C.floor });
  const kind = o.gable ? 'gable' : o.hip ? 'hip' : o.sheet ? 'sheet' : null;
  if (kind) {
    // Decke in der Farbe der Wände (ihr Rand ist unter dem Dachüberstand zu sehen), darauf das Dach (buildRoofs)
    B(x0, x1, h, h + 0.16, z0, z1, mat === 'sheet' ? 'sheet' : 'kalk', { tint: o.tint || C.white });
    const axis = o.ridge || (x1 - x0 >= z1 - z0 ? 'x' : 'z');
    const X = axis === 'x';
    ROOFS.push({
      kind, axis, wu0: X ? x0 : z0, wu1: X ? x1 : z1, wv0: X ? z0 : x0, wv1: X ? z1 : x1, y: h + 0.16,
      rise: o.gable || o.hip || o.sheet, color: o.roofColor || (kind === 'sheet' ? o.roof || T.roof : C.tile),
      wall: o.tint || C.white, wallMat: mat,
    });
  } else {
    B(x0 - 0.12, x1 + 0.12, h, h + 0.22, z0 - 0.12, z1 + 0.12, mat === 'sandstone' ? 'sandstone' : 'kalk', { tint: o.roof || C.roof });
    const y = h + 0.22;
    if (o.crenel) crenel(B, x0, x1, z0, z1, y, mat, o.tint || C.stone);
    else if (o.parapet !== false) parapet(B, x0, x1, z0, z1, y, o.tint || C.white, o.walk);
    if (o.chimney) chimney(B, o.chimney[0], o.chimney[1], y, o.tint || C.white);
    if (o.solar) solar(B, o.solar[0], o.solar[1], y);
  }
  if (o.loot !== false) LOOT.push([(x0 + x1) / 2, (z0 + z1) / 2, 0]);
}

/**
 * Brüstung um ein Flachdach (seit 14.12.2026, vorher endete das Haus oben mit einer glatten Platte und sah aus wie ein
 * Kasten ohne Dach): 50 cm hoch, 20 cm dick, außen bündig mit der Wand, oben eine helle Abdeckung. walk: { side:
 * 'n' | 's' | 'w' | 'e', gap: [von, bis] } lässt dort einen Durchgang für die Treppe aufs Dach.
 */
function parapet(B, x0, x1, z0, z1, y, tint, walk = null) {
  const t = 0.2, hp = 0.5;
  const cap = { tint: C.sill, collider: 'none' };
  const run = (side, a0, a1, put) => {
    const g = walk?.side === side ? walk.gap : null;
    for (const [p, q] of g ? [[a0, g[0]], [g[1], a1]] : [[a0, a1]]) if (q - p > 0.05) put(p, q);
  };
  run('n', x0, x1, (p, q) => {
    B(p, q, y, y + hp, z0, z0 + t, 'kalk', { tint });
    B(p, q, y + hp, y + hp + 0.06, z0 - 0.03, z0 + t + 0.03, 'kalk', cap);
  });
  run('s', x0, x1, (p, q) => {
    B(p, q, y, y + hp, z1 - t, z1, 'kalk', { tint });
    B(p, q, y + hp, y + hp + 0.06, z1 - t - 0.03, z1 + 0.03, 'kalk', cap);
  });
  run('w', z0 + t, z1 - t, (p, q) => {
    B(x0, x0 + t, y, y + hp, p, q, 'kalk', { tint });
    B(x0 - 0.03, x0 + t + 0.03, y + hp, y + hp + 0.06, Math.max(p, z0 + t + 0.03), Math.min(q, z1 - t - 0.03), 'kalk', cap);
  });
  run('e', z0 + t, z1 - t, (p, q) => {
    B(x1 - t, x1, y, y + hp, p, q, 'kalk', { tint });
    B(x1 - t - 0.03, x1 + 0.03, y + hp, y + hp + 0.06, Math.max(p, z0 + t + 0.03), Math.min(q, z1 - t - 0.03), 'kalk', cap);
  });
}

/** Zinnen auf einem Turm (seit 14.12.2026): Brustwehr rundum, darauf Mauerzähne mit Lücken */
function crenel(B, x0, x1, z0, z1, y, mat, tint) {
  const t = 0.4, hw = 0.45, hm = 0.6, w = 0.6, gap = 0.5;
  const o = { tint };
  B(x0, x1, y, y + hw, z0, z0 + t, mat, o);
  B(x0, x1, y, y + hw, z1 - t, z1, mat, o);
  B(x0, x0 + t, y, y + hw, z0 + t, z1 - t, mat, o);
  B(x1 - t, x1, y, y + hw, z0 + t, z1 - t, mat, o);
  const teeth = (a0, a1, put) => {
    const n = Math.max(2, Math.round((a1 - a0 + gap) / (w + gap)));
    const step = (a1 - a0 - w) / (n - 1);
    for (let k = 0; k < n; k++) put(a0 + k * step, a0 + k * step + w);
  };
  const y1 = y + hw;
  teeth(x0, x1, (p, q) => {
    B(p, q, y1, y1 + hm, z0, z0 + t, mat, o);
    B(p, q, y1, y1 + hm, z1 - t, z1, mat, o);
  });
  teeth(z0 + t + gap, z1 - t - gap, (p, q) => {
    B(x0, x0 + t, y1, y1 + hm, p, q, mat, o);
    B(x1 - t, x1, y1, y1 + hm, p, q, mat, o);
  });
}

/** Kamin auf einem Flachdach: gemauert, oben eine Abdeckplatte und das dunkle Rohr */
function chimney(B, x, z, y, tint) {
  B(x - 0.3, x + 0.3, y, y + 1.05, z - 0.3, z + 0.3, 'kalk', { tint, collider: 'none' });
  B(x - 0.38, x + 0.38, y + 1.05, y + 1.12, z - 0.38, z + 0.38, 'kalk', { tint: C.sill, collider: 'none' });
  B(x - 0.16, x + 0.16, y + 1.12, y + 1.32, z - 0.16, z + 0.16, 'paint', { tint: [0.22, 0.21, 0.2], collider: 'none' });
}

/** Sonnenkollektor für warmes Wasser (wie auf griechischen Dächern): Gestell und weißer Speicher, die schräge Platte baut buildRoofs */
function solar(B, x, z, y) {
  HEATERS.push({ x, z, y });
  const leg = { tint: [0.55, 0.56, 0.58], collider: 'none' };
  for (const [dx, dz, top] of [[-0.45, 0.68, 0.34], [0.45, 0.68, 0.34], [-0.45, -0.64, 1.5], [0.45, -0.64, 1.5]]) {
    B(x + dx - 0.025, x + dx + 0.025, y, y + top, z + dz - 0.025, z + dz + 0.025, 'paint', leg);
  }
  B(x - 0.95, x + 0.95, y + 1.45, y + 1.95, z - 1.12, z - 0.68, 'paint', { tint: [0.86, 0.86, 0.84], collider: 'none' });
}

/** Treppe entlang x von xLow (Boden) bis xHigh (Höhe top), quer z0..z1; Spieler laufen über eine Rampe */
function stairsX(B, xLow, xHigh, top, z0, z1, tint = C.grey) {
  const n = Math.max(4, Math.round(top / 0.3));
  const step = (xHigh - xLow) / n;
  for (let k = 0; k < n; k++) {
    const xa = xLow + k * step, xb = xa + step;
    B(Math.min(xa, xb), Math.max(xa, xb), 0, (top * (k + 1)) / n, z0, z1, 'kalk', { collider: 'stair', tint });
  }
  RAMPS.push([xLow, xHigh, top, z0, z1]);
}

// Was der Panzer umfahren kann (breakables.js), steht in Stücken: Jedes hat eine Nummer (grp) und fällt für sich
let GROUPS = 0;
/** lange Mauer in Stücke von etwa step Metern teilen; put(x0, x1, z0, z1, { brk, grp }) */
function pieces(kind, x0, x1, z0, z1, step, put) {
  const alongX = x1 - x0 >= z1 - z0;
  const len = alongX ? x1 - x0 : z1 - z0;
  const n = Math.max(1, Math.round(len / step));
  for (let k = 0; k < n; k++) {
    const a = (len * k) / n, b = (len * (k + 1)) / n;
    const o = { brk: kind, grp: ++GROUPS, even: true };
    if (alongX) put(x0 + a, x0 + b, z0, z1, o);
    else put(x0, x1, z0 + a, z0 + b, o);
  }
}

/** Sandsäcke: zwei Lagen, die obere etwas schmaler */
function sandbags(B, x0, x1, z0, z1, h = 1.05) {
  const alongX = x1 - x0 > z1 - z0;
  const top = [C.khaki[0] * 0.92, C.khaki[1] * 0.92, C.khaki[2] * 0.9];
  pieces('sand', x0, x1, z0, z1, 1.5, (a0, a1, b0, b1, o) => {
    B(a0, a1, 0, h * 0.55, b0, b1, 'paint', { ...o, tint: C.khaki });
    if (alongX) B(a0 + (a0 === x0 ? 0.05 : 0), a1 - (a1 === x1 ? 0.05 : 0), h * 0.55, h, b0 + 0.06, b1 - 0.06, 'paint', { ...o, tint: top });
    else B(a0 + 0.06, a1 - 0.06, h * 0.55, h, b0 + (b0 === z0 ? 0.05 : 0), b1 - (b1 === z1 ? 0.05 : 0), 'paint', { ...o, tint: top });
  });
}

/** Holzzaun entlang x oder z: Pfosten und zwei Latten zum Ansehen, dazu eine Wand nur für Spieler */
function fence(B, x0, z0, x1, z1) {
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const n = Math.max(1, Math.round(len / 2.4));
  // Feld für Feld (Pfosten am Anfang, zwei Latten, unsichtbare Wand), am Ende noch ein Pfosten
  for (let k = 0; k <= n; k++) {
    const f = k / n, e = (k + 1) / n;
    const x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f;
    if (k < n) GROUPS++;
    const g = { brk: 'fence', grp: GROUPS };
    B(x - 0.06, x + 0.06, 0, 1.15, z - 0.06, z + 0.06, 'paint', { ...g, collider: 'none', tint: C.wood });
    if (k === n) break;
    const xe = x0 + (x1 - x0) * e, ze = z0 + (z1 - z0) * e;
    const lo = { ...g, collider: 'none', tint: [C.wood[0] * 1.15, C.wood[1] * 1.15, C.wood[2] * 1.1] };
    for (const y of [0.45, 0.9]) {
      if (alongX) B(Math.min(x, xe), Math.max(x, xe), y, y + 0.1, z0 - 0.03, z0 + 0.03, 'paint', lo);
      else B(x0 - 0.03, x0 + 0.03, y, y + 0.1, Math.min(z, ze), Math.max(z, ze), 'paint', lo);
    }
    if (alongX) B(Math.min(x, xe), Math.max(x, xe), 0, 1.2, z0 - 0.08, z0 + 0.08, null, { ...g, collider: 'clip' });
    else B(x0 - 0.08, x0 + 0.08, 0, 1.2, Math.min(z, ze), Math.max(z, ze), null, { ...g, collider: 'clip' });
  }
}

/** Trockenmauer aus Naturstein, kniehoch bis hüfthoch */
function drywall(B, x0, x1, z0, z1, h = 1.0) {
  pieces('wall', x0, x1, z0, z1, 1.6, (a0, a1, b0, b1, o) => B(a0, a1, 0, h, b0, b1, 'sandstone', { ...o, tint: C.stone }));
}

/** zerfallene Mauer: Stücke mit verschiedener Höhe entlang x oder z (heights je 2 m) */
function ruinWall(B, axis, a0, c0, c1, heights) {
  heights.forEach((h, i) => {
    if (h <= 0) return;
    const u0 = a0 + i * 2, u1 = u0 + 2;
    // niedrige Reste fallen unter dem Panzer, die hohen Burgmauern halten
    const o = h < 3 ? { brk: 'wall', grp: ++GROUPS, tint: C.stone } : { tint: C.stone };
    if (axis === 'x') B(u0, u1, 0, h, c0, c1, 'sandstone', o);
    else B(c0, c1, 0, h, u0, u1, 'sandstone', o);
  });
}

// ---------- Aufbau ----------

function inselLayout({ B }) {
  ROOFS = [];
  SPIRES = [];
  HEATERS = [];
  RAMPS.length = 0;
  LOOT.length = 0;
  GROUPS = 0;

  // Boden (Kollision; zu sehen ist das Gelände aus _buildGround)
  B(-150, 150, -1, 0, -150, 150, 'ground');

  // ===== Dorf in der Mitte =====
  // Platz mit Pflaster und Brunnen (am Rand fehlen Platten: PLATZ in bodenglsl.js nennt dieselben Maße)
  B(-10, 10, 0, 0.02, -15, 5, 'pflaster', { collider: 'none', even: true });
  // bis vor die Kirchentür
  B(-2.4, 2.4, 0, 0.018, -17.4, -15, 'pflaster', { collider: 'none', even: true });
  const FW = { tint: [0.95, 0.9, 0.8] };
  B(-2.2, 2.2, 0, 0.62, -7.2, -6.8, 'kalk', FW);
  B(-2.2, 2.2, 0, 0.62, -3.2, -2.8, 'kalk', FW);
  B(-2.2, -1.8, 0, 0.62, -6.8, -3.2, 'kalk', FW);
  B(1.8, 2.2, 0, 0.62, -6.8, -3.2, 'kalk', FW);
  B(-1.8, 1.8, 0, 0.3, -6.8, -3.2, 'kalk', { tint: [0.5, 0.55, 0.56] });
  B(-1.8, 1.8, 0.3, 0.46, -6.8, -3.2, 'water', { collider: 'none' });
  B(-0.3, 0.3, 0.3, 1.55, -5.3, -4.7, 'kalk', FW);
  B(-0.75, 0.75, 1.55, 1.72, -5.75, -4.25, 'kalk', FW);
  B(-0.12, 0.12, 1.72, 2.15, -5.12, -4.88, 'kalk', FW);
  // Kirche: Schiff mit Satteldach, Glockenturm an der Nordostecke
  house(B, -5, 5, -33, -17, 7.4, {
    s: [[5, 2.2, 'door']], w: [[4, 1.0, 'high'], [8, 1.0, 'high'], [12, 1.0, 'high']], e: [[4, 1.0, 'high'], [8, 1.0, 'high']],
    n: [[5, 1.2, 'high']],
  }, { tint: C.white, gable: 3.6, ridge: 'z', roofColor: C.tileDark });
  B(-1.6, 1.6, 0, 0.6, -24.6, -22.6, 'sandstone', { tint: C.stone });
  // Turm: hohl, oben die Glockenstube mit vier Bögen, darüber ein spitzes Dach
  house(B, 3, 7, -37, -33, 15, {
    n: [[2, 1.6, 'belfry']], s: [[2, 1.6, 'belfry']], w: [[1.7, 1.3, 'belfry']], e: [[1.7, 1.3, 'belfry']],
  }, { tint: C.white, roof: C.white, loot: false, parapet: false });
  B(3.3, 6.7, 10.8, 11.0, -36.7, -33.3, 'concrete', { tint: C.grey });
  SPIRES.push({ x0: 2.8, x1: 7.2, z0: -37.2, z1: -32.8, y: 15.22, rise: 3.2, color: C.tileDark });

  // Häuser um den Platz (weiß, cremefarben, ocker), Läden in Blau und Grün
  house(B, -24, -14, -16, -6, 3.4, { e: [[5, 1.1, 'door']], n: [[5, 1.2]], w: [[3, 1.1], [7, 1.1]], s: [[5, 1.2]] },
    { tint: C.white, shutter: C.blue, hip: 1.4 });
  house(B, -23, -14, -1, 8, 3.2, { e: [[4.5, 1.1, 'door']], s: [[4.5, 1.2]], w: [[4.5, 1.2]] }, { tint: C.cream, shutter: C.green, gable: 1.6 });
  house(B, 14, 23, -16, -7, 3.6, { w: [[4.5, 1.1, 'door']], e: [[4.5, 1.2]], n: [[4.5, 1.2]] },
    { tint: C.ochre, shutter: C.teal, chimney: [21.6, -14.6], solar: [17.5, -9.2] });
  // mit Treppe aufs Dach (Nordseite)
  house(B, 14, 24, -2, 8, 3.4, { w: [[5, 1.1, 'door']], e: [[3, 1.1], [7, 1.1]], s: [[5, 1.2]] },
    { tint: C.white, shutter: C.blue, walk: { side: 'n', gap: [20.2, 21.95] } });
  stairsX(B, 15.2, 21.6, 3.62, -3.25, -2.3, C.white);
  B(14, 24, 3.62, 4.12, 7.85, 8.12, 'kalk', { tint: C.white });
  B(23.85, 24.12, 3.62, 4.12, -2.12, 8.12, 'kalk', { tint: C.white });
  house(B, -12, -3, 12, 21, 3.3, { n: [[4.5, 1.1, 'door']], s: [[4.5, 1.2]], w: [[4.5, 1.2]], e: [[4.5, 1.1]] }, { tint: C.rose, shutter: C.green, hip: 1.4 });
  house(B, 4, 12, 12, 20, 3.2, { n: [[4, 1.1, 'door']], e: [[4, 1.2]], s: [[4, 1.2]] }, { tint: C.white, shutter: C.blue, gable: 1.5 });
  house(B, -21, -13, -32, -24, 3.3, { s: [[4, 1.1, 'door']], n: [[4, 1.2]], w: [[4, 1.2]] },
    { tint: C.cream, shutter: C.teal, chimney: [-14.4, -30.6], solar: [-18, -26.4] });
  house(B, 13, 21, -31, -23, 3.3, { s: [[4, 1.1, 'door']], e: [[4, 1.2]], n: [[4, 1.2]] }, { tint: C.sky, shutter: C.blue, gable: 1.5 });
  // zwei Zimmer
  house(B, -38, -28, -14, -2, 3.4, { e: [[6, 1.1, 'door']], s: [[2.5, 1.1, 'door']], n: [[3, 1.2], [7, 1.2]], w: [[6, 1.2]] },
    { tint: C.ochre, shutter: C.green, inner: [['z', -33, 6]], hip: 1.6 });
  house(B, 28, 38, -14, -4, 3.4, { w: [[5, 1.1, 'door']], e: [[5, 1.2]], s: [[3, 1.2], [7, 1.2]] }, { tint: C.white, shutter: C.teal, gable: 1.7 });
  house(B, 26, 34, 10, 18, 3.2, { n: [[4, 1.1, 'door']], e: [[4, 1.2]], s: [[4, 1.2]] },
    { tint: C.cream, shutter: C.blue, chimney: [32.6, 11.4], solar: [29, 15.6] });
  house(B, -32, -24, 12, 20, 3.2, { n: [[4, 1.1, 'door']], w: [[4, 1.2]], s: [[4, 1.2]] }, { tint: C.white, shutter: C.green, gable: 1.5 });
  // Gartenmauern im Dorf
  drywall(B, -24, -14, -5.2, -4.8, 1.1);
  drywall(B, 14.2, 14.6, -6.6, -2.4, 1.1);
  drywall(B, -12, -3, 21.6, 22, 1.0);
  drywall(B, 21.5, 26, 9.6, 10, 1.0);

  // ===== Militärbasis (Nordosten): Mauer mit zwei Toren, Unterkünfte, Halle mit Panzer, Wachturm =====
  const BW = { tint: C.base };
  for (const [x0, x1, z0, z1] of [[32, 72, -70, -69.6], [32, 49, -30.4, -30], [55, 72, -30.4, -30],
    [32, 32.4, -69.6, -52], [32, 32.4, -46, -30.4], [71.6, 72, -69.6, -30.4]]) {
    pieces('wall', x0, x1, z0, z1, 2, (a0, a1, b0, b1, o) => B(a0, a1, 0, 2.6, b0, b1, 'kalk', { ...o, tint: C.base }));
  }
  // Torpfosten
  for (const [x, z] of [[48.6, -30.2], [55.4, -30.2], [32.2, -52.4], [32.2, -45.6]]) B(x - 0.4, x + 0.4, 0, 3.1, z - 0.4, z + 0.4, 'kalk', BW);
  house(B, 36, 56, -66, -58, 3.4, { s: [[5, 1.2, 'door'], [15, 1.2, 'door']], n: [[3, 1.2], [8, 1.2], [12, 1.2], [17, 1.2]], e: [[4, 1.1]] },
    { mat: 'sheet', tint: C.olive, roof: C.olive, inner: [['z', 46, 4]], sheet: 0.7 });
  house(B, 36, 50, -44, -36, 3.2, { n: [[7, 1.2, 'door']], e: [[4, 1.1, 'door']], s: [[3.5, 1.2], [10.5, 1.2]] }, { mat: 'sheet', tint: C.olive, roof: C.olive, sheet: 0.6 });
  // Halle: nach Westen offen, darin der Panzer
  B(58, 70, 0, 6, -62, -61.7, 'sheet', { tint: C.olive });
  B(58, 70, 0, 6, -40.3, -40, 'sheet', { tint: C.olive });
  B(69.7, 70, 0, 6, -61.7, -40.3, 'sheet', { tint: C.olive });
  B(57.8, 70.2, 6, 6.3, -62.2, -39.8, 'sheet', { tint: C.olive });
  B(58.3, 69.7, 0, 0.02, -61.7, -40.3, 'concrete', { collider: 'none', tint: C.slab });
  LOOT.push([66, -58, 0], [66, -44, 0]);
  // Wachturm in der Südostecke mit Treppe von Westen
  for (const [x, z] of [[64.8, -37.2], [68.2, -37.2], [64.8, -33.8], [68.2, -33.8]]) B(x - 0.12, x + 0.12, 0, 4.6, z - 0.12, z + 0.12, 'paint', { tint: T.dark });
  B(64.5, 68.5, 4.6, 4.82, -37.5, -33.5, 'concrete', { tint: C.slab });
  B(64.5, 68.5, 4.82, 5.85, -37.5, -37.38, 'paint', { tint: C.olive });
  B(68.38, 68.5, 4.82, 5.85, -37.38, -33.5, 'paint', { tint: C.olive });
  B(64.5, 68.5, 4.82, 5.85, -33.62, -33.5, 'paint', { tint: C.olive });
  B(64.5, 64.62, 4.82, 5.85, -35.4, -33.62, 'paint', { tint: C.olive });
  B(64.3, 68.7, 7.6, 7.8, -37.7, -33.3, 'sheet', { tint: C.olive });
  for (const [x, z] of [[64.6, -37.4], [68.4, -37.4], [64.6, -33.6], [68.4, -33.6]]) B(x - 0.05, x + 0.05, 5.85, 7.6, z - 0.05, z + 0.05, 'paint', { collider: 'none', tint: T.dark });
  stairsX(B, 58.4, 64.5, 4.82, -37.4, -36.4, C.grey);
  LOOT.push([66.5, -35.5, 4.82]);
  // Sandsäcke am Tor und auf dem Hof
  sandbags(B, 46, 49, -27.6, -27.0);
  sandbags(B, 55, 58, -27.6, -27.0);
  sandbags(B, 40, 44, -52.3, -51.7);
  sandbags(B, 52, 52.6, -55, -51);

  // ===== Funkstation (Osten): Bunker, Funkmast, Sandsäcke =====
  house(B, 76, 86, 6, 14, 3.0, { w: [[4, 1.1, 'door']], n: [[5, 0.9, 'slit']], s: [[5, 0.9, 'slit']], e: [[4, 0.9, 'slit']] },
    { tint: [0.66, 0.66, 0.63], roof: [0.62, 0.62, 0.6], parapet: false });
  // Mast: vier Eckstreben mit Querstreben, rot-weiß
  for (const [x, z] of [[88.4, 21.4], [89.6, 21.4], [88.4, 22.6], [89.6, 22.6]]) B(x - 0.07, x + 0.07, 0, 26, z - 0.07, z + 0.07, 'paint', { tint: C.white });
  for (let y = 2; y < 26; y += 2.2) {
    const tint = Math.floor(y / 4.4) % 2 ? C.red : C.white;
    B(88.33, 89.67, y, y + 0.08, 21.33, 21.45, 'paint', { collider: 'none', tint });
    B(88.33, 89.67, y, y + 0.08, 22.55, 22.67, 'paint', { collider: 'none', tint });
    B(88.33, 88.45, y, y + 0.08, 21.45, 22.55, 'paint', { collider: 'none', tint });
    B(89.55, 89.67, y, y + 0.08, 21.45, 22.55, 'paint', { collider: 'none', tint });
  }
  B(88.5, 89.5, 26, 26.4, 21.5, 22.5, 'lamp', { collider: 'none' });
  sandbags(B, 72, 72.6, 3, 9);
  sandbags(B, 72, 76, 17, 17.6);
  sandbags(B, 90, 94, 8, 8.6);

  // ===== Leuchtturm (Südosten) mit Wärterhaus =====
  B(63.5, 68.5, 0, 8, 67.5, 72.5, 'kalk', { tint: C.white });
  B(64, 68, 8, 12, 68, 72, 'kalk', { tint: C.white });
  B(64, 68, 12, 14, 68, 72, 'paint', { tint: C.red });
  B(64, 68, 14, 17, 68, 72, 'kalk', { tint: C.white });
  B(64.5, 67.5, 17, 19.6, 68.5, 71.5, 'kalk', { tint: C.white });
  B(63.8, 68.2, 19.6, 19.85, 67.8, 72.2, 'concrete', { tint: C.grey });
  B(64.9, 67.1, 19.85, 22, 68.9, 71.1, 'glass');
  B(65.4, 66.6, 20.3, 21.4, 69.4, 70.6, 'lamp', { collider: 'none' });
  B(64.7, 67.3, 22, 22.3, 68.7, 71.3, 'paint', { tint: C.red });
  SPIRES.push({ x0: 64.9, x1: 67.1, z0: 68.9, z1: 71.1, y: 22.3, rise: 1.2, color: C.red });
  B(63.48, 63.52, 0.9, 2.1, 69.5, 70.5, 'paint', { collider: 'none', tint: C.blue });
  house(B, 54, 61, 72, 79, 3.2, { n: [[3.5, 1.1, 'door']], w: [[3.5, 1.2]], e: [[3.5, 1.2]] }, { tint: C.white, shutter: C.blue, gable: 1.6 });

  // ===== Hafen (Süden): Kai, Lagerhalle, Container, Büro mit Dachterrasse, Steg ins Meer =====
  B(-28, 28, 0, 0.02, 72, 98, 'kai', { collider: 'none', even: true });
  house(B, -24, -6, 76, 88, 6.5, {
    n: [[9, 4, 'gate']], s: [[9, 4, 'gate']], e: [[6, 1.2, 'door']], w: [[3, 1.6, 'high'], [9, 1.6, 'high']],
  }, { mat: 'sheet', tint: T.cladDark, roof: T.roof, sheet: 1.2, ridge: 'x' });
  house(B, 14, 22, 76, 83, 3.2, { w: [[3.5, 1.1, 'door']], s: [[4, 1.2]], e: [[3.5, 1.2]] },
    { tint: C.white, shutter: C.teal, walk: { side: 'n', gap: [19.8, 21.6] } });
  stairsX(B, 15, 21.2, 3.42, 74.75, 75.7, C.white);
  container(B, 0, 86, BOX.long, true, 0, T.blue, 1);
  container(B, 0, 86, BOX.long, true, BOX.level, T.orange, 1);
  container(B, 3, 91, BOX.short, true, 0, T.red, -1);
  container(B, 23, 86.5, BOX.short, false, 0, T.blue, 1);
  // Poller an der Kaikante
  for (let x = -24; x <= 24; x += 8) B(x - 0.2, x + 0.2, 0, 0.55, 96.6, 97, 'paint', { tint: T.dark });
  // Steg (nur zum Ansehen: hinter der Grenze)
  B(-1.6, 1.6, 0.15, 0.4, 98, 136, 'paint', { collider: 'none', tint: C.wood });
  for (let z = 100; z <= 134; z += 4) {
    for (const x of [-1.4, 1.4]) B(x - 0.12, x + 0.12, -3, 0.15, z - 0.12, z + 0.12, 'paint', { collider: 'none', tint: T.dark });
  }
  // Fischerboot am Steg
  B(3.2, 5.6, -1.3, -0.3, 112, 120, 'paint', { collider: 'none', tint: C.white });
  B(3.4, 5.4, -0.3, 0.05, 112.4, 119.6, 'paint', { collider: 'none', tint: C.blue });
  B(3.8, 5.0, 0.05, 1.3, 113, 115, 'paint', { collider: 'none', tint: C.white });

  // ===== Kontrollposten (Südwesten): Sandsäcke, Wachhaus, Schranke; hier steht der zweite Panzer =====
  sandbags(B, -56, -50, 60, 60.6);
  sandbags(B, -56.6, -56, 52, 60.6);
  sandbags(B, -44, -40, 47.4, 48);
  house(B, -62, -58, 50, 54, 2.6, { e: [[2, 1.0, 'door']], n: [[2, 1.0, 'slit']], s: [[2, 1.0, 'slit']] }, { mat: 'sheet', tint: C.olive, roof: C.olive, sheet: 0.35 });
  const bar = { brk: 'fence', grp: ++GROUPS };
  B(-49.2, -48.8, 0, 1.1, 48.6, 49, 'paint', { ...bar, tint: T.dark });
  B(-48.8, -40.5, 1.0, 1.12, 48.72, 48.88, 'paint', { ...bar, collider: 'none', tint: C.red });

  // ===== Bauernhof (Westen): Wohnhaus, Scheune, Heu, Felder mit Zaun =====
  house(B, -86, -76, -4, 6, 3.4, { e: [[5, 1.1, 'door']], s: [[3, 1.1, 'door']], n: [[3, 1.2], [7, 1.2]], w: [[5, 1.2]] },
    { tint: C.cream, shutter: C.green, gable: 1.8, inner: [['x', 1, 7]] });
  house(B, -70, -54, 12, 26, 6.0, {
    w: [[7, 4, 'gate']], e: [[7, 4, 'gate']], n: [[4, 1.4, 'high'], [12, 1.4, 'high']], s: [[8, 1.2, 'door']],
  }, { mat: 'sheet', tint: C.barn, gable: 2.6, ridge: 'x', roofColor: C.slate });
  // Heu: in der Scheune gestapelt und draußen
  for (const [x, z, y] of [[-68, 14.5, 0], [-66.6, 14.5, 0], [-68, 14.5, 0.8], [-58, 23.2, 0], [-56.6, 23.2, 0], [-57.3, 23.2, 0.8],
    [-74, 30, 0], [-72.6, 30, 0], [-50, 8, 0], [-50, 9.4, 0], [-50, 8.7, 0.8]]) {
    B(x - 0.65, x + 0.65, y, y + 0.8, z - 0.4, z + 0.4, 'paint', { tint: C.straw, brk: 'straw', grp: ++GROUPS });
  }
  fence(B, -76, 13, -76, 43);
  fence(B, -96, 43, -76, 43);
  fence(B, -76, 13, -88, 13);
  drywall(B, -92, -86, -10, -9.6, 0.9);

  // ===== Burgruine (Norden): zerfallene Mauern, Bergfried, Schutt =====
  ruinWall(B, 'x', -43, -86, -85, [3, 4.5, 5.5, 5, 2.2, 0, 1.2, 3.8]);
  ruinWall(B, 'x', -43, -71, -70, [4, 3.2, 1.4, 0, 0, 2.5, 4.6, 5.2]);
  ruinWall(B, 'z', -85, -43, -42, [4.5, 5.2, 2.6, 0, 0.9, 3.4, 4.8]);
  ruinWall(B, 'z', -85, -28, -27, [5, 4.2, 0, 0, 1.8, 3.6, 4]);
  house(B, -40, -35, -84, -79, 7.5, { s: [[2.5, 1.1, 'door']], n: [[2.5, 0.6, 'slit']], w: [[2.5, 0.6, 'slit']], e: [[2.5, 0.6, 'slit']] },
    { mat: 'sandstone', tint: C.stone, roof: C.stone, crenel: true });
  for (const [x, z, w, h] of [[-33, -77, 1.4, 0.7], [-31.5, -74, 1.0, 0.5], [-38, -73, 1.6, 0.9], [-29.5, -81, 1.2, 1.0], [-44.5, -78, 1.3, 0.6]]) {
    B(x - w / 2, x + w / 2, 0, h, z - w / 2, z + w / 2, 'sandstone', { tint: C.stone });
  }
  LOOT.push([-31, -80, 0], [-40, -75, 0]);

  // ===== einzelne Schuppen und Mauern im Gelände =====
  house(B, 40, 46, 36, 41, 2.8, { w: [[2.5, 1.1, 'door']], e: [[2.5, 1.0]] }, { mat: 'sheet', tint: C.ox, roof: T.roof, sheet: 0.4 });
  house(B, -60, -54, -34, -29, 2.8, { s: [[3, 1.1, 'door']], n: [[3, 1.0]] }, { mat: 'sheet', tint: C.olive, roof: T.roof, sheet: 0.4 });
  house(B, 46, 51, -6, -1, 2.7, { w: [[2.5, 1.1, 'door']] }, { tint: C.cream, gable: 1.2 });
  house(B, -16, -10, 58, 63, 2.8, { n: [[3, 1.1, 'door']], s: [[3, 1.0]] }, { tint: C.white, shutter: C.blue, gable: 1.3 });
  drywall(B, -40, -16, 33.8, 34.3);
  drywall(B, -40, -39.5, 34.3, 46);
  drywall(B, 20, 44, 28, 28.5, 1.1);
  drywall(B, 52, 52.5, 30, 50, 1.0);
  drywall(B, -64, -48, -18, -17.5, 1.0);
  // endet 10 m vor dem Westtor der Militärbasis: dort muss der Panzer hinaus (game/tank.js)
  drywall(B, 8, 22, -48, -47.5, 1.0);
  drywall(B, -6, -5.5, 30, 44, 1.0);
  drywall(B, 60, 74, 40, 40.5, 1.0);
  drywall(B, -84, -83.5, -40, -22, 1.0);
  drywall(B, 74, 86, -12, -11.5, 1.1);

  // Beute im Freien (zusätzlich zu den Häusern)
  LOOT.push([0, -9, 0], [-6, 30, 0], [31, -22, 0], [86, -4, 0], [-48, 55, 0], [-66, -40, 0], [-20, -60, 0], [20, -70, 0], [36, 48, 0],
    [-90, 30, 0], [60, 56, 0], [-30, 88, 0], [26, 94, 0], [-80, -55, 0], [80, 40, 0]);
}

// ---------- Teile, die keine Kästen sind ----------

/** Dachziegel: Reihen von Hohlziegeln (einmal gezeichnet) */
function tileTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#7a4a36';
  x.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const ox = col * 16 + (row % 2 ? 8 : 0);
      const g = x.createLinearGradient(ox, 0, ox + 16, 0);
      const k = 0.85 + ((row * 7 + col * 13) % 5) * 0.06;
      g.addColorStop(0, `rgb(${110 * k | 0},${62 * k | 0},${44 * k | 0})`);
      g.addColorStop(0.5, `rgb(${215 * k | 0},${150 * k | 0},${120 * k | 0})`);
      g.addColorStop(1, `rgb(${120 * k | 0},${68 * k | 0},${48 * k | 0})`);
      x.fillStyle = g;
      x.fillRect(ox % 128, row * 16, 16, 14);
      if (ox + 16 > 128) x.fillRect(ox - 128, row * 16, 16, 14);
      x.fillStyle = 'rgba(40, 20, 12, 0.45)';
      x.fillRect(0, row * 16 + 14, 128, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Dächer der Insel (seit 14.12.2026 neu, Finn: „Die Häuser sehen noch komisch aus. Es ist das Dach nicht vollständig
 * bei ganz vielen“). Vorher bestand ein Satteldach nur aus zwei dünnen Ziegelflächen, an den Giebelseiten saß ein
 * dunkles Ziegeldreieck an der Dachkante, darunter war nichts. Jetzt:
 * - Satteldach (gable) und flaches Blechdach (sheet): Dachflächen mit Dicke, Traufkante, Ortgang und Untersicht,
 *   Firstziegel; der Giebel ist verputzte Wand in der Farbe des Hauses in der Ebene der Hauswand.
 * - Walmdach (hip): vier Dachflächen, rundum Traufkante und eine waagrechte Untersicht bis zur Wand.
 * Ziegel in einem Mesh, Putz (Giebel, Untersicht, Sonnenkollektoren) in einem, Blech in einem: drei Draw Calls.
 * Turmhelme (SPIRES) wie bisher aus Ziegeln.
 */
function buildRoofs(arena) {
  const tileMat = new THREE.MeshStandardMaterial({ name: 'roof', map: tileTexture(), vertexColors: true, roughness: 0.8, metalness: 0 });
  arena.materials.push(tileMat);
  arena.textures?.push(tileMat.map);
  const acc = () => ({ pos: [], nrm: [], uv: [], col: [] });
  const tile = acc(), plaster = acc(), sheet = acc();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  const tri = (o, a, b, c, color, uvs) => {
    ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = ab.cross(ac);
    if (n.lengthSq() < 1e-12) return;
    n.normalize();
    for (const [i, p] of [a, b, c].entries()) {
      o.pos.push(p[0], p[1], p[2]);
      o.nrm.push(n.x, n.y, n.z);
      o.uv.push(uvs[i][0], uvs[i][1]);
      o.col.push(color[0], color[1], color[2]);
    }
  };
  const S = 1 / 1.6, SP = 1 / 2.6, SS = 1 / 2.4;

  for (const r of ROOFS) {
    // örtlich: u entlang des Firsts, v quer dazu. Bei First entlang z sind u und v vertauscht (gespiegelt), dann
    // kehrt sich die Reihenfolge der Ecken um, damit jede Fläche weiter nach außen zeigt
    const X = r.axis === 'x';
    const P = (p) => (X ? p : [p[2], p[1], p[0]]);
    const T = (o, a, b, c, col, uvs) => (X ? tri(o, a, b, c, col, uvs) : tri(o, P(a), P(c), P(b), col, [uvs[0], uvs[2], uvs[1]]));
    const Q = (o, a, b, c, d, col, uvs) => {
      T(o, a, b, c, col, [uvs[0], uvs[1], uvs[2]]);
      T(o, a, c, d, col, [uvs[0], uvs[2], uvs[3]]);
    };
    const metal = r.kind === 'sheet';
    const top = r.y + r.rise, ye = r.y;
    const roof = metal ? sheet : tile;
    const sc = metal ? SS : S;
    const color = r.color;
    const edge = metal ? color.map((c) => c * 0.82) : color.map((c) => c * 0.62);
    const under = metal ? color.map((c) => c * 0.55) : [0.86, 0.83, 0.77];
    const under0 = metal ? sheet : plaster;
    const wallAcc = r.wallMat === 'sheet' ? sheet : plaster;
    const ws = r.wallMat === 'sheet' ? SS : SP;
    const th = metal ? 0.08 : 0.15;
    const ov = metal ? 0.3 : 0.4;
    const { wu0, wu1, wv0, wv1 } = r;
    const v0 = wv0 - ov, v1 = wv1 + ov, vm = (v0 + v1) / 2, half = vm - v0;
    const slope = Math.hypot(half, r.rise);
    const wuv = (p) => [p[2] * ws, p[1] * ws];

    if (r.kind === 'hip') {
      const u0 = wu0 - ov, u1 = wu1 + ov;
      // Walm so steil wie die langen Dachflächen; bei fast quadratischem Grundriss ein Zeltdach
      const d = Math.min(half, (u1 - u0) / 2);
      const ua = u0 + d, ub = u1 - d;
      const L = (u1 - u0) * sc;
      Q(roof, [u0, ye, v0], [ua, top, vm], [ub, top, vm], [u1, ye, v0], color, [[0, 0], [d * sc, slope * sc], [(ub - u0) * sc, slope * sc], [L, 0]]);
      Q(roof, [u1, ye, v1], [ub, top, vm], [ua, top, vm], [u0, ye, v1], color, [[0, 0], [d * sc, slope * sc], [(u1 - ua) * sc, slope * sc], [L, 0]]);
      const se = Math.hypot(d, r.rise) * sc, W = (v1 - v0) * sc;
      T(roof, [u0, ye, v1], [ua, top, vm], [u0, ye, v0], color, [[0, 0], [W / 2, se], [W, 0]]);
      T(roof, [u1, ye, v0], [ub, top, vm], [u1, ye, v1], color, [[0, 0], [W / 2, se], [W, 0]]);
      // Traufkante rundum
      const t = th * sc, Wv = (v1 - v0) * sc;
      Q(roof, [u0, ye - th, v0], [u0, ye, v0], [u1, ye, v0], [u1, ye - th, v0], edge, [[0, 0], [0, t], [L, t], [L, 0]]);
      Q(roof, [u1, ye - th, v1], [u1, ye, v1], [u0, ye, v1], [u0, ye - th, v1], edge, [[0, 0], [0, t], [L, t], [L, 0]]);
      Q(roof, [u0, ye - th, v1], [u0, ye, v1], [u0, ye, v0], [u0, ye - th, v0], edge, [[0, 0], [0, t], [Wv, t], [Wv, 0]]);
      Q(roof, [u1, ye - th, v0], [u1, ye, v0], [u1, ye, v1], [u1, ye - th, v1], edge, [[0, 0], [0, t], [Wv, t], [Wv, 0]]);
      // waagrechte Untersicht vom Dachrand bis zur Wand
      const ys = ye - th;
      const h2 = (p) => [p[0] * SP, p[2] * SP];
      const ring = [
        [[u0, ys, v0], [u1, ys, v0], [wu1, ys, wv0], [wu0, ys, wv0]],
        [[wu0, ys, wv1], [wu1, ys, wv1], [u1, ys, v1], [u0, ys, v1]],
        [[u0, ys, v0], [wu0, ys, wv0], [wu0, ys, wv1], [u0, ys, v1]],
        [[wu1, ys, wv0], [u1, ys, v0], [u1, ys, v1], [wu1, ys, wv1]],
      ];
      for (const q of ring) Q(plaster, q[0], q[1], q[2], q[3], under, q.map(h2));
      // Firstziegel
      if (ub - ua > 0.05) {
        const rc = color.map((c) => c * 0.8), Lr = (ub - ua) * sc;
        Q(roof, [ua, top - 0.03, vm - 0.13], [ua, top + 0.09, vm], [ub, top + 0.09, vm], [ub, top - 0.03, vm - 0.13], rc, [[0, 0], [0, 0.1], [Lr, 0.1], [Lr, 0]]);
        Q(roof, [ub, top - 0.03, vm + 0.13], [ub, top + 0.09, vm], [ua, top + 0.09, vm], [ua, top - 0.03, vm + 0.13], rc, [[0, 0], [0, 0.1], [Lr, 0.1], [Lr, 0]]);
      }
      arena._collider(arena.physics.addHull([P([u0, ye, v0]), P([u1, ye, v0]), P([u0, ye, v1]), P([u1, ye, v1]), P([ua, top, vm]), P([ub, top, vm])].flat(), 'stone'));
      continue;
    }

    // Satteldach (Ziegel) oder flaches Blechdach: an den Giebelseiten etwas weniger Überstand
    const u0 = wu0 - ov * 0.75, u1 = wu1 + ov * 0.75;
    const L = (u1 - u0) * sc, sl = slope * sc, t = th * sc;
    // Dachflächen
    Q(roof, [u0, ye, v0], [u0, top, vm], [u1, top, vm], [u1, ye, v0], color, [[0, 0], [0, sl], [L, sl], [L, 0]]);
    Q(roof, [u1, ye, v1], [u1, top, vm], [u0, top, vm], [u0, ye, v1], color, [[0, 0], [0, sl], [L, sl], [L, 0]]);
    // Untersicht: dieselben Flächen th tiefer, nach unten (über dem Haus verdeckt die Decke sie)
    const uvU = (p) => [p[0] * SP, p[2] * SP];
    const ua = [[u1, ye - th, v0], [u1, top - th, vm], [u0, top - th, vm], [u0, ye - th, v0]];
    const ub = [[u0, ye - th, v1], [u0, top - th, vm], [u1, top - th, vm], [u1, ye - th, v1]];
    Q(under0, ua[0], ua[1], ua[2], ua[3], under, ua.map(uvU));
    Q(under0, ub[0], ub[1], ub[2], ub[3], under, ub.map(uvU));
    // Traufkanten
    Q(roof, [u0, ye - th, v0], [u0, ye, v0], [u1, ye, v0], [u1, ye - th, v0], edge, [[0, 0], [0, t], [L, t], [L, 0]]);
    Q(roof, [u1, ye - th, v1], [u1, ye, v1], [u0, ye, v1], [u0, ye - th, v1], edge, [[0, 0], [0, t], [L, t], [L, 0]]);
    // Ortgang: die Schnittkanten der Dachflächen an den Giebelseiten
    Q(roof, [u0, ye - th, v0], [u0, top - th, vm], [u0, top, vm], [u0, ye, v0], edge, [[0, 0], [sl, 0], [sl, t], [0, t]]);
    Q(roof, [u0, top - th, vm], [u0, ye - th, v1], [u0, ye, v1], [u0, top, vm], edge, [[0, 0], [sl, 0], [sl, t], [0, t]]);
    Q(roof, [u1, ye, v0], [u1, top, vm], [u1, top - th, vm], [u1, ye - th, v0], edge, [[0, t], [sl, t], [sl, 0], [0, 0]]);
    Q(roof, [u1, top, vm], [u1, ye, v1], [u1, ye - th, v1], [u1, top - th, vm], edge, [[0, t], [sl, t], [sl, 0], [0, 0]]);
    // Giebel: Wand in der Ebene der Hauswand, von der Decke (ye) bis unter das Dach (Fünfeck)
    const yUnder = (v) => Math.max(ye, ye + r.rise * (1 - Math.abs(v - vm) / half) - th);
    const wall = r.wall;
    for (const [uu, out] of [[wu0, -1], [wu1, 1]]) {
      const p = [[uu, ye, wv1], [uu, yUnder(wv1), wv1], [uu, top - th, vm], [uu, yUnder(wv0), wv0], [uu, ye, wv0]];
      const f = out < 0 ? p : p.slice().reverse();
      for (let k = 1; k < 4; k++) T(wallAcc, f[0], f[k], f[k + 1], wall, [wuv(f[0]), wuv(f[k]), wuv(f[k + 1])]);
    }
    // an den Traufseiten: Wand von der Decke bis zur Untersicht (bei steilen Dächern bleibt sonst ein Spalt)
    const yw = yUnder(wv0);
    if (yw - ye > 0.01) {
      const tw = (p) => [p[0] * ws, p[1] * ws];
      const a = [[wu0, ye, wv0], [wu0, yw, wv0], [wu1, yw, wv0], [wu1, ye, wv0]];
      const b = [[wu1, ye, wv1], [wu1, yw, wv1], [wu0, yw, wv1], [wu0, ye, wv1]];
      Q(wallAcc, a[0], a[1], a[2], a[3], wall, a.map(tw));
      Q(wallAcc, b[0], b[1], b[2], b[3], wall, b.map(tw));
    }
    // First: Firstziegel (Blech: schmaler, flacher Kantenstreifen)
    const rh = metal ? 0.04 : 0.09, rw = metal ? 0.1 : 0.13;
    const rc = color.map((c) => c * (metal ? 0.9 : 0.8));
    Q(roof, [u0, top - 0.03, vm - rw], [u0, top + rh, vm], [u1, top + rh, vm], [u1, top - 0.03, vm - rw], rc, [[0, 0], [0, 0.1], [L, 0.1], [L, 0]]);
    Q(roof, [u1, top - 0.03, vm + rw], [u1, top + rh, vm], [u0, top + rh, vm], [u0, top - 0.03, vm + rw], rc, [[0, 0], [0, 0.1], [L, 0.1], [L, 0]]);
    arena._collider(arena.physics.addHull([P([u0, ye, v0]), P([u1, ye, v0]), P([u0, ye, v1]), P([u1, ye, v1]), P([u0, top, vm]), P([u1, top, vm])].flat(), metal ? 'metal' : 'stone'));
  }

  for (const s of SPIRES) {
    const { x0, x1, z0, z1, y, rise, color } = s;
    const apex = [(x0 + x1) / 2, y + rise, (z0 + z1) / 2];
    const c = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
    for (let k = 0; k < 4; k++) tri(tile, c[(k + 1) % 4], c[k], apex, color, [[0, 0], [1.4, 0], [0.7, 1.8]]);
    arena._collider(arena.physics.addHull([...c.flat(), ...apex], 'stone'));
  }

  // Sonnenkollektoren auf Flachdächern (Warmwasser, wie auf griechischen Inseln üblich): schräge Platte nach Süden
  for (const { x, z, y } of HEATERS) {
    const glass = [0.05, 0.08, 0.13], back = [0.5, 0.5, 0.5];
    const a = [x - 0.5, y + 0.32, z + 0.72], b = [x + 0.5, y + 0.32, z + 0.72], c = [x + 0.5, y + 1.5, z - 0.68], d = [x - 0.5, y + 1.5, z - 0.68];
    const uvs = [[0, 0], [0.4, 0], [0.4, 0.6], [0, 0.6]];
    tri(plaster, a, b, c, glass, [uvs[0], uvs[1], uvs[2]]);
    tri(plaster, a, c, d, glass, [uvs[0], uvs[2], uvs[3]]);
    tri(plaster, b, a, d, back, [uvs[0], uvs[1], uvs[2]]);
    tri(plaster, b, d, c, back, [uvs[0], uvs[2], uvs[3]]);
  }

  const meshOf = (o, mat, name) => {
    if (!o.pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    arena.group.add(mesh);
  };
  meshOf(tile, tileMat, 'Insel_Dächer');
  meshOf(plaster, arena._material('kalk'), 'Insel_Giebel');
  meshOf(sheet, arena._material('sheet'), 'Insel_Blechdächer');
}

/** unsichtbare Wand im Kreis: nur Spieler, Kugeln und Granaten fliegen darüber hinaus */
function buildBorder(arena) {
  const n = 48;
  const half = (Math.PI * R_WALL) / n + 0.4;
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    q.setFromAxisAngle(up, -(a + Math.PI / 2));
    arena._collider(arena.physics.addBox({ x: Math.cos(a) * (R_WALL + 0.3), y: 4, z: Math.sin(a) * (R_WALL + 0.3) }, { x: half, y: 4, z: 0.3 }, 'stone', q, GROUP.CLIP));
  }
}

// ---------- Gelände: Küste, Wege, Felder ----------

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Abstand der Küste (wo das Gelände abfällt) je Richtung: unregelmäßig, nie innerhalb der Grenze */
// (dieselbe Formel steht in water.js für die Brandung)
const COAST = R_WALL + 2;
const coast = (a) => COAST + 5 * (1 + Math.sin(3 * a + 0.7)) + 3 * (1 + Math.sin(7 * a + 2.1));

// Feldwege vom Dorf zu den Orten am Rand
const ROADS = [
  [[0, 5], [0, 45], [0, 72]],
  [[24, -18], [40, -24], [52, -27]],
  [[25, 1], [55, 6], [74, 10]],
  [[0, 45], [30, 58], [56, 67]],
  [[-40, 3], [-58, 2], [-74, 1]],
  [[0, 45], [-25, 50], [-48, 54]],
  [[-4, -38], [-14, -55], [-33, -69]],
];
// Trampelpfade zwischen Haustüren, Platz und Wegen (nur Farbe)
const PATHS = [
  [[-14, -11], [-10, -10]], [[-14, 3.5], [-10, 2.5]], [[14, -11.5], [10, -10]], [[14, 3], [10, 2]], [[-7.5, 12], [-7, 8], [-4, 5]], [[8, 12], [7, 8], [4, 5]],
  [[-17, -24], [-14, -19], [-9, -14.5]], [[17, -23], [14.5, -18.5], [9, -14.5]], [[24, -18], [16, -18.5], [10, -14]], [[-40, 3], [-27, -2.6], [-10, -3]],
  [[-28, -8], [-26, -4], [-20, -2.8]], [[28, -9], [25.6, -5], [25, 1]], [[30, 10], [28, 4], [25, 1]], [[-28, 12], [-27, 4], [-24.5, -2]],
  [[-4, -38], [-7, -31], [-6.8, -19], [-4, -15]], [[-54, 19], [-49, 13], [-50, 3]], [[-70, 19], [-74, 14], [-74, 2]], [[-76, 19], [-86, 12.2]],
  [[57.5, 72], [57, 67]], [[63.5, 70], [59, 68.5], [56, 67]], [[74, 10], [79, 19], [88, 20]], [[25, 1], [25.4, -6], [24, -18]],
  [[-33, -69], [-33, -78], [-37, -78.5]], [[-48, 54], [-57.5, 52]],
];
// festgetretene Höfe: [x0, x1, z0, z1, Rand, wie kahl] (Militärbasis, Hafen, Funkstation, Kontrollposten)
const YARDS = [[33, 71, -69, -31, 3, 0.62], [-29, 29, 71, 99, 6, 0.75], [73, 92, 3, 20, 4, 0.4], [-57, -40, 47, 60, 4, 0.5]];
// Felder: [x0, x1, z0, z1, Farbe fürs Radar], darunter was darauf wächst und der Abstand der Reihen (m)
const FIELDS = [
  [-95, -77, 14, 28, [0.95, 0.8, 1.2]],
  [-95, -77, 28, 42, [1.25, 1.05, 0.62]],
];
const CROPS = [[-95, -77, 14.4, 27.4, 'lavendel', 1.3], [-95, -77, 28.6, 42, 'stoppeln', 0.9]];

function roadDist(x, z) {
  let best = Infinity;
  for (const pts of ROADS) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
    }
  }
  return best;
}

const wave = (x, z) => 0.5 + 0.25 * Math.sin(x * 0.043 + Math.sin(z * 0.031) * 2.1) + 0.25 * Math.sin(z * 0.051 + Math.cos(x * 0.027) * 1.7);

function groundY(x, z) {
  const r = Math.hypot(x, z);
  if (r < R_WALL) return 0;
  const c = coast(Math.atan2(z, x));
  return -3.6 * smooth(c, c + 16, r);
}

/** Farbe und Anteil Sand/Kies für die kleine Karte (radar.js); den Boden selbst malt bodenkarte.js */
function groundColor(x, z) {
  const r = Math.hypot(x, z);
  const c = coast(Math.atan2(z, x));
  // Gras: grüner und trockener in großen Flecken
  const w = wave(x, z);
  const fine = 0.5 + 0.5 * Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2.3) * Math.sin(z * 0.19 + Math.cos(x * 0.13) * 1.9);
  let col = [0.95 + 0.22 * w, 0.98 + 0.06 * w, 0.84 - 0.04 * w];
  const k = 0.9 + 0.16 * fine;
  col = col.map((v) => v * k);
  let blend = 0;
  // Wege
  const rd = roadDist(x, z);
  const road = 1 - smooth(1.9, 3.4, rd);
  if (road > 0) {
    blend = Math.max(blend, road);
    col = col.map((v, i) => v * (1 - road * 0.18) + [0.95, 0.88, 0.8][i] * road * 0.18);
  }
  // Dorf, Hafen, Basis: festgetretener Boden
  const yard = Math.max(
    1 - smooth(26, 40, Math.hypot(x, z + 6)),
    (1 - smooth(0, 6, Math.max(Math.abs(x) - 26, Math.abs(z - 85) - 14))),
    (1 - smooth(0, 4, Math.max(Math.abs(x - 52) - 20, Math.abs(z + 50) - 20))) * 0.8,
  );
  blend = Math.max(blend, yard * 0.45);
  for (const [x0, x1, z0, z1, fc] of FIELDS) {
    const f = 1 - smooth(0, 1.5, Math.max(x0 - x, x - x1, z0 - z, z - z1));
    if (f <= 0) continue;
    // Furchen quer zum Feld
    const row = 0.82 + 0.18 * Math.sin(z * 3.1);
    col = col.map((v, i) => v * (1 - f) + fc[i] * row * f);
    blend = Math.max(blend, f * 0.55);
  }
  // Strand und Meeresgrund
  const beach = smooth(c - 9, c - 2, r);
  if (beach > 0) {
    blend = Math.max(blend, beach);
    col = col.map((v, i) => v * (1 - beach) + [1.5, 1.62, 1.85][i] * beach);
  }
  // nasser Sand an der Wasserlinie
  const wet = smooth(c + 1.8, c + 4.8, r);
  if (wet > 0) col = col.map((v) => v * (1 - wet * 0.42));
  const deep = smooth(c + 4, c + 16, r);
  if (deep > 0) col = col.map((v) => v * (1 - deep * 0.45));
  return [col[0], col[1], col[2], blend];
}

// ---------- Pflanzen und Felsen verteilen ----------

function plantSpec(arena) {
  const rand = seeded(2026);
  const range = (a, b) => a + rand() * (b - a);
  // was im Weg steht: Kästen mit Kollision (ohne Boden, ohne niedrige Platten)
  const solids = arena.boxes.filter((b) => b.mat !== 'ground' && b.collider !== 'none' && b.max[1] > 0.3)
    .map((b) => [b.min[0], b.max[0], b.min[2], b.max[2]]);
  const placed = [];
  const keep = [
    [-11, 11, -16, 6], [-29, 29, 71, 99], [33, 71, -69, -31], [-57, -39, 46, 62], [-97, -75, 12, 44], [-44, -26, -87, -69],
    [62, 70, 66, 74],
  ];
  const free = (x, z, rad, onRoad = false) => {
    const r = Math.hypot(x, z);
    if (r > R_NAV - 3 - rad) return false;
    if (!onRoad && roadDist(x, z) < 3.2 + rad) return false;
    for (const [x0, x1, z0, z1] of keep) if (x > x0 - rad && x < x1 + rad && z > z0 - rad && z < z1 + rad) return false;
    for (const [x0, x1, z0, z1] of solids) if (x > x0 - rad - 0.5 && x < x1 + rad + 0.5 && z > z0 - rad - 0.5 && z < z1 + rad + 0.5) return false;
    for (const p of placed) if (Math.hypot(p[0] - x, p[1] - z) < p[2] + rad) return false;
    return true;
  };
  const bushes = [], trees = [], rocks = [];
  const bush = (x, z, s, kind) => {
    if (!free(x, z, 1.1 * s)) return false;
    placed.push([x, z, 1.0 * s]);
    bushes.push([x, z, s, kind]);
    return true;
  };
  const tree = (x, z, s, kind) => {
    const rad = kind === 'pinie' ? 1.4 : kind === 'zypresse' ? 0.9 : 1.6;
    if (!free(x, z, rad)) return false;
    placed.push([x, z, rad]);
    trees.push([x, z, s, kind]);
    return true;
  };
  const rock = (x, z, w, h, d) => {
    const rad = Math.max(w, d) * 0.55;
    if (!free(x, z, rad)) return false;
    placed.push([x, z, rad]);
    rocks.push([x, z, w, h, d, rand() * Math.PI]);
    return true;
  };
  const scatter = (n, x0, x1, z0, z1, fn) => {
    for (let k = 0, tries = 0; k < n && tries < n * 30; tries++) if (fn(range(x0, x1), range(z0, z1))) k++;
  };

  // Olivenhain im Südwesten (Reihen) und am Bauernhof
  for (let x = -40; x <= -12; x += 7) for (let z = 36; z <= 72; z += 7) tree(x + range(-1.2, 1.2), z + range(-1.2, 1.2), range(0.85, 1.15), 'olive');
  for (let x = -72; x <= -60; x += 6.5) for (let z = 34; z <= 46; z += 6.5) tree(x + range(-1, 1), z + range(-1, 1), range(0.85, 1.1), 'olive');
  scatter(14, 15, 50, 20, 55, (x, z) => tree(x, z, range(0.8, 1.15), 'olive'));
  // Pinienwald im Norden und Nordwesten, Zypressen an der Kirche und am Weg zum Leuchtturm
  scatter(26, -25, 30, -100, -48, (x, z) => tree(x, z, range(0.85, 1.2), 'pinie'));
  scatter(16, -95, -50, -58, -14, (x, z) => tree(x, z, range(0.85, 1.2), 'pinie'));
  scatter(6, 70, 95, -30, -14, (x, z) => tree(x, z, range(0.85, 1.1), 'pinie'));
  for (const [x, z] of [[-8, -36], [-8, -31], [-8, -26], [-8, -21], [10, -24], [10, -19], [8.5, -40]]) tree(x, z, range(0.9, 1.1), 'zypresse');
  for (let k = 0; k < 7; k++) {
    const f = (k + 0.5) / 7;
    tree(5 + 47 * f + 3.6, 50 + 15 * f - 3, range(0.9, 1.15), 'zypresse');
  }
  scatter(10, -100, 100, -100, 100, (x, z) => tree(x, z, range(0.85, 1.1), 'zypresse'));

  // Felsen: an der Ruine, im Osten (Felsnase), im Wald und an der Küste
  scatter(8, -52, -20, -95, -62, (x, z) => rock(x, z, range(1.4, 3.2), range(0.9, 2.2), range(1.4, 3)));
  scatter(12, 74, 98, -28, -2, (x, z) => rock(x, z, range(1.8, 4.2), range(1.2, 2.8), range(1.6, 3.8)));
  scatter(10, -25, 30, -100, -50, (x, z) => rock(x, z, range(1.2, 3), range(0.8, 1.8), range(1.2, 3)));
  scatter(8, -95, -50, -60, -15, (x, z) => rock(x, z, range(1.2, 3), range(0.8, 1.8), range(1.2, 3)));
  for (let k = 0; k < 40; k++) {
    const a = rand() * Math.PI * 2, rr = range(93, 99);
    rock(Math.cos(a) * rr, Math.sin(a) * rr, range(1.4, 3.4), range(0.8, 1.9), range(1.4, 3.2));
  }
  scatter(14, -100, 100, -100, 100, (x, z) => rock(x, z, range(1.0, 2.4), range(0.6, 1.4), range(1.0, 2.2)));

  // Büsche: entlang der Wege (zum Verstecken), in Gruppen auf offenem Gelände, in Gärten, im Wald, an Mauern
  for (const pts of ROADS) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let d = 6; d < len - 4; d += range(8, 13)) {
        const f = d / len;
        const side = rand() < 0.5 ? -1 : 1;
        const off = range(4.6, 7);
        bush(ax + (bx - ax) * f + nx * off * side, az + (bz - az) * f + nz * off * side, range(0.8, 1.25), Math.floor(rand() * 3));
      }
    }
  }
  for (let g = 0, tries = 0; g < 46 && tries < 600; tries++) {
    const cx = range(-98, 98), cz = range(-98, 98);
    if (!free(cx, cz, 2)) continue;
    g++;
    const n = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) bush(cx + range(-3, 3), cz + range(-3, 3), range(0.85, 1.35), Math.floor(rand() * 3));
  }
  scatter(60, -25, 30, -100, -48, (x, z) => bush(x, z, range(0.8, 1.3), Math.floor(rand() * 3)));
  scatter(36, -95, -50, -58, -14, (x, z) => bush(x, z, range(0.8, 1.3), Math.floor(rand() * 3)));
  scatter(26, -45, -8, 32, 75, (x, z) => bush(x, z, range(0.75, 1.1), rand() < 0.5 ? 0 : 1));
  scatter(30, -40, 40, -40, 26, (x, z) => bush(x, z, range(0.7, 1.05), Math.floor(rand() * 3)));
  scatter(30, 60, 100, -40, 60, (x, z) => bush(x, z, range(0.8, 1.3), Math.floor(rand() * 3)));
  scatter(30, -100, -40, -20, 90, (x, z) => bush(x, z, range(0.8, 1.3), Math.floor(rand() * 3)));
  scatter(20, 20, 60, 20, 100, (x, z) => bush(x, z, range(0.8, 1.3), Math.floor(rand() * 3)));
  return { bushes, trees, rocks };
}

function inselExtras(arena) {
  buildRoofs(arena);
  buildBorder(arena);
  const spec = plantSpec(arena);
  buildFlora(arena, spec, 11);
  buildFields(arena, CROPS);
  arena.onDetail((level) => { for (const m of arena.materials) if (m.name === 'pflaster' || m.name === 'kai') pflasterStufe(m, level); });
  // fürs Radar (Büsche, Bäume, Felsen als Punkte)
  arena.floraSpec = spec;
  arena.floraStats = { bushes: spec.bushes.length, trees: spec.trees.length, rocks: spec.rocks.length };
}

export const INSEL = {
  id: 'insel',
  name: 'Insel',
  airstrike: true,
  noMirror: true,
  desc: 'Große Mittelmeerinsel fürs Battle Royale: Dorf mit Kirche, Hafen, Militärbasis, Burgruine, Leuchtturm und viele Büsche zum Verstecken.',
  ground: 'gras',
  groundY,
  groundColor,
  coastAt: coast,
  bodenkarte: (arena) => bodenKarte(arena, { coast, roads: ROADS, paths: PATHS, fields: CROPS, yards: YARDS, platz: PLATZ }),
  bounds: { x0: -R_NAV, x1: R_NAV, z0: -R_NAV, z1: R_NAV, inside: (x, z) => Math.hypot(x, z) < R_NAV - 0.6 },
  // Radar: Ausschnitt von 80 m Breite um den Spieler, die Insel rund mit Meer drumherum
  radarSpan: 80,
  radarRound: R_WALL,
  // Orte: Namen auf der großen Karte und unten im Radar (Mitte, Umkreis)
  places: [
    { name: 'Dorf', x: 0, z: -2, r: 32 }, { name: 'Militärbasis', x: 52, z: -50, r: 27 }, { name: 'Funkstation', x: 84, z: 14, r: 16 },
    { name: 'Leuchtturm', x: 66, z: 70, r: 15 }, { name: 'Hafen', x: 0, z: 85, r: 29 }, { name: 'Kontrollposten', x: -51, z: 54, r: 15 },
    { name: 'Bauernhof', x: -70, z: 11, r: 26 }, { name: 'Burgruine', x: -35, z: -78, r: 18 },
  ],
  size: [300, 300],
  // Schatten nur um den Spieler (wandern mit), sonst wären sie auf 200 m viel zu grob
  shadow: 46,
  shadowFollow: true,
  // Nebel weiter weg als auf den kleinen Karten (von, bis in Metern): man sieht über die halbe Insel
  fog: [90, 420],
  // Ufer: ab hier ist das Wasser hell und wird nach außen tief (Radius, Breite)
  shore: [112, 34],
  coast: COAST,
  bounce: 0x9c9a5e,
  water: -1.0,
  waterSize: 16000,
  spawns: spawns(8),
  // keine Bombenplätze und Kaufzonen im eigentlichen Sinn (die Insel gibt es nur im Training und im
  // Battle Royale); die Werte stehen hier, weil manches sie immer erwartet
  sites: { west: new THREE.Vector3(-30, 0, 0), east: new THREE.Vector3(30, 0, 0) },
  buyZones: { west: { x0: -14, x1: -2, z0: -6, z1: 6 }, east: { x0: 2, x1: 14, z0: -6, z1: 6 } },
  targets: [
    [6, -12, 0], [-6, 2, 0], [8, 2, 0], [0, -14, 0], [-18, -11, 0], [-18, 3.5, 0], [18.5, -11.5, 0], [19, 3, 0], [19, 3, 3.62],
    [-7.5, 16.5, 0], [8, 16, 0], [-17, -28, 0], [17, -27, 0], [0, -25, 0], [-35.5, -8, 0], [-30, -5, 0], [33, -9, 0],
    [30, 14, 0], [-28, 16, 0], [12, 30, 0], [-14, 30, 0], [0, 38, 0], [26, -24, 0], [-26, -24, 0], [36, 2, 0],
    [-36, 6, 0], [3, -45, 0], [-12, -44, 0], [18, 76.5, 3.42], [45, -48, 0],
  ],
  ramps: RAMPS,
  layout: inselLayout,
  extras: inselExtras,
  props: [
    // Dorf
    ['wooden_crate_02', -11.2, -12.5, 0.3, 0], ['Barrel_01', 11, -14.4, 0.2, 0], ['barrel_03', 11.6, -13.8, 1.3, 0],
    ['Crate_S', -12.6, 9, 0.2, 0], ['metal_jerrycan', 12.8, 9.4, 0.8, 0], ['wooden_crate_02', 25, 9, 0.5, 0],
    // Militärbasis
    ['old_military_crate', 40, -54.5, 0.2, 0], ['old_military_crate', 41.5, -54.6, -0.1, 0], ['old_military_crate', 40.7, -54.5, 0.15, 0.3],
    ['Crate_L', 68.6, -42.6, 0.05, 0], ['Crate_S', 68.6, -42.6, 0.3, 1.3], ['Barrel_01', 70.8, -33, 0.4, 0], ['barrel_03', 70, -32.3, 1.2, 0],
    ['metal_jerrycan', 68.9, -60.8, 0.2, 0], ['metal_jerrycan', 68.4, -60.9, 1.4, 0], ['concrete_road_barrier', 59, -24, 0.2, 0],
    ['concrete_road_barrier', 29.5, -56, Math.PI / 2, 0], ['Crate_L', 34, -67.6, 0.1, 0], ['Crate_S', 35.4, -67.8, 0.3, 0],
    // Funkstation
    ['old_military_crate', 74.5, 15.5, 0.6, 0], ['Barrel_01', 86.8, 16, 0.2, 0], ['barrel_03', 87.5, 16.5, 1.1, 0],
    // Hafen
    ['Crate_L', -2, 80, 0.1, 0], ['Crate_S', -2, 80, -0.25, 1.3], ['Crate_S', -0.7, 79.6, 0.3, 0], ['Crate_L', -4, 93, 0.2, 0],
    ['Crate_L', -4, 94.35, 0.15, 0], ['Barrel_01', 10, 95, 0.3, 0], ['barrel_03', 10.7, 95.4, 1.0, 0], ['Barrel_01', 11.4, 94.8, 2.2, 0],
    ['wooden_crate_02', -20, 92, 0.4, 0], ['Crate_L', -18, 80, 0.05, 0], ['Crate_S', -18.1, 80, 0.3, 1.3], ['Crate_L', -12, 85.5, 0, 0],
    ['metal_jerrycan', 21.5, 85, 0.5, 0],
    // Kontrollposten, Bauernhof, Ruine
    ['concrete_road_barrier', -44, 51.5, 0.5, 0], ['old_military_crate', -54.5, 58.8, 0.3, 0], ['metal_jerrycan', -53.8, 59.3, 1.1, 0],
    ['wooden_crate_02', -78, 8, 0.4, 0], ['Barrel_01', -55, 10.5, 0.4, 0], ['wooden_crate_02', -65, 24.5, 0.1, 0],
    ['wooden_crate_02', -36, -79, 0.8, 0],
  ],
  // Munitionskisten (nicht gespiegelt), oben auf den Kisten aus props: Holzkiste 0,45 m hoch, Militärkiste 0,30 m,
  // große Kiste 1,3 m und die kleine darauf 1 m (seit 14.12.2026; vorher schwebten sie 26 bis 35 cm darüber, und eine
  // steckte in der kleinen Kiste)
  ammo: [
    [-11.2, -12.5, 0.3, 0.455], [40.7, -54.5, 0.2, 0.6], [68.6, -42.6, 0.4, 2.3], [74.5, 15.5, 0.3, 0.3], [-2, 80, 0.3, 2.3],
    [-54.5, 58.8, 0.2, 0.3], [-65, 24.5, 0.3, 0.455], [-36, -79, 0.5, 0.455], [25, 9, 0.2, 0.455], [-20, 92, 0.3, 0.455],
  ],
  // fahrbare Panzer (game/tank.js): [x, z, Blickrichtung]; in der Halle zum offenen Tor im Westen, am
  // Kontrollposten die Straße entlang zur Inselmitte
  tanks: [[64, -51, Math.PI / 2], [-46, 56, -1.4]],
  loot: LOOT,
  drone: { rx: 62, rz: 58, y: 30 },
  // ringsum Meer: die Luftansicht braucht keine eigene Landschaft (world/landscape.js)
  land: 'meer',
  menu: { rx: 52, rz: 44, y: 20, look: [0, 4, -8] },
  bot: {
    lanes: [[0, -5], [20, 2], [-20, 2], [0, 30], [0, -40]],
    watch: [[-6, 6, -12, 0]],
  },
};
