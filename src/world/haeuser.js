import { seeded } from './zufall.js';
import { blechSeite, brunnen, drehkoerper, hafenZeug, hallenDach, kirche, kisteAussen, kraut, leuchtturm, scheunenSeite } from './orte.js';
import { auxNach, bahn, balken, flaeche, gegend, kasten, mal, misch, plus, seite, tafel, vier } from './hausbau.js';

// Häuser der Insel nach Vorbildern aus Korsika, Sardinien und Kreta (seit 26.12.2026; vorher glatte Kästen): Kalkputz, der
// unten und an Wunden abplatzt und Bruchstein zeigt, Ecksteine, Gewände, Läden, Mönch-und-Nonne-Dächer mit Traufe.
// Kollision, Wände und Öffnungen stehen weiter in insel.js; hier entsteht nur, was man sieht. Zierteile tragen wenige
// Zentimeter auf oder hängen über 2,2 m und verdecken weder Fenster noch Türen: Alle haben dieselbe Deckung.
//
// Alles wandert in wenige große Geometrien (map.js, byMat): kalk, sheet, bretter, ziegel, dazu je Gegend
//   teile_*  Läden, Gewände, Ecksteine, Traufen: immer da
//   klein_*  Kabel, Lampen, Kraut am Mauerfuß: ab "Mittel" bis 110 m, darunter nur in der Nähe
//   innen_*  Deckenbalken, Stahlrahmen: ab "Niedrig", nur in der Nähe

/** Kasten, der nur Kollision hat: Gezeichnet wird er hier (map.js, form) */
export const LEER = () => {};

const T = 0.3; // Wandstärke
export const STEIN = [1.12, 1.08, 1.02], HOLZ = [1, 0.95, 0.9], EISEN = [0.55, 0.55, 0.58];
const WEISS = [0.93, 0.92, 0.88];
const DACH = [[1.1, 1.02, 0.96], [1.0, 0.9, 0.84], [1.16, 1.08, 1.0], [0.96, 0.92, 0.9]];

export function haeuserBauen(arena, { haeuser, daecher, kisten, brunnen: brunnenNr }) {
  const M = arena.byMat;
  const neu = () => ({ pos: [], nrm: [], uv: [], col: [], idx: [] });
  const acc = (key) => (M[key] ||= neu());
  acc('kalk').aux ||= [];
  auxNach(M.kalk);
  // grp: Schuppen, Hütten, Container und Brunnen kann der Panzer umwerfen, dazu gehört alles, was hier an ihnen entsteht
  haeuser.forEach((h, i) => arena.anGruppe(h.grp, () => haus(arena, acc, h, i), { stoff: h.mat, farbe: h.o.zier?.haut === 'bruch' ? STEIN : h.tint }));
  daecher.forEach((r, i) => arena.anGruppe(r.grp, () => dach(arena, acc, r, i), { dachfarbe: r.color }));
  for (const k of kisten) arena.anGruppe(k[8], () => kisteAussen(acc, k));
  arena.anGruppe(brunnenNr, () => brunnen(acc('teile_dorf')));
  hafenZeug(acc('teile_sued'), acc('klein_sued'));
  kirche(acc, haeuser.find((h) => h.o.boden));
  leuchtturm(acc);
  kabel(acc);
}

/** nach dem Zusammensetzen (map.js, fertig): Kleinkram je nach Grafikstufe und Entfernung */
export function haeuserFertig(arena) {
  const klein = arena.group.children.filter((o) => o.name.startsWith('Arena_klein'));
  const teile = arena.group.children.filter((o) => o.name.startsWith('Arena_teile'));
  const ziegel = arena.group.children.find((o) => o.name === 'Arena_ziegel_traufe');
  const innen = arena.group.children.filter((o) => o.name.startsWith('Arena_innen'));
  for (const m of innen) m.castShadow = false;
  let weit = 0, drin = 0;
  arena.onDetail((level) => {
    weit = level >= 3 ? 170 : level === 2 ? 110 : 34;
    drin = level >= 3 ? 40 : level > 0 ? 10 : -1;
    // Kabel und Draht würfen nur gezackte Striche auf den Boden
    for (const m of klein) m.castShadow = false;
    // auf den unteren Stufen stehen die Schatten fest und kosten je Bild nichts, bei Mittel zählt jedes Dreieck
    for (const m of teile) m.castShadow = level !== 2;
    if (ziegel) ziegel.visible = level >= 2;
  });
  arena.onFrame((dt, camera) => {
    for (const [liste, d] of [[klein, weit], [innen, drin]]) for (const m of liste) {
      const b = m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
      m.visible = b.distanceToPoint(camera.position) < d;
    }
  });
}

// ---------- Wände ----------

function haus(arena, acc, h, nr) {
  const r = seeded(311 + nr * 17);
  const o = h.o, z = o.zier || {};
  const R = { x0: h.x0, x1: h.x1, z0: h.z0, z1: h.z1 };
  const G = gegend((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2);
  const t = acc(`teile_${G}`), k = acc(`klein_${G}`);
  const putz = h.mat === 'kalk';
  const wand = acc(h.mat);
  const nackt = z.haut === 'bruch';
  const ton = nackt ? STEIN : h.tint;
  const ab = [Math.floor(r() * 16) / 16, Math.floor(r() * 16) / 16];
  const stil = {
    rahmen: z.rahmen || (nackt ? 'stein' : ['stein', 'putz', 'stein', 'holz'][nr % 4]), laden: nr % 3 === 1 ? 'laden_b' : 'laden_l',
    ecken: z.ecken ?? (nackt || r() < 0.6), blumen: z.blumen ?? r() < 0.6, tuerAussen: z.tuerAussen ?? nr % 2 === 0,
  };
  const wohn = putz && h.shutter;
  const oben = h.kind === 'gable' || h.kind === 'hip';
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s);
    const loecher = (h.loecher[s] || []).map(([a, b, y0, y1]) => {
      const u = s === 'n' || s === 's' ? [F.u(a, 0 + F.p(0, 0)[2]), F.u(b, F.p(0, 0)[2])] : [F.u(F.p(0, 0)[0], a), F.u(F.p(0, 0)[0], b)];
      return [Math.min(...u), Math.max(...u), y0, y1];
    });
    // Wunden im Putz: wo er abgefallen ist, sieht man den Bruchstein
    const wunden = [];
    if (putz && !nackt && !z.neu) {
      const n = F.len > 7 ? 2 : 1;
      for (let i = 0; i < n; i++) if (r() < 0.85) wunden.push([0.6 + r() * (F.len - 1.2), r() < 0.55 ? 0.2 + r() * 0.8 : h.h * (0.55 + r() * 0.4), 0.7 + r() * 0.8, 0.62 + r() * 0.36]);
    }
    const fuss = nackt ? 1 : 0.2 + 0.22 * r();
    const schaden = (u, y) => {
      let ab_ = nackt ? 1 : 0;
      if (!nackt && putz && !z.neu) {
        ab_ = y < 0.01 ? fuss : y < 0.31 ? fuss * 0.6 : 0;
        for (const [wu, wy, wr, wk] of wunden) ab_ = Math.max(ab_, wk * (1 - Math.hypot(u - wu, (y - wy) * 1.2) / wr));
      }
      let sm = y < 0.01 ? 0.85 : y < 0.31 ? 0.55 : y < 0.96 ? 0.16 : 0.05;
      if (y > h.h - 0.01) sm = Math.max(sm, oben ? 0.45 : 0.7);
      else if (y > h.h - 0.46) sm = Math.max(sm, oben ? 0.12 : 0.34);
      // Regenspuren unter den Ecken der Fensterbänke
      for (const [a, b, y0] of loecher) {
        if (y0 < 0.3 || y > y0 + 0.01) continue;
        if (Math.min(Math.abs(u - a + 0.06), Math.abs(u - b - 0.06)) < 0.05) sm = Math.max(sm, 0.95 * (1 - (y0 - y) / 0.95));
      }
      return [Math.min(1, Math.max(0, ab_)), sm];
    };
    // wenige Teilungen: Jede Linie geht durch die ganze Wand
    const su = [], sy = [0.3, 0.95, h.h - 0.45];
    for (const [wu, wy, wr] of wunden) {
      su.push(wu - wr, wu, wu + wr);
      sy.push(wy - wr * 0.8, wy, wy + wr * 0.8);
    }
    for (const [a, b, y0] of loecher) if (y0 > 0.3) {
      su.push(a - 0.32, a - 0.06, b + 0.06, b + 0.32);
      sy.push(y0 - 0.92);
    }
    const phase = r() * 6;
    // Bretter: unten vom Spritzwasser grau, nach oben hin (unter dem Dach vor Regen und Sonne geschützt) dunkler und wärmer
    if (h.mat === 'bretter') {
      sy.push(1.7, 3.2);
      for (let u = 1.6; u < F.len - 0.5; u += 1.6) su.push(u);
    }
    const holz = (c, u, y) => (h.mat !== 'bretter' ? c : misch(mal(c, 0.8 + 0.12 * Math.sin(u * 2.3 + phase)), [1.06, 1.05, 1.02], Math.max(0, 0.75 - y * 0.24) + 0.14 * Math.sin(u * 1.27 + y * 0.8 + phase)));
    const farbe = (u, y) => holz(mal(ton, 0.97 + 0.05 * Math.sin(u * 0.9 + phase) + 0.03 * Math.sin(y * 1.7 + u * 0.4 + phase * 2)), u, y);
    const kachel = h.mat === 'bretter' || h.mat === 'sheet' ? 2.4 : 3;
    flaeche(wand, F, 0, F.len, 0, h.h, loecher, { farbe, schaden, su, sy, kachel, ab: h.mat === 'sheet' ? [0, 0] : ab });

    // innen: gekalkt, unten ein gestrichener Sockel wie in alten Bauernhäusern
    const I = seite(R, s, T);
    const li = loecher.map(([a, b, y0, y1]) => [F.len - b - T, F.len - a - T, y0, y1]);
    const innen = putz ? (nackt ? WEISS : misch(ton, [0.95, 0.93, 0.88], 0.72)) : mal(ton, 0.92);
    const sockel = putz && wohn ? misch(h.shutter, innen, 0.45) : innen;
    const si = (u, y) => [0, y < 0.01 ? 0.5 : 0.12];
    if (putz && wohn) {
      flaeche(wand, I, 0, I.len, 0, 0.95, li.map((l) => [l[0], l[1], l[2], Math.min(0.95, l[3])]), { farbe: () => sockel, schaden: si, ab });
      flaeche(wand, I, 0, I.len, 0.95, h.h, li, { farbe: () => innen, schaden: si, ab });
    } else flaeche(wand, I, 0, I.len, 0, h.h, li, { farbe: () => innen, schaden: si, kachel, ab, sy: [0.3] });

    // Laibungen: gekalkt bzw. im Ton der Wand
    const lc = putz ? misch(ton, WEISS, nackt ? 0.2 : 0.6) : mal(ton, 0.85);
    for (const [a, b, y0, y1] of loecher) {
      const q = (p, l, b2) => vier(wand, p, [[0, 0], [l / kachel, 0], [l / kachel, b2 / kachel], [0, b2 / kachel]], lc);
      q([F.p(a, y0, 0), F.p(a, y0, -T), F.p(a, y1, -T), F.p(a, y1, 0)], T, y1 - y0);
      q([F.p(b, y0, -T), F.p(b, y0, 0), F.p(b, y1, 0), F.p(b, y1, -T)], T, y1 - y0);
      if (y1 < h.h - 0.01) q([F.p(a, y1, -T), F.p(b, y1, -T), F.p(b, y1, 0), F.p(a, y1, 0)], b - a, T);
      if (y0 > 0.01) q([F.p(a, y0, 0), F.p(b, y0, 0), F.p(b, y0, -T), F.p(a, y0, -T)], b - a, T);
    }
    if (putz && !z.ohne) {
      for (const l of loecher) oeffnung(t, k, F, I, l, h, stil, r, s, li);
      if (oben) {
        // Génoise: zwei Reihen Hohlziegel unter der Traufe
        const g0 = h.h - 0.27, g1 = h.h + 0.01;
        bahn(t, 'genoise', F.len, (q, v) => F.p(v < 0.5 ? q : -0.15 + (q / F.len) * (F.len + 0.3), g0 + v * (g1 - g0), 0.012 + v * 0.14), misch(ton, WEISS, 0.5).map((v) => v * 1.1), { ab: r() });
      }
      if (stil.ecken) ecksteine(t, F, 0.02, oben ? h.h - 0.27 : h.h, s);
    }
    if (wohn) {
      seitenZier(t, k, F, loecher, h, r, s, z, oben, arena);
      stube(acc(`innen_${G}`), I, li, h, r, s);
    }
    if (h.mat === 'sheet') blechSeite(acc, t, k, acc(`innen_${G}`), F, I, loecher, h, r, s);
    if (h.mat === 'bretter') scheunenSeite(acc, t, k, acc(`innen_${G}`), F, I, loecher, h, r, s);
    kraut(k, F, loecher, r, h.mat === 'bretter' ? 0.075 : 0.055);
  }
  // Zwischenwände
  for (const [axis, at, a0, a1, l] of h.innen || []) {
    const IR = axis === 'z' ? { x0: at - 0.1, x1: at + 0.1, z0: a0, z1: a1 } : { x0: a0, x1: a1, z0: at - 0.1, z1: at + 0.1 };
    const c = misch(ton, [0.95, 0.93, 0.88], 0.72);
    for (const s of axis === 'z' ? ['w', 'e'] : ['n', 's']) {
      const F = seite(IR, s);
      const lo = l.map(([a, b, y0, y1]) => {
        const u = axis === 'z' ? [F.u(F.p(0, 0)[0], a), F.u(F.p(0, 0)[0], b)] : [F.u(a, F.p(0, 0)[2]), F.u(b, F.p(0, 0)[2])];
        return [Math.min(...u), Math.max(...u), y0, y1];
      });
      flaeche(wand, F, 0, F.len, 0, h.h, lo, { farbe: () => (putz ? c : ton), schaden: (u, y) => [0, y < 0.01 ? 0.5 : 0.1] });
      if (s === 'n' || s === 'w') for (const [a, b, y0, y1] of lo) {
        const uv = [[0, 0], [0.07, 0], [0.07, 0.7], [0, 0.7]];
        vier(wand, [F.p(a, y0, 0), F.p(a, y0, -0.2), F.p(a, y1, -0.2), F.p(a, y1, 0)], uv, c);
        vier(wand, [F.p(b, y0, -0.2), F.p(b, y0, 0), F.p(b, y1, 0), F.p(b, y1, -0.2)], uv, c);
        vier(wand, [F.p(a, y1, -0.2), F.p(b, y1, -0.2), F.p(b, y1, 0), F.p(a, y1, 0)], uv, c);
      }
    }
  }
  // Deckenbalken quer zur längeren Seite
  if (wohn) {
    const lang = h.x1 - h.x0 >= h.z1 - h.z0;
    const a = (lang ? h.x0 : h.z0) + T, b = (lang ? h.x1 : h.z1) - T, n = Math.round((b - a) / 0.85);
    for (let i = 0; i < n; i++) {
      const u = a + ((i + 0.5) * (b - a)) / n;
      const p = (v) => (lang ? [u, h.h - 0.075, v] : [v, h.h - 0.075, u]);
      balken(acc(`innen_${G}`), 'bohle', p((lang ? h.z0 : h.x0) + T), p((lang ? h.z1 : h.x1) - T), 0.13, 0.15, mal(HOLZ, 0.75), { enden: false, ab: i * 0.7, seiten: [1, 1, 0, 1] });
    }
  }
  if (wohn && h.h > 2.75) {
    // Lampe an der Decke, über Kopfhöhe
    const x = (h.x0 + h.x1) / 2, zm = (h.z0 + h.z1) / 2, n = acc(`innen_${G}`);
    if (!(h.innen || []).length) {
      balken(n, 'seil', [x, h.h - 0.42, zm], [x, h.h, zm], 0.015, 0.015, [0.15, 0.15, 0.15], { enden: false });
      drehkoerper(n, [x, h.h - 0.5, zm], [[0.01, 0.03], [0.17, 0], [0.12, 0.055], [0.03, 0.08], [0.02, 0.1]], [0.25, 0.4, 0.38], 10);
      drehkoerper(n, [x, h.h - 0.53, zm], [[0.01, 0], [0.045, 0.02], [0.045, 0.05], [0.02, 0.07]], [1.6, 1.5, 1.2], 8);
    }
  }
  // begehbares Flachdach: Tonfliesen, am Rand dunkel
  if (putz && !h.kind && !z.ohne) {
    const y = h.h + 0.232, f = acc('fliesen'), i = 0.2, x = [h.x0 + i, h.x0 + 1, h.x1 - 1, h.x1 - i], zz = [h.z0 + i, h.z0 + 1, h.z1 - 1, h.z1 - i];
    const c = (a, b) => mal([1.12, 1.04, 0.95], a % 3 && b % 3 ? 1 : 0.68);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      vier(f, [[x[a], y, zz[b + 1]], [x[a + 1], y, zz[b + 1]], [x[a + 1], y, zz[b]], [x[a], y, zz[b]]], [[a, b + 1], [a + 1, b + 1], [a + 1, b], [a, b]].map(([p, q]) => [x[p] / 2.4, -zz[q] / 2.4]), [c(a, b + 1), c(a + 1, b + 1), c(a + 1, b), c(a, b)]);
    }
  }
  if (h.mat === 'sheet' && h.h > 5) hallenDach(t, h, h.h + 0.16, o.sheet);
}

/** Zier an der Wand einer Stube: Bord mit Krügen (über Kopfhöhe), kleines Meerbild, Hakenleiste mit Tuch; höchstens 3 cm tief */
function stube(t, I, loecher, h, r, s) {
  const frei = (u, b) => u - b > 0.3 && u + b < I.len - 0.3 && loecher.every(([a, e, y0]) => u + b < a - (y0 < 0.1 ? 1.15 : 0.12) || u - b > e + (y0 < 0.1 ? 1.15 : 0.12));
  const belegt = [];
  const platz = (b) => {
    for (let i = 0; i < 8; i++) {
      const u = I.len * (0.12 + 0.76 * r());
      if (!frei(u, b) || belegt.some(([v, c]) => Math.abs(u - v) < b + c)) continue;
      belegt.push([u, b + 0.1]);
      return u;
    }
    return null;
  };
  const holz = mal(HOLZ, 0.7 + r() * 0.3);
  if (s === 'n' || s === 'e') {
    const u = platz(0.75);
    if (u !== null && h.h > 2.65) {
      kasten(t, 'bohle', I, u - 0.7, u + 0.7, 2.22, 2.255, 0, 0.2, holz);
      for (const [d, g, c] of [[-0.5, 0.8, [1, 0.95, 0.9]], [-0.2, 0.62, [0.85, 0.9, 1]], [0.12, 0.95, [1.05, 0.9, 0.75]], [0.5, 0.7, [1, 1, 1]]]) {
        const m = I.p(u + d, 2.255, 0.1);
        drehkoerper(t, m, [[0.045, 0], [0.085, 0.07], [0.075, 0.15], [0.04, 0.19], [0.055, 0.23]].map(([a, b]) => [a * g, b * g]), c, 8, 'ton');
      }
    }
  }
  if (s !== 'e') {
    const u = platz(0.4);
    if (u !== null) {
      // Bild: Himmel, Meer, Strand, zwei Segel
      const b = 0.3, y0 = 1.5, y1 = 1.92, B = (n, a, e, c, d, col, w = 0.012) => tafel(t, n, [I.p(a, c, w), I.p(e, c, w), I.p(e, d, w), I.p(a, d, w)], col, { aus: [0.2, 0.2, 0.7, 0.7] });
      kasten(t, 'bohle', I, u - b - 0.045, u + b + 0.045, y0 - 0.045, y1 + 0.045, 0, 0.01, holz);
      B('lack', u - b, u + b, y0 + 0.17, y1, [0.62, 0.76, 0.86]);
      B('lack', u - b, u + b, y0 + 0.05, y0 + 0.17, [0.12, 0.38, 0.5]);
      B('lack', u - b, u + b, y0, y0 + 0.05, [0.8, 0.68, 0.45]);
      for (const [x, g] of [[-0.1, 1], [0.13, 0.65]]) tafel(t, 'lack', [I.p(u + x, y0 + 0.14, 0.015), I.p(u + x + 0.08 * g, y0 + 0.14, 0.015), I.p(u + x, y0 + 0.14 + 0.15 * g, 0.015), I.p(u + x, y0 + 0.14 + 0.15 * g, 0.015)], [0.95, 0.92, 0.85]);
    }
  }
  if (s === 'w' || s === 's') {
    const u = platz(0.5);
    if (u !== null) {
      kasten(t, 'bohle', I, u - 0.45, u + 0.45, 1.72, 1.8, 0, 0.025, holz);
      for (const d of [-0.35, -0.12, 0.12, 0.35]) kasten(t, 'lack', I, u + d - 0.01, u + d + 0.01, 1.73, 1.76, 0.025, 0.06, [0.15, 0.15, 0.16]);
      tafel(t, 'tuch', [I.p(u - 0.31, 1.18, 0.02), I.p(u + 0.07, 1.18, 0.02), I.p(u + 0.02, 1.76, 0.035), I.p(u - 0.26, 1.76, 0.035)], [0.9, 0.86, 0.78]);
    }
  }
}

/** Fenster oder Tür: Gewände, Sturz, Bank, Läden, Türblätter */
function oeffnung(t, k, F, I, [a, b, y0, y1], h, stil, r, s, li) {
  const P = F.p, fenster = y0 > 0.3, w = 0.03, b0 = stil.rahmen === 'stein' ? 0.17 : 0.11;
  const klein = y1 - y0 < 0.7;
  const hoch = y0 > 2.5;
  const c = stil.rahmen === 'stein' ? STEIN : WEISS;
  const name = stil.rahmen === 'stein' ? 'gewaende' : 'lack';
  const unten = fenster ? y0 : 0;
  if (klein) return;
  if (stil.rahmen !== 'holz') {
    for (const [u0, u1] of [[a - b0, a], [b, b + b0]]) {
      const len = y1 - unten;
      bahn(t, name, len, (q, v) => P(u0 + v * (u1 - u0), unten + q, w), c, { hoch: true, ab: r() * 2 });
      bahn(t, name, len, (q, v) => P(u0, unten + q, v * w), c, { hoch: true, t1: 0.2 });
      bahn(t, name, len, (q, v) => P(u1, unten + q, w - v * w), c, { hoch: true, t1: 0.2 });
    }
  }
  if (stil.rahmen === 'stein') {
    const m = (a + b) / 2, g = (b - a + 0.46) / 2;
    tafel(t, 'sturz', [P(m - g, y1 - 0.01, w + 0.004), P(m + g, y1 - 0.01, w + 0.004), P(m + g, y1 + 0.37, w + 0.004), P(m - g, y1 + 0.37, w + 0.004)], STEIN);
  } else if (stil.rahmen === 'holz') kasten(t, 'bohle', F, a - 0.2, b + 0.2, y1, y1 + 0.17, 0, 0.035, mal(HOLZ, 0.85));
  else kasten(t, 'lack', F, a - b0, b + b0, y1, y1 + 0.12, 0, w, c);
  if (fenster) {
    kasten(t, 'gesims', F, a - 0.14, b + 0.14, y0 - 0.07, y0 + 0.03, 0, 0.1, STEIN);
    // Bank innen
    kasten(t, 'gesims', F, a, b, y0 - 0.02, y0 + 0.03, -T - 0.05, 0, STEIN, 'vlr');
    if (h.shutter && !hoch) {
      const lw = Math.min(0.55, (b - a) / 2);
      for (const li2 of [1, 0]) fluegel(t, F, stil.laden, li2 ? a - 0.015 : b + 0.015, li2 ? -1 : 1, lw, y0 + 0.02, y1 - 0.01, 0.035 + r() * 0.12, h.shutter);
    }
    if (stil.blumen && r() < 0.75) blumen(t, F, a, b, y0, r);
  } else {
    // Schwelle durch die ganze Wand
    kasten(t, 'band', F, a - 0.1, b + 0.1, 0, 0.03, -T, 0.16, STEIN, 'hu');
    if (h.shutter) {
      if (stil.tuerAussen) for (const li2 of [1, 0]) fluegel(t, F, 'tuer2', li2 ? a - 0.015 : b + 0.015, li2 ? -1 : 1, 0.55, 0.03, y1 - 0.02, 0.035 + r() * 0.05, h.shutter);
      else {
        // Holztür, nach innen an die Wand geklappt
        const ia = I.len + T - b, ib = I.len + T - a;
        for (const [u, d] of [[ia, -1], [ib, 1]]) {
          const e = u + d * 0.6;
          if (e < 0.05 || e > I.len - 0.05 || li.some((l) => l[2] > 0.3 && Math.max(u, e) > l[0] && Math.min(u, e) < l[1])) continue;
          fluegel(t, I, 'tuer', u + d * 0.015, d, 0.55, 0.03, y1 - 0.02, 0.06, HOLZ);
        }
      }
    }
  }
}

/** Flügel (Laden, Türblatt) am Band bei u, nach d (-1 links, 1 rechts) aufgeklappt, schief: Winkel zur Wand (rad) */
export function fluegel(t, F, name, u, d, breit, y0, y1, schief, col) {
  const w0 = 0.036, dick = 0.032;
  const e = u + d * breit * Math.cos(schief), we = w0 + breit * Math.sin(schief);
  const [l, wl, rr, wr] = d < 0 ? [e, we, u, w0] : [u, w0, e, we];
  const P = F.p;
  // Bild: Bänder links; aufgeklappt nach links liegt das Band rechts
  tafel(t, name, [P(l, y0, wl + dick), P(rr, y0, wr + dick), P(rr, y1, wr + dick), P(l, y1, wl + dick)], col, { spiegel: d < 0 });
  const dunkel = mal(col, 0.7);
  tafel(t, 'lack', [P(l, y0, wl), P(l, y0, wl + dick), P(l, y1, wl + dick), P(l, y1, wl)], dunkel, { aus: [0, 0, 0.1, 1] });
  tafel(t, 'lack', [P(rr, y0, wr + dick), P(rr, y0, wr), P(rr, y1, wr), P(rr, y1, wr + dick)], dunkel, { aus: [0, 0, 0.1, 1] });
  tafel(t, 'lack', [P(l, y1, wl + dick), P(rr, y1, wr + dick), P(rr, y1, wr), P(l, y1, wl)], dunkel, { aus: [0, 0, 1, 0.1] });
  tafel(t, 'lack', [P(l, y0, wl), P(rr, y0, wr), P(rr, y0, wr + dick), P(l, y0, wl + dick)], dunkel, { aus: [0, 0, 1, 0.1] });
}

/** Geranien im Kasten unter der Fensterbank (12 cm tief, reichen nicht über die Bank) */
function blumen(t, F, a, b, y0, r) {
  const m = (a + b) / 2, g = 0.42, P = F.p;
  kasten(t, 'ton', F, m - 0.38, m + 0.38, y0 - 0.26, y0 - 0.1, 0.01, 0.1, [1, 0.95, 0.9]);
  const sp = r() < 0.5;
  tafel(t, 'geranie', [P(m - g, y0 - 0.46, 0.125), P(m + g, y0 - 0.46, 0.125), P(m + g, y0 + 0.02, 0.1), P(m - g, y0 + 0.02, 0.1)], [1, 1, 1], { spiegel: sp });
}

/** Ecksteine an beiden Enden einer Wandseite; auf den Schmalseiten um einen Stein versetzt, damit lang und kurz wechseln */
function ecksteine(t, F, y0, y1, s) {
  const ab = s === 'n' || s === 's' ? 0 : 0.42, w = 0.016, b = 0.46;
  bahn(t, 'ecke', y1 - y0, (q, v) => F.p(-w + v * b, y0 + q, w), STEIN, { hoch: true, ab });
  bahn(t, 'ecke', y1 - y0, (q, v) => F.p(F.len + w - b + v * b, y0 + q, w), STEIN, { hoch: true, ab, t0: 1, t1: 0 });
}

/** was an einer Hauswand hängt: Lampe, Hausnummer, Schild, Markise, Ranken, Fallrohr, Klimagerät */
function seitenZier(t, k, F, loecher, h, r, s, z, oben, arena) {
  // Regenrinnen gibt es nur an der Traufe, nicht am Giebel
  const traufe = h.kind !== 'gable' || (h.achse === 'x') === (s === 'n' || s === 's');
  const P = F.p;
  const tuer = loecher.find((l) => l[2] < 0.1);
  if (tuer) {
    const [a, b, , y1] = tuer, m = (a + b) / 2;
    const n = Math.floor(r() * 10), sp = [(n % 5) / 5, n < 5 ? 0.5 : 0, (n % 5) / 5 + 0.2, n < 5 ? 1 : 0.5];
    tafel(k, 'nummern', [P(b + 0.72, 1.86, 0.02), P(b + 0.94, 1.86, 0.02), P(b + 0.94, 2.03, 0.02), P(b + 0.72, 2.03, 0.02)], [1, 1, 1], { aus: sp });
    lampe(k, F, z.schild ? a - 1.15 : m + (r() < 0.5 ? -1.0 : 1.0), z.schild ? 2.5 : 2.62);
    if (z.schild) {
      const i = ['BAR', 'PANIFICIO', 'ALIMENTARI', 'PORTO'].indexOf(z.schild);
      const g = 0.95, y = z.markise ? h.h - 0.42 : Math.min(h.h - 0.72, y1 + 0.42);
      kasten(t, 'bohle', F, m - g - 0.03, m + g + 0.03, y - 0.03, y + 0.39, 0, 0.04, mal(HOLZ, 0.5));
      tafel(t, 'schilder', [P(m - g, y, 0.045), P(m + g, y, 0.045), P(m + g, y + 0.36, 0.045), P(m - g, y + 0.36, 0.045)], [1, 1, 1], { aus: [0, 0.75 - i * 0.25, 1, 1 - i * 0.25] });
    }
    if (z.markise) {
      // hängt in Turmhöhe: Streift der Panzer am Haus entlang, reißt er sie ab
      const p = P(m - 1.9, 0, 0), q = P(m + 1.9, 0, 1.25), kl = (i) => Math.min(p[i], q[i]), gr = (i) => Math.max(p[i], q[i]);
      arena.gruppe('markise', 'markise', [kl(0), 2.2, kl(2)], [gr(0), h.h - 0.5, gr(2)]);
      arena.anGruppe('markise', () => markise(t, F, m - 1.9, m + 1.9, h.h - 0.5));
    }
    if (z.ranke) ranken(t, F, a, b, h.h, r);
  }
  if (z.klima === s) {
    kasten(t, 'lack', F, F.len - 1.7, F.len - 0.9, 2.42, 2.96, 0.05, 0.34, [0.82, 0.82, 0.8], 'h');
    tafel(t, 'gitter', [P(F.len - 1.66, 2.45, 0.345), P(F.len - 1.1, 2.45, 0.345), P(F.len - 1.1, 2.93, 0.345), P(F.len - 1.66, 2.93, 0.345)], [1, 1, 1]);
  }
  // Fallrohr an einer Ecke
  if (r() < 0.55 && traufe) {
    const u = 0.62, y1 = oben ? h.h - 0.2 : h.h + 0.1;
    balken(t, 'rinne', P(u, 0.05, 0.075), P(u, y1, 0.075), 0.08, 0.08, [0.72, 0.6, 0.5], { enden: false });
    if (oben) balken(t, 'rinne', P(u, y1, 0.075), P(u, y1 + 0.12, 0.42), 0.08, 0.08, [0.72, 0.6, 0.5], { enden: false });
    for (const y of [0.9, 2.3]) kasten(k, 'eisen', F, u - 0.06, u + 0.06, y, y + 0.035, 0, 0.125, EISEN);
  }
}

/** Wandlampe: Arm aus Eisen, Laterne mit hellem Glas (ab 2,3 m Höhe) */
export function lampe(k, F, u, y) {
  if (u < 0.3 || u > F.len - 0.3) return;
  const P = F.p, C = [0.22, 0.22, 0.23];
  kasten(k, 'eisen', F, u - 0.04, u + 0.04, y - 0.12, y + 0.16, 0, 0.02, C);
  balken(k, 'eisen', P(u, y + 0.1, 0.01), P(u, y + 0.16, 0.34), 0.025, 0.025, C);
  balken(k, 'eisen', P(u, y - 0.1, 0.01), P(u, y + 0.12, 0.2), 0.018, 0.018, C, { enden: false });
  kasten(k, 'eisen', F, u - 0.1, u + 0.1, y + 0.05, y + 0.09, 0.22, 0.42, C, '');
  kasten(k, 'lack', F, u - 0.07, u + 0.07, y - 0.17, y + 0.05, 0.25, 0.39, [1.5, 1.32, 0.9], '');
  kasten(k, 'eisen', F, u - 0.05, u + 0.05, y - 0.19, y - 0.17, 0.27, 0.37, C, '');
}

/** Markise über einem Laden: hängt über Kopfhöhe (Unterkante 2,25 m) */
function markise(t, F, u0, u1, y) {
  const P = F.p, b = Math.min(F.len, u1) - Math.max(0, u0), a = Math.max(0, u0), W = 1.25;
  const y1 = 2.47;
  bahn(t, 'markise', b, (q, v) => P(a + q, y1 + v * (y - y1), W * (1 - v)), [1, 1, 1], { t0: 0.35, t1: 1 });
  bahn(t, 'markise', b, (q, v) => P(a + b - q, y1 + v * (y - y1) - 0.012, W * (1 - v)), [0.6, 0.6, 0.6], { t0: 0.35, t1: 1 });
  // Volant, von beiden Seiten
  bahn(t, 'markise', b, (q, v) => P(a + q, 2.25 + v * (y1 - 2.25), W), [1, 1, 1], { t0: 0, t1: 0.35 });
  bahn(t, 'markise', b, (q, v) => P(a + b - q, 2.25 + v * (y1 - 2.25), W - 0.01), [0.6, 0.6, 0.6], { t0: 0, t1: 0.35 });
  for (const u of [a + 0.08, a + b - 0.08]) balken(t, 'eisen', P(u, 2.42, 0), P(u, 2.46, W - 0.02), 0.03, 0.03, [0.9, 0.9, 0.9]);
}

/** Bougainvillea neben der Tür bis unters Dach, flach an der Wand */
function ranken(t, F, a, b, h, r) {
  const P = F.p, links = a - 1.2 > 0.6 ? a - 0.95 : b + 0.95;
  const zweige = [[0, 0.5, 0.7], [0.1, 1.15, 0.85], [-0.15, 1.85, 1.0], [0.25, 2.5, 1.15], [1.1, 2.95, 1.2], [2.0, 3.05, 1.1], [-0.75, 2.75, 1.0]];
  const d = links < a ? 1 : -1;
  for (const [i, [du, y, g]] of zweige.entries()) {
    const u = links + d * du, y1 = Math.min(y, h - g * 0.42);
    if (u < g / 2 || u > F.len - g / 2 || (y1 - g / 2 < 2.3 && u + g / 2 > a && u - g / 2 < b)) continue;
    const w = 0.05 + (i % 3) * 0.03, n = 0.06 * (r() - 0.5);
    tafel(t, 'ranke', [P(u - g / 2, y1 - g / 2, w), P(u + g / 2, y1 - g / 2, w + n), P(u + g / 2, y1 + g / 2, w + 0.05), P(u - g / 2, y1 + g / 2, w + 0.05 - n)], i < 2 ? [0.75, 0.9, 0.7] : [1, 1, 1], { spiegel: i % 2 > 0 });
  }
  balken(t, 'bohle', P(links, 0, 0.04), P(links + d * 0.1, h - 0.5, 0.04), 0.05, 0.05, [0.6, 0.5, 0.4], { enden: false });
}

// ---------- Dächer ----------

/** Hohlziegel an der Traufe als Bögen (ab Mittel), von A nach B, hin: die Dachschräge hinauf */
function traufbogen(acc, A, B, hin, n, col) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
  const d = [(B[0] - A[0]) / len, (B[1] - A[1]) / len, (B[2] - A[2]) / len];
  const N = 4, R = 0.086;
  for (let u = 0.24; u < len - 0.1; u += 0.24) {
    const o = acc.pos.length / 3, f = 0.88 + 0.2 * Math.abs(Math.sin(u * 37.7 + len));
    for (const [tief, hebe, v] of [[-0.06, 0.022, 0.02], [0.34, -0.03, 0.19]]) {
      for (let i = 0; i <= N; i++) {
        const w = (i / N) * Math.PI, q = -Math.cos(w) * R, y = Math.sin(w) * R * 0.9 + hebe;
        for (let j = 0; j < 3; j++) acc.pos.push(A[j] + d[j] * (u + q) + hin[j] * tief + n[j] * y);
        for (let j = 0; j < 3; j++) acc.nrm.push(d[j] * -Math.cos(w) + n[j] * Math.sin(w));
        acc.uv.push((u + q * 0.8) / 2.4, v);
        acc.col.push(col[0] * f, col[1] * f, col[2] * f);
      }
    }
    for (let i = 0; i < N; i++) {
      const a = o + i, b = o + i + 1, c = b + N + 1, e = a + N + 1;
      acc.idx.push(a, b, c, a, c, e);
    }
    // Stirn: dunkler Mörtel im Bogen
    const m = acc.pos.length / 3;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < 3; j++) acc.pos.push(acc.pos[(o + i) * 3 + j] + hin[j] * 0.012);
      acc.nrm.push(-hin[0], -hin[1], -hin[2]);
      acc.uv.push(0.3 + i * 0.01, 0.03);
      acc.col.push(0.42, 0.38, 0.34);
    }
    for (let i = 1; i < N; i++) acc.idx.push(m, m + i + 1, m + i);
  }
}

/**
 * Dach (vorher buildRoofs in insel.js, gleiche Maße und Kollision): gable Satteldach, hip Walmdach, sheet flaches Blechdach.
 * u entlang des Firsts, v quer dazu; bei First entlang z sind beide vertauscht (gespiegelt), dann dreht kehr die Flächen um
 */
function dach(arena, acc, r, nr) {
  const X = r.axis === 'x', kehr = !X;
  const W = (u, y, v) => (X ? [u, y, v] : [v, y, u]);
  const metal = r.kind === 'sheet';
  const mitte = W((r.wu0 + r.wu1) / 2, 0, (r.wv0 + r.wv1) / 2);
  const G = gegend(mitte[0], mitte[2]);
  const t = acc(`teile_${G}`);
  const roof = metal ? acc('sheet') : acc('ziegel');
  const fein = metal ? null : acc('ziegel_traufe');
  const K = 1 / 2.4;
  const Q = (o, p, uv, col) => vier(o, p.map((q) => W(...q)), uv, col, kehr);
  const B = (name, len, P, col, opt = {}) => bahn(t, name, len, (s, v) => W(...P(s, v)), col, { kehr, ab: nr * 0.37, ...opt });
  const ton = metal ? r.color : mal(DACH[nr % DACH.length], r.dunkel ? 0.86 : 1);
  const tief = mal(ton, 0.84), hell = mal(ton, 1.02);
  const top = r.y + r.rise, ye = r.y, th = metal ? 0.08 : 0.15, ov = metal ? 0.3 : 0.4;
  const { wu0, wu1, wv0, wv1 } = r;
  const v0 = wv0 - ov, v1 = wv1 + ov, vm = (v0 + v1) / 2, half = vm - v0;
  const slope = Math.hypot(half, r.rise);
  const wandAcc = acc(r.wallMat === 'sandstone' ? 'quader' : r.wallMat);
  const wk = r.wallMat === 'kalk' ? 1 / 3 : K;
  /** Traufe entlang (a -> b, Ecken u, v), hin: zum First */
  const traufe = (a, b, hin) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const L = (s, d = 0) => [a[0] + ((b[0] - a[0]) * s) / len - hin[0] * d, a[1] + ((b[1] - a[1]) * s) / len - hin[1] * d];
    const P = (s, y, d) => { const q = L(s, d); return [q[0], y, q[1]]; };
    if (metal) {
      const c = mal(ton, 0.78);
      B('lack', len, (s, v) => P(s, ye - 0.14 + v * 0.16, 0.015), c, { skala: 6 });
      // Dachrinne
      const e = P(0, ye - 0.1, 0.08), f = P(len, ye - 0.1, 0.08);
      balken(t, 'rinne', W(...(X ? e : f)), W(...(X ? f : e)), 0.13, 0.11, [0.85, 0.85, 0.85]);
      return;
    }
    // Stirnbrett, davor die Enden der Ziegel
    B('bohle', len, (s, v) => P(s, ye - th + v * th, 0), mal(HOLZ, 0.62), { t1: 0.7 });
    B('stirn', len, (s, v) => P(s, ye - 0.075 + v * 0.155, 0.045), [1.05, 1, 0.95], { ab: 0 });
    const lp = Math.hypot(half, r.rise), h3 = [(hin[0] * half) / lp, r.rise / lp, (hin[1] * half) / lp];
    const n3 = [(-hin[0] * r.rise) / lp, half / lp, (-hin[1] * r.rise) / lp];
    const A = W(a[0], ye, a[1]), E = W(b[0], ye, b[1]);
    if (X) traufbogen(fein, A, E, W(...h3), W(...n3), ton);
    else traufbogen(fein, E, A, W(...h3), W(...n3), ton);
  };
  /** Firstziegel entlang einer Kante (u, y, v) -> (u, y, v), quer: Richtung (u, v) */
  const first = (a, b, q, br = 0.17, hoch = 0.095) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const at = (s, d, y) => [a[0] + ((b[0] - a[0]) * s) / len + q[0] * d, a[1] + ((b[1] - a[1]) * s) / len + y, a[2] + ((b[2] - a[2]) * s) / len + q[1] * d];
    const bogen = [[-br, -0.06], [-br * 0.55, hoch * 0.72], [0, hoch], [br * 0.55, hoch * 0.72], [br, -0.06]];
    for (let i = 0; i < 4; i++) {
      const [d0, h0] = bogen[i], [d1, h1] = bogen[i + 1];
      B('first', len, (s, v) => at(s, d0 + (d1 - d0) * v, h0 + (h1 - h0) * v), mal([1.02, 0.97, 0.92], 0.92 + 0.08 * i), { t0: i / 4, t1: (i + 1) / 4 });
    }
  };

  if (r.kind === 'hip') {
    const u0 = wu0 - ov, u1 = wu1 + ov;
    const d = Math.min(half, (u1 - u0) / 2), ua = u0 + d, ub = u1 - d, L = (u1 - u0) * K, sl = slope * K;
    const c4 = [tief, hell, hell, tief];
    Q(roof, [[u1, ye, v0], [u0, ye, v0], [ua, top, vm], [ub, top, vm]], [[0, 0], [L, 0], [L - d * K, sl], [(u1 - ub) * K, sl]], [tief, tief, hell, hell]);
    Q(roof, [[u0, ye, v1], [u1, ye, v1], [ub, top, vm], [ua, top, vm]], [[0, 0], [L, 0], [L - d * K, sl], [d * K, sl]], [tief, tief, hell, hell]);
    const se = Math.hypot(d, r.rise) * K, Wv = (v1 - v0) * K;
    Q(roof, [[u0, ye, v0], [u0, ye, v1], [ua, top, vm], [ua, top, vm]], [[0, 0], [Wv, 0], [Wv / 2, se], [Wv / 2, se]], c4.map((c, i) => (i < 2 ? tief : hell)));
    Q(roof, [[u1, ye, v1], [u1, ye, v0], [ub, top, vm], [ub, top, vm]], [[0, 0], [Wv, 0], [Wv / 2, se], [Wv / 2, se]], c4.map((c, i) => (i < 2 ? tief : hell)));
    traufe([u1, v0], [u0, v0], [0, 1]);
    traufe([u0, v1], [u1, v1], [0, -1]);
    traufe([u0, v0], [u0, v1], [1, 0]);
    traufe([u1, v1], [u1, v0], [-1, 0]);
    // Untersicht: Bretter auf Sparren
    const ys = ye - th, C = mal(HOLZ, 1.05);
    B('sparren', u1 - u0, (s, v) => [u0 + s, ys, v0 + v * ov], C);
    B('sparren', u1 - u0, (s, v) => [u1 - s, ys, v1 - v * ov], C);
    B('sparren', v1 - v0, (s, v) => [u0 + v * ov, ys, v1 - s], C);
    B('sparren', v1 - v0, (s, v) => [u1 - v * ov, ys, v0 + s], C);
    if (ub - ua > 0.05) first([ua, top, vm], [ub, top, vm], [0, 1]);
    // Grate
    for (const [e, z2] of [[[ua, top, vm], [u0, ye, v0]], [[ua, top, vm], [u0, ye, v1]], [[ub, top, vm], [u1, ye, v0]], [[ub, top, vm], [u1, ye, v1]]]) {
      const du = z2[0] - e[0], dv = z2[2] - e[2], l = Math.hypot(du, dv);
      first(e, z2, [-dv / l, du / l], 0.15, 0.085);
    }
    if (!metal) kamin(acc, t, r, W, (wu0 + wu1) / 2 + (nr % 2 ? 1.2 : -1.2), vm + half * 0.42, ye + r.rise * 0.5, top + 0.55);
    arena._collider(arena.physics.addHull([W(u0, ye, v0), W(u1, ye, v0), W(u0, ye, v1), W(u1, ye, v1), W(ua, top, vm), W(ub, top, vm)].flat(), 'stone'));
    return;
  }

  const u0 = wu0 - ov * 0.75, u1 = wu1 + ov * 0.75, L = (u1 - u0) * K, sl = slope * K;
  Q(roof, [[u1, ye, v0], [u0, ye, v0], [u0, top, vm], [u1, top, vm]], [[0, 0], [L, 0], [L, sl], [0, sl]], [tief, tief, hell, hell]);
  Q(roof, [[u0, ye, v1], [u1, ye, v1], [u1, top, vm], [u0, top, vm]], [[0, 0], [L, 0], [L, sl], [0, sl]], [tief, tief, hell, hell]);
  traufe([u1, v0], [u0, v0], [0, 1]);
  traufe([u0, v1], [u1, v1], [0, -1]);
  // Untersicht am Überstand (über dem Haus verdeckt die Decke sie); Blech von unten dunkel
  const under = metal ? mal(ton, 0.5) : mal(HOLZ, 1.05);
  for (const [va, sg] of [[v0, 1], [v1, -1]]) {
    const y2 = ye - th + (r.rise * ov) / half;
    const P = (s, v) => [sg > 0 ? u0 + s : u1 - s, ye - th + (y2 - ye + th) * v, va + sg * ov * v];
    if (metal) Q(roof, [P(0, 0), P(u1 - u0, 0), P(u1 - u0, 1), P(0, 1)], [[0, 0], [L, 0], [L, 0.1], [0, 0.1]], under);
    else B('sparren', u1 - u0, P, under);
    // Ortgang: Untersicht, Windbrett und eine Reihe Ziegel obenauf
    for (const [ua, ui, dir] of [[u0, wu0, 1], [u1, wu1, -1]]) {
      const S = (s) => [ye - th + (r.rise * s) / slope, va + (sg * half * s) / slope];
      const vor = dir * sg > 0;
      const P2 = (s, v) => { const [y, q] = S(vor ? slope - s : s); return [ua + (ui - ua) * v, y, q]; };
      const P3 = (s, v) => { const [y, q] = S(vor ? s : slope - s); return [ua - dir * 0.012, y - 0.02 + v * (th + 0.03), q]; };
      if (metal) {
        Q(roof, [P2(0, 0), P2(slope, 0), P2(slope, 1), P2(0, 1)], [[0, 0], [sl, 0], [sl, 0.1], [0, 0.1]], under);
        B('lack', slope, (s, v) => P3(s, v), mal(ton, 0.78), { skala: 6 });
      } else {
        B('sparren', slope, P2, under);
        B('bohle', slope, (s, v) => P3(s, v), mal(HOLZ, 0.7), { t1: 0.85 });
        if (dir * sg > 0) first([ua + dir * 0.09, ye + 0.02, va], [ua + dir * 0.09, top + 0.02, vm], [1, 0], 0.13, 0.08);
        else first([ua + dir * 0.09, top + 0.02, vm], [ua + dir * 0.09, ye + 0.02, va], [1, 0], 0.13, 0.08);
      }
    }
  }
  // Giebel: Wand in der Ebene der Hauswand, von der Decke bis unter das Dach (Fünfeck)
  const yUnder = (v) => Math.max(ye, ye + r.rise * (1 - Math.abs(v - vm) / half) - th);
  const wc = r.wall, ax = r.nackt ? 1 : 0, y0 = ye - 0.16;
  for (const [uu, aus] of [[wu0, -1], [wu1, 1]]) {
    const w = uu + aus * 0.001;
    const p = [[w, y0, wv1], [w, yUnder(wv1), wv1], [w, top - th, vm], [w, yUnder(wv0), wv0], [w, y0, wv0]];
    const f = aus < 0 ? p.reverse() : p;
    const uv = (q) => { const g = W(...q); return [(X ? -g[2] * aus : g[0] * aus) * wk, g[1] * wk]; };
    for (let k = 1; k < 4; k++) vier(wandAcc, [f[0], f[k], f[k + 1], f[k + 1]].map((q) => W(...q)), [f[0], f[k], f[k + 1], f[k + 1]].map(uv), wc, X, wandAcc.aux ? [0, 1, 2, 2].map(() => [ax, 0.12]) : null);
  }
  for (const [vv, aus] of [[wv0, -1], [wv1, 1]]) {
    const yw = yUnder(vv), w = vv + aus * 0.001;
    const a = aus > 0 ? wu0 : wu1, b = aus > 0 ? wu1 : wu0;
    const uv = (q) => { const g = W(...q); return [(X ? g[0] : g[2]) * wk, g[1] * wk]; };
    const p = [[a, y0, w], [b, y0, w], [b, Math.max(yw, ye), w], [a, Math.max(yw, ye), w]];
    vier(wandAcc, p.map((q) => W(...q)), p.map(uv), wc, kehr, wandAcc.aux ? p.map(() => [ax, 0.15]) : null);
  }
  if (metal) {
    const c = mal(ton, 0.9), rw = 0.14, rh = 0.045;
    Q(roof, [[u1, top - 0.03, vm - rw], [u0, top - 0.03, vm - rw], [u0, top + rh, vm], [u1, top + rh, vm]], [[0, 0], [L, 0], [L, 0.05], [0, 0.05]], c);
    Q(roof, [[u0, top - 0.03, vm + rw], [u1, top - 0.03, vm + rw], [u1, top + rh, vm], [u0, top + rh, vm]], [[0, 0], [L, 0], [L, 0.05], [0, 0.05]], c);
  } else {
    first([u0, top, vm], [u1, top, vm], [0, 1]);
    if (r.kamin !== false) kamin(acc, t, r, W, (wu0 + wu1) / 2 + (nr % 2 ? 1.8 : -1.8), vm - half * 0.35, ye + r.rise * 0.55, top + 0.6);
  }
  arena._collider(arena.physics.addHull([W(u0, ye, v0), W(u1, ye, v0), W(u0, ye, v1), W(u1, ye, v1), W(u0, top, vm), W(u1, top, vm)].flat(), metal ? 'metal' : 'stone'));
}

/** Kamin im Ziegeldach (dort steht niemand, ohne Kollision): verputzt, oben Platte und zwei Ziegel als Haube */
function kamin(acc, t, r, W, u, v, y0, y1) {
  if (r.kamin === false) return;
  const m = W(u, 0, v), R = { x0: m[0] - 0.3, x1: m[0] + 0.3, z0: m[2] - 0.24, z1: m[2] + 0.24 };
  const K = acc('kalk');
  for (const s of ['n', 's', 'w', 'e']) {
    const F = seite(R, s);
    flaeche(K, F, 0, F.len, y0 - 0.3, y1, [], { farbe: () => r.wall, schaden: (a, y) => (y > y1 - 0.01 ? [0.1, 0.9] : [0.35, 0.25]) });
    kasten(t, 'band', F, -0.05, F.len + 0.05, y1, y1 + 0.07, 0, 0.05, STEIN);
  }
  const F = seite(R, 's');
  tafel(t, 'band', [F.p(0, y1 + 0.07, 0), F.p(F.len, y1 + 0.07, 0), F.p(F.len, y1 + 0.07, -0.48), F.p(0, y1 + 0.07, -0.48)], STEIN);
  for (const d of [0, 1]) {
    const a = F.p(0.3, y1 + 0.42, -0.24), g = [F.p(0.02, y1 + 0.1, -0.02), F.p(0.58, y1 + 0.1, -0.02), F.p(0.58, y1 + 0.1, -0.46), F.p(0.02, y1 + 0.1, -0.46)];
    const o = [F.p(0.3, y1 + 0.42, -0.02), F.p(0.3, y1 + 0.42, -0.46)];
    const p = d ? [g[1], g[2], o[1], o[0]] : [g[3], g[0], o[0], o[1]];
    tafel(t, 'ton', p, [1, 0.95, 0.9]);
    tafel(t, 'ton', [p[1], p[0], p[3], p[2]], [0.5, 0.45, 0.4]);
    void a;
  }
}

// ---------- quer durchs Dorf ----------

/** durchhängendes Seil von a nach b (über 3 m Höhe) */
export function seil(k, a, b, durch, col = [0.16, 0.15, 0.14], dick = 0.022) {
  const n = 7, P = (f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - durch * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f];
  for (let i = 0; i < n; i++) balken(k, 'seil', P(i / n), P((i + 1) / n), dick, dick, col, { enden: false });
}

function kabel(acc) {
  const k = acc('klein_dorf'), t = acc('teile_dorf');
  for (const [a, b, d] of [
    [[-14, 3.7, -15.2], [-5, 6.2, -22], 0.5], [[14, 4.0, -15.4], [5, 6.4, -23], 0.6], [[14, 3.6, -7.4], [14, 3.7, -1.6], 0.25], [[-14, 3.5, -6.6], [-14, 3.4, -0.6], 0.3],
    [[-14, 3.5, 7.6], [-11.6, 3.5, 12], 0.2], [[12, 3.4, 12.6], [14, 3.6, 7.6], 0.15], [[-3.2, 3.5, 13], [4.2, 3.4, 13], 0.35], [[23, 3.85, -8.2], [28, 3.5, -8.6], 0.25],
    [[24, 3.8, 7], [26.2, 3.6, 10.4], 0.2], [[-24, 3.6, -9], [-28, 3.6, -8], 0.25],
  ]) seil(k, a, b, d);
  // Wäscheleine zwischen zwei Häusern, hoch über der Gasse
  const A = [-3, 3.15, 18.4], B = [4, 3.15, 18.4];
  seil(k, A, B, 0.18, [0.8, 0.78, 0.7], 0.016);
  const farben = [[0.9, 0.9, 0.88], [0.75, 0.3, 0.25], [0.9, 0.9, 0.88], [0.3, 0.45, 0.65], [0.85, 0.75, 0.45], [0.9, 0.9, 0.88]];
  farben.forEach((c, i) => {
    const f = 0.13 + i * 0.145, x = A[0] + 7 * f, y = 3.13 - 0.18 * 4 * f * (1 - f), b = 0.62 + (i % 3) * 0.12, h = 0.55 + (i % 2) * 0.2;
    const p = [[x, y - h, 18.43], [x + b, y - h, 18.38], [x + b, y, 18.4], [x, y, 18.4]];
    tafel(t, 'tuch', p, c);
    tafel(t, 'tuch', [p[1], p[0], p[3], p[2]], mal(c, 0.8));
  });
  void plus;
}
