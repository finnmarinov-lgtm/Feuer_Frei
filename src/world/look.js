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
//    Gelesen wird sparsam: vier versetzte Stellen, wo ein Punkt der Karte größer ist als ein Bildpunkt, sonst eine; gar
//    nicht, wo die Fläche ohnehin von der Sonne weg zeigt. three.js nahm überall fünf mit gedrehtem Muster.
//
// 4. Der Dunst hat eine Richtung: zur Sonne hin warm und hell, von ihr weg kühler und blauer, wie in echter Luft.
//    Himmel (environment.js) und Wasser (water.js) rechnen mit derselben Formel, sonst sähe man am Horizont eine Kante.
//    Der Ton wird je Eckpunkt gerechnet, er ändert sich nur langsam.
//
// 5. Umgebungslicht: Wie viel Himmel auf eine Fläche scheint, steht als neun Zahlen in einer Lichtsonde (environment.js)
//    und wird nicht mehr je Bildpunkt aus dem Himmelsbild geholt. Matte Flächen spiegeln auch nur diesen Mittelwert, das
//    Himmelsbild lesen nur noch glänzende und metallische. Auf Intel war das ein Drittel der ganzen Bildzeit. Lichter,
//    die gerade aus sind (Mündungsfeuer, Explosion), werden übersprungen.
/** Ton des Dunsts, sonne: Kosinus des Winkels zwischen Blick und Sonne */
export const NEBEL_TON = /* glsl */ `
vec3 nebelTon( float sonne ) {
  return mix( vec3( 0.86, 0.95, 1.07 ), vec3( 1.2, 1.09, 0.95 ), smoothstep( -0.55, 0.95, sonne ) );
}
`;

/** Richtung zur Sonne fest in die Shader schreiben; muss vor dem ersten Übersetzen passieren */
export function setLookSun(dir) {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = C.fog_pars_vertex.replace('SONNE_HIER', [dir.x, dir.y, dir.z].map((v) => v.toFixed(5)).join(', '));
}

/** Bedingung im Lichtblock: Was von der Sonne weg zeigt, braucht keinen Schatten. Laub schon, dort scheint sie durch (laub.js) */
export const ZUR_SONNE = ' && dot( geometryNormal, directLight.direction ) > 0.0';

/** Wolkenschatten: wie dunkel es an einer Stelle ist (auch auf dem Meer, water.js) */
export const WOLKEN_SCHATTEN = /* glsl */ `float wolken( vec2 p ) {
  p += 0.55 * sin( p.yx * 1.31 + vec2( 1.7, 4.2 ) );
  float n = sin( p.x * 1.07 + 0.6 ) * sin( p.y * 0.93 + 2.1 ) + 0.5 * sin( p.x * 2.3 + p.y * 1.7 ) * sin( p.y * 2.9 - p.x * 0.8 + 1.0 );
  return smoothstep( -0.05, 0.75, n );
}
`;

const SCHATTEN = /* glsl */ `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( MIT_LICHTERN )
// Kante aus vier versetzten Stellen; jede mischt schon 2 x 2 Punkte der Karte. t: Abstand der Stellen. Überall textureLod:
// Abtastungen, die ihre Mipmap selbst suchen, dürfte der Windows-Übersetzer nicht überspringen und rechnete sie immer.
float kante( sampler2DShadow karte, vec3 c, float t ) {
  return 0.25 * ( textureLod( karte, vec3( c.xy + vec2( 0.35, 0.94 ) * t, c.z ), 0.0 ) + textureLod( karte, vec3( c.xy + vec2( 0.94, -0.35 ) * t, c.z ), 0.0 )
    + textureLod( karte, vec3( c.xy - vec2( 0.35, 0.94 ) * t, c.z ), 0.0 ) + textureLod( karte, vec3( c.xy - vec2( 0.94, -0.35 ) * t, c.z ), 0.0 ) );
}
// feste Karte; fein: Punkte der Karte je Bildpunkt. Außerhalb der Karte scheint die Sonne
float festerSchatten( sampler2DShadow karte, vec3 c, float t, float fein ) {
  float s = 1.0;
  if ( abs( c.x - 0.5 ) < 0.5 && abs( c.y - 0.5 ) < 0.5 && c.z < 1.0 ) {
    if ( fein > 0.75 ) s = textureLod( karte, c, 0.0 );
    else s = kante( karte, c, t );
  }
  return s;
}
#if NUM_DIR_LIGHT_SHADOWS > 1
${WOLKEN_SCHATTEN}// Halbschatten nach Abstand: An sechs Stellen wird gefragt, ob dort etwas im Weg ist, und ob auch noch 1,2 und 5 m näher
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
  float r = clamp( abstand * 3.45, 1.3, breit ) * texel;
  float s = 0.0;
  for ( int i = 0; i < 14; i ++ ) {
    vec2 o = vogelDiskSample( i, 14, phi ) * r;
    s += textureLod( karte, vec3( c.xy + o, c.z + clamp( dot( o, steig ), -0.012, 0.012 ) ), 0.0 );
  }
  return weg.x < 0.01 ? 1.0 : s / 14.0;
}
#endif
// dx, dy, fernWeit: Änderung der Stelle in beiden Karten von Bildpunkt zu Bildpunkt (vor jeder Verzweigung gerechnet)
float sonnenSchatten( vec3 dx, vec3 dy, vec2 fernWeit ) {
  vec3 c = vDirectionalShadowCoord[ 0 ].xyz;
  float texel = 1.0 / directionalLightShadows[ 0 ].shadowMapSize.x, radius = directionalLightShadows[ 0 ].shadowRadius;
  c.z += directionalLightShadows[ 0 ].shadowBias;
  float weit = max( abs( dx.x ) + abs( dy.x ), abs( dx.y ) + abs( dy.y ) );
  #if NUM_DIR_LIGHT_SHADOWS < 2
  return festerSchatten( directionalShadowMap[ 0 ], c, texel * radius, weit / texel );
  #else
  vec2 e = abs( c.xy - 0.5 ) * 2.0;
  float fern = c.z > 1.0 || c.z < 0.0 ? 1.0 : smoothstep( 0.8, 0.97, max( e.x, e.y ) );
  float s = 1.0;
  if ( fern < 1.0 ) {
    #ifdef LAUB
    // Laub liegt in vielen Schichten übereinander und jede wird gerechnet: vier Stellen statt 32, im Blattwerk sieht man das nicht
    s = kante( directionalShadowMap[ 0 ], c, texel * min( radius, 3.5 ) );
    #else
    if ( radius > 16.0 ) {
      // wie schnell sich die Tiefe entlang der Fläche ändert, damit breite Ränder sich nicht selbst beschatten
      float det = dx.x * dy.y - dx.y * dy.x;
      vec2 steig = abs( det ) > 1e-14 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
      s = weicherSchatten( directionalShadowMap[ 0 ], texel, radius, c, steig );
    } else {
      s = kante( directionalShadowMap[ 0 ], c, texel * radius );
      // Hoch: ein zweiter, engerer Ring macht die Kante weich
      if ( radius > 2.0 ) s = 0.5 * ( s + kante( directionalShadowMap[ 0 ], c, texel * radius * 0.45 ) );
    }
    #endif
  }
  if ( fern > 0.0 ) {
    vec3 f = vDirectionalShadowCoord[ 1 ].xyz;
    f.z += directionalLightShadows[ 1 ].shadowBias;
    float t1 = 1.0 / directionalLightShadows[ 1 ].shadowMapSize.x;
    s = mix( s, festerSchatten( directionalShadowMap[ 1 ], f, t1 * directionalLightShadows[ 1 ].shadowRadius, max( fernWeit.x, fernWeit.y ) / t1 ), fern );
  }
  vec3 w = directionalLights[ 1 ].color;
  if ( w.z > 0.0 ) s *= 1.0 - w.z * wolken( vDirectionalShadowCoord[ 1 ].xy * vec2( 4.4, 3.2 ) + w.xy );
  return s;
  #endif
}
#endif
`;

export function installLook() {
  const C = THREE.ShaderChunk;
  if (C.lookInstalled) return;
  C.lookInstalled = '1';
  C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', `varying float vFogDepth;\n\tvarying vec3 vNebel;\n\tconst vec3 SONNE = vec3( SONNE_HIER );\n${NEBEL_TON}`);
  C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvNebel = nebelTon( dot( normalize( mvPosition.xyz ), mat3( viewMatrix ) * SONNE ) );');
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vNebel;');
  C.fog_fragment = C.fog_fragment.replace('fogColor, fogFactor', 'fogColor * vNebel, fogFactor');
  C.tonemapping_fragment = `${C.fog_fragment}\n${C.tonemapping_fragment}`;
  C.fog_fragment = '';
  // die Funktionen brauchen die Lichter; eigene Materialien ohne sie (simple.js) schlagen selbst nach
  C.lights_pars_begin = `#define MIT_LICHTERN\n${C.lights_pars_begin}`;
  C.shadowmap_pars_fragment += SCHATTEN.replace('TIEF1', '0.012').replace('TIEF2', '0.05');
  const at = C.lights_fragment_begin.indexOf('i < NUM_DIR_LIGHTS; i ++');
  C.lights_fragment_begin = C.lights_fragment_begin.slice(0, at) + C.lights_fragment_begin.slice(at)
    .replace('#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )', `#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && ( UNROLLED_LOOP_INDEX == 0 )
		vec3 schattenX = dFdx( vDirectionalShadowCoord[ 0 ].xyz ), schattenY = dFdy( vDirectionalShadowCoord[ 0 ].xyz );
		#if NUM_DIR_LIGHT_SHADOWS > 1
		vec2 schattenFern = fwidth( vDirectionalShadowCoord[ 1 ].xy );
		#else
		vec2 schattenFern = vec2( 0.0 );
		#endif
		if ( receiveShadow${ZUR_SONNE} ) directLight.color *= sonnenSchatten( schattenX, schattenY, schattenFern );
		#elif defined( USE_SHADOWMAP ) && ! defined( SHADOWMAP_TYPE_PCF ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )`)
    .replace(/(RE_Direct\( directLight[^;]*;)/, '#if ( UNROLLED_LOOP_INDEX == 0 ) || ( NUM_DIR_LIGHT_SHADOWS < 2 )\n\t\t$1\n\t\t#endif');

  // Umgebungslicht aus der Lichtsonde statt aus dem Himmelsbild; Spiegelung matter Flächen: derselbe Mittelwert
  const need = (chunk, a, b) => {
    if (!C[chunk].includes(a)) throw new Error(`look.js passt nicht zu dieser Fassung von three.js: ${chunk}`);
    C[chunk] = C[chunk].replace(a, b);
  };
  need('lights_fragment_begin', 'irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );', 'iblIrradiance += getLightProbeIrradiance( lightProbe, geometryNormal );');
  need('lights_fragment_maps', 'iblIrradiance += getIBLIrradiance( geometryNormal );', '#ifndef USE_LIGHT_PROBES\n\t\t\tiblIrradiance += getIBLIrradiance( geometryNormal );\n\t\t\t#endif');
  need('lights_fragment_maps', 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `vec3 iblRadiance;
		#ifdef USE_LIGHT_PROBES
		if ( material.metalness < 0.12 && material.roughness > ( NUM_DIR_LIGHT_SHADOWS < 2 ? 0.45 : 0.72 ) ) iblRadiance = iblIrradiance * RECIPROCAL_PI;
		else
		#endif
		iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );`);
  need('lights_physical_pars_fragment', 'computeMultiscattering( material.dfg, material.diffuseColor, material.specularF90, singleScatteringMetallic, multiScatteringMetallic );', 'if ( material.metalness > 0.0 ) computeMultiscattering( material.dfg, material.diffuseColor, material.specularF90, singleScatteringMetallic, multiScatteringMetallic );');
  // Punktlichter, die aus sind, überspringen
  const p0 = C.lights_fragment_begin.indexOf('pointLight = pointLights[ i ];'), p1 = C.lights_fragment_begin.indexOf('RE_Direct(', p0), p2 = C.lights_fragment_begin.indexOf(';', p1) + 1;
  C.lights_fragment_begin = `${C.lights_fragment_begin.slice(0, p0)}pointLight = pointLights[ i ];
		if ( pointLight.color.r > 0.0 ) {${C.lights_fragment_begin.slice(p0 + 30, p2)}
		}${C.lights_fragment_begin.slice(p2)}`;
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
