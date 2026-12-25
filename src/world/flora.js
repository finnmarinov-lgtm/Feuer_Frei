import { buildBushes } from './buesche.js';
import { buildRocks } from './felsen.js';
import { buildTrees } from './baeume.js';
import { seeded } from './zufall.js';

export { seeded };

// Pflanzen und Felsen der Insel (insel.js, seit 11.12.2026): Büsche (buesche.js), Olivenbäume, Pinien, Zypressen
// (baeume.js) und Felsbrocken (felsen.js). Finn wollte die Battle-Royale-Karte „so mit Büschen, so ein bisschen".
//
// - Büsche halten weder Kugeln noch Spieler auf, verdecken aber die Sicht: wer darin hockt, ist von
//   weitem nicht zu sehen. Die KI sieht nicht hindurch (throughBush, bot.js), Menschen sowieso nicht.
// - Baumstämme und Felsen haben Kollision (Zylinder bzw. konvexe Hülle).

const BUSH_CELL = 8;

/**
 * Baut alle Pflanzen und Felsen in die Arena (arena.group, Kollision über arena._collider).
 * spec: { bushes: [[x, z, Größe, Art]], trees: [[x, z, Größe, Art]], rocks: [[x, z, w, h, d, Drehung]] }
 * Art der Büsche: 0 rund, 1 breit, 2 hoch; Bäume: 'olive', 'pinie', 'zypresse'.
 * Liefert die Büsche als Kugeln { x, y, z, r } für die Sicht der KI (arena.bushes).
 */
export function buildFlora(arena, spec, seed = 5) {
  const r = seeded(seed);
  const bushes = buildBushes(arena, spec.bushes || [], r);
  buildTrees(arena, spec.trees || [], r);
  buildRocks(arena, spec.rocks || []);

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
