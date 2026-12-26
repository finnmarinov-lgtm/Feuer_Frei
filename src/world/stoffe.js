import * as THREE from 'three';
import { T } from './parts.js';
import { KACHEL, PFLASTER, grasBoden, kaiBoden, pflasterBoden } from './boden.js';
import { KORN, MOLE } from './kai.js';

// Stoffe der Arena: aus welcher Textur, wie groß gekachelt, welcher Klang bei Schritten und Treffern (MATS), und wie
// das Material dazu aussieht. Kästen in den Karten nennen nur den Schlüssel (mat: 'plaster') und einen Farbton (tint).

export const MATS = {
  ground: { tex: 'sandy_gravel_02', tile: 3.0, surface: 'sand' },
  // Boden der Insel: Wiese, Wege, Felder und Strand nach der Bodenkarte (boden.js, bodenkarte.js)
  gras: { tex: 'gras', tile: KACHEL, surface: 'sand' },
  // Kalksteinplatten auf dem Dorfplatz (blender/wiese.py)
  pflaster: { tex: 'pflaster', tile: PFLASTER, surface: 'stone' },
  // Beton und Asphalt der Häfen (kai.js): auf der Insel und die Mole der Karte "Hafen"
  kai: { tex: 'concrete_floor_worn_001', tile: KORN, surface: 'stone' },
  mole: { tex: 'concrete_floor_worn_001', tile: KORN, surface: 'stone' },
  sandstone: { tex: 'sandstone_blocks_08', tile: 2.6, surface: 'stone' },
  plaster: { tex: 'patterned_clay_plaster', tile: 2.6, surface: 'stone' },
  // Kalkputz (Insel): nur die Helligkeit des Putzes, die Farbe kommt aus tint (weiß, ocker, rosa ...)
  kalk: { tex: 'patterned_clay_plaster', tile: 2.6, surface: 'stone' },
  concrete: { tex: 'concrete_floor_worn_001', tile: 2.2, surface: 'stone' },
  metal: { tex: 'rusty_corrugated_iron', tile: 2.4, surface: 'metal' },
  // gestrichenes Trapezblech: nur das Relief der Wellblech-Textur, Farbe aus tint
  sheet: { tex: 'rusty_corrugated_iron', tile: 2.4, surface: 'metal' },
  // glatter Anstrich ohne Textur (Regale, Stapler, Geländer), die Farbe kommt aus tint
  paint: { surface: 'metal' },
  glass: { surface: 'stone' },
  lamp: { surface: 'metal' },
};

// Materialien mit eigener Machart; alles andere bekommt unten die üblichen drei Texturen
const STOFFE = {
  gras: grasBoden,
  pflaster: pflasterBoden,
  kai: kaiBoden,
  mole: (assets) => kaiBoden(assets, MOLE),
  glass(assets) {
    return new THREE.MeshStandardMaterial({ color: 0x151b20, roughness: 0.12, metalness: 0.2 });
  },
  lamp(assets) {
    // Leuchtröhren: hell, ohne Licht und Schatten
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.35, 2.15) });
  },
  paint(assets) {
    return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.06, vertexColors: true });
  },
  rail(assets) {
    return new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...T.yellow), roughness: 0.55, metalness: 0.25 });
  },
  kalk(assets) {
    const t = assets.textures[MATS.kalk.tex];
    const m = new THREE.MeshStandardMaterial({
      name: 'kalk', map: t.diff, normalMap: t.nor, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0,
      vertexColors: true,
    });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  float lum = dot(texture2D(map, vMapUv).rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb *= mix(0.74, lum * 2.44, 0.6);
#endif`);
    };
    m.customProgramCacheKey = () => 'kalk';
    m.userData.simple = { luma: 2.44 };
    return m;
  },
  sheet(assets) {
    const t = assets.textures[MATS.sheet.tex];
    return new THREE.MeshStandardMaterial({ normalMap: t.nor, roughness: 0.5, metalness: 0.3, vertexColors: true });
  },
};

export function makeMaterial(assets, key) {
  if (STOFFE[key]) return STOFFE[key](assets);
  const t = assets.textures[MATS[key].tex];
  return new THREE.MeshStandardMaterial({
    map: t.diff, normalMap: t.nor, roughnessMap: t.arm, metalnessMap: t.arm, aoMap: t.arm,
    // Rost ist stumpf: als reines Metall spiegelte das Blech nur den Himmel und wurde fast schwarz
    roughness: 1, metalness: key === 'metal' ? 0.35 : 1, vertexColors: true,
  });
}
