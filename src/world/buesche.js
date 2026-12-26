import * as THREE from 'three';
import { laubMaterial, laubSchatten, laubStufe, laubTextur } from './laub.js';
import { windMaterial } from './wind.js';
import { seeded } from './zufall.js';

// Büsche der Insel. Sie halten weder Kugeln noch Spieler auf, verdecken aber die Sicht: wer darin hockt, ist von weitem
// nicht zu sehen. Größe, Lage und Dichte müssen deshalb auf jeder Grafikstufe gleich sein.
//
// Seit 25.12.2026 aus Blender (blender/buesche.py): acht Pflanzen der Macchia als Blätterbild (Zweige Blatt für Blatt
// gebaut und gerendert) und drei Formen in zwei Wuchsarten, bei denen die Zweige aus der Mitte nach außen und oben
// wachsen. Jede Form gibt es in drei Feinheiten mit demselben Umriss. Gezeichnet werden alle Büsche einer Form mit einem
// Aufruf je Feinheit (InstancedMesh); welche Pflanze es ist, steht als Spalte des Blätterbilds an jedem Busch (aArt).
// Im Innern steckt ein dunkler Kern: Er verdeckt, was hinter dem Busch steht. Von innen ist er unsichtbar, deshalb
// sieht man aus dem Busch heraus.

const ORT = `${import.meta.env.BASE_URL}assets/textures/buesche/`;
const SPALTEN = 8;
const MASTIX = 0, MYRTE = 1, ZISTROSE = 2, ERDBEERBAUM = 3, LORBEER = 4, ROSMARIN = 5, GINSTER = 6, OLEANDER = 7;
const FORMEN = ['rund', 'hecke', 'hoch'];
// halbe Breite, halbe Tiefe und Höhe (m) bei Größe 1, wie in blender/buesche.py
const MASSE = [[1.05, 1.05, 1.25], [1.6, 0.9, 1.15], [0.85, 0.85, 1.75]];
const FEINHEIT = ['nah', 'mittel', 'fern'];
// aufrechter Wuchs (b), die anderen wachsen locker (a)
const STRAFF = new Set([ROSMARIN, GINSTER, OLEANDER]);
// Aufhellung der dunkelgrünen Arten: im Schatten sollen sie grün bleiben
const HELL = [1.3, 1.34, 1.02, 1.22, 1.24, 1.1, 1.06, 1.06];
// was wo wächst (mehrfach genannt = häufiger)
const GEGEND = {
  dorf: [OLEANDER, OLEANDER, LORBEER, LORBEER, MYRTE, ROSMARIN, GINSTER],
  wald: [MASTIX, MASTIX, MYRTE, ERDBEERBAUM, ERDBEERBAUM, LORBEER, ZISTROSE],
  kueste: [MASTIX, MASTIX, ROSMARIN, ROSMARIN, ZISTROSE, GINSTER, MYRTE],
  feld: [MASTIX, ZISTROSE, GINSTER, GINSTER, LORBEER, MYRTE, ERDBEERBAUM, ROSMARIN],
};

// je Grafikstufe: bis zu welcher Entfernung (m) die nahe und die mittlere Feinheit gezeigt wird
const GRENZEN = [[0, 13], [0, 17], [0, 34], [19, 60], [32, 100]];
// so weit (m) muss man über eine Grenze hinaus sein, damit ein Busch die Feinheit wechselt
const RESERVE = 0.8;

// Zellen des Blätterbilds: v vom Fuß zur Spitze (0 ist oben), dazu die Höhe eines Bildpunkts als Rand
const ZELLEN = [[0.5, 0.0015], [0.7344, 0.502], [0.9688, 0.7364]];
const U0 = 1.5 / 2048, U1 = 1 / SPALTEN - 1.5 / 2048;

// Ausschlag im Wind (aWind: x Triebspitze, y Zufall je Karte, z und w halbe Breite und Tiefe des Buschs durch 2). Steht die
// Kamera im Busch, fallen dort gut die Hälfte der Karten weg: Wer sich versteckt, sieht hinaus, alle anderen sehen den
// Busch ganz (der Schatten auch, dort steht die Kamera in der Sonne)
const WIND_LAUB = {
  pars: `attribute float aArt;
attribute vec4 aWind;
float buschWind(inout vec3 t) {
  #ifdef USE_INSTANCING
  vec3 k = cameraPosition - instanceMatrix[3].xyz;
  vec2 q = vec2(dot(k, instanceMatrix[0].xyz) / dot(instanceMatrix[0], instanceMatrix[0]), dot(k, instanceMatrix[2].xyz) / dot(instanceMatrix[2], instanceMatrix[2]));
  float drin = (1.0 - smoothstep(0.75, 1.05, length(q / (2.0 * aWind.zw)))) * step(k.y, 2.4);
  if (aWind.y < 0.6 * drin) t = vec3(0.0);
  #endif
  return 0.045 * smoothstep(0.1, 1.6, position.y) + 0.05 * aWind.x;
}`,
  flex: 'buschWind(transformed)',
  phase: 'aWind.y',
};
const WIND_HOLZ = { pars: 'attribute float aArt;', flex: '(0.045 * smoothstep(0.1, 1.6, position.y))' };

// ---------- Bilder ----------
// Beide Bilder bleiben über einen Kartenwechsel hinweg dieselben Texturen. Bis die Dateien da sind, ist das Blätterbild
// leer (Alpha 0) und das Relief flach; so muss kein Shader neu übersetzt werden, wenn sie ankommen.
const laden = (datei) => {
  const b = new Image();
  b.src = ORT + datei;
  return b.decode().then(() => b);
};
const BILD = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
const eben = document.createElement('canvas');
eben.width = eben.height = 1;
eben.getContext('2d').fillStyle = '#8080ff';
eben.getContext('2d').fillRect(0, 0, 1, 1);
const RELIEF = new THREE.Texture(eben);
RELIEF.flipY = false;
RELIEF.minFilter = THREE.LinearMipmapLinearFilter;
let farbe = null, stand = '', relief = null;

/** Blätterbild passend zur Grafikstufe einsetzen: ganz oben 2048 x 1024, auf schwachen Stufen die Hälfte ohne Relief */
async function bilder(arena, level) {
  const soll = level <= 1 ? 'halb' : 'ganz';
  if (stand !== soll) {
    stand = soll;
    const bild = await (farbe ||= laden('farbe.webp'));
    if (stand !== soll) return;
    const t = laubTextur(bild, { halb: soll === 'halb' });
    BILD.dispose();
    BILD.copy(t);
    BILD.mipmaps = t.mipmaps;
    BILD.needsUpdate = true;
    // feste Schatten noch einmal zeichnen: ohne Bild hatten die Büsche keine Blätter
    arena.breakables.shadowDirty = true;
  }
  if (level < 2 || relief) return;
  relief = await laden('nor.webp');
  RELIEF.dispose();
  RELIEF.image = relief;
  RELIEF.generateMipmaps = true;
  RELIEF.anisotropy = 4;
  RELIEF.needsUpdate = true;
}

// ---------- Material ----------
/** die Pflanzenart je Busch: verschiebt das Blätterbild um ganze Spalten */
function artSpalte(m) {
  const vorher = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    vorher.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
  #ifdef USE_MAP
  vMapUv.x += aArt;
  #endif
  #ifdef USE_NORMALMAP
  vNormalMapUv.x += aArt;
  #endif`);
    // Blätter spiegeln den Himmel kaum: sonst liegt auf allem, was man flach ansieht, ein grauer Schleier
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  material.specularF90 = 0.25;
  material.specularColor *= 0.6;`);
  };
  m.customProgramCacheKey = () => `${key}/art`;
  m.userData.simple = { ...m.userData.simple, uv: 'uv + vec2(aArt, 0.0)' };
  return m;
}

// ---------- Geometrie ----------
// Anteil der Zweige, die gezeichnet werden (rund, Hecke, hoch): volle Büsche verdeckten eine hockende Figur fast ganz
const DICHTE = [0.85, 0.72, 0.55];
// ganz nah (ab Hoch) sind es mehr und feinere Zweige: dort stärker auslichten, damit auf jeder Stufe gleich viel zu sehen ist
const DICHTE_NAH = [0.76, 0.71, 0.4];

/**
 * Aus den Zweigkarten (buesche.glb: ein Punkt je Karte mit Spitze, Seite, Biegung und den Normalen der vier Ecken) ein
 * Netz spannen. reihen: Ecken längs; 3 = in der Mitte gebogen, nur von nahem.
 */
function aufspannen(punkte, reihen, form, dichte) {
  const [halbB, halbT] = MASSE[form];
  const a = punkte.geometry.attributes;
  const F = a.position.array, S = a._spitze.array, Q = a._seite.array, K = a._art.array;
  const N = [a._n0.array, a._n1.array, a._n2.array, a._n3.array];
  // Zweige von außen nach innen: Was vorn liegt, wird zuerst gezeichnet, und dahinter muss kaum noch etwas gerechnet werden
  const hoehe = MASSE[form][2], reihe = Array.from({ length: a.position.count }, (_, k) => {
    const m = [0, 1, 2].map((q) => F[k * 3 + q] + (S[k * 4 + q] / 32767) * 0.6);
    return [Math.hypot(m[0] / halbB, (m[1] / hoehe - 0.35) * 1.3, m[2] / halbT), k];
  }).sort((p, q) => q[0] - p[0]).map((p) => p[1])
    // innen ausgelichtet, damit man eine Figur im Busch noch so gut erkennt wie früher (gemessen, siehe DICHTE)
    .filter((_, k, alle) => (k * 0.618034) % 1 >= 2 * (1 - dichte) * (k / alle.length));
  const n = reihe.length, ecken = n * reihen * 2;
  const pos = new Float32Array(ecken * 3), nor = new Int8Array(ecken * 4), uv = new Uint16Array(ecken * 2);
  const col = new Float32Array(ecken * 3), wind = new Uint8Array(ecken * 4), idx = new Uint16Array(n * (reihen - 1) * 6);
  for (let z = 0, v = 0, i = 0; z < n; z++) {
    const k = reihe[z];
    const k3 = k * 3, k4 = k * 4;
    const zelle = K[k4] & 3, spiegel = K[k4] >> 2;
    const [v0, v1] = ZELLEN[zelle];
    const dx = S[k4] / 32767, dy = S[k4 + 1] / 32767, dz = S[k4 + 2] / 32767, breit = S[k4 + 3] / 32767;
    const sx = Q[k4] / 127, sy = Q[k4 + 1] / 127, sz = Q[k4 + 2] / 127, bieg = (Q[k4 + 3] / 127) * 0.25;
    // Normale der Karte (Seite x Länge), dorthin wölbt sie sich
    const l = Math.hypot(dx, dy, dz) || 1;
    const nx = (sy * dz - sz * dy) / l, ny = (sz * dx - sx * dz) / l, nz = (sx * dy - sy * dx) / l;
    // jede Karte etwas heller oder dunkler, gelber oder bläulicher
    const hell = 0.86 + 0.3 * (K[k4 + 2] / 255), warm = K[k4 + 3] / 255 - 0.5;
    for (let j = 0; j < reihen; j++) {
      const t = j / (reihen - 1), b = bieg * 4 * t * (1 - t);
      for (let q = 0; q < 2; q++, v++) {
        const h = (q - 0.5) * breit;
        pos[v * 3] = F[k3] + dx * t + sx * h + nx * b;
        pos[v * 3 + 1] = F[k3 + 1] + dy * t + sy * h + ny * b;
        pos[v * 3 + 2] = F[k3 + 2] + dz * t + sz * h + nz * b;
        const u = N[q], o = N[2 + q];
        for (let c = 0; c < 3; c++) nor[v * 4 + c] = u[k4 + c] * (1 - t) + o[k4 + c] * t;
        const ao = (hell * (u[k4 + 3] * (1 - t) + o[k4 + 3] * t)) / 127;
        col[v * 3] = ao * (1 + 0.16 * warm);
        col[v * 3 + 1] = ao;
        col[v * 3 + 2] = ao * (1 - 0.2 * warm);
        uv[v * 2] = 65535 * (q === spiegel ? U0 : U1);
        uv[v * 2 + 1] = 65535 * (v0 + (v1 - v0) * t);
        wind[v * 4] = 255 * t * (zelle === 2 ? 0.3 : 1);
        wind[v * 4 + 1] = K[k4 + 1];
        wind[v * 4 + 2] = 127.5 * halbB;
        wind[v * 4 + 3] = 127.5 * halbT;
      }
      if (j) {
        idx.set([v - 4, v - 3, v - 1, v - 4, v - 1, v - 2], i);
        i += 6;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aWind', new THREE.BufferAttribute(wind, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** dieselben Ecken, aber eigene Geometrie (jede Feinheit hat ihre eigene Liste der Arten) */
function teilen(vorlage) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(vorlage.attributes)) g.setAttribute(name, a);
  g.setIndex(vorlage.index);
  return g;
}

// ---------- Verteilen ----------
const streu = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** welche Pflanze hier wächst: in Gruppen meist dieselbe */
function artFuer(x, z, form, u) {
  const liste = Math.hypot(x, z) > 82 ? GEGEND.kueste : z < -44 || (x < -46 && z < -8) ? GEGEND.wald
    : Math.abs(x) < 40 && z > -34 && z < 30 ? GEGEND.dorf : GEGEND.feld;
  const h = u < 0.68 ? streu(Math.floor(x / 13), Math.floor(z / 13)) : (u - 0.68) / 0.32;
  const art = liste[Math.min(liste.length - 1, Math.floor(h * liste.length))];
  // so hoch wie ein Mensch werden Rosmarin und Zistrose nicht
  if (form === 2) return art === ROSMARIN ? GINSTER : art === ZISTROSE ? ERDBEERBAUM : art;
  return art;
}

/**
 * Drehung eines Buschs aus dem gemeinsamen Zufall. Verbraucht genau so viele Zufallszahlen wie die Büsche aus Blattkarten
 * bis 24.12.2026: So bleiben die Drehung der Hecken, die Kugeln für die Sicht der KI und alle Bäume danach, wie sie waren.
 */
function drehungWieBisher(r, kind, w, h, d) {
  const weg = (n) => { for (let i = 0; i < n; i++) r(); };
  const yaw = r() * Math.PI;
  weg(r() < 0.4 ? 2 : 3);
  const ballen = [];
  if (kind === 1) {
    for (let k = 0; k < 5; k++) {
      const hk = h * (0.78 + 0.22 * (1 - Math.abs(k / 4 - 0.5) * 2) + 0.1 * (r() - 0.5));
      weg(2);
      ballen.push([w * (0.36 + 0.08 * r()), hk * 0.52, d * (0.78 + 0.15 * r())]);
    }
  } else if (kind === 2) {
    weg(5);
    ballen.push([w * 0.92, h * 0.3, d * 0.92], [w * 0.74, h * 0.27, d * 0.74], [w * 0.48, h * 0.18, d * 0.48], [w * 0.5, h * 0.24, d * 0.5]);
  } else {
    weg(1);
    ballen.push([w * 0.8, h * 0.4, d * 0.8]);
    for (let k = 0; k < 3; k++) {
      weg(1);
      const q = 0.85 + 0.3 * r();
      weg(1);
      ballen.push([w * 0.54 * q, h * 0.36 * q, d * 0.54 * q]);
    }
    weg(2);
    ballen.push([w * 0.5, h * 0.3, d * 0.5]);
  }
  for (const [rx, ry, rz] of ballen) weg(1 + 8 * Math.max(6, Math.round((rx * ry + rx * rz + ry * rz) * 14)));
  weg(2 * (3 + Math.floor(r() * 2)));
  return yaw;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _blick = new THREE.Vector3();

/**
 * list: [[x, z, Größe, Art]] (Art 0 rund, 1 breit wie eine Hecke, 2 hoch), r: Zufall.
 * Liefert die Büsche als Kugeln { x, y, z, r, h } für die Sicht der KI (flora.js).
 */
export function buildBushes(arena, list, r) {
  const modell = arena.assets.models.buesche;
  const breakables = arena.map?.tanks ? arena.breakables : null;
  // eigener Zufall fürs Aussehen
  const z0 = seeded(2512);
  const bushes = [], buesche = [], gruppen = new Map();
  let neu = true, kamera = null;

  for (const [x, z, s = 1, kind = 0] of list) {
    const [w, d, h] = MASSE[kind].map((v) => v * s);
    const yaw = drehungWieBisher(r, kind, w, h, d);
    const first = bushes.length;
    // für die Sicht der KI: eine Kugel, bei der Hecke zwei
    const parts = kind === 1 ? 2 : 1;
    for (let k = 0; k < parts; k++) {
      const u = parts > 1 ? (k - 0.5) * w * 0.9 : 0;
      const rx = parts > 1 ? w * 0.62 : w;
      bushes.push({ x: x + Math.cos(yaw) * u, y: h * 0.5, z: z + Math.sin(yaw) * u, r: Math.max(rx, d) * 0.92, h });
    }

    const art = artFuer(x, z, kind, z0());
    const name = `${FORMEN[kind]}_${STRAFF.has(art) ? 'b' : 'a'}`;
    let g = gruppen.get(name);
    if (!g) gruppen.set(name, (g = { name, kind, zahl: 0, netze: [] }));
    g.zahl++;
    // Hecken liegen wie bisher, die anderen dürfen sich beliebig drehen
    const dreh = kind === 1 ? -yaw + (z0() < 0.5 ? Math.PI : 0) : z0() * Math.PI * 2;
    const hell = HELL[art] * (0.9 + 0.2 * z0()), warm = (z0() - 0.5) * 0.14;
    const b = {
      x, z, g, art: art / SPALTEN, fein: -1, weit: 0,
      farbe: [hell * (1 + warm), hell, hell * (1 - warm)],
      heil: new THREE.Matrix4().compose(_p.set(x, 0, z), _q.setFromEuler(_e.set(0, dreh, 0)), _s.set(s * (0.94 + 0.12 * z0()), s * (0.95 + 0.1 * z0()), s * (0.94 + 0.12 * z0()))),
      m: null,
    };
    b.m = b.heil;
    buesche.push(b);
    breakables?.add({
      kind: 'bush', x, z, hx: d * 0.6, hz: d * 0.6, h, bush: bushes.slice(first),
      // vom Panzer niedergewalzt: platt, etwas breiter und in Fahrtrichtung umgelegt
      pose: (weg) => {
        b.m = weg ? new THREE.Matrix4().makeTranslation(x, 0, z)
          .multiply(_m.set(1.2, 0.5 * weg.x, 0, 0, 0, 0.2, 0, 0.01, 0, 0.5 * weg.z, 1.2, 0, 0, 0, 0, 1))
          .multiply(_m.makeTranslation(-x, 0, -z)).multiply(b.heil) : b.heil;
        neu = true;
      },
    });
  }

  const laub = laubMaterial({ name: 'busch', map: BILD, licht: 0.5, wind: WIND_LAUB, normalScale: new THREE.Vector2(0.9, 0.9) });
  const holz = new THREE.MeshStandardMaterial({ name: 'buschholz', map: BILD, vertexColors: true, roughness: 0.95, metalness: 0 });
  artSpalte(laub);
  artSpalte(windMaterial(holz, WIND_HOLZ));
  const laubSchatt = artSpalte(laubSchatten(laub));
  const holzSchatt = windMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), WIND_HOLZ);
  arena.materials.push(laub, holz, laubSchatt, holzSchatt);
  arena.textures.push(BILD, RELIEF);
  laubStufe(arena, laub);

  // je Gruppe und Feinheit ein Netz fürs Laub und eins fürs Holz, beide lesen dieselbe Liste der Büsche
  const netz = (g, fein) => {
    const karten = modell.getObjectByName(`${g.name}_${FEINHEIT[fein]}`), kern = modell.getObjectByName(`${g.name}_${FEINHEIT[fein]}_holz`);
    const art = new THREE.InstancedBufferAttribute(new Float32Array(g.zahl), 1);
    const farben = new THREE.InstancedBufferAttribute(new Float32Array(g.zahl * 3), 3);
    const paar = [[aufspannen(karten, fein ? 2 : 3, g.kind, (fein ? DICHTE : DICHTE_NAH)[g.kind]), laub, laubSchatt], [teilen(kern.geometry), holz, holzSchatt]].map(([geo, mat, schatt], i) => {
      geo.setAttribute('aArt', art);
      const m = new THREE.InstancedMesh(geo, mat, g.zahl);
      m.name = i ? 'Insel_buschholz' : 'Insel_busch';
      m.instanceColor = farben;
      m.customDepthMaterial = schatt;
      m.castShadow = m.receiveShadow = true;
      // Die Liste wechselt ständig, aussortiert wird selbst (ordnen). Laub nach allem anderen und das nächste zuerst:
      // Was verdeckt ist, muss dann nicht gezeichnet werden
      m.frustumCulled = false;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200);
      m.renderOrder = i ? 0 : 1 + fein;
      m.count = 0;
      m.visible = false;
      m.matrixAutoUpdate = false;
      m.addEventListener('dispose', () => geo.dispose());
      arena.group.add(m);
      return m;
    });
    paar[1].instanceMatrix = paar[0].instanceMatrix;
    const listen = [paar[0].instanceMatrix, farben, art];
    for (const a of listen) a.setUsage(THREE.DynamicDrawUsage);
    return (g.netze[fein] = { paar, listen, n: 0 });
  };
  for (const g of gruppen.values()) for (const f of [1, 2]) netz(g, f);

  let grenzen = GRENZEN[arena.level], ringsum = 8;
  const letzte = { p: new THREE.Vector3(1e6, 0, 0), v: new THREE.Vector3(), fov: 0 };
  /** Büsche auf die Netze verteilen; alle: fürs Zeichnen fester Schatten überall die mittlere Feinheit */
  const ordnen = (alle = false) => {
    for (const g of gruppen.values()) for (const n of g.netze) if (n) n.n = 0;
    let rand = -1;
    if (!alle) {
      const { p, v } = letzte;
      p.setFromMatrixPosition(kamera.matrixWorld);
      kamera.getWorldDirection(v);
      letzte.fov = kamera.fov;
      // Öffnung bis in die Bildecken, dazu so viel Reserve, wie man sich drehen darf, ohne dass neu sortiert wird
      const t = Math.tan((Math.max(kamera.fov, 60) * Math.PI) / 360);
      rand = Math.cos(Math.min(1.5, Math.atan(t * Math.hypot(1, kamera.aspect || 1.78)) + 0.12));
      for (const b of buesche) b.weit = Math.hypot(b.x - p.x, b.z - p.z, p.y - 0.6);
      buesche.sort((a, b) => a.weit - b.weit);
    }
    for (const b of buesche) {
      let f = 1;
      if (!alle) {
        f = b.weit < grenzen[0] + (b.fein === 0 ? RESERVE : -RESERVE) ? 0 : b.weit < grenzen[1] + (b.fein === 2 ? -RESERVE : RESERVE) ? 1 : 2;
        b.fein = f;
        const { p, v } = letzte;
        if (b.weit > ringsum && (b.x - p.x) * v.x + (0.6 - p.y) * v.y + (b.z - p.z) * v.z + 3 < b.weit * rand) continue;
      }
      const n = b.g.netze[f], i = n.n++;
      b.m.toArray(n.listen[0].array, i * 16);
      n.listen[1].array.set(b.farbe, i * 3);
      n.listen[2].array[i] = b.art;
    }
    for (const g of gruppen.values()) {
      for (const n of g.netze) {
        if (!n) continue;
        for (const m of n.paar) {
          m.count = n.n;
          m.visible = n.n > 0;
        }
        if (!n.n) continue;
        for (const a of n.listen) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, n.n * a.itemSize);
          a.needsUpdate = true;
        }
      }
    }
  };

  arena.onDetail((level) => {
    grenzen = GRENZEN[level];
    // ab Mittel wandern die Schatten mit und brauchen auch die Büsche im Rücken
    ringsum = level >= 2 ? 62 : 8;
    if (level >= 3) for (const g of gruppen.values()) if (!g.netze[0]) netz(g, 0);
    const n = level >= 3 ? RELIEF : null;
    if (laub.normalMap !== n) {
      laub.normalMap = n;
      laub.needsUpdate = true;
    }
    bilder(arena, level).catch((e) => console.warn('Büsche: Bild fehlt', e));
    neu = true;
  });
  arena.onFrame((dt, cam) => {
    kamera = cam;
    if (!neu) {
      _p.setFromMatrixPosition(cam.matrixWorld);
      if (_p.distanceToSquared(letzte.p) < 0.5 && cam.getWorldDirection(_blick).dot(letzte.v) > 0.9962 && Math.abs(cam.fov - letzte.fov) < 2) return;
    }
    neu = false;
    ordnen();
  });
  arena.onBake((an) => {
    if (an) ordnen(true);
    else if (kamera) ordnen();
  });
  return bushes;
}
