import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Sonnenstrahlen (Ultra, seit 25.12.2026): Schaut man Richtung Sonne, fällt ihr Licht in Streifen zwischen Ästen und
// Häusern hindurch. Dafür wird das helle Stück Himmel um die Sonne in einem Viertel der Auflösung zweimal von ihr weg
// verwischt; was davor steht, ist dunkel und lässt Lücken. Der Durchgang ändert das Bild nicht selbst: Der letzte
// Schritt (Renderer) legt das Ergebnis dazu. Schaut man woanders hin, passiert hier gar nichts.
const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

const MASK = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uSun;
uniform float uAspect;
varying vec2 vUv;
void main() {
  vec3 c = min( texture2D( tDiffuse, vUv ).rgb, vec3( 5.0 ) );
  float l = max( c.r, max( c.g, c.b ) );
  vec2 d = ( vUv - uSun ) * vec2( uAspect, 1.0 );
  gl_FragColor = vec4( c * smoothstep( 1.1, 3.2, l ) * exp( - dot( d, d ) * 7.0 ), 1.0 );
}`;

const BLUR = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uSun;
uniform float uStep;
varying vec2 vUv;
void main() {
  vec2 s = ( uSun - vUv ) * uStep;
  vec2 p = vUv;
  vec3 sum = vec3( 0.0 );
  float w = 1.0, all = 0.0;
  for ( int i = 0; i < 9; i ++ ) {
    sum += texture2D( tDiffuse, p ).rgb * w;
    all += w;
    w *= 0.93;
    p += s;
  }
  gl_FragColor = vec4( sum / all, 1.0 );
}`;

const _d = new THREE.Vector3(), _p = new THREE.Vector3();

export class Strahlen extends Pass {
  constructor(camera, sunDir) {
    super();
    this.needsSwap = false;
    this.camera = camera;
    this.sunDir = sunDir;
    /** Stärke für den letzten Schritt, 0: Sonne nicht im Blick */
    this.power = 0;
    const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.a = target();
    this.b = target();
    const sun = { value: new THREE.Vector2() };
    const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uSun: sun, ...uniforms }, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false,
    });
    this.sun = sun.value;
    this.mask = mat(MASK, { uAspect: { value: 1 } });
    this.blur = mat(BLUR, { uStep: { value: 0 } });
    this.quad = new FullScreenQuad();
  }

  get texture() {
    return this.b.texture;
  }

  setSize(w, h) {
    this.a.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    this.b.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    this.mask.uniforms.uAspect.value = w / h;
  }

  render(renderer, writeBuffer, readBuffer) {
    const facing = this.camera.getWorldDirection(_d).dot(this.sunDir);
    this.power = 0;
    if (facing < 0.35) return;
    _p.copy(this.camera.position).addScaledVector(this.sunDir, 500).project(this.camera);
    // knapp außerhalb des Bilds noch mitnehmen, damit die Strahlen nicht schlagartig verschwinden
    const out = Math.max(Math.abs(_p.x), Math.abs(_p.y));
    this.power = THREE.MathUtils.smoothstep(facing, 0.35, 0.75) * (1 - THREE.MathUtils.smoothstep(out, 1, 1.5));
    if (this.power < 0.01) {
      this.power = 0;
      return;
    }
    this.sun.set(_p.x * 0.5 + 0.5, _p.y * 0.5 + 0.5);
    const draw = (material, from, to, step) => {
      material.uniforms.tDiffuse.value = from;
      if (step) material.uniforms.uStep.value = step;
      this.quad.material = material;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    };
    draw(this.mask, readBuffer.texture, this.a);
    draw(this.blur, this.a.texture, this.b, 0.012);
    draw(this.blur, this.b.texture, this.a, 0.09);
    draw(this.blur, this.a.texture, this.b, 0.03);
  }

  dispose() {
    this.a.dispose();
    this.b.dispose();
    this.mask.dispose();
    this.blur.dispose();
    this.quad.dispose();
  }
}
