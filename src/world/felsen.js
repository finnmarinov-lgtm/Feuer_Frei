import * as THREE from 'three';
import { geometry } from './laub.js';
import { Gebiete } from './gebiete.js';
import { shadeMaterial } from './shade.js';
import { clamp01, seeded } from './zufall.js';

// Felsbrocken der Insel. Die Kollision ist die konvexe Hülle eines verbeulten Zwanzigflächners; sie muss auf jedem Rechner
// und auf jeder Grafikstufe dieselbe sein (Deckung), deshalb ein eigener Zufall mit festem Startwert.
//
// Sichtbar ist seit 25.12.2026 Kalkstein wie an den Küsten Sardiniens: Aus genau dieser Hülle wird ein feineres Netz mit
// gerundeten Kanten, vorspringenden Schichten und Rissen abgeleitet (höchstens 5 cm davor oder dahinter), die Textur dazu
// kommt aus blender/fels_textur.py. Ab Mittel fein und von drei Seiten bemalt (keine Nähte), darunter das einfache Netz.

const KACHEL = 2.2;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();

/** die Eckpunkte der Kollision, unverändert seit 11.12.2026 (auch die Reihenfolge der Zufallszahlen) */
function ecken(r, x, z, w, h, d, yaw, sink) {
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
  // früher eine Zufallszahl je Fläche für die Helligkeit
  for (let t = 0; t < p.count; t += 3) r();
  ico.dispose();
  return pts;
}

/** Ebenen der konvexen Hülle: [nx, ny, nz, Abstand von der Mitte] */
function ebenen(pts, mitte) {
  const P = new Map();
  for (let i = 0; i < pts.length; i += 3) P.set(`${pts[i].toFixed(4)},${pts[i + 1].toFixed(4)},${pts[i + 2].toFixed(4)}`, [pts[i] - mitte[0], pts[i + 1] - mitte[1], pts[i + 2] - mitte[2]]);
  const Q = [...P.values()], out = [];
  for (let i = 0; i < Q.length; i++) {
    for (let j = i + 1; j < Q.length; j++) {
      for (let k = j + 1; k < Q.length; k++) {
        const A = Q[i], B = Q[j], C = Q[k];
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-6) continue;
        nx /= l; ny /= l; nz /= l;
        const e = nx * A[0] + ny * A[1] + nz * A[2];
        // alle anderen Punkte müssen auf derselben Seite liegen
        let plus = false, minus = false;
        for (let m = 0; m < Q.length && !(plus && minus); m++) {
          const f = nx * Q[m][0] + ny * Q[m][1] + nz * Q[m][2] - e;
          if (f > 1e-5) plus = true;
          else if (f < -1e-5) minus = true;
        }
        if (plus && minus) continue;
        const s = e < 0 ? -1 : 1;
        if (!out.some((o) => o[0] * nx * s + o[1] * ny * s + o[2] * nz * s > 0.99999)) out.push([nx * s, ny * s, nz * s, e * s]);
      }
    }
  }
  return out;
}

/**
 * Dieselbe Hülle mit weniger, dafür größeren Flächen: So bricht Kalkstein, die 80 kleinen Flächen sähen rund aus wie ein
 * Kiesel. Solange der Stein irgendwo mehr als 4 cm übersteht, kommt die Ebene dazu, die dort fehlt.
 */
function grob(alle) {
  const { e } = kugel(3), out = [];
  const lang = e.map((v) => {
    let l = 1e9, von = null;
    for (const p of alle) {
      const c = p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
      if (c > 1e-3 && p[3] / c < l) [l, von] = [p[3] / c, p];
    }
    return { v, l, von, jetzt: 1e3 };
  });
  while (out.length < alle.length) {
    let m = lang[0];
    for (const a of lang) if (a.jetzt - a.l > m.jetzt - m.l) m = a;
    if (m.jetzt - m.l < 0.04) break;
    const p = m.von;
    out.push(p);
    for (const a of lang) {
      const c = p[0] * a.v[0] + p[1] * a.v[1] + p[2] * a.v[2];
      if (c > 1e-3) a.jetzt = Math.min(a.jetzt, p[3] / c);
    }
  }
  return out;
}

// ---------- Relief ----------
const streu = (x, y, z) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
/** weiches Rauschen im Raum, 0 bis 1 */
function rausch(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - i), v = f(y - j), w = f(z - k);
  const m = (a, b, t) => a + (b - a) * t;
  const e = (c) => m(m(streu(i, j, k + c), streu(i + 1, j, k + c), u), m(streu(i, j + 1, k + c), streu(i + 1, j + 1, k + c), u), v);
  return m(e(0), e(1), w);
}
const weich = (x, a, b) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** wie weit (m) der Stein hier vor der Hülle steht (positiv) oder dahinter: Schichten, Fugen, Beulen */
function relief(x, y, z, nr) {
  const lage = (y + 0.16 * x - 0.11 * z) / 0.37 + 0.7 * rausch(x * 0.9, y * 0.9, z * 0.9) + nr * 0.37;
  const i = Math.floor(lage), f = lage - i;
  const fuge = Math.exp(-((Math.min(f, 1 - f) / 0.2) ** 2));
  const beule = 0.036 * (rausch(x * 2.1, y * 2.1, z * 2.1 + 5) - 0.5) + 0.014 * (rausch(x * 5, y * 5, z * 5) - 0.5);
  return Math.max(-0.045, Math.min(0.012, beule + 0.004 - 0.024 * streu(i, nr, 3) - 0.018 * fuge));
}

const kugeln = new Map();
/** gleichmäßiges Dreiecksnetz auf der Kugel mit gemeinsamen Ecken */
function kugel(fein) {
  let k = kugeln.get(fein);
  if (k) return k;
  const g = new THREE.IcosahedronGeometry(1, fein), p = g.attributes.position, nr = new Map();
  k = { e: [], idx: [] };
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    let n = nr.get(key);
    if (n === undefined) {
      nr.set(key, (n = k.e.length));
      k.e.push([p.getX(i), p.getY(i), p.getZ(i)]);
    }
    k.idx.push(n);
  }
  g.dispose();
  kugeln.set(fein, k);
  return k;
}

/** Oberfläche eines Felsens: Richtungen auf die Hülle legen, Kanten runden, Relief dazu */
function oberflaeche(f, fein) {
  const { e, idx } = kugel(fein);
  const [mx, my, mz] = f.mitte, cy = Math.cos(f.yaw), sy = Math.sin(f.yaw);
  const pos = [], glatt = [], tief = [];
  // Kanten: das einfache Netz ist selbst eckig, das feine rundet sie auf gut 5 cm
  const flaechen = fein > 1 ? f.grob : f.ebenen, rund = fein > 1 ? 0.05 : 0.02;
  for (const [vx, vy, vz] of e) {
    // Richtungen wie der Fels gestreckt, damit die Dreiecke überall gleich groß werden
    const lx = vx * f.w, lz = vz * f.d;
    _a.set(lx * cy + lz * sy, vy * f.h, -lx * sy + lz * cy).normalize();
    let kurz = 1e9;
    const R = [];
    for (const p of flaechen) {
      const c = p[0] * _a.x + p[1] * _a.y + p[2] * _a.z;
      if (c < 1e-3) continue;
      R.push([p[3] / c, p]);
      kurz = Math.min(kurz, p[3] / c);
    }
    // weiches Minimum: wo zwei Flächen zusammenstoßen, ist die Kante abgerundet
    let s = 0;
    _n.set(0, 0, 0);
    for (const [l, p] of R) {
      const g = Math.exp(-(l - kurz) / rund);
      if (g < 1e-3) continue;
      s += g;
      _n.x += p[0] * g; _n.y += p[1] * g; _n.z += p[2] * g;
    }
    _n.normalize();
    const l = kurz - rund * Math.log(s);
    const x = mx + _a.x * l, y = my + _a.y * l, z = mz + _a.z * l;
    const t = fein > 1 ? relief(x, y, z, f.nr) : 0;
    pos.push([x + _n.x * t, y + _n.y * t, z + _n.z * t]);
    glatt.push([_n.x, _n.y, _n.z]);
    tief.push(t);
  }
  return { pos, glatt, tief, idx };
}

/** feines Netz (ab Mittel): gemeinsame Ecken, Normalen aus dem Relief, Farbe in Rissen dunkler */
function feinesNetz(o, f, fein, ton) {
  const { pos, glatt, tief, idx } = oberflaeche(f, fein);
  const N = pos.map(() => [0, 0, 0]);
  const base = o.pos.length / 3;
  for (let t = 0; t < idx.length; t += 3) {
    const A = pos[idx[t]], B = pos[idx[t + 1]], C = pos[idx[t + 2]];
    // was im Boden steckt, sieht niemand
    if (A[1] < -0.04 && B[1] < -0.04 && C[1] < -0.04) continue;
    _a.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).cross(_b.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]));
    for (let k = 0; k < 3; k++) {
      const n = N[idx[t + k]];
      n[0] += _a.x; n[1] += _a.y; n[2] += _a.z;
      o.idx.push(base + idx[t + k]);
    }
  }
  pos.forEach((p, i) => {
    _n.set(...N[i]).normalize();
    // etwas von der ebenen Fläche: sonst sähe der Brocken aus wie ein Kiesel
    _n.x += 0.45 * glatt[i][0]; _n.y += 0.45 * glatt[i][1]; _n.z += 0.45 * glatt[i][2];
    _n.normalize();
    o.pos.push(...p);
    o.nrm.push(_n.x, _n.y, _n.z);
    o.uv.push(0, 0);
    const k = ton * (0.74 + 0.26 * weich(p[1], 0, 0.45)) * (1 + 7 * Math.min(0, tief[i] + 0.012));
    o.col.push(k, k * 0.99, k * 0.97);
  });
}

/** einfaches Netz für schwache Stufen: 80 Dreiecke, Textur von der Seite, auf die die Fläche am meisten zeigt */
function einfachesNetz(o, f, ton) {
  const { pos, glatt, idx } = oberflaeche(f, 1);
  for (let t = 0; t < idx.length; t += 3) {
    const [A, B, C] = [pos[idx[t]], pos[idx[t + 1]], pos[idx[t + 2]]];
    if (A[1] < 0 && B[1] < 0 && C[1] < 0) continue;
    _a.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).cross(_b.set(C[0] - A[0], C[1] - A[1], C[2] - A[2])).normalize();
    const ax = Math.abs(_a.x), ay = Math.abs(_a.y), az = Math.abs(_a.z);
    const base = o.pos.length / 3;
    for (let k = 0; k < 3; k++) {
      const p = pos[idx[t + k]], g = glatt[idx[t + k]];
      _n.set(_a.x + 0.8 * g[0], _a.y + 0.8 * g[1], _a.z + 0.8 * g[2]).normalize();
      o.pos.push(...p);
      o.nrm.push(_n.x, _n.y, _n.z);
      if (ay >= ax && ay >= az) o.uv.push(p[0] / KACHEL, p[2] / KACHEL);
      else if (ax >= az) o.uv.push(p[2] / KACHEL, p[1] / KACHEL);
      else o.uv.push(p[0] / KACHEL, p[1] / KACHEL);
      const h = ton * (0.72 + 0.28 * weich(p[1], 0, 0.45));
      o.col.push(h, h * 0.99, h * 0.97);
    }
    o.idx.push(base, base + 1, base + 2);
  }
}

/** Steinchen am Fuß (nur Zier, höchstens 13 cm hoch) */
function steinchen(o, f, u, ton) {
  const { e, idx } = kugel(0);
  const n = 9 + Math.floor(u() * 8);
  for (let k = 0; k < n; k++) {
    const a = u() * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
    // wo die Hülle in dieser Richtung knapp über dem Boden aufhört
    let l = 1e9;
    for (const p of f.ebenen) {
      const c = p[0] * cx + p[2] * cz;
      if (c > 1e-3) l = Math.min(l, (p[3] - p[1] * (0.06 - f.mitte[1])) / c);
    }
    const g = 0.035 + 0.085 * u() * u(), weg = l + g * (4 * u() * u() - 0.2);
    const x = f.mitte[0] + cx * weg, z = f.mitte[2] + cz * weg;
    const sx = g * (0.8 + 0.6 * u()), sy = g * (0.45 + 0.4 * u()), sz = g * (0.8 + 0.6 * u()), s = u() * 99;
    const base = o.pos.length / 3, hell = ton * (0.72 + 0.3 * u());
    for (const [vx, vy, vz] of e) {
      const b = 0.75 + 0.5 * streu(Math.round(vx * 9 + s), Math.round(vy * 9), Math.round(vz * 9));
      o.pos.push(x + vx * sx * b, sy * 0.45 + vy * sy * b, z + vz * sz * b);
      o.nrm.push(vx, vy, vz);
      o.uv.push(0, 0);
      o.col.push(hell, hell * 0.98, hell * 0.94);
    }
    for (const i of idx) o.idx.push(base + i);
  }
}

/** Stein von drei Seiten bemalt (nach der Lage in der Welt), oben etwas Moos */
function steinMaterial(T) {
  const m = new THREE.MeshStandardMaterial({ name: 'kalkfels', vertexColors: true, roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uFelsDiff: { value: T.diff }, uFelsNor: { value: T.nor }, uFelsArm: { value: T.arm } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFelsP;\nvarying vec3 vFelsN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFelsP = position;\n  vFelsN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uFelsDiff;
uniform sampler2D uFelsNor;
uniform sampler2D uFelsArm;
varying vec3 vFelsP;
varying vec3 vFelsN;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  vec3 felsN = normalize(vFelsN);
  vec3 felsW = pow(abs(felsN), vec3(5.0));
  felsW /= felsW.x + felsW.y + felsW.z;
  vec3 felsP = vFelsP / ${KACHEL.toFixed(2)};
  vec3 felsC = texture2D(uFelsDiff, felsP.zy).rgb * felsW.x + texture2D(uFelsDiff, felsP.xz).rgb * felsW.y + texture2D(uFelsDiff, felsP.xy).rgb * felsW.z;
  float moos = smoothstep(0.5, 0.88, felsN.y) * smoothstep(0.42, 0.7, texture2D(uFelsArm, felsP.xz * 0.7).b);
  felsC = mix(felsC, vec3(0.115, 0.135, 0.045) * (0.5 + 1.7 * felsC.g), moos * 0.8);
  diffuseColor.rgb *= felsC;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 tx = texture2D(uFelsNor, felsP.zy).xyz * 2.0 - 1.0, ty = texture2D(uFelsNor, felsP.xz).xyz * 2.0 - 1.0, tz = texture2D(uFelsNor, felsP.xy).xyz * 2.0 - 1.0;
    tx = vec3(tx.xy + felsN.zy, abs(tx.z) * felsN.x);
    ty = vec3(ty.xy + felsN.xz, abs(ty.z) * felsN.y);
    tz = vec3(tz.xy + felsN.xy, abs(tz.z) * felsN.z);
    normal = normalize((viewMatrix * vec4(tx.zyx * felsW.x + ty.xzy * felsW.y + tz * felsW.z, 0.0)).xyz);
  }`);
  };
  m.customProgramCacheKey = () => 'kalkfels';
  shadeMaterial(m);
  return m;
}

/** list: [[x, z, Breite, Höhe, Tiefe, Drehung]] */
export function buildRocks(arena, list) {
  // so stand der gemeinsame Zufallsgenerator bis 24.12.2026 beim ersten Felsen: die Felsen bleiben, wie sie waren
  const r = seeded(384777684);
  const T = arena.assets.textures.kalkfels;
  const felsen = [];
  for (const [x, z, w, h, d, yaw = 0] of list) {
    const ton = 0.92 + 0.16 * r(), sink = h * 0.22;
    const pts = ecken(r, x, z, w, h, d, yaw, sink);
    const c = arena.physics.addHull?.(pts, 'stone');
    if (c) arena._collider(c);
    const mitte = [x, h * 0.5 - sink, z];
    const alle = ebenen(pts, mitte);
    // Der Panzer zerdrückt ihn (breakables.js); die Ecken dazu kommen mit den Netzen der Grafikstufen
    let ding = null;
    if (arena.map?.tanks) {
      let hx = 0, hz = 0, top = 0;
      for (let i = 0; i < pts.length; i += 3) {
        hx = Math.max(hx, Math.abs(pts[i] - x));
        top = Math.max(top, pts[i + 1]);
        hz = Math.max(hz, Math.abs(pts[i + 2] - z));
      }
      ding = arena.breakables.add({ kind: 'fels', x, z, hx, hz, h: top, y: 0, colliders: c ? [c] : [], parts: [] });
    }
    felsen.push({ x, z, w, h, d, yaw, ton, mitte, nr: felsen.length, ebenen: alle, grob: grob(alle), ding });
  }

  const einfach = new THREE.MeshStandardMaterial({ name: 'rock', map: T.diff, normalMap: T.nor, vertexColors: true, roughness: 0.93, metalness: 0 });
  const fein = steinMaterial(T);
  arena.materials.push(einfach, fein);
  const netze = {};
  const bauen = (art) => {
    const vorher = new Set(arena.group.children);
    const G = new Gebiete(arena, { rock: art === 'einfach' ? einfach : fein });
    const u = seeded(77), stellen = [];
    for (const f of felsen) {
      const o = G.at(f.x, f.z, 'rock');
      const from = o.pos.length / 3;
      if (art === 'einfach') einfachesNetz(o, f, f.ton);
      else {
        feinesNetz(o, f, art === 'mittel' ? 4 : art === 'fein' ? 7 : 10, f.ton);
        steinchen(o, f, u, f.ton);
      }
      if (f.ding) stellen.push([f.ding, o, from, o.pos.length / 3]);
    }
    G.build();
    for (const [ding, o, from, to] of stellen) arena.breakables.nachtragen(ding, { mesh: o.mesh, from, to });
    return arena.group.children.filter((m) => !vorher.has(m));
  };
  arena.onDetail((level) => {
    const soll = level >= 4 ? 'ultra' : level === 3 ? 'fein' : level === 2 ? 'mittel' : 'einfach';
    netze[soll] ||= bauen(soll);
    for (const [art, l] of Object.entries(netze)) for (const m of l) m.visible = art === soll;
  });
}
