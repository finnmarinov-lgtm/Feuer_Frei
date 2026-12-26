import * as THREE from 'three';
import { readSky } from '../engine/assets.js';
import { LIGHT } from './simple.js';
import { HAZE } from './water.js';
import { PANO_MAX } from './panorama.js';
import { NEBEL_TON, setLookSun } from './look.js';

// Umkreis der festen Schattenkarte: die ganze Insel samt Strand, auf den kleinen Karten die Nachbarschaft
const FAR_RADIUS = 110;

// Dreht den Himmel so, dass die Sonne schräg über die Arena scheint und lange Schatten wirft.
const SKY_ROTATION = 0.9;
const FOG_COLOR = HAZE.value.getHex();
// Himmelslicht in der Welt: weniger Blau, sonst sind Schatten auf Beton marineblau (22.12.2026)
const GREY = 0.42;

/** Kopie des Himmels mit weniger Farbe (amount 1 = grau), einmal auf der Grafikkarte gerechnet */
function desaturated(renderer, sky, amount) {
  const { width, height } = sky.image;
  const rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: sky }, amount: { value: amount } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float amount; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(map, vUv).rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor = vec4(mix(c, vec3(l), amount), 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const tmp = new THREE.Scene();
  tmp.add(quad);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(tmp, new THREE.Camera());
  renderer.setRenderTarget(prev);
  quad.geometry.dispose();
  mat.dispose();
  rt.texture.mapping = THREE.EquirectangularReflectionMapping;
  return rt;
}

// Der Himmel als eigenes Objekt statt scene.background: Er wird nach der Arena gezeichnet, nur dort, wo
// noch nichts davor ist. Vorher füllte er jedes Bild erst ganz, und die Arena malte ihn wieder zu
// (auf Intel UHD bis 0,7 ms pro Bild umsonst). Beim Flug mit dem Bomber liegt unter dem Horizont Dunst.
function skyMesh(renderer, sky, rot) {
  const cube = new THREE.WebGLCubeRenderTarget(Math.min(1024, sky.image.height));
  cube.fromEquirectangularTexture(renderer, sky);
  const mat = new THREE.ShaderMaterial({
    name: 'Himmel',
    uniforms: {
      envMap: { value: cube.texture },
      uRot: { value: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot)).transpose() },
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
      uFloor: { value: new THREE.Color(FOG_COLOR) },
      uSonne: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform samplerCube envMap;
      uniform mat3 uRot;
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
      ${NEBEL_TON}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = textureCube(envMap, uRot * d).rgb * uIntensity;
        // Dunst: aus der Luft hoch hinauf, am Boden ein schmaler Streifen über dem Horizont
        vec3 ton = nebelTon(dot(d, uSonne));
        c = mix(c, uHaze * ton, max(uHazeAmount * smoothstep(0.16, -0.005, d.y), 0.85 * smoothstep(0.1, 0.0, d.y)));
        // am Boden: unter dem Horizont die Gegend im Dunst, davor die Aufnahme der Landschaft. Der Blickstrahl
        // trifft eine Kugel um die Mitte der Karte, so verschiebt sich der Hintergrund beim Laufen
        float ground = 1.0 - uHazeAmount;
        c = mix(c, mix(uHaze, uFloor, 0.5) * ton, ground * smoothstep(0.0, -0.05, d.y));
        if (uPanoLage.z * ground > 0.0 && d.y < 0.42) {
          vec3 o = uPanoAt / uPanoReach;
          float b = dot(o, d);
          vec3 q = o + d * (sqrt(max(0.0, b * b - dot(o, o) + 1.0)) - b);
          float hoch = (asin(clamp(q.y, -1.0, 1.0)) - uPanoLage.x) * uPanoLage.y;
          if (hoch < 1.0) {
            // ohne Zwischengrößen: Das Bild wird nie nennenswert verkleinert, und an der Naht (Westen) gäbe es sonst einen Strich
            vec4 p = textureLod(uPano, vec2(atan(q.z, q.x) * 0.15915494 + 0.75, max(hoch, 0.004)), 0.0);
            c = mix(c, p.rgb * p.rgb * ${PANO_MAX.toFixed(1)} * uIntensity, p.a * ground * uPanoLage.z);
          }
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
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
  return mesh;
}

export function setupEnvironment(renderer, scene, viewScene, sky) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const softSky = desaturated(renderer, sky, GREY);
  const envMap = pmrem.fromEquirectangular(softSky.texture).texture;
  softSky.dispose();
  // Waffe in der Hand: gleicher Himmel, aber fast ohne Blaustich, sonst wirkt Schwarz dunkelblau
  const neutralSky = desaturated(renderer, sky, 0.7);
  const viewEnv = pmrem.fromEquirectangular(neutralSky.texture).texture;
  neutralSky.dispose();
  pmrem.dispose();

  const rot = new THREE.Euler(0, SKY_ROTATION, 0);
  const skyBox = skyMesh(renderer, sky, rot);
  scene.add(skyBox);
  scene.environment = envMap;
  scene.environmentRotation.copy(rot);
  scene.environmentIntensity = 0.85;
  scene.fog = new THREE.Fog(FOG_COLOR, 60, 220);

  // Umgebungslicht der Welt für die Shader (look.js, Punkt 5)
  const sonde = new THREE.LightProbe();
  sonde.intensity = scene.environmentIntensity;
  scene.add(sonde);

  viewScene.environment = viewEnv;
  viewScene.environmentRotation.copy(rot);
  viewScene.environmentIntensity = 0.85;

  // Sonne aus der hellsten Stelle des Himmels, passend zur Drehung; dazu grob, wie hell der Himmel aus
  // welcher Richtung ist (Umgebungslicht der sparsamen Grafikstufe)
  const info = readSky(sky, SKY_ROTATION);
  // gleiche Entfärbung wie beim Umgebungslicht oben (dir: je Farbkanal eine Richtung)
  const LUM = [0.2126, 0.7152, 0.0722];
  const grey = (r, g, b) => LUM[0] * r + LUM[1] * g + LUM[2] * b;
  for (const v of [info.mean, info.glare, ...info.sh]) {
    const l = grey(v.x, v.y, v.z);
    v.lerp(new THREE.Vector3(l, l, l), GREY);
  }
  info.sh.forEach((v, i) => sonde.sh.coefficients[i].copy(v));
  const flat = new THREE.Vector3(...['x', 'y', 'z'].map((a) => grey(...info.dir.map((d) => d[a]))));
  for (const d of info.dir) d.lerp(flat, GREY);
  const sunDir = info.sun.applyEuler(rot);
  if (sunDir.y < 0.35) {
    sunDir.y = 0.35;
    sunDir.normalize();
  }

  setLookSun(sunDir);
  skyBox.material.uniforms.uSonne.value.copy(sunDir);

  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  sun.castShadow = true;
  // Zweite Schattenkarte für alles, was die nahe nicht abdeckt: die ganze Insel, auf den kleinen Karten die
  // Nachbarschaft. Sie wird einmal gezeichnet und kostet danach nur noch das Nachschlagen (seit 25.12.2026, vorher
  // hörte auf der Insel jeder Schatten nach 46 m auf). three.js reicht Schattenkarten nur über Lichter an die
  // Materialien weiter, deshalb ist sie ein zweites Licht. Es leuchtet selbst nicht: world/look.js überspringt es
  // und nimmt seine "Farbe" als Stand der Wolkenschatten (Versatz x, Versatz y, Stärke).
  const fern = new THREE.DirectionalLight(0x000000, 1);
  fern.castShadow = true;
  fern.shadow.autoUpdate = false;
  scene.add(sun, sun.target, fern, fern.target);

  // Eigene Schattenkarten statt der von three.js: 16 Bit Tiefe und ein Farbkanal brauchen drei statt acht Byte je
  // Bildpunkt. Bei 250 m Tiefe sind das Stufen von 4 mm, die gehen im Abstand zur Fläche (bias) unter.
  const newMap = (light, size) => {
    const sh = light.shadow;
    if (sh.map?.width === size) return;
    sh.map?.depthTexture?.dispose();
    sh.map?.dispose();
    const map = new THREE.WebGLRenderTarget(size, size, {
      format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    const d = new THREE.DepthTexture(size, size, THREE.UnsignedShortType);
    d.format = THREE.DepthFormat;
    d.compareFunction = THREE.LessEqualCompare;
    d.minFilter = d.magFilter = THREE.LinearFilter;
    map.depthTexture = d;
    sh.map = map;
    sh.mapSize.set(size, size);
    // leer heißt hier überall Sonne; ohne das Löschen stünde bis zum ersten Zeichnen alles im Schatten
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(map);
    renderer.clear(true, true, false);
    renderer.setRenderTarget(prev);
  };

  // Ausschnitt einer Schattenkarte: ein Kreis mit radius am Boden, dazu Dinge bis high über und low unter ihm. Von der
  // Sonne aus gesehen ist der Kreis flachgedrückt: So viel weniger Höhe braucht die Karte, und so viel feiner wird sie.
  const lean = Math.hypot(sunDir.x, sunDir.z);
  const box = (light, radius, high, low) => {
    const cam = light.shadow.camera;
    const up = radius * sunDir.y;
    cam.left = -radius;
    cam.right = radius;
    cam.top = up + high * lean;
    cam.bottom = -up - low * lean;
    // so weit weg, dass auch der höchste Punkt am sonnennahen Rand noch vor der Kamera liegt
    light.userData.back = radius * lean + high * sunDir.y + 6;
    cam.near = 1;
    cam.far = light.userData.back + radius * lean + low * sunDir.y + 6;
    cam.updateProjectionMatrix();
  };
  const place = (light, at) => {
    light.target.position.copy(at);
    light.target.updateMatrixWorld();
    light.position.copy(at).addScaledVector(sunDir, light.userData.back);
    light.updateMatrixWorld();
  };
  // Abstand zur Fläche in Metern (bias zählt in Anteilen der Tiefe, die je Karte anders ist)
  const bias = (light, along, normal) => {
    const cam = light.shadow.camera;
    light.shadow.bias = -along / (cam.far - cam.near);
    light.shadow.normalBias = normal;
  };

  const ZERO = new THREE.Vector3();
  let moving = false;
  /**
   * Schattenkarten auf Grafikstufe (q) und Karte (map) einstellen.
   * Feste Schatten (niedrige Stufen): nur eine Karte, einmal gezeichnet, auf der Insel gleich für die ganze Insel.
   * Sonst: eine nahe, in jedem Bild neu (auch Figuren und Fahrzeuge), die auf der Insel mitwandert, und die ferne.
   */
  const setShadows = (q, map) => {
    const wide = !!map.shadowFollow;
    const fixed = !!q.staticShadows;
    moving = wide && !fixed;
    const all = fixed && wide;
    newMap(sun, all ? q.farSize : q.shadowSize);
    if (all) box(sun, FAR_RADIUS, 30, 6);
    else box(sun, wide ? q.near : map.shadow, 14, 5);
    place(sun, ZERO);
    if (all) bias(sun, 0.055, 0.05);
    else bias(sun, 0.034, 0.035);
    // breite Halbschatten (Ultra): look.js rechnet sie aus, sobald der Radius über 16 liegt
    sun.shadow.radius = q.softShadows ? 48 : q.shadowSize > 2048 ? 2.5 : 1.6;
    fern.visible = !fixed;
    if (fixed) {
      fern.shadow.map?.depthTexture?.dispose();
      fern.shadow.map?.dispose();
      fern.shadow.map = null;
    } else {
      newMap(fern, q.farSize);
      box(fern, FAR_RADIUS, 30, 6);
      place(fern, ZERO);
      bias(fern, 0.07, 0.06);
      fern.shadow.radius = 1.6;
    }
    clouds.power = fixed ? 0 : q.clouds || 0;
  };

  // Große Karten: Die nahe Karte wandert mit und liegt etwas vor der Kamera (dir: Blickrichtung), denn was hinter einem
  // liegt, sieht man nicht. Ihre Mitte springt in ganzen Texeln, sonst flimmerten die Schattenkanten bei jedem Schritt.
  const UP = new THREE.Vector3(0, 1, 0);
  const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3();
  _r.crossVectors(UP, sunDir).normalize();
  _u.crossVectors(sunDir, _r).normalize();
  const followShadow = (pos, dir) => {
    if (!moving) return;
    const cam = sun.shadow.camera;
    const len = Math.hypot(dir.x, dir.z);
    _p.copy(pos);
    if (len > 0.05) {
      const k = (cam.right * 0.5 * Math.min(1, len * 1.5)) / len;
      _p.x += dir.x * k;
      _p.z += dir.z * k;
    }
    const tx = (cam.right - cam.left) / sun.shadow.mapSize.x, ty = (cam.top - cam.bottom) / sun.shadow.mapSize.y;
    const a = Math.round(_p.dot(_r) / tx) * tx;
    const b = Math.round(_p.dot(_u) / ty) * ty;
    _t.copy(_r).multiplyScalar(a).addScaledVector(_u, b).addScaledVector(sunDir, Math.round(_p.dot(sunDir)));
    place(sun, _t);
  };

  /** nur die feste Karte zeichnen (an) bzw. wieder die nahe in jedem Bild (aus); bei festen Schatten ohne Wirkung */
  const bakeFar = (on) => {
    if (!fern.visible) return;
    sun.shadow.autoUpdate = !on;
    if (on) fern.shadow.needsUpdate = true;
  };

  // Wolkenschatten (Hoch und Ultra): ziehen langsam über die Landschaft (look.js rechnet sie aus)
  const clouds = { power: 0, x: 3.1, y: 1.7 };
  const tick = (dt) => {
    clouds.x += dt * 0.021;
    clouds.y += dt * 0.008;
    fern.color.setRGB(clouds.x, clouds.y, clouds.power, THREE.LinearSRGBColorSpace);
    // der Blitz der Atombombe hellt die Umgebung kurz auf
    sonde.intensity = scene.environmentIntensity;
  };
  tick(0);

  // Der Himmel enthält keinen Boden, also fehlt das warme Streulicht vom sonnigen Sand.
  // Das Halbkugellicht ersetzt es, vor allem für die Schattenseiten der Wände.
  const bounce = new THREE.HemisphereLight(0xb4bcc4, 0xc4935c, 1.3);
  scene.add(bounce);

  // Licht für die Waffe in der Hand: gleiche Richtung, wird im Schatten gedimmt. Das Himmelslicht ist
  // hier neutraler als in der Welt, sonst wirken schwarze Waffen dunkelblau.
  const viewSun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  viewSun.position.copy(sunDir);
  viewScene.add(viewSun, viewSun.target, new THREE.HemisphereLight(0xaeb6bf, 0xb88a58, 0.8));

  /**
   * Licht der sparsamen Materialien (simple.js) an Sonne, Himmel und Halbkugellicht angleichen; k:
   * Faktor auf alles (Blitz der Atombombe). Gleiche Rechnung wie in den normalen Materialien.
   */
  const syncSimple = (k = 1) => {
    LIGHT.uSunDir.value.copy(sunDir);
    LIGHT.uSunColor.value.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar((sun.intensity * k) / Math.PI);
    const e = scene.environmentIntensity * k;
    const sk = bounce.color, gr = bounce.groundColor;
    const b = (bounce.intensity * k) / Math.PI;
    const dirs = info.dir.map((v) => v.clone().applyEuler(rot));
    // info.dir: je Farbkanal die Richtung, aus der das Licht kommt (Länge = Stärke)
    const row = (axis) => new THREE.Vector3(dirs[0][axis], dirs[1][axis], dirs[2][axis]).multiplyScalar(e);
    LIGHT.uAmb0.value.copy(info.mean).multiplyScalar(e).add(new THREE.Vector3(sk.r + gr.r, sk.g + gr.g, sk.b + gr.b).multiplyScalar(0.5 * b));
    LIGHT.uGlare.value.copy(info.glare).multiplyScalar(e);
    LIGHT.uAmbX.value.copy(row('x'));
    LIGHT.uAmbZ.value.copy(row('z'));
    LIGHT.uAmbY.value.copy(row('y')).add(new THREE.Vector3(sk.r - gr.r, sk.g - gr.g, sk.b - gr.b).multiplyScalar(0.5 * b));
  };
  syncSimple();

  /** Streulicht vom Boden der Karte: sandig, betongrau oder grün */
  const setGround = (hex) => {
    bounce.groundColor.setHex(hex ?? 0xc4935c);
    syncSimple();
  };

  return { setGround, sun, viewSun, sunDir, envMap, setShadows, followShadow, bakeFar, tick, sky: skyBox, bounce, syncSimple };
}
