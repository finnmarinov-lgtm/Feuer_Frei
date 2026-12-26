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
