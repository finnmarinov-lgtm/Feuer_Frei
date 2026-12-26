import * as THREE from 'three';
import { T } from './parts.js';
import { LIGHT } from './simple.js';
import { BAU_GLSL, KASTEN_GLSL } from './stahlglsl.js';
import { WAND_FARBE, WAND_FRAG_PARS, WAND_NORMAL } from './haeuserglsl.js';
import { KACHEL, PFLASTER, grasBoden, kaiBoden, pflasterBoden } from './boden.js';
import { HALLE, KORN, MOLE } from './kai.js';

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
  halle: { tex: 'concrete_floor_worn_001', tile: KORN, surface: 'stone' },
  // sandstone, plaster und metal kommen nur noch für den Klang vor (die Flächen zeichnen haeuser.js, hofbau.js und
  // stahlbau.js); ihre früheren Bilder sind weg, gezeichnet sähen sie aus wie Quader, Putz und Blech der Häuser
  sandstone: { tex: 'haeuser/quader', tile: 3.0, surface: 'stone' },
  plaster: { tex: 'haeuser/putz', tile: 3.0, surface: 'stone' },
  // Oberflächen der Häuser (blender/haeuser.py). Kalkputz (Insel): die Farbe kommt aus tint (weiß, ocker, rosa ...),
  // darunter Bruchstein, wo der Putz ab ist
  kalk: { tex: 'haeuser/putz', tile: 3.0, surface: 'stone' },
  quader: { tex: 'haeuser/quader', tile: 3.0, surface: 'stone' },
  ziegel: { tex: 'haeuser/ziegel', tile: 2.4, surface: 'stone' },
  bretter: { tex: 'haeuser/bretter', tile: 2.4, surface: 'wood' },
  fliesen: { tex: 'haeuser/fliesen', tile: 2.4, surface: 'stone' },
  // Bauteile auf einem Blatt (Läden, Türen, Gewände, Säcke ...), haeuser.js
  teile: { tex: 'haeuser/blatt', surface: 'stone' },
  // Halle und Hafen (blender/arenen.py): Blech mit Sicken wie an Seecontainern, Bauteile aus Stahl auf einem Blatt, Backstein
  kasten: { tex: 'arenen/kasten', tile: 2.8, surface: 'metal' },
  bau: { tex: 'arenen/blatt', surface: 'metal' },
  backstein: { tex: 'arenen/backstein', tile: 2.4, surface: 'stone' },
  // Mauern aus Betonfertigteilen (Halle, Hafen): Platten von 1,25 m, vier je Bild
  beton: { tex: 'arenen/beton', tile: 5, surface: 'stone' },
  kiste: { tex: 'arenen/kiste', surface: 'wood' },
  concrete: { tex: 'concrete_floor_worn_001', tile: 2.2, surface: 'stone' },
  metal: { tex: 'haeuser/blech', tile: 2.4, surface: 'metal' },
  // gestrichenes Trapezblech: Farbe aus tint, Rost aus der Textur
  sheet: { tex: 'haeuser/blech', tile: 2.4, surface: 'metal' },
  // glatter Anstrich ohne Textur (Regale, Stapler, Geländer), die Farbe kommt aus tint
  paint: { surface: 'metal' },
  glass: { surface: 'stone' },
  lamp: { surface: 'metal' },
};

/**
 * Licht, das der sonnige Boden an die Wände zurückwirft (warm, rund ein Achtel der Sonne): Ohne es stünden weiße Häuser im
 * Schatten grau da. Gilt für alles, was zu einem Haus gehört.
 */
const BODENLICHT = 'uSunColor * vec3(0.15, 0.128, 0.098)';
function mitBodenlicht(m) {
  const vorher = m.onBeforeCompile, key = `${m.customProgramCacheKey()}/bodenlicht`;
  m.onBeforeCompile = (sh, r) => {
    vorher.call(m, sh, r);
    sh.uniforms.uSunColor = LIGHT.uSunColor;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunColor;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n  reflectedLight.indirectDiffuse += diffuseColor.rgb * ${BODENLICHT};`);
  };
  m.customProgramCacheKey = () => key;
  const s = (m.userData.simple ||= {});
  (s.zusatz ||= {}).licht = `vAmb += ${BODENLICHT};`;
  return m;
}

/** Farbe und Relief, sonst nichts (Verschattung steckt schon im Farbbild) */
function schlicht(assets, key, roughness) {
  const t = assets.textures[MATS[key].tex];
  return mitBodenlicht(new THREE.MeshStandardMaterial({ name: key, map: t.diff, normalMap: t.nor, roughness, metalness: 0, vertexColors: true }));
}

// Materialien mit eigener Machart; alles andere bekommt unten die üblichen drei Texturen
const STOFFE = {
  gras: grasBoden,
  kai: kaiBoden,
  mole: (assets) => kaiBoden(assets, MOLE),
  halle: (assets) => kaiBoden(assets, HALLE),
  glass(assets) {
    return new THREE.MeshStandardMaterial({ color: 0x151b20, roughness: 0.12, metalness: 0.2 });
  },
  lamp(assets) {
    // Leuchtröhren: hell, ohne Licht und Schatten
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.35, 2.15) });
  },
  paint(assets) {
    return mitBodenlicht(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.06, vertexColors: true }));
  },
  rail(assets) {
    return new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...T.yellow), roughness: 0.55, metalness: 0.25 });
  },
  kalk(assets) {
    const t = assets.textures[MATS.kalk.tex], b = assets.textures['haeuser/bruch'];
    const m = new THREE.MeshStandardMaterial({ name: 'kalk', map: t.diff, normalMap: t.nor, roughness: 0.94, metalness: 0, vertexColors: true, normalScale: new THREE.Vector2(0.7, 0.7) });
    const uniforms = { uHaft: { value: t.arm }, uBruch: { value: b.diff }, uBruchNor: { value: b.nor } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aux;\nvarying vec2 vAux;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAux = aux;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform sampler2D uBruchNor;\n${WAND_FRAG_PARS}`)
        // die Farbe des Anstrichs gilt nur für den Putz, nicht für die Steine darunter: hier schon einrechnen
        .replace('#include <map_fragment>', '  diffuseColor.rgb = wandFarbe(texture2D(map, vMapUv).rgb, vMapUv, vColor.rgb);')
        .replace('#include <color_fragment>', '#undef USE_COLOR\n#include <color_fragment>')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${WAND_NORMAL}`);
    };
    m.customProgramCacheKey = () => 'kalk';
    m.userData.simple = {
      zusatz: { vertPars: 'attribute vec2 aux;\nvarying vec2 vAux;', vert: 'vAux = aux;', fragPars: WAND_FRAG_PARS, farbe: WAND_FARBE, uniforms },
    };
    return mitBodenlicht(m);
  },
  sheet(assets) {
    const t = assets.textures[MATS.sheet.tex];
    const m = new THREE.MeshStandardMaterial({ name: 'blech', map: t.diff, normalMap: t.nor, roughness: 0.55, metalness: 0.15, vertexColors: true });
    // Rost (Alpha der Textur) behält seine Farbe, der Lack bekommt die aus tint
    // und kommt nur stellenweise durch: Sonst sähe man an den Flecken, dass sich die Kachel wiederholt
    const rost = (tex, ton, uv) => `mix(vec3(0.3, 0.135, 0.06) * (0.35 + 1.5 * ${tex}.g), mix(vec3(0.78), ${tex}.rgb, smoothstep(0.7, 1.0, ${tex}.a)) * 1.3 * ${ton}, max(smoothstep(0.3, 0.8, ${tex}.a), smoothstep(-0.35, 0.5, sin(${uv}.x * 2.3 + 1.7 * sin(${uv}.y * 1.9)) + sin(${uv}.x * 0.83 - ${uv}.y * 3.1))))`;
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_fragment>', `  vec4 lack = texture2D(map, vMapUv);\n  diffuseColor.rgb = ${rost('lack', 'vColor.rgb', 'vMapUv')};`)
        .replace('#include <color_fragment>', '#undef USE_COLOR\n#include <color_fragment>')
        // Wellen (32 je Kachel) laufen aus, bevor sie schmaler als etwa zwei Bildpunkte werden: sonst flimmern sie als Streifen
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(mix(normal, nonPerturbedNormal, smoothstep(0.14, 0.42, fwidth(vMapUv.x) * 32.0)));`);
    };
    m.customProgramCacheKey = () => 'blech';
    // ohne Relief: Wellen als schwache helle und dunkle Streifen, die genauso auslaufen
    m.userData.simple = {
      zusatz: {
        farbe: `  float welle = 1.0 - smoothstep(0.1, 0.36, fwidth(vUvS.x) * 32.0);
  albedo = ${rost('tex', 'vBase.rgb', 'vUvS')} * (1.0 + 0.2 * welle * sin(vUvS.x * 201.06));`,
      },
    };
    return mitBodenlicht(m);
  },
  teile(assets) {
    const t = assets.textures[MATS.teile.tex];
    const m = new THREE.MeshStandardMaterial({
      name: 'teile', map: t.diff, normalMap: t.nor, roughness: 0.82, metalness: 0, vertexColors: true, alphaTest: 0.5,
      normalScale: new THREE.Vector2(0.8, 0.8),
    });
    // für map.js: Schattierung wie Wände, nicht wie Laub
    m.userData.wand = true;
    return mitBodenlicht(m);
  },
  kasten(assets) {
    const t = assets.textures[MATS.kasten.tex];
    const m = new THREE.MeshStandardMaterial({ name: 'kasten', map: t.diff, normalMap: t.nor, roughness: 0.62, metalness: 0.08, vertexColors: true });
    const uniforms = { uMakro: { value: t.arm } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aux;\nvarying vec2 vAux;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAux = aux;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${KASTEN_GLSL}`)
        .replace('#include <map_fragment>', '  diffuseColor.rgb = kastenFarbe(texture2D(map, vMapUv).rgb, vColor.rgb);')
        .replace('#include <color_fragment>', '#undef USE_COLOR\n#include <color_fragment>');
    };
    m.customProgramCacheKey = () => 'kasten';
    m.userData.simple = {
      zusatz: { vertPars: 'attribute vec2 aux;\nvarying vec2 vAux;', vert: 'vAux = aux;', fragPars: KASTEN_GLSL, farbe: '  albedo = kastenFarbe(tex.rgb, vBase.rgb);', uniforms },
    };
    return mitBodenlicht(m);
  },
  bau(assets) {
    const t = assets.textures[MATS.bau.tex];
    const m = new THREE.MeshStandardMaterial({ name: 'bau', map: t.diff, normalMap: t.nor, roughness: 0.6, metalness: 0.08, vertexColors: true, alphaTest: 0.5 });
    // für map.js: Schattierung wie Wände, nicht wie Laub
    m.userData.wand = true;
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${BAU_GLSL}`)
        .replace('#include <map_fragment>', '  vec4 bauT = texture2D(map, vMapUv);\n  diffuseColor = vec4(bauFarbe(bauT.rgb, vColor.rgb), bauT.a);')
        .replace('#include <color_fragment>', '#undef USE_COLOR\n#include <color_fragment>');
    };
    m.customProgramCacheKey = () => 'bau';
    m.userData.simple = { zusatz: { fragPars: BAU_GLSL, farbe: '  albedo = bauFarbe(tex.rgb, vBase.rgb);' } };
    return mitBodenlicht(m);
  },
  // Versandkisten (kiste.js), der Farbton kommt je Kiste dazu
  kiste(assets) {
    const t = assets.textures[MATS.kiste.tex];
    return mitBodenlicht(new THREE.MeshStandardMaterial({ name: 'kiste', map: t.diff, normalMap: t.nor, roughness: 0.88, metalness: 0 }));
  },
  backstein: (assets) => schlicht(assets, 'backstein', 0.92),
  beton: (assets) => schlicht(assets, 'beton', 0.93),
  ziegel: (assets) => schlicht(assets, 'ziegel', 0.88),
  bretter: (assets) => schlicht(assets, 'bretter', 0.9),
  quader: (assets) => schlicht(assets, 'quader', 0.95),
  fliesen: (assets) => schlicht(assets, 'fliesen', 0.9),
};

/** map: die Karte (nur fürs Pflaster: wo es liegt) */
export function makeMaterial(assets, key, map = {}) {
  if (key === 'pflaster') return pflasterBoden(assets, map.platz);
  if (STOFFE[key]) return STOFFE[key](assets);
  const t = assets.textures[MATS[key].tex];
  const m = new THREE.MeshStandardMaterial({
    map: t.diff, normalMap: t.nor, roughnessMap: t.arm, metalnessMap: t.arm, aoMap: t.arm,
    // Rost ist stumpf: als reines Metall spiegelte das Blech nur den Himmel und wurde fast schwarz
    roughness: 1, metalness: key === 'metal' ? 0.35 : 1, vertexColors: true,
  });
  // der Boden selbst bekommt kein Licht vom Boden
  return key === 'ground' ? m : mitBodenlicht(m);
}
