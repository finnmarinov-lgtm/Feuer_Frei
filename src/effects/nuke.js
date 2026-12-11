import * as THREE from 'three';
import { scorchTexture, sparkTexture } from './textures.js';

// Explosion der Atombombe, von weitem gesehen: Blitz, Feuerball, Druckwelle und Staub am Boden, daraus
// wächst der Pilz. Der Pilz besteht aus vielen kleinen weichen Schwaden, die der Prozessor bewegt und von
// hinten nach vorne sortiert: ein einziger Zeichenaufruf. Jede Schwade trägt eine Textur mit Wölbung (Normale),
// so wirkt der Rauch dick und nicht wie ein Aufkleber. Seit Finns Wunsch vom 11.12.2026 sind es etwa sechsmal so
// viele, dafür kleinere (PUFF): gleiche Fläche, also kaum mehr Arbeit für die Grafikkarte, nur das Sortieren
// kostet kurz etwas mehr. Auf "Sehr niedrig" knapp ein Drittel davon, entsprechend größer.
// Noch am selben Tag (Finn): Der Pilz soll mehr eins sein, nicht vier Wolken (Kopf, Stiel, weißer Kondensring,
// Staubbank am Boden). Deshalb hängt jetzt alles zusammen: Der Staub am Boden steigt zum Stiel hin an und läuft
// nach außen flach und durchsichtig aus, der Stiel wächst breit aus ihm heraus, wird schlank und weitet sich oben
// in den Kopf hinein, dort mit dessen Farbe und Glut. Den Kondensring gibt es nicht mehr.

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute float iSize;
attribute float iRot;
attribute vec4 iCol;
attribute float iGlow;
uniform vec3 uSun;
varying vec2 vUv;
varying vec4 vCol;
varying float vGlow;
varying vec3 vL;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vCol = iCol;
  vGlow = iGlow;
  vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
  float c = cos(iRot), s = sin(iRot);
  vec2 q = position.xy * iSize;
  // Sonne in der Ebene der Schwade (für die gewölbte Beleuchtung)
  vec3 l = (viewMatrix * vec4(uSun, 0.0)).xyz;
  vL = vec3(l.x * c + l.y * s, -l.x * s + l.y * c, l.z);
  mvPosition.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c);
  gl_Position = projectionMatrix * mvPosition;
  // Tiefe etwas näher: sonst schneidet der Boden die Schwaden mit einer harten Kante ab
  vec4 nearer = projectionMatrix * vec4(mvPosition.xyz + normalize(-mvPosition.xyz) * iSize * 0.6, 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
uniform float uAmbient;
uniform float uFlash;
varying vec2 vUv;
varying vec4 vCol;
varying float vGlow;
varying vec3 vL;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  float a = t.a * vCol.a;
  if (a < 0.004) discard;
  vec2 nxy = t.rg * 2.0 - 1.0;
  vec3 n = vec3(nxy, sqrt(max(0.05, 1.0 - dot(nxy, nxy))));
  float d = max(0.0, dot(n, normalize(vL)) * 0.8 + 0.2);
  float ao = t.b;
  vec3 col = vCol.rgb * (uAmbient * (0.25 + 0.75 * ao) + 1.25 * d * (0.4 + 0.6 * ao));
  // Glut: in den Furchen zuerst, je heißer, desto gelber und flächiger
  // (weich verteilt, in den Furchen nur etwas stärker: sonst sieht es nach Lava aus)
  float g = vGlow;
  vec3 hot = mix(vec3(1.5, 0.2, 0.02), vec3(3.8, 1.7, 0.35), smoothstep(0.15, 0.9, g));
  hot = mix(hot, vec3(5.0, 4.0, 2.6), smoothstep(1.0, 1.9, g));
  float deep = smoothstep(0.3, 0.72, 1.0 - ao);
  col += hot * g * (0.32 + 0.75 * deep + 0.8 * smoothstep(0.6, 1.7, g)) * (0.55 + 0.45 * t.a);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const COUNT = { cap: 560, core: 170, stem: 470, base: 480 };
const TOTAL = Object.values(COUNT).reduce((a, b) => a + b, 0);
// Größe der Schwaden gegenüber dem alten Pilz aus wenigen großen
const PUFF = 0.4;
// "Sehr niedrig": Anteil der Schwaden (und um die Wurzel davon größer, damit der Pilz gleich dicht bleibt)
const SIMPLE_SHARE = 0.3;

// Farben (linear): oben auf dem Kopf hell in der Sonne, darunter dunkel und glühend, der Stiel zieht
// Staub hoch. Der Staub hat die Farbe der Gegend (world/landplan.js KIND).
const TOP = [0.6, 0.54, 0.47];
const UNDER = [0.19, 0.155, 0.13];
const STEM = [0.3, 0.25, 0.21];
export const DUST = { wueste: [0.6, 0.5, 0.38], gruen: [0.42, 0.37, 0.31], kueste: [0.56, 0.52, 0.47] };

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
// Farbe zwischen a und b (in ein festes Feld, wird sofort verbraucht)
const _c = [0, 0, 0];
const mix3 = (a, b, t) => {
  for (let i = 0; i < 3; i++) _c[i] = a[i] + (b[i] - a[i]) * t;
  return _c;
};

/**
 * Rauchballen aus vielen weich verschmolzenen Beulen in verschiedenen Größen (wie Blumenkohl).
 * R, G = Wölbung (Normale), B = wie frei die Stelle liegt (in den Furchen dunkel), A = Deckung
 */
function billowTexture(n = 256) {
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blobs = [];
  const add = (count, reach, r0, r1, lift) => {
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996 + rnd() * 1.1;
      const r = reach * Math.sqrt((i + 0.35) / count);
      const base = 0.5 * Math.sqrt(Math.max(0, 1 - (r / 0.86) ** 2));
      blobs.push([Math.cos(a) * r, Math.sin(a) * r, base + lift + (rnd() - 0.5) * 0.05, r0 + rnd() * (r1 - r0)]);
    }
  };
  // große Ballen, darauf mittlere und kleine
  add(16, 0.56, 0.24, 0.34, -0.12);
  add(40, 0.66, 0.12, 0.2, -0.03);
  add(70, 0.72, 0.06, 0.11, 0.015);
  const K = 22;
  const H = new Float32Array(n * n).fill(Math.exp(K * -0.12)), F = new Float32Array(n * n);
  // jeder Ballen wirkt nur in seiner Umgebung
  for (const [cx, cy, cz, r] of blobs) {
    const reach = r * 1.733;
    const px0 = (v) => Math.min(n - 1, Math.max(0, Math.floor(((v + 1) / 2) * n)));
    for (let y = px0(cy - reach); y <= px0(cy + reach); y++) {
      const dy = ((y + 0.5) / n) * 2 - 1 - cy;
      for (let x = px0(cx - reach); x <= px0(cx + reach); x++) {
        const dx = ((x + 0.5) / n) * 2 - 1 - cx;
        const q = (dx * dx + dy * dy) / (r * r);
        if (q > 3) continue;
        const i = y * n + x;
        F[i] += Math.exp(-q * 1.7);
        H[i] += Math.exp(K * (cz + r * (1 - q) * 0.62));
      }
    }
  }
  for (let i = 0; i < H.length; i++) H[i] = Math.log(H[i]) / K;
  // Mittel über ein Quadrat, zeilen- und spaltenweise (schnell)
  const blur = (src, r) => {
    const tmp = new Float32Array(n * n), out = new Float32Array(n * n);
    const pass = (from, to, step, line) => {
      for (let l = 0; l < n; l++) {
        for (let i = 0; i < n; i++) {
          let t = 0;
          for (let k = -r; k <= r; k++) t += from[l * line + Math.min(n - 1, Math.max(0, i + k)) * step];
          to[l * line + i * step] = t / (2 * r + 1);
        }
      }
    };
    pass(src, tmp, 1, n);
    pass(tmp, out, n, 1);
    return out;
  };
  const S = blur(H, 1);
  const near = blur(S, 5);
  const wide = blur(S, 14);
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const r = Math.hypot(((x + 0.5) / n) * 2 - 1, ((y + 0.5) / n) * 2 - 1);
      const l = S[y * n + Math.max(0, x - 1)], rr = S[y * n + Math.min(n - 1, x + 1)];
      const u = S[Math.max(0, y - 1) * n + x], d = S[Math.min(n - 1, y + 1) * n + x];
      let nx = (l - rr) * n * 0.27, ny = (u - d) * n * 0.27;
      const len = Math.hypot(nx, ny, 1);
      nx /= len;
      ny /= len;
      data[i * 4] = Math.round(127.5 + 127.5 * nx);
      data[i * 4 + 1] = Math.round(127.5 + 127.5 * ny);
      data[i * 4 + 2] = Math.round(255 * mix(clamp01(0.62 + (S[i] - near[i]) * 15 + (S[i] - wide[i]) * 2.6), 0.74, smooth(0.6, 0.9, r)));
      data[i * 4 + 3] = Math.round(255 * smooth(0.12, 1.15, F[i]) * (1 - smooth(0.62, 0.98, r)));
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export class NukeEffect {
  constructor(scene, sunDir) {
    this.scene = scene;
    this.active = false;
    this.simple = false;
    this.t = 0;
    this.pos = new THREE.Vector3();
    this.sun = sunDir;
    // Farbe des Staubs (setzt game/nuke.js nach der Gegend)
    this.dust = DUST.wueste;
    this.group = new THREE.Group();
    this.group.name = 'Atompilz';
    this.group.visible = false;
    scene.add(this.group);

    // Schwaden
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    for (const [name, n] of [['iPos', 3], ['iSize', 1], ['iRot', 1], ['iCol', 4], ['iGlow', 1]]) {
      geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(TOTAL * n), n).setUsage(THREE.DynamicDrawUsage));
    }
    geo.instanceCount = 0;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uSun: { value: new THREE.Vector3() }, uAmbient: { value: 0.42 }, uFlash: { value: 0 } }]);
    uniforms.uSun.value.copy(sunDir);
    uniforms.map = { value: billowTexture() };
    this.puffs = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name: 'Atompilz', uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true,
    }));
    this.puffs.frustumCulled = false;
    this.puffs.renderOrder = 4;
    this.group.add(this.puffs);

    // Lichtschein: großer weicher Fleck, der schnell wächst und vergeht
    const glowMat = () => new THREE.SpriteMaterial({
      map: sparkTexture(), color: new THREE.Color(5, 4.2, 3), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.halo = new THREE.Sprite(glowMat());
    this.halo.renderOrder = 5;
    this.core = new THREE.Sprite(glowMat());
    this.core.renderOrder = 3;
    this.group.add(this.halo, this.core);

    // Druckwelle: durchsichtige Kuppel, am Rand hell
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.ShaderMaterial({
      name: 'Druckwelle',
      uniforms: { uAlpha: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha; varying vec3 vN; varying vec3 vV;
        void main() {
          float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          gl_FragColor = vec4(vec3(1.0, 0.95, 0.88), uAlpha * pow(f, 4.0));
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.dome.renderOrder = 3;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);

    // Staubwalze am Boden, die mit der Druckwelle nach außen läuft
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 96, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      name: 'Staubring',
      uniforms: { uAlpha: { value: 0 }, uColor: { value: new THREE.Color(0.78, 0.7, 0.58) } },
      vertexShader: /* glsl */ `
        varying float vR;
        void main() {
          vR = length(position.xz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha; uniform vec3 uColor; varying float vR;
        void main() {
          float k = smoothstep(0.72, 0.97, vR) * (1.0 - smoothstep(0.985, 1.0, vR));
          gl_FragColor = vec4(uColor, uAlpha * k);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.ring.renderOrder = 3;
    this.group.add(this.ring);

    // verbrannter Boden
    this.scorch = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: scorchTexture(), color: 0x1a1510, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.scorch.renderOrder = 1;
    this.group.add(this.scorch);

    this.list = [];
    this.order = [];
  }

  /** Grafikstufe "Sehr niedrig": weniger Schwaden */
  setSimple(on) {
    this.simple = on;
  }

  start(pos) {
    this.active = true;
    this.t = 0;
    this.pos.copy(pos);
    this.group.visible = true;
    this.list = [];
    const share = this.simple ? SIMPLE_SHARE : 1;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (const [kind, n] of Object.entries(COUNT)) {
      const m = Math.max(6, Math.round(n * share));
      for (let i = 0; i < m; i++) {
        const u = (i + rnd(0.1, 0.9)) / m;
        this.list.push({
          // Wulst: Winkel um die Achse (Goldener Winkel) und um den Wulst (gleichmäßig) bilden ein Fibonacci-Gitter,
          // so verteilen sich die vielen kleinen Schwaden ohne Lücken und Klumpen
          kind, i, n: m, a: i * golden + rnd(-0.08, 0.08), u, w: kind === 'cap' ? u * Math.PI * 2 : rnd(0, Math.PI * 2),
          size: rnd(0.65, 1.3) * (this.simple ? 1 / Math.sqrt(SIMPLE_SHARE) : 1), rot: rnd(0, 6.28), spin: rnd(-0.12, 0.12),
          shade: rnd(0.8, 1.12), off: rnd(-1, 1), j: rnd(-1, 1),
          x: 0, y: 0, z: 0, s: 1, al: 0, gl: 0, r: 1, g: 1, b: 1, depth: 0, rotNow: 0,
        });
      }
    }
    this.order = this.list.map((_, i) => i);
    this.puffs.geometry.instanceCount = this.list.length;
    this.scorch.position.set(pos.x, pos.y + 0.35, pos.z);
    this.ring.position.set(pos.x, pos.y + 5, pos.z);
    const d = this.dust;
    this.ring.material.uniforms.uColor.value.setRGB(Math.min(1, d[0] * 1.3), Math.min(1, d[1] * 1.3), Math.min(1, d[2] * 1.3));
    this.dome.position.copy(pos);
  }

  clear() {
    this.active = false;
    this.group.visible = false;
    this.puffs.geometry.instanceCount = 0;
  }

  /** Stärke des Lichtblitzes auf die Umgebung (1 = voll) */
  get flash() {
    if (!this.active) return 0;
    const t = this.t;
    return Math.min(1, Math.exp(-t * 2.4) + 0.14 * Math.exp(-t * 0.4));
  }

  /** Höhe, in der der Kopf des Pilzes gerade ist (für die Kamera) */
  get height() {
    return 40 + 300 * (1 - Math.exp(-this.t / 3.7));
  }

  /** Radius der Druckwelle (etwa Schallgeschwindigkeit) */
  get shock() {
    return 14 + 345 * this.t;
  }

  update(dt, camera) {
    if (!this.active) return;
    this.t += dt;
    const t = this.t;
    const P = this.pos;
    // Pilzkopf: steigt erst schnell, dann langsamer, und wird dabei breiter
    const H = this.height;
    const R = 26 + 112 * (1 - Math.exp(-t / 3.1));
    const thick = R * (0.5 + 0.06 * Math.sin(t * 0.7));
    const roll = t * 0.95 * Math.exp(-t * 0.05);
    const heat = Math.exp(-t / 1.9);
    const ember = Math.exp(-t / 6.5);
    const grow = smooth(0, 0.55, t);
    // erst nur Feuerball, dann Rauch: oben hell in der Sonne, unten dunkel
    const cool = smooth(1.2, 6, t);
    // Staub am Boden: läuft weg, der Fuß des Stiels wird mit ihm breiter
    const spread = 1 - Math.exp(-t / 2.9);
    const foot = 20 + 50 * spread;
    const reach = 50 + 260 * spread;
    // Richtung zur Sonne, waagerecht: die Sonnenseite des Pilzes ist heller
    const sl = Math.hypot(this.sun.x, this.sun.z) || 1;
    const sx = this.sun.x / sl, sz = this.sun.z / sl;
    const dust = this.dust;
    for (const p of this.list) {
      let x = 0, y = 0, z = 0, s = 1, al = 0, gl = 0, shade = p.shade, col = TOP, tone = 0, sunny = 0;
      if (p.kind === 'cap') {
        // Wulst, der sich nach innen einrollt; breiter als hoch
        const w = p.w + roll * 1.5;
        const sw = Math.sin(w);
        // etwas vor und hinter der Oberfläche: so wirkt der Wulst dick
        const dep = 1 + p.j * 0.16;
        const rr = R + Math.cos(w) * thick * 0.85 * dep;
        x = Math.cos(p.a) * rr;
        z = Math.sin(p.a) * rr;
        y = H + sw * thick * 0.6 * dep + p.off * 4;
        s = (30 + R * 0.62) * p.size;
        al = grow;
        // unten glüht es am längsten
        const low = clamp01(0.55 - 0.6 * sw);
        gl = heat * 2 + ember * 0.85 * low * low;
        tone = clamp01(0.5 + 0.55 * sw) * cool;
        sunny = (Math.cos(p.a) * sx + Math.sin(p.a) * sz) * clamp01(rr / R);
      } else if (p.kind === 'core') {
        const rr = R * 0.85 * Math.sqrt(p.u);
        x = Math.cos(p.a) * rr;
        z = Math.sin(p.a) * rr;
        y = H + thick * (0.6 + 0.32 * (1 - p.u)) + p.off * 8;
        s = (34 + R * 0.7) * p.size;
        al = grow;
        gl = heat * 1.9 + ember * 0.1;
        tone = (0.75 + 0.25 * (1 - p.u)) * cool;
        sunny = (Math.cos(p.a) * sx + Math.sin(p.a) * sz) * Math.sqrt(p.u) * 0.6;
      } else if (p.kind === 'stem') {
        // Stiel: wächst breit aus dem Staub am Boden, wird in der Mitte schlank und weitet sich oben in den Kopf
        // hinein (bis an den Wulst); zieht dabei langsam nach oben
        const h = (p.u + t * 0.045) % 1;
        const mid = 14 + 0.2 * R;
        const out = h < 0.5 ? mix(foot, mid, smooth(0, 0.42, h)) : mix(mid, 0.5 * R, smooth(0.55, 1, h));
        // fast alle Schwaden auf dem Mantel: so ist der Umriss geschlossen
        const rr = out * (0.62 + 0.38 * Math.sqrt(Math.abs(p.off))) * (0.6 + 0.4 * grow);
        const ang = p.a + t * 0.22;
        x = Math.cos(ang) * rr;
        z = Math.sin(ang) * rr;
        y = 6 + h * Math.max(12, H - thick * 0.1 - 6);
        s = (out * 0.9 + 32) * p.size;
        al = smooth(0.2, 1.1, t) * smooth(0, 0.05, h) * (1 - smooth(0.96, 1, h));
        // unten in der Farbe des Staubs, oben in Farbe und Glut der Unterseite des Kopfes
        const up = smooth(0.68, 1, h);
        gl = heat * mix(1.5, 2, up) + ember * mix(0.45 * h * h, 0.85, up);
        col = mix3(mix3(dust, STEM, smooth(0.05, 0.6, h)), UNDER, up);
        shade *= 0.95;
        sunny = Math.cos(ang) * sx + Math.sin(ang) * sz;
      } else {
        // Staub am Boden: läuft nach allen Seiten weg, am Stiel steigt er an (dort geht er in den Stiel über),
        // nach außen wird er flach und dünn und geht in den Boden über
        const q = Math.sqrt(p.u);
        const rr = foot * 0.6 + (reach - foot * 0.6) * q;
        x = Math.cos(p.a) * rr;
        z = Math.sin(p.a) * rr;
        y = 6 + 8 * Math.abs(p.off) + 34 * smooth(0.3, 3, t) * (1 - q) ** 2;
        s = (40 + 60 * spread) * p.size * (1.1 - 0.35 * q);
        al = smooth(0.08, 0.7, t) * 0.85 * (1 - 0.55 * smooth(5, 14, t)) * (1 - 0.8 * q ** 1.6);
        gl = heat * 1.1 * (1 - q);
        col = dust;
        shade *= 0.9;
      }
      p.x = P.x + x;
      p.y = P.y + y;
      p.z = P.z + z;
      p.s = s * PUFF;
      p.al = al;
      p.gl = gl;
      p.rotNow = p.rot + p.spin * t;
      if (col === TOP) col = mix3(UNDER, TOP, tone);
      shade *= 0.86 + 0.2 * sunny;
      p.r = col[0] * shade;
      p.g = col[1] * shade;
      p.b = col[2] * shade;
    }
    this._upload(camera);

    // Lichtschein und Kern des Feuerballs
    const f = Math.exp(-t * 2);
    this.halo.position.set(P.x, P.y + Math.min(H, 90), P.z);
    this.halo.scale.setScalar(420 + 900 * smooth(0, 0.6, t));
    this.halo.material.opacity = Math.min(1, 1.3 * f);
    this.core.position.set(P.x, P.y + H * 0.95, P.z);
    this.core.scale.setScalar(70 + R * 3.1);
    this.core.material.opacity = 0.75 * Math.exp(-t / 2.6);
    this.core.material.color.setRGB(4 * heat + 0.9, 1.9 * heat + 0.22, 0.9 * heat * heat + 0.02);

    // Druckwelle
    const rs = this.shock;
    this.dome.scale.setScalar(rs);
    this.dome.material.uniforms.uAlpha.value = 0.8 * Math.exp(-t * 1.1) * smooth(0, 0.12, t);
    this.dome.visible = t < 4;
    this.ring.scale.set(rs, 1, rs);
    this.ring.material.uniforms.uAlpha.value = 0.62 * Math.exp(-t * 0.85) * smooth(0.02, 0.2, t);
    this.ring.visible = t < 5;
    this.scorch.scale.setScalar(230 * smooth(0, 0.6, t) + 1);
    this.scorch.material.opacity = 0.9 * smooth(0.1, 0.8, t);
  }

  // von hinten nach vorne sortiert hochladen
  _upload(camera) {
    const fwd = camera.getWorldDirection(_fwd);
    const c = camera.position;
    for (const p of this.list) p.depth = (p.x - c.x) * fwd.x + (p.y - c.y) * fwd.y + (p.z - c.z) * fwd.z;
    this.order.sort((a, b) => this.list[b].depth - this.list[a].depth);
    const at = this.puffs.geometry.attributes;
    const pos = at.iPos.array, size = at.iSize.array, rot = at.iRot.array, col = at.iCol.array, glow = at.iGlow.array;
    this.order.forEach((k, i) => {
      const p = this.list[k];
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      size[i] = p.s;
      rot[i] = p.rotNow;
      col[i * 4] = p.r;
      col[i * 4 + 1] = p.g;
      col[i * 4 + 2] = p.b;
      col[i * 4 + 3] = p.al;
      glow[i] = p.gl;
    });
    for (const n of ['iPos', 'iSize', 'iRot', 'iCol', 'iGlow']) at[n].needsUpdate = true;
  }
}

const _fwd = new THREE.Vector3();
