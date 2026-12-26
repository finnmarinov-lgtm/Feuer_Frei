import * as THREE from 'three';
import { GLUT_GLSL, atlasTexture } from './sprites.js';

// Mündungsfeuer: zwei gekreuzte Längsflächen (Strahl nach vorn und Strahlen aus der Mündungsbremse, von der Seite
// gesehen) und eine Stirnfläche mit dem Stern. Vier Fassungen im Atlas (blender/effekte.py), bei jedem Schuss eine andere.
// Vorn liegt bei -z, die Mündung im Ursprung.

const VERT = /* glsl */ `
attribute float vorn;
uniform vec3 uWurf;
varying vec2 vUv;
varying float vHell;
void main() {
  float n = 56.0 + vorn * 4.0 + mod(uWurf.x + vorn * 2.0, 4.0);
  vUv = (vec2(mod(n, 8.0), floor(n / 8.0)) + clamp(vec2(uv.x, 1.0 - uv.y), 0.004, 0.996)) / 8.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // eine Fläche, die man fast von der Kante sieht, wird blass, sonst steht dort ein heller Strich
  vec3 n1 = normalize(normalMatrix * normal);
  vHell = smoothstep(0.05, 0.5, abs(dot(n1, normalize(mv.xyz))));
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 uWurf;
varying vec2 vUv;
varying float vHell;
${GLUT_GLSL}
void main() {
  float h = texture2D(map, vUv).r;
  // glutFarbe kommt fast weiß aus dem Kern: Pulvergas leuchtet gelblich, nach außen orange
  gl_FragColor = vec4(glutFarbe(h * uWurf.y) * uWurf.z * vHell, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let geo = null;
function flaechen() {
  if (geo) return geo;
  const teile = [new THREE.PlaneGeometry(1.05, 1.05).translate(0, 0, -0.06)];
  // Zellen der Seite: Schussrichtung nach rechts, die Mündung bei 15 % der Breite
  for (const w of [0, Math.PI / 2]) teile.push(new THREE.PlaneGeometry(1.6, 1.15).translate(0.56, 0, 0).rotateY(Math.PI / 2).rotateZ(w));
  geo = new THREE.BufferGeometry();
  const o = { position: [], normal: [], uv: [], vorn: [] }, index = [];
  teile.forEach((t, k) => {
    const n = o.vorn.length;
    for (const a of ['position', 'normal', 'uv']) o[a].push(...t.attributes[a].array);
    for (let i = 0; i < t.attributes.position.count; i++) o.vorn.push(k ? 0 : 1);
    for (const i of t.index.array) index.push(n + i);
  });
  for (const [a, n] of [['position', 3], ['normal', 3], ['uv', 2], ['vorn', 1]]) geo.setAttribute(a, new THREE.Float32BufferAttribute(o[a], n));
  geo.setIndex(index);
  return geo;
}

/** kraft: Helligkeit. mesh.userData.wurf(): neue Fassung, neue Drehung, etwas andere Stärke (bei jedem Schuss) */
export function muendungsfeuer(kraft = 1) {
  const uWurf = { value: new THREE.Vector3(0, 1, kraft) };
  const mesh = new THREE.Mesh(flaechen(), new THREE.ShaderMaterial({
    name: 'Muendungsfeuer', uniforms: { map: { value: atlasTexture() }, uWurf }, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.userData.wurf = () => {
    uWurf.value.set(Math.floor(Math.random() * 4), 0.86 + Math.random() * 0.22, kraft);
    mesh.rotation.z = Math.random() * Math.PI * 2;
  };
  return mesh;
}
