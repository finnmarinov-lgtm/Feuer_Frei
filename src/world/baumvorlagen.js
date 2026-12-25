import * as THREE from 'three';
import { laubLichtStufe, laubMaterial, laubSchatten, laubTextur } from './laub.js';
import { BLENDE_FRAG } from './simple.js';
import { windMaterial } from './wind.js';

// Baumvorlagen aus public/assets/models/baeume.glb (blender/baeume.py): je Art zwei verschieden gewachsene Bäume in
// mehreren Feinheitsstufen, benutzt von der Insel (baeume.js) und der Landschaft (landscape.js).
//
// Stamm und Äste stehen als Netz in der Datei, das Laub nur als Liste von Zweigkarten (Ansatz, Richtung, Größe, Feld im
// Blatt-Atlas); hier wird jede Karte zu einem leicht gebogenen Streifen ausgeklappt, eng um das Laub geschnitten
// (durchsichtige Fläche kostet schwache Chips fast so viel wie Laub). Die Normalen einer Karte zeigen von
// der Krone weg statt quer zur Karte: So ist die Krone weich und rund beleuchtet, einzelne Karten sieht man nicht. Wie
// viel Himmel ein Zweig sieht, ist in Blender gerechnet und steckt in der Farbe der Ecken.
//
// Stufen auf der Insel: 0 nah (nur Hoch und Ultra), 1 mittel, 2 Büschel (viele kleine Karten mit Büscheln, auf
// schwachen Rechnern die Nähe), 3 einfach (wenige große Büschel), 4 fern (drei Karten mit dem Bild des ganzen Baums).
// Die Arten der Landschaft haben keine Büschelstufe, ihre einfache Stufe ist auch die letzte vor dem Fernbild.

const URL_NOR = `${import.meta.env.BASE_URL}assets/textures/baeume/zweige_nor.webp`;

// Laub: Helligkeit ganz innen, je Art; Ausschlag der Krone im Wind (m) und Höhe, ab der sie sich wiegt
const ARTEN = {
  olive: { innen: 0.34, wind: 0.07, ab: 1.2 },
  pinie: { innen: 0.27, wind: 0.11, ab: 3 },
  zypresse: { innen: 0.34, wind: 0.2, ab: 1 },
  palme: { innen: 0.5, wind: 0.25, ab: 3 },
  laub: { innen: 0.36, wind: 0.14, ab: 2.5 },
  tanne: { innen: 0.4, wind: 0.2, ab: 3 },
};
// so viel Himmel sieht ein Zweig ganz außen an der Krone
const FREI = 0.62;

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const ggt = (a, b) => (b ? ggt(b, a % b) : a);

const cache = new WeakMap();

/** alle Vorlagen: { arten: { olive: [{ stufen: [{ rinde, laub }, ...], fern, hoehe, breit }, ...] }, ... } */
export function baumVorlagen(assets) {
  const quelle = assets.models.baeume;
  let v = cache.get(quelle);
  if (v) return v;
  const info = quelle.userData;
  const teil = {};
  quelle.traverse((o) => { if (o.geometry) teil[o.name] = o; });
  const arten = {};
  for (const [name, f] of Object.entries(info.fern)) {
    const art = name.replace(/\d+$/, '');
    const wiegen = (y) => ARTEN[art].wind * smooth(ARTEN[art].ab, f.gross * 1.05, y);
    const rinden = [0, 1, 2].map((s) => rindeGeometrie(teil[`${name}_rinde${s}`].geometry, info.mass, wiegen));
    const stufen = [];
    for (let s = 0; teil[`${name}_laub${s}`]; s++) {
      const letzte = !teil[`${name}_laub${s + 1}`];
      stufen.push({
        // Büschel hängen an denselben Ästen wie die mittlere Stufe
        rinde: rinden[letzte ? 2 : Math.min(s, 1)],
        laub: laubGeometrie(teil[`${name}_laub${s}`].geometry, info, wiegen, ARTEN[art].innen, art === 'palme' ? [5, 4, 2][s] : letzte ? 1 : 2),
      });
    }
    (arten[art] ||= []).push({ stufen, fern: fernGeometrie(f, info.fernblatt, wiegen), ...masse(stufen[1].laub) });
  }
  v = { arten, felder: info.felder, blatt: info.blatt, zweige: teil.olive0_laub0.material.map.image, fern: teil.fern.material.map.image, bilder: {} };
  cache.set(quelle, v);
  return v;
}

// Höhe und Breite der Krone (für die Landschaft, die ihre Bäume nach Höhe und Breite plant)
function masse(g) {
  const p = g.attributes.position;
  let hoehe = 0, breit = 0;
  for (let i = 0; i < p.count; i++) {
    hoehe = Math.max(hoehe, p.getY(i));
    breit = Math.max(breit, Math.hypot(p.getX(i), p.getZ(i)));
  }
  return { hoehe, breit: breit * 1.9 };
}

function fertig(pos, nor, uv, col, wind, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aWind', new THREE.BufferAttribute(wind, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  // bleibt für die nächste Karte (landscape.js räumt nur eigene Netze ganz weg)
  g.userData.vorlage = true;
  return g;
}

function rindeGeometrie(q, mass, wiegen) {
  const { position: p, normal: n, _t: t, _a: a } = q.attributes;
  const k = p.count;
  const pos = new Float32Array(k * 3), nor = new Float32Array(k * 3), uv = new Float32Array(k * 2), col = new Float32Array(k * 3), wind = new Float32Array(k * 2);
  for (let i = 0; i < k; i++) {
    const y = p.getY(i) * mass;
    pos.set([p.getX(i) * mass, y, p.getZ(i) * mass], i * 3);
    nor.set([n.getX(i), n.getY(i), n.getZ(i)], i * 3);
    uv.set([t.getX(i) / 32767, t.getY(i) / 2048], i * 2);
    const h = 0.42 + 0.58 * Math.min(1, a.getX(i) / FREI);
    col.set([h, h, h], i * 3);
    wind[i * 2] = wiegen(y);
  }
  return fertig(pos, nor, uv, col, wind, new Uint16Array(q.index.array));
}

function laubGeometrie(q, info, wiegen, innen, teile) {
  const { position: P, _d: D, _f: F, _n: N, _a: A } = q.attributes;
  const [W, H] = info.blatt;
  const n = P.count, reihe = (teile + 1) * 2, k = n * reihe;
  const pos = new Float32Array(k * 3), nor = new Float32Array(k * 3), uv = new Float32Array(k * 2), col = new Float32Array(k * 3), wind = new Float32Array(k * 2);
  const idx = new Uint16Array(n * teile * 6);
  const b = new THREE.Vector3(), d = new THREE.Vector3(), f = new THREE.Vector3(), s = new THREE.Vector3(), h = new THREE.Vector3();
  const p = new THREE.Vector3(), m = new THREE.Vector3();
  const hell = (ao) => innen + (1 - innen) * Math.min(1, ao / 255 / FREI) ** 0.8;
  const ganz = Array.from({ length: teile + 1 }, (_, j) => [j / teile, 0, 1]);
  // Karten quer durch die Krone gemischt: Schwache Stufen lassen einfach die letzten weg (sparen in baumStoffe)
  let sprung = Math.round(n * 0.382) | 1;
  while (ggt(sprung, n) > 1) sprung += 2;
  for (let z = 0, e = 0, o = 0; z < n; z++) {
    const i = (z * sprung) % n;
    b.set(P.getX(i), P.getY(i), P.getZ(i)).multiplyScalar(info.mass);
    d.set(D.getX(i), D.getY(i), D.getZ(i)).normalize();
    f.set(F.getX(i), F.getY(i), F.getZ(i));
    f.addScaledVector(d, -f.dot(d)).normalize();
    s.crossVectors(d, f);
    h.set(N.getX(i), N.getY(i), N.getZ(i));
    const L = A.getW(i) / 50, bogen = D.getW(i), um = F.getW(i) > 0.5, ph = (N.getW(i) + 1) / 2;
    const [fx, fy, fw, fh] = info.felder[A.getZ(i)];
    // Zuschnitt des Felds: je Reihe Höhe, linker und rechter Rand (0 bis 1)
    const schnitt = info.schnitt[A.getZ(i)][teile] || ganz;
    const halb = (L * fw) / fh / 2;
    m.copy(b).addScaledVector(d, L / 2);
    // große Karten umspannen mehr von der Rundung der Krone, sonst stoßen verschieden helle Flächen aneinander
    const rund = Math.min(1.1, 1.5 / L);
    // jede Karte etwas anders getönt, sonst wiederholt sich das Blätterbild sichtbar
    const ton = 0.93 + 0.14 * ((ph * 7.3) % 1), warm = 0.96 + 0.08 * ((ph * 13.7) % 1);
    for (let j = 0; j <= teile; j++) {
      const [t, links, rechts] = schnitt[j];
      const ao = (hell(A.getX(i)) * (1 - t) + hell(A.getY(i)) * t) * ton;
      for (let q2 = 0; q2 < 2; q2++, e++) {
        // gespiegelte Karten haben auch einen gespiegelten Zuschnitt
        const u = (q2 === 1) === um ? links : rechts;
        p.copy(b).addScaledVector(d, L * t).addScaledVector(f, L * bogen * t * t * 0.5).addScaledVector(s, halb * ((um ? 1 - u : u) * 2 - 1));
        pos.set([p.x, p.y, p.z], e * 3);
        wind[e * 2] = wiegen(p.y) + 0.06 * t * L;
        wind[e * 2 + 1] = ph * 0.12;
        uv.set([(fx + 2 + u * (fw - 4)) / W, (fy + 2 + (1 - t) * (fh - 4)) / H], e * 2);
        col.set([ao * warm, ao, ao * (2 - warm)], e * 3);
        p.sub(m).multiplyScalar(rund).add(h).normalize();
        nor.set([p.x, p.y, p.z], e * 3);
      }
    }
    for (let j = 0; j < teile; j++, o += 6) {
      const a = z * reihe + j * 2;
      idx.set([a, a + 1, a + 3, a, a + 3, a + 2], o);
    }
  }
  return fertig(pos, nor, uv, col, wind, idx);
}

/** ganz fern: zwei gekreuzte Karten mit dem Baum von vorn und von der Seite, dazu eine liegende von oben (für den Blick
 *  aus der Luft) */
function fernGeometrie(f, [W, H], wiegen) {
  const pos = [], nor = [], uv = [], col = [], wind = [], idx = [];
  const g = f.gross;
  const karte = ([x, y, w, h], ecke, normale) => {
    const a = pos.length / 3;
    for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = ecke((s - 0.5) * (g * w) / 128, t * g);
      pos.push(...p);
      nor.push(...new THREE.Vector3(...normale(s * 2 - 1, t)).normalize());
      uv.push((x + 1 + s * (w - 2)) / W, (y + 1 + (1 - t) * (h - 2)) / H);
      col.push(1, 1, 1);
      wind.push(wiegen(p[1]), 0);
    }
    idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
  };
  const [vorn, seite, oben] = f.felder;
  karte(vorn, (x, y) => [x, y - 0.012 * g, 0], (x, t) => [x * 0.9, 0.12 + 0.45 * t, 0.3]);
  karte(seite, (x, y) => [0, y - 0.012 * g, -x], (x, t) => [0.3, 0.12 + 0.45 * t, -x * 0.9]);
  karte(oben, (x, y) => [x, f.oben, g / 2 - y], (x, t) => [x * 0.6, 0.9, (0.5 - t) * 1.2]);
  return fertig(...[pos, nor, uv, col, wind].map((l) => new Float32Array(l)), new Uint16Array(idx));
}

// ---------- Texturen und Materialien ----------

/**
 * In den kleinen Mipmaps soll jedes Feld des Atlas so dicht bleiben wie das große Bild: laubTextur gleicht das über das
 * ganze Bild aus, feine Nadeln würden dabei trotzdem dünn und breite Blätter zu dick
 */
function dichteJeFeld(t, felder, teiler) {
  const M = t.mipmaps;
  for (const f of felder) {
    const [x, y, w, h] = f.map((v) => v / teiler);
    const lauf = (m, fn) => {
      const { data, width } = M[m];
      const x1 = (x + w) >> m, y1 = (y + h) >> m;
      let n = 0;
      for (let j = y >> m; j < y1; j++) for (let i = x >> m, k = (j * width + i) * 4 + 3; i < x1; i++, k += 4) n += fn(data, k);
      return n / Math.max(1, (x1 - (x >> m)) * (y1 - (y >> m)));
    };
    const soll = lauf(0, (d, k) => d[k] >= 128);
    for (let m = 1; m < M.length && (w >> m) >= 5; m++) {
      let lo = 0.35, hi = 3;
      for (let k = 0; k < 7; k++) {
        const mid = (lo + hi) / 2;
        if (lauf(m, (d, i) => d[i] * mid >= 128) < soll) lo = mid;
        else hi = mid;
      }
      const f1 = (lo + hi) / 2;
      lauf(m, (d, i) => { d[i] = Math.min(255, d[i] * f1); return 0; });
    }
  }
  t.needsUpdate = true;
  return t;
}

/** Blatt-Atlas ('zweige') oder Bild der ganzen Bäume ('fern'), klein für schwache Stufen; einmal gerechnet */
export function baumTextur(v, name, klein) {
  const key = name + (klein ? 1 : 0);
  if (v.bilder[key]) return v.bilder[key];
  const t = laubTextur(v[name], { halb: klein, aniso: klein ? 2 : 8 });
  if (name === 'zweige') dichteJeFeld(t, v.felder, klein ? 2 : 1);
  return (v.bilder[key] = t);
}

export const WIND_BAUM = {
  pars: 'attribute vec2 aWind;',
  flex: 'aWind.x',
  phase: 'aWind.y',
  // umgefahrene Bäume: Zweige, die im Boden steckten, liegen platt darauf
  plus: 'vec3(0.0, instanceMatrix[1].y < 0.8 * length(instanceMatrix[1].xyz) ? max(0.0, 0.06 + 0.25 * fract(aWind.y * 57.0) - (modelMatrix * windP).y) : 0.0, 0.0)',
};

/** Blattglanz dämpfen (an der abgewandten Seite einer Krone spiegelt sich sonst der halbe Himmel, das Laub wirkt weiß)
 *  und Stufen weich überblenden: aBlende 0 = ganz da, sonst Anteil beim Kommen (+) oder Gehen (-); simple.js macht
 *  dasselbe für "Sehr niedrig". Das Blätterbild wird etwas schärfer gelesen als üblich, sonst verschwimmen Nadeln früh. */
function laubZusatz(m) {
  const vorher = m.onBeforeCompile;
  const key = `${m.customProgramCacheKey()}/baum`;
  m.onBeforeCompile = (sh, r) => {
    vorher.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBlende;\nvarying float vBlende;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBlende = aBlende;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBlende;')
      .replace('#include <map_fragment>', `${THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -0.5 )')}
  ${BLENDE_FRAG}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  material.specularColorBlended *= 0.4;
  material.specularF90 = 0.04;`);
  };
  m.customProgramCacheKey = () => key;
  m.userData.simple = { ...m.userData.simple, blende: 'aBlende' };
  return m;
}

/**
 * Materialien für Bäume: laub (Zweige), fern (Bild des ganzen Baums), rinde, dazu die Schatten mit Blattlücken.
 * stufe(level) stellt Bildgröße, Relief und weiche Ränder passend zur Grafikstufe ein.
 */
export function baumStoffe(assets) {
  const v = baumVorlagen(assets);
  const { diff, nor } = assets.textures.baeume;
  const laub = laubZusatz(laubMaterial({ name: 'Baumlaub', map: baumTextur(v, 'zweige', true), licht: 0.6, wind: WIND_BAUM, roughness: 0.7 }));
  const fern = laubZusatz(laubMaterial({ name: 'Baum fern', map: baumTextur(v, 'fern', false), licht: 0.45, wind: WIND_BAUM, roughness: 0.8 }));
  const rinde = windMaterial(new THREE.MeshStandardMaterial({ name: 'Baumrinde', map: diff, vertexColors: true, roughness: 0.94, metalness: 0 }), WIND_BAUM);
  const S = { laub, fern, rinde, laubSchatten: laubSchatten(laub), fernSchatten: laubSchatten(fern) };
  let jetzt = -1;
  S.stufe = (level) => {
    jetzt = level;
    const map = baumTextur(v, 'zweige', level < 2);
    // Pinien stehen im Wald dicht hintereinander: auf schwachen Stufen ein Fünftel weniger große Büschel
    for (const { stufen } of v.arten.pinie) {
      const g = stufen.at(-1).laub;
      g.setDrawRange(0, level < 2 ? Math.floor((g.index.count / 6) * 0.8) * 6 : Infinity);
    }
    const setze = (m, was) => {
      let neu = false;
      for (const [k, w] of Object.entries(was)) {
        if (m[k] === w) continue;
        neu ||= !m[k] !== !w || k === 'alphaToCoverage';
        m[k] = w;
      }
      if (neu) m.needsUpdate = true;
    };
    setze(laub, { map, alphaToCoverage: level >= 2 });
    setze(fern, { alphaToCoverage: level >= 2 });
    S.laubSchatten.map = map;
    laubLichtStufe(laub, level);
    laubLichtStufe(fern, level);
    setze(rinde, { normalMap: level >= 2 ? nor : null });
    rinde.normalScale.setScalar(1.1);
    // Relief der Blätter nur auf Hoch und Ultra, erst dann wird es geladen
    if (level < 3) setze(laub, { normalMap: null });
    else if (v.bilder.nor) setze(laub, { normalMap: v.bilder.nor });
    else {
      new THREE.TextureLoader().loadAsync(URL_NOR).then((t) => {
        t.flipY = false;
        t.anisotropy = 4;
        v.bilder.nor = t;
        if (jetzt >= 3) setze(laub, { normalMap: t });
      }).catch(() => 0);
    }
    laub.normalScale.set(0.75, -0.75);
  };
  return S;
}
