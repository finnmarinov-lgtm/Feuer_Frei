import * as THREE from 'three';

// Farbstimmung des ganzen Bilds, einmal beim Start eingebaut (vor dem ersten Shader), seit 22.12.2026.
//
// 1. Der Nebel wird vor der Belichtung untergemischt. three.js mischt ihn danach: Zeichnet das Spiel direkt auf
//    die Leinwand (schwache Rechner), kam dieselbe Nebelfarbe viel dunkler heraus als über den Umweg der
//    besseren Grafikstufen, und am Horizont stand ein harter, dunkler Streifen gegen den Himmel.
// 2. Belichtung wie bisher (Khronos Neutral), danach etwas mehr Farbe, Schatten eine Spur kühler und Licht eine
//    Spur wärmer. Das sind ein paar Rechenschritte pro Bildpunkt, keine weitere Textur.
export function installLook() {
  const C = THREE.ShaderChunk;
  if (C.lookInstalled) return;
  C.lookInstalled = '1';
  C.tonemapping_fragment = `${C.fog_fragment}\n${C.tonemapping_fragment}`;
  C.fog_fragment = '';
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
  color = NeutralToneMapping( color );
  float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = max( vec3( 0.0 ), mix( vec3( l ), color, 1.05 ) );
  return color * mix( vec3( 0.985, 1.0, 1.035 ), vec3( 1.025, 1.0, 0.965 ), smoothstep( 0.02, 0.6, l ) );
}`,
  );
}
