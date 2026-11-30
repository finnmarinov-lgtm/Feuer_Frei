import * as THREE from 'three';
import { readSky } from '../engine/assets.js';
import { LIGHT } from './simple.js';

// Dreht den Himmel so, dass die Sonne schräg über die Arena scheint und lange Schatten wirft.
const SKY_ROTATION = 0.9;
const FOG_COLOR = 0xb9c6cf;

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
      uHaze: { value: new THREE.Color(FOG_COLOR) },
      uHazeAmount: { value: 0 },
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
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = textureCube(envMap, uRot * d).rgb * uIntensity;
        float h = uHazeAmount * smoothstep(0.16, -0.005, d.y);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, h);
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
  const envMap = pmrem.fromEquirectangular(sky).texture;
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
  const fitShadow = (radius) => {
    sun.position.copy(sunDir).multiplyScalar(Math.max(60, radius + 22));
    s.camera.left = s.camera.bottom = -radius;
    s.camera.right = s.camera.top = radius;
    s.camera.updateProjectionMatrix();
  };
  fitShadow(38);

  // Der Himmel enthält keinen Boden, also fehlt das warme Streulicht vom sonnigen Sand.
  // Das Halbkugellicht ersetzt es, vor allem für die Schattenseiten der Wände.
  const bounce = new THREE.HemisphereLight(0x9fb4cc, 0xb88a58, 1.1);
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

  return { sun, viewSun, sunDir, envMap, fitShadow, sky: skyBox, bounce, syncSimple };
}
