import * as THREE from 'three';
import { LIGHT } from '../world/simple.js';
import MASS from './atlas.json';

// Alle Teilchen des Spiels (Rauch, Feuer, Staub, Funken, Splitter) in einem einzigen Zeichenaufruf: Vierecke, die zur
// Kamera schauen, von hinten nach vorn sortiert. Die Bilder kommen aus einem gemeinsamen Atlas, der in Blender aus echten
// Gas-Simulationen gerechnet ist (blender/effekte.py). Darin stehen keine fertigen Farben, sondern wie viel Licht von
// rechts, links und oben ankommt und wie heiß es ist: Der Shader beleuchtet den Rauch mit der Sonne der Karte.

const BASE = import.meta.env.BASE_URL + 'assets/textures/effekte/';

/** Was ein Teilchen ist (bestimmt Bildfolge und Rechnung im Shader) */
export const ART = { rauch: 0, feuerball: 1, funke: 2, splitter: 3, leuchten: 4, staub: 5, flamme: 6 };

// Atlas: 8 x 8 Zellen, Zeile von oben. Erste Zelle und Zahl der Bilder
const FOLGE = { feuerball: [0, 24], ballenA: [24, 8], ballenB: [32, 8], staub: [48, 8] };

let atlas = null;
let klein = null, gross = null, will = false;

/** Der Atlas (eine Textur für alle); startet in der kleinen Fassung */
export function atlasTexture(bild = null) {
  if (!atlas) {
    atlas = new THREE.Texture();
    atlas.generateMipmaps = true;
    atlas.minFilter = THREE.LinearMipmapLinearFilter;
    atlas.flipY = false;
  }
  if (bild && !klein) {
    klein = bild;
    atlas.image = bild;
    atlas.needsUpdate = true;
  }
  return atlas;
}

/** ab Mittel die große Fassung (2048), darunter die kleine (1024: ein Viertel des Grafikspeichers) */
export async function atlasStufe(level) {
  will = level >= 2;
  if (will && !gross) gross = await new THREE.ImageLoader().loadAsync(`${BASE}atlas.webp`).catch(() => null);
  const b = will && gross ? gross : klein;
  if (!b || !atlas || atlas.image === b) return;
  atlas.dispose();
  atlas.image = b;
  atlas.needsUpdate = true;
}

/** Glut (0 bis 1) als Farbe: dunkelrot, orange, gelbweiß; dieselbe Kurve wie in blender/effekte.py */
export const GLUT_GLSL = /* glsl */ `
vec3 glutFarbe(float h) {
  float q = h * h;
  return vec3(2.5 * h * (0.55 + 0.45 * h), 1.8 * q, 0.5 * q * q);
}`;

/**
 * Licht im Rauch, je Eckpunkt: wie stark die drei Lichtbilder (rechts, links, oben) zählen. s: Sonne in der Ebene des
 * gedrehten Bildes (x nach rechts, y nach oben, z zur Kamera). Gegenlicht scheint durch, Licht von vorn macht flach.
 */
export const RAUCHLICHT_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmb0;
#ifdef FEIN
varying vec3 vWege;
varying vec3 vSonne;
varying vec3 vHimmel;
#else
varying vec4 vWege;
#endif
vec3 rauchLicht(vec3 s) {
  float vorn = abs(s.z) * (s.z > 0.0 ? 0.34 : 0.24);
  float unten = max(-s.y, 0.0) * 0.35;
  return vec3(max(s.x, 0.0), max(-s.x, 0.0), max(s.y, 0.0)) * 0.95 + vec3(vorn + unten, vorn + unten, vorn * 0.5);
}
// Licht an den Bildpunkt weitergeben; sonne: wie viel davon hier ankommt. Zurück kommt der Farbton des Rauchs. Ab Mittel
// sind Sonne und Himmel getrennt (warme Licht-, kühle Schattenseite), darunter steckt alles in vier Zahlen
vec3 lichtWeiter(vec3 s, vec3 sonne) {
  vec3 w = rauchLicht(s);
  #ifdef FEIN
  vWege = w;
  vSonne = sonne;
  vHimmel = uAmb0;
  return vec3(1.0);
  #else
  float hell = dot(sonne, vec3(0.333)), himmel = dot(uAmb0, vec3(0.333));
  vWege = vec4(w * hell + vec3(0.0, 0.0, 0.62 * himmel), 0.42 * himmel);
  return (sonne * 0.6 + uAmb0) / max(hell * 0.6 + himmel, 1e-4);
  #endif
}`;
/** Gegenstück im Bildpunkt: b = die drei Lichtbilder */
export const RAUCHLICHT_FRAG = /* glsl */ `
#ifdef FEIN
varying vec3 vWege;
varying vec3 vSonne;
varying vec3 vHimmel;
vec3 imRauch(vec3 b) { return vSonne * dot(b, vWege) + vHimmel * (0.42 + 0.62 * b.z); }
#else
varying vec4 vWege;
float imRauch(vec3 b) { return dot(b, vWege.xyz) + vWege.w; }
#endif`;

const VERT = /* glsl */ `
attribute vec4 iOrt;
attribute vec4 iFarbe;
attribute vec4 iBild;
attribute vec4 iZug;
attribute vec4 iRest;
uniform float uGroesst;
varying vec2 vOrt;
varying vec4 vUv;
varying vec4 vFarbe;
varying vec4 vArt;
${RAUCHLICHT_GLSL}
vec2 zelle(float n, vec2 p) { return (vec2(mod(n, 8.0), floor(n / 8.0)) + p) / 8.0; }
void main() {
  vec4 mv = viewMatrix * vec4(iOrt.xyz, 1.0);
  float art = floor(iZug.w);
  // höchstens so groß wie das Bild: mitten im Rauch soll nicht ein Teilchen den ganzen Schirm mehrfach füllen
  float gr = min(iOrt.w, uGroesst * max(-mv.z, 0.05));
  float c = cos(iBild.x), s = sin(iBild.x);
  vec2 p = position.xy;
  vOrt = p * 2.0;
  vec3 zug = (viewMatrix * vec4(iZug.xyz, 0.0)).xyz;
  float lang = length(zug.xy);
  bool strich = lang > 1e-4 && art < 4.5;
  if (art > 4.5) {
    // Staubstoß: der Fuß bleibt am Einschlag, der Strahl zeigt von der Fläche weg (iZug), auf die Kamera zu wird er kurz
    vec3 weg = normalize(zug + vec3(0.0, 1e-5, 0.0));
    float l = length(weg.xy), h = max(l, 0.55);
    vec2 r = l > 1e-3 ? weg.xy / l : vec2(0.0, 1.0);
    mv.xy += (r * (p.y * h + 0.5 * l) + vec2(r.y, -r.x) * p.x) * gr;
    mv.z += 0.3 * gr * (1.0 - l);
    c = r.y;
    s = -r.x;
    art = 0.0;
  } else if (strich) {
    // Funke mit Schweif: in Flugrichtung gestreckt, der Kopf bleibt vorn
    vec2 r = zug.xy / lang;
    mv.xy += r * (p.x * (gr + lang) - 0.5 * lang) + vec2(-r.y, r.x) * p.y * gr;
  } else {
    mv.xy += vec2(p.x * c - p.y * s, p.x * s + p.y * c) * gr;
  }
  gl_Position = projectionMatrix * mv;
  // gespiegelt: jede zweite Wolke zeigt die andere Seite
  float seite = fract(iZug.w) > 0.25 ? -1.0 : 1.0;
  vec2 q = clamp(vec2(p.x * seite, -p.y) + 0.5, 0.004, 0.996);
  vUv = vec4(zelle(iBild.y, q), zelle(iBild.z, q));
  vFarbe = iFarbe;
  vArt = vec4(art, iBild.w, strich ? 1.0 : 0.0, 1.0);
  // weicher Übergang am Boden: Höhe des Eckpunkts über dem Boden, im Verhältnis zur Ausblendhöhe
  vec3 welt = (vec4(mv.xyz - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;
  vArt.w = iRest.z > 0.0 ? (welt.y - iRest.x) / iRest.z : 1.0;
  vec3 l = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
  vec3 ton = lichtWeiter(vec3((l.x * c + l.y * s) * seite, l.y * c - l.x * s, l.z), uSunColor * iRest.y);
  if (art < 0.5) vFarbe.rgb *= ton;
}`;

const FRAG = /* glsl */ `
uniform sampler2D map;
varying vec2 vOrt;
varying vec4 vUv;
varying vec4 vFarbe;
varying vec4 vArt;
${RAUCHLICHT_FRAG}
${GLUT_GLSL}
void main() {
  vec4 t = texture2D(map, vUv.xy);
  #ifdef FEIN
  t = mix(t, texture2D(map, vUv.zw), vArt.y);
  #endif
  vec3 col;
  float a = vFarbe.a, deckt = 1.0;
  if (vArt.x < 1.5) {
    a *= t.a * clamp(vArt.w, 0.0, 1.0);
    // die leeren Ecken der Bilder kosten so weder Farbrechnung noch Mischen
    if (a < 0.006) discard;
    // Feuerball: vFarbe gibt an, wie hell er glüht, der Qualm darin ist rußig
    if (vArt.x > 0.5) col = 0.14 * imRauch(vec3(t.g, max(0.0, 0.9 - t.g), t.b)) + glutFarbe(t.r) * vFarbe.rgb;
    else col = vFarbe.rgb * imRauch(t.rgb);
  } else if (vArt.x > 2.5 && vArt.x < 3.5) {
    // Splitter: kantige Brocken, oben hell, unten dunkel
    float d = max(max(abs(vOrt.x) * 1.15, abs(vOrt.y) * 1.45), abs(vOrt.x * 0.8 + vOrt.y) * 0.95);
    a *= smoothstep(0.95, 0.75, d);
    col = vFarbe.rgb * imRauch(vec3(0.3, 0.3, 0.6 + 0.3 * vOrt.y));
  } else {
    // Funke: glühender Punkt, mit Schweif nach hinten dünner und dunkler
    float r = length(vOrt);
    float punkt = r < 0.25 ? 1.0 - 0.8 * r : 0.8 * max(0.0, 1.0 - r) / 0.75;
    float k = vOrt.x * 0.5 + 0.5;
    float strich = max(0.0, 1.0 - abs(vOrt.y) / (0.25 + 0.75 * k)) * k * k * smoothstep(1.0, 0.86, vOrt.x);
    a *= mix(punkt, strich * 1.6, vArt.z);
    col = vFarbe.rgb;
    deckt = vArt.x > 3.5 ? 1.0 : 0.0;
  }
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Deckendes und Leuchtendes in einem Aufruf: Farbe schon mit Alpha malgenommen, Leuchtendes verdeckt nichts
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * deckt);
}`;

const SCHRITT = 20;
const FELDER = ['ort', 'tempo', 'c', 'c0', 'c1'];
const _s = new THREE.Vector3();

/** Fläche mit abgeschnittenen Ecken: 17 % weniger Bildpunkte als ein Quadrat, das Bild darin ist ohnehin rund */
export function achteck() {
  const g = new THREE.InstancedBufferGeometry();
  const k = 0.5 * Math.tan(Math.PI / 8);
  const p = [[0.5, -k], [0.5, k], [k, 0.5], [-k, 0.5], [-0.5, k], [-0.5, -k], [-k, -0.5], [k, -0.5]];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p.flatMap(([x, y]) => [x, y, 0])), 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
  return g;
}

export class Sprites {
  constructor(max) {
    this.max = max;
    this.n = 0;
    // Anteil der Teilchen, die wirklich entstehen (Grafikstufe "Sehr niedrig": weniger)
    this.share = 1;
    for (const f of FELDER) this[f] = new Float32Array(max * 3);
    for (const f of ['size', 'alpha', 'rot', 'life', 'maxLife', 's0', 's1', 'a0', 'grav', 'drag', 'spin', 'cool', 'zug', 'boden', 'weich', 'sonne', 'bild', 'folge', 'tiefe', 'hoch']) this[f] = new Float32Array(max);
    this.art = new Uint8Array(max);
    this.seite = new Uint8Array(max);
    this.erste = new Uint8Array(max);
    this.bilder = new Uint8Array(max);
    this.modus = new Uint8Array(max);
    // Plätze: vorn die belegten in Zeichenreihenfolge (von hinten nach vorn), dahinter die freien
    this.reihe = new Uint16Array(max);
    for (let i = 0; i < max; i++) this.reihe[i] = i;
    const g = achteck();
    this.werte = new THREE.InstancedInterleavedBuffer(new Float32Array(max * SCHRITT), SCHRITT).setUsage(THREE.DynamicDrawUsage);
    ['iOrt', 'iFarbe', 'iBild', 'iZug', 'iRest'].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.werte, 4, k * 4)));
    g.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      name: 'Teilchen',
      uniforms: { map: { value: atlasTexture() }, uGroesst: { value: 1.5 }, uSunDir: LIGHT.uSunDir, uSunColor: LIGHT.uSunColor, uAmb0: LIGHT.uAmb0 },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'Teilchen';
    this.mesh.frustumCulled = false;
    this.geometry = g;
  }

  /** weiche Übergänge zwischen den Bildern der Folge (ab Mittel; darunter reicht ein Blick in die Textur) */
  setFein(on) {
    if (!!this.material.defines.FEIN === on) return;
    if (on) this.material.defines.FEIN = 1;
    else delete this.material.defines.FEIN;
    this.material.needsUpdate = true;
  }

  /**
   * Ein Teilchen. o: color, color2 und cool (Farbe am Ende, wie schnell), life, size0, size1, alpha, gravity, drag, spin,
   * delay (erst später zu sehen); dazu zug (Schweif in Sekunden Flugweg), boden und weich (Höhe des Bodens, über dieser
   * Strecke ausblenden), sonne (0 im Schatten bis 1), dreh (feste Drehung), start (erstes Bild), immer (fällt auch auf Sehr niedrig nicht weg)
   */
  spawn(art, p, v, o) {
    if (this.share < 1 && !o.immer && Math.random() > this.share) return;
    let i;
    if (this.n >= this.max) i = this.reihe[Math.floor(Math.random() * this.max)];
    else i = this.reihe[this.n++];
    const j = i * 3;
    this.ort[j] = p.x; this.ort[j + 1] = p.y; this.ort[j + 2] = p.z;
    this.tempo[j] = v.x; this.tempo[j + 1] = v.y; this.tempo[j + 2] = v.z;
    this.c.set(o.color, j);
    this.cool[i] = o.cool ?? 0;
    if (o.cool) {
      this.c0.set(o.color, j);
      this.c1.set(o.color2, j);
    }
    this.life[i] = -(o.delay ?? 0);
    this.maxLife[i] = o.life;
    this.s0[i] = o.size0;
    this.s1[i] = o.size1 ?? o.size0;
    this.a0[i] = o.alpha ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.rot[i] = o.dreh ?? Math.random() * Math.PI * 2;
    this.spin[i] = (Math.random() - 0.5) * (o.spin ?? 1);
    this.zug[i] = o.zug ?? 0;
    this.boden[i] = o.boden ?? 0;
    this.weich[i] = o.boden === undefined ? 0 : o.weich ?? 0.3;
    this.sonne[i] = o.sonne ?? 1;
    this.size[i] = this.s0[i];
    this.alpha[i] = this.a0[i] * 0.3;
    this.hoch[i] = 0;
    this.seite[i] = Math.random() < 0.5 ? 1 : 0;
    // Flamme (brennende Wracks): kurzes Stück aus der Mitte des Feuerballs, Größe wie angegeben
    this.art[i] = art === ART.flamme ? ART.feuerball : art;
    this.modus[i] = art === ART.feuerball ? 1 : art === ART.staub ? 2 : art === ART.flamme ? 3 : 0;
    const f = art === ART.feuerball || art === ART.flamme ? FOLGE.feuerball : art === ART.staub ? FOLGE.staub : Math.random() < 0.5 ? FOLGE.ballenA : FOLGE.ballenB;
    this.erste[i] = f[0];
    this.bilder[i] = f[1];
    this.bild[i] = o.start ?? 0;
  }

  clear() {
    this.n = 0;
  }

  update(dt, camera) {
    const { reihe, life, maxLife, ort, tempo, size, alpha, c, tiefe } = this;
    const m = camera?.matrixWorldInverse.elements;
    let n = 0;
    for (let q = 0; q < this.n; q++) {
      const i = reihe[q];
      life[i] += dt;
      if (life[i] >= maxLife[i]) {
        continue;
      }
      reihe[n++] = i;
      if (life[i] < 0) {
        tiefe[i] = -1e9;
        continue;
      }
      const t = life[i] / maxLife[i], j = i * 3;
      const k = Math.exp(-this.drag[i] * dt);
      tempo[j] *= k;
      tempo[j + 1] = tempo[j + 1] * k - this.grav[i] * dt;
      tempo[j + 2] *= k;
      ort[j] += tempo[j] * dt;
      ort[j + 1] += tempo[j + 1] * dt;
      ort[j + 2] += tempo[j + 2] * dt;
      if (this.modus[i] === 1) {
        // Feuerball: Größe und Höhe stehen je Bild fest (aus der Simulation), s0 ist der Maßstab, s1 dehnt am Ende noch
        const f = this.folge[i] = this.bild[i] + (23 - this.bild[i]) * Math.pow(t, 0.62);
        const a = Math.floor(f), b = Math.min(a + 1, 23), u = f - a;
        const G = MASS.feuerball.groesse, H = MASS.feuerball.mitte;
        size[i] = (G[a] + (G[b] - G[a]) * u) * this.s0[i];
        this.hoch[i] = (H[a] + (H[b] - H[a]) * u) * this.s1[i];
        alpha[i] = this.a0[i] * Math.min(1, (1 - t) * 2.1);
      } else if (this.modus[i] === 2) {
        // Staubstoß: Breite je Bild ebenfalls aus der Simulation, s0 ist der Maßstab
        const f = this.folge[i] = 7 * Math.sqrt(t);
        const a = Math.floor(f), B = MASS.staub;
        size[i] = (B[a] + (B[Math.min(a + 1, 7)] - B[a]) * (f - a)) * this.s0[i];
        alpha[i] = this.a0[i] * (1 - t);
      } else if (this.modus[i] === 3) {
        size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
        alpha[i] = this.a0[i] * (1 - t * t) * Math.min(1, t * 8 + 0.2);
        this.folge[i] = 4 + 7.5 * t;
      } else {
        size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
        alpha[i] = this.a0[i] * (1 - t) * Math.min(1, t * 12 + 0.3);
        this.folge[i] = this.bild[i] + (7 - this.bild[i]) * t;
      }
      this.rot[i] += this.spin[i] * dt;
      if (this.cool[i] > 0) {
        const h = Math.min(1, t * this.cool[i]);
        const w = h * (2 - h);
        for (let a = j; a < j + 3; a++) c[a] = this.c0[a] + (this.c1[a] - this.c0[a]) * w;
      }
      tiefe[i] = m ? m[2] * ort[j] + m[6] * ort[j + 1] + m[10] * ort[j + 2] : 0;
    }
    this._frei(n);
    this.n = n;
    this._sortiere();
    this._schreibe();
  }

  // Die freien Plätze wieder hinter die belegten stellen
  _frei(n) {
    if (n === this.n) return;
    const da = (this.da ||= new Uint8Array(this.max));
    da.fill(0);
    for (let q = 0; q < n; q++) da[this.reihe[q]] = 1;
    let k = n;
    for (let i = 0; i < this.max; i++) if (!da[i]) this.reihe[k++] = i;
  }

  // Von hinten nach vorn. Von Bild zu Bild ändert sich wenig: Einfügen ist dann fast umsonst; bei großen Sprüngen
  // (Kamera herumgerissen, viele neue) übernimmt das eingebaute Sortieren
  _sortiere() {
    const { reihe, tiefe, n } = this;
    let rest = 24000;
    for (let q = 1; q < n; q++) {
      const i = reihe[q], d = tiefe[i];
      let k = q - 1;
      while (k >= 0 && tiefe[reihe[k]] > d) {
        reihe[k + 1] = reihe[k];
        k--;
        rest--;
      }
      reihe[k + 1] = i;
      if (rest < 0) {
        reihe.subarray(0, n).sort((a, b) => tiefe[a] - tiefe[b]);
        return;
      }
    }
  }

  _schreibe() {
    const w = this.werte.array, { reihe, ort, tempo, c } = this;
    let z = 0;
    for (let q = 0; q < this.n; q++) {
      const i = reihe[q];
      if (this.life[i] < 0) continue;
      const j = i * 3, o = z * SCHRITT;
      const f = this.folge[i];
      const a = Math.floor(f);
      w[o] = ort[j];
      w[o + 1] = ort[j + 1] + this.hoch[i];
      w[o + 2] = ort[j + 2];
      w[o + 3] = this.size[i];
      w[o + 4] = c[j]; w[o + 5] = c[j + 1]; w[o + 6] = c[j + 2];
      w[o + 7] = this.alpha[i];
      w[o + 8] = this.rot[i];
      w[o + 9] = this.erste[i] + a;
      w[o + 10] = this.erste[i] + Math.min(a + 1, this.bilder[i] - 1);
      w[o + 11] = f - a;
      const s = this.zug[i];
      w[o + 12] = tempo[j] * s; w[o + 13] = tempo[j + 1] * s; w[o + 14] = tempo[j + 2] * s;
      w[o + 15] = this.art[i] + (this.seite[i] ? 0.5 : 0);
      w[o + 16] = this.boden[i];
      w[o + 17] = this.sonne[i];
      w[o + 18] = this.weich[i];
      z++;
    }
    // ohne Teilchen nichts hochladen und nichts zeichnen, sonst nur den belegten Teil
    this.mesh.visible = z > 0;
    this.geometry.instanceCount = z;
    if (!z) return;
    this.werte.clearUpdateRanges();
    this.werte.addUpdateRange(0, z * SCHRITT);
    this.werte.needsUpdate = true;
  }
}
