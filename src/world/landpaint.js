import * as THREE from 'three';
import { CLEAR } from './landplan.js';

// Luftbild für den Boden der Umgebung (world/landscape.js): Felder, Kreisfelder, Wadis oder Fluss,
// Straßen in den Orten, Plätze, Sportplätze, Rollbahn, Feldwege, Büsche und die Schatten der Bäume.
// Gemalt wird einmal beim Laden der Karte mit dem Canvas des Browsers, in Metern: x nach rechts, z nach
// unten. Wo nichts gemalt ist (durchsichtig), bleibt die Farbe des Geländes.

export const PAINT = { half: 1450, size: 2048 };

// court: Vorplatz aus Kies, hard: Asphalt eines Betriebshofs, quay: Beton am Hafen (rund um die Karte in der Mitte)
const PAL = {
  wueste: {
    gravel: '#5c4c3e', sheet: '#cdb189', bed: '#d6c09a', channel: '#e6d3ad', bank: '#55513a', scrub: '#3e3b25', around: '#6e5c48',
    street: '#5b5550', walk: '#9e927f', lot: '#a48d6c', plaza: '#c0b29a', park: '#4d6833', pitch: '#4a7330', line: '#e8e6dc',
    track: '#c8b28e', grove: '#4b4330', schutt: '#7a6148', yard: '#a7977c', apron: '#8e8c86', runway: '#38383a', shoulder: '#7d7462', taxi: '#4a4a4c',
    dune: ['#d4ba90', '#8c6e4d'], court: '#bdb19c', hard: '#4f4c49', quay: '#8a8680',
  },
  gruen: {
    street: '#4a4a4d', walk: '#8a877f', lot: '#56713a', plaza: '#8d887e', park: '#4a6a32', pitch: '#4c7532', line: '#e6e6de',
    track: '#857559', yard: '#8a8270', hedge: '#2c4120', forest: '#25361a', water: '#2a3c44', water2: '#3d5560', bank: '#36502a',
    border: '#3b3a25', court: '#8a8270', hard: '#4e4e51', quay: '#7e7c78',
  },
  kueste: {
    street: '#58544f', walk: '#b6ab98', lot: '#a39885', plaza: '#cbbfaa', park: '#55703a', pitch: '#4c7532', line: '#e8e6de',
    track: '#9c8a6a', yard: '#a8a090', garden: '#5a7340', pool: '#3aa0c6', poolRim: '#d8d2c4', macchia: '#33452a', grove: '#8f7a5c',
    around: '#8a7c64', court: '#a39885', hard: '#55524e', quay: '#8c8984',
  },
};

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

/** api.hill(x, z): Hügelhöhe, api.land(x, z): 1 an Land, 0 im Meer; sun: Richtung zur Sonne */
export function paintLand(P, kind, sun, api, ausschnitt = PAINT) {
  const H = PAINT.half, S = ausschnitt.size;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d');
  // der Ausschnitt malt dasselbe (gleicher Zufall), nur vergrößert
  const k = S / (2 * ausschnitt.half);
  g.setTransform(k, 0, 0, k, S / 2, S / 2);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const C = PAL[kind];
  let seed = 977;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const range = (a, b) => a + rand() * (b - a);
  const path = (pts, close = true) => {
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
    if (close) g.closePath();
  };
  const fill = (pts, color, a = 1) => {
    g.globalAlpha = a;
    g.fillStyle = color;
    path(pts);
    g.fill();
  };
  const stroke = (pts, width, color, a = 1, close = false) => {
    g.globalAlpha = a;
    g.strokeStyle = color;
    g.lineWidth = width;
    path(pts, close);
    g.stroke();
  };
  const at = (x, z, yaw, u, v) => [x + u * Math.cos(yaw) - v * Math.sin(yaw), z + u * Math.sin(yaw) + v * Math.cos(yaw)];
  const rect = (x, z, yaw, hu, hv) => [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([u, v]) => at(x, z, yaw, u, v));
  const blob = (x, z, r, color, a) => {
    const gr = g.createRadialGradient(x, z, 0, x, z, r);
    gr.addColorStop(0, rgba(color, a));
    gr.addColorStop(1, rgba(color, 0));
    g.globalAlpha = 1;
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, z, r, 0, Math.PI * 2);
    g.fill();
  };
  const dots = (list, color, a) => {
    g.globalAlpha = a;
    g.fillStyle = color;
    g.beginPath();
    for (const [x, z, r] of list) {
      g.moveTo(x + r, z);
      g.arc(x, z, r, 0, Math.PI * 2);
    }
    g.fill();
  };
  // parallele Linien in einem Vieleck (Furchen, Reihen, gemähter Rasen)
  const stripes = (pts, x, z, yaw, R, step, width, color, a) => {
    g.save();
    path(pts);
    g.clip();
    g.globalAlpha = a;
    g.strokeStyle = color;
    g.lineWidth = width;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    g.beginPath();
    for (let v = -R; v <= R; v += step) {
      g.moveTo(x - R * c - v * s, z - R * s + v * c);
      g.lineTo(x + R * c - v * s, z + R * s + v * c);
    }
    g.stroke();
    g.restore();
  };
  const normalAt = (pts, i) => {
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)];
    const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  };
  const randomPoint = () => [range(-H, H), range(-H, H)];
  // im Ausschnitt nur malen, was hineinragt (r: Umkreis)
  const fein = ausschnitt !== PAINT, rein = (x, z, r) => !fein || Math.max(Math.abs(x), Math.abs(z)) < ausschnitt.half + r;

  // Rand frei lassen (dort endet das Luftbild unsichtbar), ebenso die Karte selbst
  g.save();
  g.beginPath();
  const e = H - 4 / k;
  g.rect(-e, -e, 2 * e, 2 * e);
  g.arc(0, 0, CLEAR - 25, 0, Math.PI * 2);
  g.clip('evenodd');

  // ---------- Untergrund ----------
  if (kind === 'wueste') {
    for (let i = 0; i < 46; i++) {
      const [x, z] = randomPoint();
      blob(x, z, range(70, 240), C.gravel, range(0.22, 0.42));
    }
    for (let i = 0; i < 30; i++) {
      const [x, z] = randomPoint();
      blob(x, z, range(60, 200), C.sheet, range(0.2, 0.4));
    }
    dunes();
    const scatter = [];
    for (let i = 0; i < 9000; i++) {
      const [x, z] = randomPoint();
      scatter.push([x, z, range(0.6, 1.5)]);
    }
    dots(scatter, C.scrub, 0.5);
  }
  if (kind === 'kueste') {
    const scrub = [];
    for (let i = 0; i < 16000; i++) {
      const [x, z] = randomPoint();
      if (api.land(x, z) < 0.98 || api.hill(x, z) < 2 + rand() * 6) continue;
      scrub.push([x, z, range(1, 2.6)]);
    }
    dots(scrub, C.macchia, 0.75);
  }
  // Boden rund um die Orte: festgetreten, etwas dunkler
  if (C.around) for (const t of P.towns) blob(t.x, t.z, t.r * 1.6, C.around, 0.35);

  // ---------- Wadis ----------
  for (const b of P.beds) if (!b.water) wadi(b);

  // ---------- Felder ----------
  for (const d of P.districts) {
    g.save();
    path(d.poly);
    g.clip();
    for (const f of d.fields) field(f);
    g.restore();
  }
  for (const f of P.fields) field(f);
  for (const p of P.pivots) pivot(p);
  for (const gr of P.groves) {
    const pts = rect(gr.x, gr.z, gr.yaw, gr.hu + 3, gr.hv + 3);
    fill(pts, C.grove || '#4b4330', 0.85);
    stripes(pts, gr.x, gr.z, gr.yaw, Math.hypot(gr.hu, gr.hv) + 3, 7, 1.2, '#000000', 0.12);
  }

  // ---------- Fluss ----------
  for (const b of P.beds) {
    if (!b.water) continue;
    stroke(b.pts, b.width + 12, C.bank, 0.95);
    stroke(b.pts, b.width, C.water, 1);
    stroke(b.pts, b.width * 0.45, C.water2, 0.35);
  }

  // ---------- Feldwege, Höfe, Flugplatz ----------
  for (const t of P.tracks) stroke(t, 3.6, C.track, kind === 'gruen' ? 0.75 : 0.6);
  for (const p of P.pads) pad(p);
  for (const p of P.pools) {
    fill(rect(p.x, p.z, p.yaw, p.hu + 1.2, p.hv + 1.2), C.poolRim, 1);
    fill(rect(p.x, p.z, p.yaw, p.hu, p.hv), C.pool, 1);
  }
  for (const r of P.runways) runway(r);

  // ---------- Orte ----------
  for (const t of P.towns) town(t);

  // ---------- Schatten der Bäume ----------
  const sy = Math.max(0.3, sun.y);
  const sx = -sun.x / sy, sz = -sun.z / sy;
  const ang = Math.atan2(sz, sx), len = Math.hypot(sx, sz);
  shadows(P.trees);
  kleines(P.umland);
  g.restore();

  // ---------- rund um die Karte in der Mitte ----------
  // Bis hierher bleibt der Kreis um die Mitte leer (oben ausgespart). Seit 05.12.2026 malt dieser zweite Gang dort
  // nur, was zur Karte gehört: Vorplatz, Betriebshof, Gärten, Wege und die Schatten der Bäume.
  g.save();
  g.beginPath();
  g.arc(0, 0, CLEAR - 25, 0, Math.PI * 2);
  g.clip();
  const inner = (x, z, r) => Math.hypot(x, z) < CLEAR - 25 + r;
  for (const f of P.fields) if (inner(f.x, f.z, Math.hypot(f.hu, f.hv))) field(f);
  for (const t of P.tracks) if (t.some(([x, z]) => inner(x, z, 4))) stroke(t, 3.6, C.track, kind === 'gruen' ? 0.75 : 0.6);
  for (const p of P.pads) if (inner(p.x, p.z, Math.hypot(p.hu, p.hv))) pad(p);
  shadows(P.trees.filter((t) => inner(t.x, t.z, t.h * 2.5)));
  kleines(P.umland);
  g.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;

  // Felsgruppen (Schutt ringsum), Büsche, Mauern, Masten: Schatten, und was um sie herum liegt
  function kleines(U) {
    if (!U) return;
    for (const f of U.felsen) if (rein(f.x, f.z, 14)) blob(f.x, f.z, 10 * f.g, C.schutt || '#6a5a46', 0.5);
    const S = (list, hoehe, breite) => {
      g.globalAlpha = 0.42;
      g.fillStyle = '#0a0806';
      g.beginPath();
      for (const t of list) {
        if (!rein(t.x, t.z, 6)) continue;
        const h = hoehe(t), b = breite(t), cx = t.x + sx * h * 0.5, cz = t.z + sz * h * 0.5, rx = b + h * 0.5 * len;
        g.moveTo(cx + rx * Math.cos(ang), cz + rx * Math.sin(ang));
        g.ellipse(cx, cz, rx, b, ang, 0, Math.PI * 2);
      }
      g.fill();
    };
    S(U.felsen, (f) => 2.6 * f.g, (f) => 3.6 * f.g);
    S(U.buesche, (b) => b.h * 0.8, (b) => b.w * 0.42);
    S(U.autos, () => 0.9, () => 1.2);
    g.globalAlpha = 0.34;
    g.strokeStyle = '#0a0806';
    g.lineWidth = 0.45;
    g.beginPath();
    for (const m of U.masten) {
      g.moveTo(m.x, m.z);
      g.lineTo(m.x + sx * 8, m.z + sz * 8);
    }
    g.stroke();
    g.beginPath();
    g.lineWidth = 1.3;
    for (const m of [...U.mauern, ...U.hoefe]) {
      const c = Math.cos(m.yaw) * m.w * 0.5, s = Math.sin(m.yaw) * m.w * 0.5, h = (m.h - 1) * 0.5;
      g.moveTo(m.x - c + sx * h, m.z - s + sz * h);
      g.lineTo(m.x + c + sx * h, m.z + s + sz * h);
    }
    g.stroke();
  }

  // Schatten der Bäume (zur Sonne hin versetzt), dazu die Stämme von Palmen und Pinien als Strich
  function shadows(list) {
    g.globalAlpha = 0.36;
    g.fillStyle = '#0a0806';
    g.beginPath();
    for (const t of list) {
      const off = t.h * (t.k === 'palm' ? 0.85 : 0.62);
      const cx = t.x + sx * off, cz = t.z + sz * off;
      const rx = t.w * 0.5 + t.h * 0.1 * len, ry = t.w * 0.45;
      g.moveTo(cx + rx * Math.cos(ang), cz + rx * Math.sin(ang));
      g.ellipse(cx, cz, rx, ry, ang, 0, Math.PI * 2);
    }
    g.fill();
    g.globalAlpha = 0.3;
    g.strokeStyle = '#0a0806';
    g.lineWidth = 0.7;
    g.beginPath();
    for (const t of list) {
      if (t.k !== 'palm' && t.k !== 'pine') continue;
      const off = t.h * (t.k === 'palm' ? 0.85 : 0.62);
      g.moveTo(t.x, t.z);
      g.lineTo(t.x + sx * off, t.z + sz * off);
    }
    g.stroke();
  }

  // Dünenfeld vor den Bergen (quer zur Richtung nach außen): lange, leicht gewellte Rippel. Früher lag es in den
  // Bergen, dort zogen sich die Rippel als Streifen die Hänge hinauf.
  function dunes() {
    const a = rand() * Math.PI * 2, cx = Math.cos(a) * 640, cz = Math.sin(a) * 640, yaw = a + Math.PI / 2 + range(-0.4, 0.4);
    g.save();
    g.beginPath();
    g.ellipse(cx, cz, 500, 240, yaw, 0, Math.PI * 2);
    g.clip();
    blob(cx, cz, 580, C.dune[0], 0.4);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [col, off, alpha, width] of [[C.dune[0], 0, 0.32, 4.5], [C.dune[1], 5.5, 0.2, 2.6]]) {
      g.globalAlpha = alpha;
      g.strokeStyle = col;
      g.lineWidth = width;
      g.beginPath();
      for (let v = -580; v <= 580; v += 12) {
        for (let u = -620; u <= 620; u += 20) {
          const vv = v + off + Math.sin(u / 47 + v * 0.07) * 6 + Math.sin(u / 131 + v * 0.013) * 15;
          const x = cx + u * c - vv * s, z = cz + u * s + vv * c;
          if (u === -620) g.moveTo(x, z);
          else g.lineTo(x, z);
        }
      }
      g.stroke();
    }
    g.restore();
  }

  function wadi(b) {
    stroke(b.pts, b.width + 18, C.bank, 0.28);
    stroke(b.pts, b.width, C.bed, 0.78);
    for (let n = 0; n < 3; n++) {
      const pts = b.pts.map(([x, z], i) => {
        const [nx, nz] = normalAt(b.pts, i);
        const o = (n - 1) * b.width * 0.22 + Math.sin(i / 5 + n * 2.1) * b.width * 0.16;
        return [x + nx * o, z + nz * o];
      });
      stroke(pts, range(1.8, 3.4), C.channel, 0.55);
    }
    const bush = [];
    for (let i = 0; i < b.pts.length; i++) {
      const [nx, nz] = normalAt(b.pts, i);
      for (let n = 0; n < 5; n++) {
        const o = (rand() < 0.5 ? -1 : 1) * (b.width / 2 + range(-4, 10));
        bush.push([b.pts[i][0] + nx * o + range(-5, 5), b.pts[i][1] + nz * o + range(-5, 5), range(0.9, 2.4)]);
      }
    }
    dots(bush, C.scrub, 0.8);
  }

  function field(f) {
    if (!rein(f.x, f.z, f.hu + f.hv)) return;
    const pts = rect(f.x, f.z, f.yaw, f.hu, f.hv);
    if (f.forest) {
      fill(pts, C.forest, 1);
      return;
    }
    const R = Math.hypot(f.hu, f.hv), yaw = f.yaw + (f.rows ? Math.PI / 2 : 0);
    fill(pts, f.crop, f.vine ? 0.9 : 0.94);
    // ungleicher Wuchs: nasse und magere Stellen (eigener Zufall je Feld, der große bleibt unberührt)
    let w = Math.abs(Math.round(f.x * 131 + f.z * 977)) % 2147483 + 1;
    const zufall = () => ((w = (w * 16807) % 2147483647) / 2147483647);
    g.save();
    path(pts);
    g.clip();
    for (let i = 0; i < (fein ? 7 : 2); i++) {
      const [bx, bz] = at(f.x, f.z, f.yaw, (zufall() * 2 - 1) * f.hu, (zufall() * 2 - 1) * f.hv);
      blob(bx, bz, f.hv * (0.3 + zufall() * 0.7), zufall() < 0.5 ? '#1c1a0c' : '#d8c890', 0.08 + zufall() * 0.14);
    }
    g.restore();
    // Furchen; breiter als in echt, sonst sieht man sie aus der Luft nicht. Dazu die Fahrgassen des Traktors
    const step = f.step ?? 4.4;
    stripes(pts, f.x, f.z, yaw, R, step, step * 0.42, f.vine ? '#3a4a22' : '#120c04', f.vine ? 0.6 : 0.24);
    if (!f.vine) for (const v of [0, 1.9]) stripes(pts, f.x + v * Math.sin(yaw), f.z - v * Math.cos(yaw), yaw, R - (R % 19), 19, 0.6, '#1a1206', 0.34);
    // Vorgewende: an den Enden quer gepflügt
    for (const s of [-1, 1]) {
      const e = f.rows ? rect(...at(f.x, f.z, f.yaw, 0, s * (f.hv - 2.2)), f.yaw, f.hu, 2.2) : rect(...at(f.x, f.z, f.yaw, s * (f.hu - 2.2), 0), f.yaw, 2.2, f.hv);
      fill(e, '#3a2c18', 0.22);
    }
    // Feldrain: ausgefranster Streifen aus welkem Gras
    stroke(pts, 1.5, C.border || C.scrub || C.macchia, 0.5, true);
    if (f.hedge !== undefined) stroke([pts[f.hedge], pts[(f.hedge + 1) % 4]], 3.2, C.hedge, 0.9);
  }

  // Kreisfeld: Stücke mit verschiedener Frucht, Spurringe, der Arm der Beregnung
  function pivot(p) {
    const n = p.cuts.length;
    for (let i = 0; i < n; i++) {
      const a0 = p.cuts[i], a1 = n === 1 ? a0 + Math.PI * 2 : p.cuts[(i + 1) % n] + (i + 1 === n ? Math.PI * 2 : 0);
      g.globalAlpha = 0.95;
      g.fillStyle = p.crops[i];
      g.beginPath();
      g.moveTo(p.x, p.z);
      g.arc(p.x, p.z, p.r, a0, a1);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 0.16;
    g.strokeStyle = '#000000';
    g.lineWidth = 1;
    g.beginPath();
    for (let r = 7; r < p.r; r += 9) {
      g.moveTo(p.x + r, p.z);
      g.arc(p.x, p.z, r, 0, Math.PI * 2);
    }
    g.stroke();
    stroke([[p.x, p.z], [p.x + Math.cos(p.arm) * p.r, p.z + Math.sin(p.arm) * p.r]], 1, '#dcd8cc', 0.85);
    dots([[p.x, p.z, 2.2]], '#dcd8cc', 0.9);
  }

  function pad(p) {
    const pts = rect(p.x, p.z, p.yaw, p.hu, p.hv);
    const R = Math.hypot(p.hu, p.hv);
    if (p.type === 'apron') {
      fill(pts, C.apron, 1);
      stripes(pts, p.x, p.z, p.yaw, R, 7.5, 0.3, '#000000', 0.22);
      stripes(pts, p.x, p.z, p.yaw + Math.PI / 2, R, 7.5, 0.3, '#000000', 0.22);
      stroke([at(p.x, p.z, p.yaw, -p.hu + 6, -p.hv + 9), at(p.x, p.z, p.yaw, p.hu - 6, -p.hv + 9)], 0.9, '#c9a234', 0.9);
    } else if (p.type === 'taxi') {
      fill(pts, C.taxi, 1);
      stroke([at(p.x, p.z, p.yaw, 0, -p.hv), at(p.x, p.z, p.yaw, 0, p.hv)], 0.8, '#c9a234', 0.85);
    } else if (p.type === 'yard') {
      fill(pts, C.yard, 0.85);
    } else if (p.type === 'garden') {
      fill(pts, C.garden, 0.9);
    } else if (p.type === 'court') {
      // Vorplatz aus hellen Steinplatten, zum Rand hin weicher, Fahrspuren zum Tor
      fill(rect(p.x, p.z, p.yaw, p.hu + 2.5, p.hv + 2.5), C.court, 0.35);
      fill(pts, C.court, 1);
      stripes(pts, p.x, p.z, p.yaw, R, 3, 0.25, '#000000', 0.09);
      stripes(pts, p.x, p.z, p.yaw + Math.PI / 2, R, 3, 0.25, '#000000', 0.09);
      stroke(pts, 0.8, '#000000', 0.16, true);
      for (const v of [-1.3, 1.3]) stroke([at(p.x, p.z, p.yaw, -p.hu - 2, v), at(p.x, p.z, p.yaw, p.hu, v)], 0.9, '#000000', 0.1);
    } else if (p.type === 'hard') {
      // Asphalt mit Flicken und Fugen
      fill(pts, C.hard, 1);
      stripes(pts, p.x, p.z, p.yaw, R, 9, 0.35, '#000000', 0.12);
      g.save();
      path(pts);
      g.clip();
      for (let i = 0; i < R / 6; i++) fill(rect(...at(p.x, p.z, p.yaw, range(-p.hu, p.hu), range(-p.hv, p.hv)), p.yaw, range(2, 6), range(1.5, 4)), '#000000', 0.07);
      g.restore();
      stroke(pts, 0.6, C.line, 0.35, true);
    } else if (p.type === 'bays') {
      // Stellplätze: weiße Striche quer, hinten (back: Seite -1 oder 1) eine Linie längs
      g.globalAlpha = 0.85;
      g.strokeStyle = C.line;
      g.lineWidth = 0.55;
      g.beginPath();
      for (let u = -p.hu; u <= p.hu + 0.01; u += p.step) {
        const [ax, az] = at(p.x, p.z, p.yaw, u, -p.hv), [bx, bz] = at(p.x, p.z, p.yaw, u, p.hv);
        g.moveTo(ax, az);
        g.lineTo(bx, bz);
      }
      const [ax, az] = at(p.x, p.z, p.yaw, -p.hu, p.back * p.hv), [bx, bz] = at(p.x, p.z, p.yaw, p.hu, p.back * p.hv);
      g.moveTo(ax, az);
      g.lineTo(bx, bz);
      g.stroke();
    } else if (p.type === 'quay') {
      // Beton in Platten mit Flecken
      fill(pts, C.quay, 1);
      stripes(pts, p.x, p.z, p.yaw, R, 6, 0.3, '#000000', 0.14);
      stripes(pts, p.x, p.z, p.yaw + Math.PI / 2, R, 6, 0.3, '#000000', 0.14);
      g.save();
      path(pts);
      g.clip();
      for (let i = 0; i < R / 5; i++) fill(rect(...at(p.x, p.z, p.yaw, range(-p.hu, p.hu), range(-p.hv, p.hv)), p.yaw, range(2, 7), range(2, 5)), '#000000', 0.06);
      g.restore();
    }
  }

  function runway(r) {
    const A = (u, v) => at(r.x, r.z, r.yaw, u, v);
    fill(rect(r.x, r.z, r.yaw, r.len / 2 + 8, r.wid / 2 + 6), C.shoulder, 0.55);
    fill(rect(r.x, r.z, r.yaw, r.len / 2, r.wid / 2), C.runway, 1);
    // Reifenabrieb in den Aufsetzzonen
    for (const s of [-1, 1]) fill(rect(...A(s * (r.len / 2 - 90), 0), r.yaw, 55, 5), '#141414', 0.3);
    // gestrichelte Mittellinie
    for (let u = -r.len / 2 + 46; u < r.len / 2 - 46; u += 20) fill(rect(...A(u + 5, 0), r.yaw, 5, 0.7), C.line, 0.95);
    // Randlinien, Schwellen, Aufsetzmarken
    for (const s of [-1, 1]) stroke([A(-r.len / 2 + 2, s * (r.wid / 2 - 1)), A(r.len / 2 - 2, s * (r.wid / 2 - 1))], 0.8, C.line, 0.85);
    for (const s of [-1, 1]) {
      for (let k = -4; k <= 4; k++) if (k) fill(rect(...A(s * (r.len / 2 - 12), k * 2.3), r.yaw, 8, 0.75), C.line, 0.95);
      for (const v of [-5.5, 5.5]) fill(rect(...A(s * (r.len / 2 - 70), v), r.yaw, 12, 1.4), C.line, 0.9);
    }
  }

  function town(t) {
    for (const b of t.blocks) fill(rect(b.x, b.z, b.yaw, b.hu + t.sw / 2 + 0.6, b.hv + t.sw / 2 + 0.6), C.street, 1);
    for (const b of t.blocks) fill(rect(b.x, b.z, b.yaw, b.hu + 1.6, b.hv + 1.6), C.walk, 0.9);
    for (const b of t.blocks) {
      const pts = rect(b.x, b.z, b.yaw, b.hu, b.hv);
      const R = Math.hypot(b.hu, b.hv);
      if (b.type === 'plaza') {
        fill(pts, C.plaza, 1);
        stripes(pts, b.x, b.z, b.yaw, R, 4, 0.3, '#000000', 0.08);
        stripes(pts, b.x, b.z, b.yaw + Math.PI / 2, R, 4, 0.3, '#000000', 0.08);
      } else if (b.type === 'park') {
        fill(pts, C.park, 1);
        stroke([at(b.x, b.z, b.yaw, -b.hu, -b.hv), at(b.x, b.z, b.yaw, b.hu, b.hv)], 2.4, C.plaza, 0.75);
        stroke([at(b.x, b.z, b.yaw, -b.hu, b.hv), at(b.x, b.z, b.yaw, b.hu, -b.hv)], 2.4, C.plaza, 0.75);
      } else if (b.type === 'pitch') {
        pitch(b);
      } else {
        fill(pts, C.lot, 1);
      }
    }
  }

  function pitch(b) {
    fill(rect(b.x, b.z, b.yaw, b.hu, b.hv), C.lot, 1);
    const hu = b.hu - 4, hv = b.hv - 6;
    const pts = rect(b.x, b.z, b.yaw, hu, hv);
    fill(pts, C.pitch, 1);
    g.save();
    path(pts);
    g.clip();
    for (let i = -6; i < 6; i += 2) fill(rect(...at(b.x, b.z, b.yaw, ((i + 0.5) * hu) / 6, 0), b.yaw, hu / 12, hv), '#ffffff', 0.07);
    g.restore();
    const L = (pts2, close) => stroke(pts2, 1, C.line, 0.9, close);
    L(rect(b.x, b.z, b.yaw, hu - 1.5, hv - 1.5), true);
    L([at(b.x, b.z, b.yaw, 0, -hv + 1.5), at(b.x, b.z, b.yaw, 0, hv - 1.5)]);
    g.beginPath();
    g.arc(b.x, b.z, 5, 0, Math.PI * 2);
    g.stroke();
    for (const s of [-1, 1]) L(rect(...at(b.x, b.z, b.yaw, s * (hu - 5.5), 0), b.yaw, 4, 8), true);
  }
}
