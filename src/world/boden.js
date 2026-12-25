import * as THREE from 'three';

// Böden der Karten, die mehr können als eine gekachelte Textur. Bisher das Gras der Insel. Die Farben und Anteile je
// Eckpunkt kommen aus der Karte (groundColor in insel.js, _buildGround in map.js).

/** Gras der Insel, an Wegen, auf Plätzen und am Strand mit Kies gemischt (Attribut blend) */
export function grasBoden(assets) {
  // Gras, an Wegen, auf Plätzen und am Strand mit Kies gemischt: Anteil pro Eckpunkt (blend), der
  // Übergang mit etwas Körnung aus der Kiestextur statt glatt überblendet
  const t = assets.textures.gras;
  const m = new THREE.MeshStandardMaterial({
    name: 'gras', map: t.diff, normalMap: t.nor, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0,
    vertexColors: true, normalScale: new THREE.Vector2(0.75, 0.75),
  });
  const sand = assets.textures.sandy_gravel_02.diff;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.map2 = { value: sand };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float blend;\nvarying float vBlend;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlend = blend;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D map2;\nvarying float vBlend;')
      .replace('#include <map_fragment>', `#ifdef USE_MAP
vec4 grassTex = texture2D(map, vMapUv);
vec4 sandTex = texture2D(map2, vMapUv * 0.9);
float k = smoothstep(0.0, 1.0, clamp(vBlend * 1.25 - 0.12 + (sandTex.r - 0.45) * 0.6, 0.0, 1.0));
diffuseColor *= mix(grassTex, sandTex, k);
#endif`);
  };
  m.customProgramCacheKey = () => 'gras-mix';
  m.userData.simple = { map2: sand };
  return m;
}
