import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { QUALITY } from '../settings.js';
import { GpuTimer } from './leistung.js';
import { Strahlen } from './strahlen.js';
import { installLook } from '../world/look.js';

const _size = new THREE.Vector2();

// Flächenrichtung für die Umgebungsverschattung (GTAOPass), mit ausgestanzten Stellen nach dem Farbbild; eins je Farbbild
const _normalen = new Map();
function normalenMitLoechern(map) {
  let m = _normalen.get(map);
  if (m) return m;
  if (map.matrixAutoUpdate) map.updateMatrix();
  m = new THREE.ShaderMaterial({
    name: 'Verdeckung Bauteile',
    uniforms: { map: { value: map }, uvMatrix: { value: map.matrix } },
    vertexShader: `uniform mat3 uvMatrix;
varying vec2 vUvN;
varying vec3 vN;
#include <common>
void main() {
  vUvN = (uvMatrix * vec3(uv, 1.0)).xy;
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vN = transformedNormal;
  #include <begin_vertex>
  #include <project_vertex>
}`,
    fragmentShader: `uniform sampler2D map;
varying vec2 vUvN;
varying vec3 vN;
void main() {
  if (texture2D(map, vUvN).a < 0.5) discard;
  gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, 1.0);
}`,
  });
  // nicht durch das gemeinsame Material des Durchgangs ersetzen
  m.allowOverride = false;
  _normalen.set(map, m);
  return m;
}

// Zeichnet erst die Welt, dann die Waffe in der Hand in einem eigenen Durchgang,
// damit sie nie in Wänden verschwindet.
export class Renderer {
  /** simple: sparsamer Weg für schwache Grafikchips (siehe leistung.js): ohne "desynchronized" */
  constructor(container, { simple = false } = {}) {
    // "desynchronized" gibt Bilder ohne Umweg über den Compositor aus: spürbar weniger
    // Verzögerung zwischen Maus und Bild (dafür sind vereinzelt Bildrisse möglich).
    // Achtung: Die Leinwand kann dabei schon angezeigt werden, während noch gezeichnet wird.
    // Deshalb nie mehrere Durchgänge direkt ins Bild, sondern immer über den Composer,
    // der das fertige Bild am Ende in einem Zug ausgibt (sonst flackert es).
    // Auf Handys und Tablets nicht: Mit dem Finger bringt es kaum etwas, und der Sonderweg ist dort
    // weniger erprobt (Verdacht, als das Spiel auf Finns Handy einfror, 03.10.2026).
    // Kurze schwarze Aussetzer (Rückmeldung eines Spielers, 06.11.2026): Ohne "preserveDrawingBuffer"
    // leert Chrome die Leinwand zwischen zwei Bildern, und mit "desynchronized" kann der Bildschirm
    // genau diese leere Leinwand zeigen (so beschreibt es Chrome selbst). Deshalb bleibt das alte Bild
    // stehen, bis das neue es überschreibt, und das letzte Bild wird ohne Löschen gezeichnet (OutputPass unten).
    // Auf schwachen Grafikchips (simple) ebenfalls nicht: Ohne den Sonderweg darf das Spiel direkt auf die
    // Leinwand zeichnen (siehe direct), das spart das Zwischenbild und das Kopieren am Ende.
    const touchFirst = matchMedia('(hover: none) and (pointer: coarse)').matches;
    this.desync = !touchFirst && !simple;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: true, stencil: false,
      powerPreference: 'high-performance', desynchronized: this.desync, preserveDrawingBuffer: this.desync,
    });
    this.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, powerPreference: 'high-performance', stencil: false });
    // Fehlerprotokolle der Shader nur beim Entwickeln lesen: Der Browser wartet dafür auf jeden einzelnen, beim Laden der
    // Insel zusammen über eine Sekunde (gemessen 26.12.2026)
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    const r = this.renderer;
    // Neutral (Khronos PBR Neutral) hält die Farben satter als ACES, passend zum Wüstenlook
    // (mit etwas mehr Farbe und Nebel vor der Belichtung: world/look.js)
    installLook();
    r.toneMapping = THREE.CustomToneMapping;
    r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(r.domElement);
    this.canvas = r.domElement;
    this.composer = null;
    // Richtung zur Sonne (für die Sonnenstrahlen auf Ultra), setzt game.js
    this.sunDir = null;
    this.quality = null;
    this.size = { w: window.innerWidth, h: window.innerHeight, ratio: 1 };
    this._canvasDirty = false;
    // Zeit auf der Grafikkarte (für die automatische Auflösung)
    this.timer = new GpuTimer(context);
    this.timing = false;
  }

  /**
   * direkt auf die Leinwand zeichnen, ohne Zwischenbild und Umweg über den Composer. Geht nur ohne
   * "desynchronized" (sonst sähe man halbfertige Bilder) und ohne Kantenglättung oder Verdeckung.
   */
  get direct() {
    return !this.desync && !this.quality.ao && !this.quality.msaa;
  }

  /** worin gezeichnet wird: dafür müssen die Shader übersetzt werden */
  get target() {
    return this.direct ? null : this.composer.readBuffer;
  }

  setup(scene, camera, viewScene, viewCamera) {
    this.scene = scene;
    this.camera = camera;
    this.viewScene = viewScene;
    this.viewCamera = viewCamera;
  }

  /** msaa: Kantenglättung zusätzlich zur Grafikstufe (starke Grafikkarten auf "Automatisch") */
  applyQuality(key, renderScale = 1, msaa = 0) {
    const q = msaa > QUALITY[key].msaa ? { ...QUALITY[key], msaa } : QUALITY[key];
    this.extraMsaa = msaa;
    this.quality = q;
    this.qualityKey = key;
    this.renderScale = renderScale;
    const r = this.renderer;
    // feste Schatten: nur auf Anforderung neu zeichnen (siehe bakeShadows)
    r.shadowMap.autoUpdate = !q.staticShadows;
    r.shadowMap.needsUpdate = true;
    this.needsShadowBake = true;
    if (this.direct) {
      this.composer?.dispose();
      this.composer = null;
    } else this._buildComposer();
    this.resize();
  }

  /** nur die Auflösung ändern (Automatisch); danach resize(), dann passen sich die Zwischenbilder an */
  setScale(renderScale) {
    this.renderScale = renderScale;
  }

  /** Pixel pro CSS-Pixel: Bildschirm, höchstens so viel wie die Grafikstufe erlaubt, mal Auflösungsstufe */
  _ratio() {
    return Math.max(this.quality.minRatio || 0, Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio)) * this.renderScale;
  }

  /** Höhe des Bilds in Pixeln (stimmt schon, bevor die Leinwand beim nächsten Zeichnen umgestellt wird) */
  get bufferHeight() {
    return Math.floor(this.size.h * this.size.ratio);
  }

  /**
   * Leinwand auf die neue Größe bringen, unmittelbar bevor das fertige Bild darauf kommt. Jede neue
   * Größe leert die Leinwand. Geschah das gleich bei resize(), stand sie bis zum Zeichnen leer da
   * (beim Partiestart bis über eine Sekunde, während die Zwischenbilder gezeichnet und Shader
   * übersetzt wurden) und der Bildschirm konnte sie schwarz zeigen.
   */
  _applyCanvas() {
    if (!this._canvasDirty) return;
    this._canvasDirty = false;
    const r = this.renderer;
    const { w, h, ratio } = this.size;
    const cur = r.getSize(_size);
    if (r.getPixelRatio() === ratio && cur.x === w && cur.y === h) return;
    r.setPixelRatio(ratio);
    r.setSize(w, h);
  }

  /**
   * Feste Schattenkarte einmal zeichnen, danach bleibt sie so (welche das ist: environment.js, bakeFar). Die Kamera
   * dafür schaut ins Leere: gezeichnet werden soll nur die Schattenkarte.
   */
  bakeShadows() {
    const r = this.renderer;
    if (!this._bakeCam) {
      this._bakeCam = new THREE.OrthographicCamera(-0.01, 0.01, 0.01, -0.01, 0.01, 0.02);
      this._bakeCam.position.set(0, -5000, 0);
      this._bakeCam.lookAt(0, -6000, 0);
      this._bakeCam.updateMatrixWorld(true);
    }
    this._bakeTarget ||= new THREE.WebGLRenderTarget(1, 1);
    r.shadowMap.needsUpdate = true;
    // direkt gezeichnet: gleiches Ziel wie das Bild, sonst entstünden alle Shader ein zweites Mal (das
    // Bild selbst kommt gleich danach im selben Zug darüber)
    r.setRenderTarget(this.direct ? null : this._bakeTarget);
    r.render(this.scene, this._bakeCam);
    r.setRenderTarget(null);
    this.needsShadowBake = false;
  }

  _buildComposer() {
    this.composer?.dispose();
    const q = this.quality;
    const ratio = this._ratio();
    const size = { x: Math.floor(window.innerWidth * ratio) || 1, y: Math.floor(window.innerHeight * ratio) || 1 };
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    const c = new EffectComposer(this.renderer, target);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = null;
    if (q.ao) {
      // Verdeckung in halber Auflösung: sieht fast gleich aus, kostet ein Viertel
      // (auf Ultra in der des Bildschirms)
      const part = q.fineAo ? q.minRatio || 1 : 2;
      const g = new GTAOPass(this.scene, this.camera, Math.ceil(size.x / part), Math.ceil(size.y / part));
      const setSize = g.setSize.bind(g);
      g.setSize = (w, h) => setSize(Math.max(1, Math.ceil(w / part)), Math.max(1, Math.ceil(h / part)));
      g.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      g.blendIntensity = 0.9;
      // Rauch, Einschusslöcher und Leuchtspuren dürfen keine Verdeckung werfen. Laub auch nicht: Dieser Durchgang kennt
      // die Lücken zwischen den Blättern nicht, jede Karte würfe ein ganzes Viereck (die Kronen sind schon schattiert)
      // Bauteile (Material mit userData.wand: Container, Kisten, Türen, Gitter) haben auch ausgestanzte Stellen, sind aber fest.
      // Fehlten sie hier, lägen die Umrisse von allem, was hinter ihnen steht, als Schatten auf ihnen, und man sähe Gegner und
      // Kisten durch die Wand. Sie bekommen deshalb für diesen Durchgang ein Material, das die Löcher kennt.
      const getauscht = [];
      g._restoreVisibility = function showAgain() {
        for (const o of this._visibilityCache) o.visible = true;
        this._visibilityCache.length = 0;
        for (const [o, m] of getauscht) o.material = m;
        getauscht.length = 0;
      };
      g._overrideVisibility = function hideEffects() {
        const cache = this._visibilityCache;
        this.scene.traverse((o) => {
          if (o.visible && o.material?.userData?.wand && o.material.alphaTest > 0 && !o.material.transparent) {
            getauscht.push([o, o.material]);
            o.material = normalenMitLoechern(o.material.map);
            return;
          }
          if (o.visible && (o.isPoints || o.isLine || o.isSprite || o.material?.transparent || o.material?.alphaTest > 0 || o.material?.defines?.SIMPLE_ALPHA !== undefined || o.name === 'Himmel' || o.name === 'Gras' || o.name === 'Möwen')) {
            o.visible = false;
            cache.push(o);
          }
        });
      };
      c.addPass(g);
      this.gtao = g;
    }
    const vp = new RenderPass(this.viewScene, this.viewCamera);
    vp.clear = false;
    vp.clearDepth = true;
    c.addPass(vp);
    this.viewPass = vp;
    if (q.bloom) {
      // nur was heller ist als eine weiße Wand in der Sonne leuchtet: Feuer, Mündungsfeuer, Funken, Sonne
      const b = new UnrealBloomPass(new THREE.Vector2(size.x * q.bloom, size.y * q.bloom), 0.32, 0.55, 2.2);
      // die Sonne ist um ein Vielfaches heller als jedes Feuer: begrenzen, sonst überstrahlt sie das halbe Bild
      const hp = b.materialHighPassFilter;
      hp.fragmentShader = hp.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'min( texture2D( tDiffuse, vUv ), vec4( 5.0 ) )');
      const setSize = b.setSize.bind(b);
      b.setSize = (w, h) => setSize(Math.max(2, Math.ceil(w * q.bloom)), Math.max(2, Math.ceil(h * q.bloom)));
      c.addPass(b);
    }
    this.rays = null;
    if (q.rays && this.sunDir) {
      this.rays = new Strahlen(this.camera, this.sunDir);
      c.addPass(this.rays);
    }
    // Das fertige Bild deckt die ganze Leinwand ab: vorher nicht schwarz löschen. Sonst kann der
    // Bildschirm mit "desynchronized" (siehe oben) genau den gelöschten Zustand zeigen. Eine neue
    // Größe bekommt die Leinwand erst hier, direkt vor dem fertigen Bild (siehe _applyCanvas).
    const out = new OutputPass();
    out.material.depthTest = false;
    out.material.depthWrite = false;
    this._finish(out, q);
    const outRender = out.render.bind(out);
    out.render = (renderer, ...rest) => {
      this._applyCanvas();
      out.uniforms.uPunkt?.value.set(1 / rest[1].width, 1 / rest[1].height);
      if (this.rays) {
        out.uniforms.tStrahlen.value = this.rays.texture;
        out.uniforms.uStrahlen.value = this.rays.power * q.rays;
      }
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      outRender(renderer, ...rest);
      renderer.autoClear = autoClear;
    };
    c.addPass(out);
    this.composer = c;
  }

  /**
   * letzter Schritt (Belichtung) um Nachschärfen und Sonnenstrahlen erweitern, im selben Durchgang. Geschärft wird in
   * gestauchten Werten (x / (1 + x)) und nur so weit, wie die Nachbarn Platz lassen: keine hellen Säume an Kanten.
   */
  _finish(out, q) {
    if (!q.sharp && !q.rays) return;
    const read = `vec3 c = texture2D( tDiffuse, vUv ).rgb;
      ${q.sharp ? /* glsl */ `
      vec2 px = uPunkt;
      vec3 m = c / ( 1.0 + c );
      vec3 n0 = texture2D( tDiffuse, vUv + vec2( px.x, 0.0 ) ).rgb, n1 = texture2D( tDiffuse, vUv - vec2( px.x, 0.0 ) ).rgb;
      vec3 n2 = texture2D( tDiffuse, vUv + vec2( 0.0, px.y ) ).rgb, n3 = texture2D( tDiffuse, vUv - vec2( 0.0, px.y ) ).rgb;
      n0 /= 1.0 + n0; n1 /= 1.0 + n1; n2 /= 1.0 + n2; n3 /= 1.0 + n3;
      vec3 lo = min( m, min( min( n0, n1 ), min( n2, n3 ) ) ), hi = max( m, max( max( n0, n1 ), max( n2, n3 ) ) );
      vec3 w = sqrt( clamp( min( lo, 1.0 - hi ) / max( hi, vec3( 1e-4 ) ), 0.0, 1.0 ) ) * - ${q.sharp.toFixed(3)};
      m = clamp( ( ( n0 + n1 + n2 + n3 ) * w + m ) / ( 1.0 + 4.0 * w ), 0.0, 0.995 );
      c = m / ( 1.0 - m );` : ''}
      ${q.rays ? 'c += texture2D( tStrahlen, vUv ).rgb * uStrahlen;' : ''}
      gl_FragColor = vec4( c, 1.0 );`;
    const m = out.material;
    out.uniforms.uPunkt = { value: new THREE.Vector2() };
    if (q.rays) {
      out.uniforms.tStrahlen = { value: null };
      out.uniforms.uStrahlen = { value: 0 };
    }
    m.fragmentShader = m.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\n uniform sampler2D tStrahlen;\n uniform float uStrahlen;\n uniform vec2 uPunkt;')
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );', read);
  }

  /** neue Fenstergröße oder Auflösung: Kameras und Zwischenbilder sofort, die Leinwand beim Zeichnen */
  resize() {
    // in einem versteckten Fenster ist alles 0 Pixel groß
    const w = window.innerWidth || 1, h = window.innerHeight || 1;
    const ratio = this._ratio();
    this.size = { w, h, ratio };
    this._canvasDirty = true;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(w, h);
    }
  }

  render(showViewmodel) {
    if (this.timing) this.timer.begin();
    if (this.direct) {
      const r = this.renderer;
      this._applyCanvas();
      r.setRenderTarget(null);
      r.autoClear = true;
      r.render(this.scene, this.camera);
      if (showViewmodel) {
        r.autoClear = false;
        r.clearDepth();
        r.render(this.viewScene, this.viewCamera);
        r.autoClear = true;
      }
    } else {
      this.viewPass.enabled = showViewmodel;
      this.composer.render();
    }
    this.timer.end();
  }
}
