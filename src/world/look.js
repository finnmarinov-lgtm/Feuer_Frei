import * as THREE from 'three';

// Farbstimmung des ganzen Bilds, einmal beim Start eingebaut (vor dem ersten Shader), seit 22.12.2026.
//
// 1. Der Nebel wird vor der Belichtung untergemischt. three.js mischt ihn danach: Zeichnet das Spiel direkt auf
//    die Leinwand (schwache Rechner), kam dieselbe Nebelfarbe viel dunkler heraus als über den Umweg der
//    besseren Grafikstufen, und am Horizont stand ein harter, dunkler Streifen gegen den Himmel.
// 2. Belichtung wie bisher (Khronos Neutral), danach etwas mehr Farbe, Schatten eine Spur kühler und Licht eine
//    Spur wärmer. Das sind ein paar Rechenschritte pro Bildpunkt, keine weitere Textur.
//
// 3. Schatten der Sonne aus zwei Karten (seit 25.12.2026, siehe environment.js): nah die feine, zum Rand hin
//    übergeblendet in die feste für alles dahinter. Auf Ultra werden Halbschatten breiter, je weiter weg das Ding ist,
//    das den Schatten wirft: am Stamm scharf, unter der Krone weich. Dazu ziehen große, weiche Wolkenschatten.
//
// 4. Der Dunst hat eine Richtung: zur Sonne hin warm und hell, von ihr weg kühler und blauer, wie in echter Luft.
//    Himmel (environment.js) und Wasser (water.js) rechnen mit derselben Formel, sonst sähe man am Horizont eine Kante.
/** Ton des Dunsts, sonne: Kosinus des Winkels zwischen Blick und Sonne */
export const NEBEL_TON = /* glsl */ `
vec3 nebelTon( float sonne ) {
  return mix( vec3( 0.86, 0.95, 1.07 ), vec3( 1.2, 1.09, 0.95 ), smoothstep( -0.55, 0.95, sonne ) );
}
`;

/** Richtung zur Sonne fest in die Shader schreiben; muss vor dem ersten Übersetzen passieren */
export function setLookSun(dir) {
  const C = THREE.ShaderChunk;
  C.fog_pars_fragment = C.fog_pars_fragment.replace('SONNE_HIER', [dir.x, dir.y, dir.z].map((v) => v.toFixed(5)).join(', '));
}

const SCHATTEN = /* glsl */ `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 1 && defined( MIT_LICHTERN )
float wolken( vec2 p ) {
  p += 0.55 * sin( p.yx * 1.31 + vec2( 1.7, 4.2 ) );
  float n = sin( p.x * 1.07 + 0.6 ) * sin( p.y * 0.93 + 2.1 ) + 0.5 * sin( p.x * 2.3 + p.y * 1.7 ) * sin( p.y * 2.9 - p.x * 0.8 + 1.0 );
  return smoothstep( -0.05, 0.75, n );
}
// Halbschatten nach Abstand: An sechs Stellen wird gefragt, ob dort etwas im Weg ist, und ob auch noch 1,2 und 5 m näher
// an der Sonne. Daraus folgt grob, wie weit weg der Schattenwerfer ist, und daraus, wie breit der Rand wird.
float weicherSchatten( sampler2DShadow karte, float texel, float breit, vec3 c, vec2 steig ) {
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  vec3 weg = vec3( 0.0 );
  for ( int i = 0; i < 6; i ++ ) {
    vec2 o = vogelDiskSample( i, 6, phi ) * breit * 0.6 * texel;
    vec3 q = vec3( c.xy + o, c.z + clamp( dot( o, steig ), -0.012, 0.012 ) );
    weg += 1.0 - vec3( textureLod( karte, q, 0.0 ), textureLod( karte, q - vec3( 0.0, 0.0, TIEF1 ), 0.0 ), textureLod( karte, q - vec3( 0.0, 0.0, TIEF2 ), 0.0 ) );
  }
  // kein vorzeitiges return: Der Windows-Übersetzer macht daraus eine Schleife und warnt dann vor den Abtastungen
  float abstand = 0.25 + ( 2.2 * weg.y + 6.5 * weg.z ) / max( weg.x, 0.01 );
  float r = clamp( abstand * 4.6, 1.6, breit ) * texel;
  float s = 0.0;
  for ( int i = 0; i < 14; i ++ ) {
    vec2 o = vogelDiskSample( i, 14, phi ) * r;
    s += textureLod( karte, vec3( c.xy + o, c.z + clamp( dot( o, steig ), -0.012, 0.012 ) ), 0.0 );
  }
  return weg.x < 0.01 ? 1.0 : s / 14.0;
}
float sonnenSchatten() {
  vec3 c = vDirectionalShadowCoord[ 0 ].xyz;
  // wie schnell sich die Tiefe entlang der Fläche ändert, damit breite Ränder sich nicht selbst beschatten
  vec3 dx = dFdx( c ), dy = dFdy( c );
  float det = dx.x * dy.y - dx.y * dy.x;
  vec2 steig = abs( det ) > 1e-14 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
  vec2 e = abs( c.xy - 0.5 ) * 2.0;
  float fern = c.z > 1.0 || c.z < 0.0 ? 1.0 : smoothstep( 0.8, 0.97, max( e.x, e.y ) );
  float s = 1.0;
  if ( fern < 1.0 ) {
    if ( directionalLightShadows[ 0 ].shadowRadius > 16.0 ) s = weicherSchatten( directionalShadowMap[ 0 ], 1.0 / directionalLightShadows[ 0 ].shadowMapSize.x, directionalLightShadows[ 0 ].shadowRadius, vec3( c.xy, c.z + directionalLightShadows[ 0 ].shadowBias ), steig );
    else s = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1.0, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
  }
  if ( fern > 0.0 ) s = mix( s, getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1.0, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ), fern );
  vec3 w = directionalLights[ 1 ].color;
  if ( w.z > 0.0 ) s *= 1.0 - w.z * wolken( vDirectionalShadowCoord[ 1 ].xy * vec2( 4.4, 3.2 ) + w.xy );
  return s;
}
#endif
`;

export function installLook() {
  const C = THREE.ShaderChunk;
  if (C.lookInstalled) return;
  C.lookInstalled = '1';
  C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vNebel;');
  C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvNebel = mvPosition.xyz;');
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', `varying float vFogDepth;\n\tvarying vec3 vNebel;\n\tconst vec3 SONNE = vec3( SONNE_HIER );\n${NEBEL_TON}`);
  C.fog_fragment = C.fog_fragment.replace('fogColor, fogFactor', 'fogColor * nebelTon( dot( normalize( vNebel ), mat3( viewMatrix ) * SONNE ) ), fogFactor');
  C.tonemapping_fragment = `${C.fog_fragment}\n${C.tonemapping_fragment}`;
  C.fog_fragment = '';
  // die Funktionen brauchen die Lichter; eigene Materialien ohne sie (simple.js) schlagen selbst nach
  C.lights_pars_begin = `#define MIT_LICHTERN\n${C.lights_pars_begin}`;
  C.shadowmap_pars_fragment += SCHATTEN.replace('TIEF1', '0.012').replace('TIEF2', '0.05');
  const at = C.lights_fragment_begin.indexOf('i < NUM_DIR_LIGHTS; i ++');
  C.lights_fragment_begin = C.lights_fragment_begin.slice(0, at) + C.lights_fragment_begin.slice(at)
    .replace('#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )', `#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && ( UNROLLED_LOOP_INDEX == 0 ) && ( NUM_DIR_LIGHT_SHADOWS > 1 )
		directLight.color *= receiveShadow ? sonnenSchatten() : 1.0;
		#elif defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )`)
    .replace(/(RE_Direct\( directLight[^;]*;)/, '#if ( UNROLLED_LOOP_INDEX == 0 ) || ( NUM_DIR_LIGHT_SHADOWS < 2 )\n\t\t$1\n\t\t#endif');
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
