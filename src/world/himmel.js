import * as THREE from 'three';

// Himmel (seit 26.12.2026): Blau, Dunst, Sonne und Lichthof kommen aus einer Formel, die Wolken aus einem eigenen Bild
// (blender/himmel.py trennt sie aus dem HDR heraus und macht sie feiner). Vorher war alles ein Foto: oben fast
// dunkelblau, die Wolken unscharf und wie aufgeklebt. Getrennt können sie ziehen, ohne dass die Sonne mitwandert, denn die
// muss dort bleiben, wo die Schatten herkommen. Das Licht am Boden kommt weiter aus dem HDR (environment.js).
//
// Dieselbe Formel spiegelt sich im Meer (water.js), und am Horizont ist sie genau der Dunst, in dem alles verschwindet.

const BASE = import.meta.env.BASE_URL;

// Farbe des Dunstes (environment.js nimmt sie auch für den Nebel, die Atombombe färbt sie)
export const HAZE = { value: new THREE.Color(0xc3cdd6) };

// hellster Wert im Wolkenbild und Radius des Horizonts darin (wie in blender/himmel.py)
const HELL = 2.2;
const RAND = 0.49;

export const WOLKEN = {
  uWolken: { value: null },
  // Drehung der Wolken um die Senkrechte
  uDreh: { value: new THREE.Matrix2() },
};

/** Blau des Himmels, d.y = h (0 am Horizont, 1 oben), haze: Dunst in dieser Richtung */
export const HIMMEL_GLSL = /* glsl */ `
uniform sampler2D uWolken;
uniform mat2 uDreh;
vec3 himmelBlau( float h, vec3 haze ) {
  vec3 c = mix( vec3( 0.075, 0.185, 0.46 ), vec3( 0.2, 0.41, 0.76 ), exp( -2.6 * h ) );
  return mix( c, haze, exp( -9.0 * h ) );
}
vec2 wolkenStelle( vec3 d ) {
  return uDreh * d.xz * ( ${RAND} / ( 1.0 + max( d.y, 0.0 ) ) ) + 0.5;
}
// w: Wert aus dem Bild; c: Himmel dahinter. Schattenseiten bläulich, beschienene Ränder warm, tief am Horizont blass im Dunst
vec3 wolkenVor( vec3 c, vec3 w, float h, vec3 haze ) {
  float hell = w.g * w.g * ${HELL.toFixed(1)} / max( w.r, 0.04 );
  // sehr helle Ränder zusammendrücken, sonst brennen sie zu weißen Flächen aus
  hell = 0.06 + hell * 1.5 / ( 1.0 + 0.5 * hell );
  vec3 wolke = hell * w.r * mix( vec3( 0.88, 0.96, 1.1 ), vec3( 1.04, 1.0, 0.95 ), smoothstep( 0.4, 1.1, hell ) );
  return c * ( 1.0 - w.r ) + mix( wolke, haze * 1.12 * w.r, 0.8 * exp( -6.5 * h ) );
}
`;

const bilder = {};
function bild(name, fertig) {
  if (bilder[name]) return fertig(bilder[name]);
  new THREE.TextureLoader().load(`${BASE}assets/textures/himmel/${name}.jpg`, (t) => {
    t.anisotropy = 1;
    bilder[name] = t;
    fertig(t);
  });
}

let wunsch = '', himmel = null;
/**
 * Himmel zur Grafikstufe: ab Hoch das große Wolkenbild (2048 statt 1024). Auf den beiden unteren Stufen rechnet eine feine
 * Kugel alles, was sich nur langsam ändert, je Eckpunkt (Blau, Dunst, Lage der Wolken); das spart die halbe Zeit
 */
export function wolkenStufe(level) {
  const m = himmel?.material, einfach = level < 2;
  if (m && einfach !== 'EINFACH' in m.defines) {
    if (einfach) m.defines.EINFACH = '';
    else delete m.defines.EINFACH;
    m.needsUpdate = true;
    himmel.geometry = einfach ? himmel.userData.kugel : himmel.userData.kasten;
  }
  const name = level >= 3 ? 'wolken_fein' : 'wolken';
  if (wunsch === name) return;
  wunsch = name;
  bild(name, (t) => {
    if (wunsch !== name) return;
    const alt = WOLKEN.uWolken.value;
    WOLKEN.uWolken.value = t;
    // das andere Bild aus dem Grafikspeicher nehmen (es bleibt geladen)
    if (alt && alt !== t) alt.dispose();
  });
}

let zeit = 0;
/**
 * Wolken ziehen: höchstens 0,12 Grad je Sekunde wie echte Haufenwolken in ein paar Kilometern Entfernung. Sie pendeln um
 * 8 Grad, denn ihre Lichtseiten sind mit im Bild und müssen zur Sonne zeigen.
 */
export function wolkenZug(dt, drehung) {
  zeit += dt;
  const a = drehung + 0.14 * Math.sin((zeit / 420) * Math.PI * 2);
  const c = Math.cos(a), s = Math.sin(a);
  WOLKEN.uDreh.value.set(c, -s, s, c);
}

// Kugel aus Ringen in dieser Höhe (Sinus): dicht am Horizont, wo sich der Dunst schnell ändert
const RINGE = [-1, -0.5, -0.15, -0.06, -0.035, -0.012, 0, 0.006, 0.014, 0.024, 0.037, 0.054, 0.076, 0.105, 0.14, 0.18, 0.23, 0.29, 0.36, 0.44, 0.53, 0.63, 0.74, 0.85, 0.94, 1];
function kugel(n = 48) {
  const pos = [], idx = [];
  for (const [j, y] of RINGE.entries()) for (let i = 0; i <= n; i++) {
    const r = Math.sqrt(Math.max(0, 1 - y * y)), a = (i / n) * Math.PI * 2, k = j * (n + 1) + i;
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    if (i < n && j < RINGE.length - 1) idx.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Der Himmel als eigenes Objekt statt scene.background: Er wird nach der Arena gezeichnet, nur dort, wo noch nichts davor
 *  ist (scene.background füllte jedes Bild erst ganz, und die Arena malte ihn wieder zu). */
export function himmelMesh({ sonne, boden, nebelTon, panoMax }) {
  const mat = new THREE.ShaderMaterial({
    name: 'Himmel',
    defines: {},
    uniforms: {
      ...WOLKEN,
      uIntensity: { value: 1 },
      // Dunst am Horizont und darunter (nur von weit oben zu sehen): Farbe und Stärke
      uHaze: HAZE,
      uHazeAmount: { value: 0 },
      // Sicht am Boden: Rundbild der Landschaft (panorama.js), wo die Kamera zu seiner Mitte steht, sein Radius,
      // unterster Winkel, 1 durch den ganzen Winkel, wie weit es schon eingeblendet ist
      uPano: { value: null },
      uPanoLage: { value: new THREE.Vector3(0, 1, 0) },
      uPanoAt: { value: new THREE.Vector3() },
      uPanoReach: { value: 500 },
      uFloor: { value: new THREE.Color(boden) },
      uSonne: { value: sonne },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      #ifdef EINFACH
      uniform float uIntensity;
      uniform vec3 uHaze;
      uniform float uHazeAmount;
      uniform vec3 uPanoLage;
      uniform vec3 uPanoAt;
      uniform float uPanoReach;
      uniform vec3 uFloor;
      uniform vec3 uSonne;
      varying vec3 vBlau;
      varying vec3 vDunst;
      varying vec3 vGrund;
      // Dunst vor den Wolken, Dunst vor allem, Boden unter dem Horizont, Höhe im Rundbild
      varying vec4 vTeil;
      varying vec4 vStelle;
      ${nebelTon}
      ${HIMMEL_GLSL}
      #endif
      void main() {
        vDir = position;
        #ifdef EINFACH
        // dieselbe Rechnung wie unten im Bildpunkt
        vec3 d = normalize(position);
        float h = max(d.y, 0.0), s = dot(d, uSonne), ground = 1.0 - uHazeAmount;
        vDunst = uHaze * nebelTon(s);
        vBlau = himmelBlau(h, vDunst) + vec3(0.34, 0.3, 0.22) * pow(max(s, 0.0), 8.0);
        vTeil = vec4(0.8 * exp(-6.5 * h), max(uHazeAmount * smoothstep(0.16, -0.005, d.y), 0.92 * exp(-26.0 * h)), ground * smoothstep(-0.012, -0.06, d.y), 9.0);
        vGrund = mix(uHaze, uFloor, 0.5) * nebelTon(s);
        vStelle.xy = wolkenStelle(d);
        if (uPanoLage.z * ground > 0.0) {
          vec3 o = uPanoAt / uPanoReach;
          float b = dot(o, d);
          vec3 q = o + d * (sqrt(max(0.0, b * b - dot(o, o) + 1.0)) - b);
          vTeil.w = (asin(clamp(q.y, -1.0, 1.0)) - uPanoLage.x) * uPanoLage.y;
          vStelle.zw = q.xz;
        }
        #endif
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform vec3 uHaze;
      uniform float uHazeAmount;
      uniform sampler2D uPano;
      uniform vec3 uPanoLage;
      uniform vec3 uPanoAt;
      uniform float uPanoReach;
      uniform vec3 uFloor;
      uniform vec3 uSonne;
      varying vec3 vDir;
      ${nebelTon}
      ${HIMMEL_GLSL}
      #ifdef EINFACH
      varying vec3 vBlau;
      varying vec3 vDunst;
      varying vec3 vGrund;
      varying vec4 vTeil;
      varying vec4 vStelle;
      void main() {
        float s = max(dot(normalize(vDir), uSonne), 0.0);
        vec3 w = texture2D(uWolken, vStelle.xy).rgb;
        float hell = w.g * w.g * ${HELL.toFixed(1)} / max(w.r, 0.04);
        hell = 0.06 + hell * 1.5 / (1.0 + 0.5 * hell);
        vec3 wolke = hell * w.r * mix(vec3(0.88, 0.96, 1.1), vec3(1.04, 1.0, 0.95), smoothstep(0.4, 1.1, hell));
        vec3 c = (vBlau + vec3(0.5, 0.45, 0.35) * pow(s, 70.0)) * (1.0 - w.r) + mix(wolke, vDunst * (1.12 * w.r), vTeil.x);
        if (s > 0.99) c += vec3(1.0, 0.93, 0.8) * (1.0 - 0.7 * w.r) * (16.0 * smoothstep(0.99988, 0.99994, s) + 1.6 * pow(s, 1100.0));
        c = mix(mix(c, vDunst, vTeil.y) * uIntensity, vGrund, vTeil.z);
        if (vTeil.w < 1.0) {
          vec4 p = textureLod(uPano, vec2(atan(vStelle.w, vStelle.z) * 0.15915494 + 0.75, max(vTeil.w, 0.004)), 0.0);
          c = mix(c, p.rgb * p.rgb * ${panoMax.toFixed(1)} * uIntensity, p.a * (1.0 - uHazeAmount) * uPanoLage.z);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
      #else
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0), s = dot(d, uSonne);
        vec3 dunst = uHaze * nebelTon(s);
        vec3 c = himmelBlau(h, dunst);
        // Lichthof: weit um die Sonne ist die Luft heller und wärmer, eng um sie fast weiß
        float hof = max(s, 0.0), hof2 = hof * hof, hof8 = hof2 * hof2;
        hof8 *= hof8;
        c += vec3(0.34, 0.3, 0.22) * hof8 + vec3(0.5, 0.45, 0.35) * pow(hof, 70.0);
        // zur Sonne hin überstrahlt das Licht die feinen Ränder: dort weicher lesen, und dünne Stellen leuchten hell auf
        float nah = smoothstep(0.6, 0.97, s);
        vec3 w = texture2D(uWolken, wolkenStelle(d), 2.4 * nah).rgb;
        c = wolkenVor(c, w, h, dunst);
        c += vec3(1.0, 0.95, 0.85) * (nah * w.r * (1.0 - w.r) * (1.2 + 3.0 * hof8));
        // die Sonne selbst, hinter Wolkenrändern etwas matter
        c += vec3(1.0, 0.93, 0.8) * (1.0 - 0.7 * w.r) * (16.0 * smoothstep(0.99988, 0.99994, s) + 1.6 * pow(hof, 1100.0));
        // Dunst: aus der Luft hoch hinauf, am Boden ein schmaler Streifen über dem Horizont
        c = mix(c, dunst, max(uHazeAmount * smoothstep(0.16, -0.005, d.y), 0.92 * exp(-26.0 * h)));
        c *= uIntensity;
        // am Boden: unter dem Horizont die Gegend im Dunst, davor die Aufnahme der Landschaft. Der Blickstrahl
        // trifft eine Kugel um die Mitte der Karte, so verschiebt sich der Hintergrund beim Laufen
        float ground = 1.0 - uHazeAmount;
        c = mix(c, mix(uHaze, uFloor, 0.5) * nebelTon(s), ground * smoothstep(-0.012, -0.06, d.y));
        if (uPanoLage.z * ground > 0.0 && d.y < 0.42) {
          vec3 o = uPanoAt / uPanoReach;
          float b = dot(o, d);
          vec3 q = o + d * (sqrt(max(0.0, b * b - dot(o, o) + 1.0)) - b);
          float hoch = (asin(clamp(q.y, -1.0, 1.0)) - uPanoLage.x) * uPanoLage.y;
          if (hoch < 1.0) {
            // ohne Zwischengrößen: Das Bild wird nie nennenswert verkleinert, und an der Naht (Westen) gäbe es sonst einen Strich
            vec4 p = textureLod(uPano, vec2(atan(q.z, q.x) * 0.15915494 + 0.75, max(hoch, 0.004)), 0.0);
            c = mix(c, p.rgb * p.rgb * ${panoMax.toFixed(1)} * uIntensity, p.a * ground * uPanoLage.z);
          }
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
      #endif`,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
    fog: false,
    // in Durchgängen mit Ersatzmaterial (Verdeckung auf Hoch) hat der Himmel nichts verloren
    allowOverride: false,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
  mesh.name = 'Himmel';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.matrixAutoUpdate = false;
  mesh.userData = { kasten: mesh.geometry, kugel: kugel() };
  himmel = mesh;
  return mesh;
}
