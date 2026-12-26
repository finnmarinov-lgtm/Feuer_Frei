import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { SURFACE_SETS, applySurfaces } from '../weapons/surfaces.js';

const BASE = import.meta.env.BASE_URL + 'assets/';

// Nur was das Spiel wirklich nutzt (ohne Bilder, die ein Modell selbst mitbringt). Texturen: Ordner unter
// assets/textures mit diff.jpg, nor.jpg und arm.jpg; Modelle: assets/models/<Name>.glb
const PAKETE = {
  waffen: { models: ['wolf', 'luchs', 'falke', 'keiler', 'adler', 'natter', 'kobra', 'karambit', 'butterfly', 'nashorn', 'habicht', 'he', 'flash', 'smoke', 'brand'] },
  spiel: { models: ['target', 'props', 'soldier', 'ammo'] },
  geraet: { models: ['hornisse', 'f22', 'bomber', 'atombombe', 'drohne', 'heli', 'panzer', 'transport', 'chute'] },
  arena: { textures: ['sandy_gravel_02', 'sandstone_blocks_08', 'patterned_clay_plaster', 'concrete_floor_worn_001', 'rusty_corrugated_iron', 'arenen/kasten', 'arenen/blatt', 'arenen/backstein', 'arenen/beton', 'arenen/kiste'] },
  boden: { textures: ['gras', 'trocken', 'weg', 'pflaster'], bilder: ['boden/nah.jpg', 'pflaster/platten.png', 'wiese/kraut.webp'] },
  baeume: { models: ['baeume'], textures: ['baeume'] },
  buesche: { models: ['buesche'], textures: ['kalkfels'] },
  haeuser: { textures: ['putz', 'bruch', 'quader', 'ziegel', 'bretter', 'blech', 'fliesen', 'blatt'].map((n) => `haeuser/${n}`) },
  landschaft: { models: [], textures: [] },
  himmel: { models: [], textures: [] },
  effekte: { models: [], textures: [] },
};
export const TEXTURE_SETS = Object.values(PAKETE).flatMap((p) => p.textures || []);
export const MODELS = Object.values(PAKETE).flatMap((p) => p.models || []);
// einzelne Bilder unter assets/textures, unverändert in assets.bilder[<Pfad>] (Laubbilder mit Alpha, Bilder mit Werten)
export const BILDER = Object.values(PAKETE).flatMap((p) => p.bilder || []);

// Feinere Fassungen einzelner Texturen: '<Ordner>/<diff|nor|arm>' -> Datei <diff|nor|arm>_fein.jpg im selben Ordner, ab
// dieser Grafikstufe (3 hoch, 4 Ultra). Sie werden erst geladen, wenn jemand die Stufe einstellt (refine).
const FEIN = {
  'baeume/diff': 3,
  'baeume/nor': 3,
  'haeuser/putz/diff': 3,
  'haeuser/putz/nor': 3,
  'haeuser/bruch/diff': 3,
  'haeuser/bruch/nor': 3,
  'haeuser/ziegel/diff': 3,
  'haeuser/ziegel/nor': 3,
  'haeuser/blatt/diff': 3,
  'haeuser/blatt/nor': 3,
  'pflaster/diff': 3,
  'arenen/kasten/diff': 3,
  'arenen/kasten/nor': 3,
  'arenen/blatt/diff': 3,
  'arenen/blatt/nor': 3,
  'arenen/beton/diff': 3,
  'arenen/beton/nor': 3,
  'arenen/kiste/diff': 3,
  'arenen/kiste/nor': 3,
};

// Endung der Bilder: Texturen der Häuser und Arenen sind WebP (halb so groß, das Blatt mit den Bauteilen hat Alpha)
const endung = (id) => (/^(haeuser|arenen)\//.test(id) ? 'webp' : 'jpg');

/**
 * Texturen passend zur Grafikstufe: ab Hoch bzw. Ultra die feinen Fassungen nachladen und in dieselbe Textur einsetzen
 * (alle Materialien zeigen sie dann von selbst), darunter wieder die kleinen. Schwache Rechner laden sie nie.
 */
export async function refine(assets, level) {
  assets.fine ||= new Map();
  const loader = new THREE.ImageLoader();
  await Promise.all(Object.entries(FEIN).map(async ([key, from]) => {
    const cut = key.lastIndexOf('/');
    const id = key.slice(0, cut), kind = key.slice(cut + 1);
    const t = assets.textures[id]?.[kind];
    if (!t) return;
    let f = assets.fine.get(key);
    if (!f) assets.fine.set(key, (f = { small: t.image, big: null, on: false, want: false }));
    f.want = level >= from;
    if (f.want && !f.big) f.big = await loader.loadAsync(`${BASE}textures/${id}/${kind}_fein.${endung(id)}`).catch(() => null);
    if (f.want === f.on || (f.want && !f.big)) return;
    f.on = f.want;
    // andere Größe: alte Textur auf der Grafikkarte erst freigeben
    t.dispose();
    t.image = f.on ? f.big : f.small;
    t.needsUpdate = true;
  }));
}

export async function loadAssets(renderer, onProgress) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress?.(loaded / total);
  const texLoader = new THREE.TextureLoader(manager);
  const gltfLoader = new GLTFLoader(manager);
  const hdrLoader = new HDRLoader(manager);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const tex = (url, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });

  const textures = {};
  const jobs = [];
  for (const id of TEXTURE_SETS) {
    const dir = `${BASE}textures/${id}/`;
    const e = endung(id);
    jobs.push(Promise.all([tex(`${dir}diff.${e}`, true), tex(`${dir}nor.${e}`, false), tex(`${dir}arm.${e}`, false)])
      .then(([diff, nor, arm]) => { textures[id] = { diff, nor, arm }; }));
  }

  // gemeinsame Oberflächen der Waffen (siehe weapons/surfaces.js): Werte statt Farben, also ohne
  // Farbraum; flipY wie bei glTF, weil die Textur-Koordinaten aus Blender kommen
  const surfaces = {};
  const surfaceTex = (url) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.flipY = false;
    t.anisotropy = Math.min(4, aniso);
    return t;
  });
  for (const id of SURFACE_SETS) {
    const dir = `${BASE}textures/waffen/${id}/`;
    jobs.push(Promise.all(['col', 'arm', 'nor'].map((k) => surfaceTex(`${dir}${k}.jpg`)))
      .then(([col, arm, nor]) => { surfaces[id] = { col, arm, nor }; }));
  }

  const bilder = {};
  const imgLoader = new THREE.ImageLoader(manager);
  for (const id of BILDER) jobs.push(imgLoader.loadAsync(`${BASE}textures/${id}`).then((i) => { bilder[id] = i; }));

  const models = {};
  for (const name of MODELS) {
    jobs.push(gltfLoader.loadAsync(`${BASE}models/${name}.glb`).then((g) => { models[name] = g.scene; }));
  }
  let sky = null;
  jobs.push(hdrLoader.loadAsync(`${BASE}hdri/sky.hdr`).then((t) => {
    t.mapping = THREE.EquirectangularReflectionMapping;
    sky = t;
  }));

  await Promise.all(jobs);
  applySurfaces(models, surfaces);
  return { textures, models, bilder, sky };
}

/**
 * Den HDR-Himmel einmal durchgehen: sun = Richtung der hellsten Stelle (Sonne), mean = mittlere
 * Helligkeit (Farbe), dir = je Farbkanal, aus welcher Richtung wie viel kommt. mean und dir zusammen
 * sind das Umgebungslicht als grobe Näherung (Kugelfunktionen erster Ordnung): Licht auf eine Fläche
 * mit Normale n = mean + dir · n. Die Sonnenscheibe selbst ist dafür viel zu hell (die Gegenseite würde
 * dunkler als schwarz): Was über SUN_LIMIT liegt, zählt extra als glare (Licht · max(0, n · sun)).
 */
const SUN_LIMIT = 4;
export function readSky(hdr, turn = 0) {
  const { width, height, data } = hdr.image;
  const half = hdr.type === THREE.HalfFloatType;
  const f = half ? THREE.DataUtils.fromHalfFloat : (v) => v;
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
      const i = (y * width + x) * 4;
      let c0 = f(data[i]), c1 = f(data[i + 1]), c2 = f(data[i + 2]);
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
