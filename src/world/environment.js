import * as THREE from 'three';
import { readSky } from '../engine/assets.js';
import { LIGHT } from './simple.js';
import { HAZE } from './water.js';
import { PANO_MAX } from './panorama.js';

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
      // Sicht am Boden: Aufnahme der Landschaft (panorama.js), wo die Kamera zu ihrer Mitte steht, ihr Radius
      uPano: { value: null },
      uPanoAt: { value: new THREE.Vector3() },
      uPanoReach: { value: 500 },
      uFloor: { value: new THREE.Color(FOG_COLOR) },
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
      uniform samplerCube uPano;
      uniform vec3 uPanoAt;
      uniform float uPanoReach;
      uniform vec3 uFloor;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = textureCube(envMap, uRot * d).rgb * uIntensity;
        // Dunst: aus der Luft hoch hinauf, am Boden ein schmaler Streifen über dem Horizont
        c = mix(c, uHaze, max(uHazeAmount * smoothstep(0.16, -0.005, d.y), 0.85 * smoothstep(0.1, 0.0, d.y)));
        // am Boden: unter dem Horizont die Gegend im Dunst, davor die Aufnahme der Landschaft. Der Blickstrahl
        // trifft eine Kugel um die Mitte der Karte, so verschiebt sich der Hintergrund beim Laufen
        float ground = 1.0 - uHazeAmount;
        c = mix(c, mix(uHaze, uFloor, 0.5), ground * smoothstep(0.0, -0.05, d.y));
        vec3 o = uPanoAt / uPanoReach;
        float b = dot(o, d);
        vec4 p = textureCube(uPano, o + d * (sqrt(max(0.0, b * b - dot(o, o) + 1.0)) - b));
        c = mix(c, p.rgb * p.rgb * ${PANO_MAX.toFixed(1)} * uIntensity, p.a * ground);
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

  viewScene.environment = viewEnv;
  viewScene.environmentRotation.copy(rot);
  viewScene.environmentIntensity = 0.85;

  // Sonne aus der hellsten Stelle des Himmels, passend zur Drehung; dazu grob, wie hell der Himmel aus
  // welcher Richtung ist (Umgebungslicht der sparsamen Grafikstufe)
  const info = readSky(sky);
  // gleiche Entfärbung wie beim Umgebungslicht oben (dir: je Farbkanal eine Richtung)
  const LUM = [0.2126, 0.7152, 0.0722];
  const grey = (r, g, b) => LUM[0] * r + LUM[1] * g + LUM[2] * b;
  for (const v of [info.mean, info.glare]) {
    const l = grey(v.x, v.y, v.z);
    v.lerp(new THREE.Vector3(l, l, l), GREY);
  }
  const flat = new THREE.Vector3(...['x', 'y', 'z'].map((a) => grey(...info.dir.map((d) => d[a]))));
  for (const d of info.dir) d.lerp(flat, GREY);
  const sunDir = info.sun.applyEuler(rot);
  if (sunDir.y < 0.35) {
    sunDir.y = 0.35;
    sunDir.normalize();
  }

  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  const s = sun.shadow;
  s.camera.near = 5;
  s.camera.far = 140;
  s.bias = -0.00025;
  s.normalBias = 0.035;
  s.radius = 2.5;
  scene.add(sun, sun.target);

  /**
   * Schatten auf die Größe der Karte einstellen: radius = Abstand von der Mitte, bis zu dem alles
   * Schatten wirft und bekommt. Je größer, desto gröber die Schatten (gleiche Auflösung).
   */
  let shadowR = 38;
  const fitShadow = (radius) => {
    shadowR = radius;
    sun.target.position.set(0, 0, 0);
    sun.target.updateMatrixWorld();
    sun.position.copy(sunDir).multiplyScalar(Math.max(60, radius + 22));
    s.camera.left = s.camera.bottom = -radius;
    s.camera.right = s.camera.top = radius;
    s.camera.updateProjectionMatrix();
  };
  fitShadow(38);

  // Große Karten (Insel): die Schatten decken nur die Umgebung von pos ab und wandern mit. Die Mitte
  // springt dabei in ganzen Texeln der Schattenkarte (in ihrer eigenen Ebene gemessen), sonst flimmerten
  // die Schattenkanten bei jedem Schritt. Liefert true, wenn sie sich bewegt hat.
  const UP = new THREE.Vector3(0, 1, 0);
  const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3();
  const followShadow = (pos) => {
    _f.copy(sunDir).negate();
    _r.crossVectors(_f, UP).normalize();
    _u.crossVectors(_r, _f).normalize();
    const texel = (2 * shadowR) / (s.mapSize.x || 2048);
    const a = Math.round(pos.dot(_r) / texel) * texel;
    const b = Math.round(pos.dot(_u) / texel) * texel;
    _t.copy(_r).multiplyScalar(a).addScaledVector(_u, b).addScaledVector(_f, pos.dot(_f));
    if (_t.distanceToSquared(sun.target.position) < 1e-8) return false;
    sun.target.position.copy(_t);
    sun.target.updateMatrixWorld();
    sun.position.copy(_t).addScaledVector(sunDir, Math.max(60, shadowR + 22));
    return true;
  };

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

  return { setGround, sun, viewSun, sunDir, envMap, fitShadow, followShadow, sky: skyBox, bounce, syncSimple };
}
