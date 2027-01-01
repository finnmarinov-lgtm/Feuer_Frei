import * as THREE from 'three';
import { MAP } from './map.js';
import { simpleMaterial, LIGHT } from './simple.js';
import { KIND, planLand, ROAD, WOOD, woodAt, smooth, mix, mix3, clamp01, noise, fbm } from './landplan.js';
import { paintLand, PAINT } from './landpaint.js';
import { CLOSE } from './panorama.js';
import { SNOW, SNOW_COLOR } from './shade.js';
import { baumTextur, baumVorlagen } from './baumvorlagen.js';
import { autoNetz, bodenOrt, bodenTextur, BUESCHE, buschNetz, FELSEN, felsGruppe, mastNetz, umlandPlan } from './umland.js';

// Umgebung rund um die Karte, wie man sie aus dem Bomber und aus der Ferne sieht: Gelände bis zu den
// Bergen am Horizont, Orte mit Straßenraster, Felder, Haine, Wälder, Wadis oder ein Fluss, Flugplatz oder
// Containerhafen. Wo was steht, legt world/landplan.js fest; Felder, Straßen in den Orten, Wege und die
// Schatten der Bäume malt world/landpaint.js in ein Luftbild, das auf dem Boden liegt. Am Boden sieht man
// davon nichts (Mauern), deshalb wird sie nur im Flug und bei der Explosion gezeichnet und kostet sonst
// nichts. Gebäude sind in wenigen großen Zeichenaufrufen zusammengefasst, Bäume und Felsen sind Instanzen.
// Die Druckwelle der Atombombe (blast) drückt Häuser und Bäume platt, wenn sie vorbeikommt.
// Seit 22.12.2026 sieht man sie auch vom Boden aus: was näher als CLOSE steht, als echte Häuser und Bäume (near),
// alles dahinter als fertiges Bild im Himmel (world/panorama.js, blender/fernsicht.py).
// Seit 04.12.2026: Straßen, Wadis und Fluss laufen durch Täler (Vales), an den Bergen wird nichts gebaut oder
// gemalt, und an steilen Hängen zeigt der Boden kein Luftbild (es wäre dort lang gezogen).

const SIZE = 3400;
const N = 112;
// so weit um die Karte herum bleibt es flach
const FLAT0 = 85;
const FLAT1 = 300;
// Ring der Berge: von hier an steigen sie an, ab hier sind sie ganz da
const MOUNT0 = 820;
const MOUNT1 = 1300;
// fein gemalter Ausschnitt des Luftbilds rund um die Karte (halbe Breite in Metern, Bildpunkte)
const NAHBILD = { half: 360, size: 2048 };
// blanke Erde und trockenes Gras; Gestrüpp im Boden
const ERDFARBE = { wueste: [0.42, 0.285, 0.175], gruen: [0.25, 0.235, 0.105], kueste: [0.37, 0.305, 0.18] };
const BUSCHFARBE = { wueste: [0.105, 0.098, 0.045], gruen: [0.045, 0.062, 0.022], kueste: [0.05, 0.066, 0.028] };
// Täler: flacher Grund beiderseits der Mitte, dann steigen die Hänge über diese Breite an (Meter)
const VALE = { road: [ROAD / 2 + 14, 95], bed: [22, 115] };

// Druckwelle: Mitte (x, z) und Radius; Häuser und Bäume innerhalb liegen flach (alle Materialien teilen sich das)
const BLAST = { value: new THREE.Vector3(0, 0, -1) };

// Boden: Farbe des Geländes je Ecke, darüber das Luftbild (wo es gemalt ist), dazu eine feine Körnung.
// Licht wie bei den sparsamen Materialien (world/simple.js), schon je Ecke gerechnet.
const GROUND_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmb0;
uniform vec3 uAmbX;
uniform vec3 uAmbY;
uniform vec3 uAmbZ;
uniform vec3 uGlare;
attribute vec2 aOrt;
varying vec3 vBase;
varying vec3 vLight;
varying vec3 vPos;
varying vec3 vN;
// Schneedecke und Gestrüpp an dieser Stelle (umland.js, bodenOrt)
varying vec2 vOrt;
void main() {
  #include <begin_vertex>
  #include <project_vertex>
  #include <fog_vertex>
  vec3 n = normalize(normal);
  float toSun = max(0.0, dot(n, uSunDir));
  vLight = max(vec3(0.0), uAmb0 + uAmbX * n.x + uAmbY * n.y + uAmbZ * n.z + uGlare * toSun) + uSunColor * toSun;
  vBase = color;
  vPos = position;
  vN = n;
  vOrt = aOrt;
}`;
// durchsichtig: kein Luftbild
const CLEAR = new THREE.DataTexture(new Uint8Array(4), 1, 1);
CLEAR.needsUpdate = true;
const GROUND_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uGrain;
uniform sampler2D uOver;
uniform sampler2D uNah;
uniform float uNahR;
uniform sampler2D uRelief;
uniform float uReliefDa;
uniform vec4 uOverRect;
uniform vec3 uBusch;
uniform vec3 uErde;
uniform float uSnow;
varying vec3 vBase;
varying vec3 vLight;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vOrt;
void main() {
  vec2 xz = vPos.xz;
  float steep = 1.0 - vN.y;
  // drei Größen, die mittlere verdreht: sonst sieht man aus der Luft die Kacheln. Was R, G, B und A bedeuten: umland.js
  vec4 g0 = texture2D(uGrain, xz / 68.0), g1 = texture2D(uGrain, xz.yx / 422.0 + 0.3);
  #ifdef LEICHT
  // Sehr niedrig und Niedrig: ohne die feinste Größe (aus der Luft fast nur ihr Mittelwert), das bezahlt den Rest
  vec4 g2 = vec4(0.62, 0.0, 0.5, 0.5);
  #else
  vec4 g2 = texture2D(uGrain, xz / 10.6 + 0.7);
  #endif
  float grain = g0.r * (0.55 + 0.72 * g1.r) * (0.42 + 0.94 * g2.r);
  vec4 over = texture2D(uOver, (xz - uOverRect.xy) * uOverRect.zw);
  #ifndef LEICHT
  if (uNahR > 0.0) {
    // rund um die Karte dasselbe Bild noch einmal, viermal so fein
    vec2 q = xz / uNahR;
    vec4 nah = texture2D(uNah, q * 0.5 + 0.5);
    over = mix(over, nah, smoothstep(0.99, 0.93, max(abs(q.x), abs(q.y))));
  }
  #endif
  // an steilen Hängen wäre das Luftbild lang gezogen (Streifen): dort nur die Farbe des Geländes
  float paint = over.a * (1.0 - smoothstep(0.25, 0.45, steep));
  // Gestrüpp: je dichter es hier wächst, desto mehr Büschel schauen heraus, in der Ferne als Flecken
  float dicht = clamp(vOrt.y * 0.85 + (g1.r - 0.6) * 1.5, 0.0, 1.0) * (1.0 - smoothstep(0.3, 0.8, paint));
  float busch = smoothstep(1.02 - 0.72 * dicht, 1.2 - 0.72 * dicht, g0.g) + 0.6 * smoothstep(1.0 - 0.6 * dicht, 1.25 - 0.6 * dicht, g1.g);
  busch = min(1.0, busch) * (1.0 - smoothstep(0.3, 0.5, steep));
  // magere Stellen: trockenes Gras und blanke Erde
  vec3 grund = mix(vBase, uErde * (0.8 + 0.5 * g1.g), smoothstep(0.1, 0.9, 0.3 - 0.6 * vOrt.x + 2.6 * (g1.r - 0.6) + 1.3 * (g0.r - 0.6)) * (1.0 - smoothstep(0.1, 0.3, steep)) * 0.8);
  // Felder und Wege etwas gedeckter als gemalt (sonst leuchten sie in der Sonne)
  float grau = dot(over.rgb, vec3(0.25, 0.65, 0.1));
  vec3 albedo = mix(grund, mix(vec3(1.06, 1.0, 0.86) * grau, over.rgb, 0.7) * 1.55, paint) * grain;
  // im Winter ist, was herausschaut, feuchte Erde und welkes Gras
  albedo = mix(albedo, uBusch * (0.55 + 0.8 * g2.r), busch * 0.85) * mix(vec3(1.0), vec3(0.56, 0.53, 0.53), uSnow);
  float licht = 1.0 + (g0.b - 0.5) * mix(0.2, 0.8, uSnow) + (g2.b - 0.5) * 0.4;
  float absatz = 0.0;
  if (steep > 0.12) {
    // Fels: Schichten und Fugen auf der Wand abgebildet statt von oben (dort gezogen)
    vec2 w = abs(vN.xz) + 0.001;
    w = w * w / dot(w, w);
    // die Schichten sind verbogen und fallen zur Seite ein
    float hoch = (vPos.y + dot(xz, vec2(0.05, -0.035))) / 130.0 + (g1.r - 0.6) * 0.3;
    float s = dot(vec2(texture2D(uGrain, vec2(xz.y / 230.0, hoch)).a, texture2D(uGrain, vec2(xz.x / 230.0 + 0.4, hoch + 0.27)).a), w);
    float wand = smoothstep(0.12, 0.34, steep);
    absatz = (s - 0.5) * wand;
    licht = mix(licht, 0.62 + 0.76 * s, wand);
  }
  if (uReliefDa > 0.0 && dot(xz, xz) > 360000.0) {
    // Berge aus der Luft: Farbe, Rinnen und Grate aus Blender (blender/fernsicht.py relief=1). An Wänden ist das Bild von
    // oben gezogen: dort nur seine mittlere Farbe (gröbere Zwischengröße), die Zeichnung kommt von den Schichten.
    vec4 re = texture2D(uRelief, xz / 3600.0 + 0.5, 4.5 * smoothstep(0.3, 0.55, steep));
    vec3 berg = re.rgb * re.rgb;
    // im Winter ohne das satte Rostbraun
    berg = mix(berg, dot(berg, vec3(0.3, 0.6, 0.1)) * vec3(1.14, 1.08, 1.04), uSnow * 0.65);
    albedo = mix(albedo, berg * (0.7 + 0.48 * grain), re.a * uReliefDa);
  }
  albedo *= licht;
  // Schnee: verweht, an steilen Felsen nur auf den Absätzen; dazwischen schauen Erde und Gestrüpp heraus. Gepflastertes und
  // Höfe (Deckkraft fast 1) sind geräumt und zertreten, in den Feldern stehen die Furchen heraus.
  float dicke = 0.47 + 0.42 * vOrt.x + 2.1 * (g1.r - 0.6) + 1.5 * (g0.r - 0.6) + 0.7 * (g2.r - 0.6) + 0.5 * (g0.b - 0.5) - 0.35 * busch;
  float decke = smoothstep(0.0, 0.62, dicke + 0.3 * paint) * (1.0 - 0.8 * busch);
  decke *= 1.0 - paint * (0.36 + mix(0.4 * smoothstep(0.11, 0.05, grau), 0.3, smoothstep(0.955, 0.995, paint)));
  decke *= smoothstep(0.46, 0.24, steep + (0.6 - grain) * 0.3 - absatz * 0.55);
  float glanz = clamp(0.5 + (g0.b - 0.5) * 0.9 + (g2.b - 0.5) * 0.4, 0.0, 1.0);
  vec3 schnee = ${SNOW_COLOR} * mix(vec3(0.55, 0.63, 0.78), vec3(1.13, 1.1, 1.05), glanz);
  albedo = mix(albedo, schnee, uSnow * decke);
  gl_FragColor = vec4(albedo * vLight, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Hauswand: 10 m breit und zwei Stockwerke hoch, kachelbar. Fenster mit Gewände, Sims und Läden, unten eine Tür;
 * je Haus fängt das Bild woanders an, damit nicht jedes gleich aussieht.
 */
const facadeTexture = () => canvasTexture(1024, 512, (g, w, h) => {
  let s = 7;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#efece6';
  g.fillRect(0, 0, w, h);
  // Putz: große helle und dunkle Wolken, Regenfahnen
  for (let i = 0; i < 240; i++) {
    const x = rand() * w, y = rand() * h, r = 20 + rand() * 70;
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    const c = rand() < 0.55 ? '92, 74, 52' : '255, 250, 240';
    f.addColorStop(0, `rgba(${c}, ${0.05 + rand() * 0.07})`);
    f.addColorStop(1, `rgba(${c}, 0)`);
    g.fillStyle = f;
    for (const o of [0, -w, w]) g.fillRect(x - r + o, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(70, 58, 44, ${rand() * 0.08})`;
    g.fillRect(rand() * w, rand() * h, 2 + rand() * 3, 1 + rand() * 2);
  }
  const m = 102.4, H = h / 2;
  const laden = (x, y, b, l) => {
    g.fillStyle = '#5b6f62';
    g.fillRect(x, y, b, l);
    g.fillStyle = 'rgba(20, 24, 20, 0.42)';
    for (let k = y + 6; k < y + l - 6; k += 7) g.fillRect(x + 4, k, b - 8, 2);
    g.strokeStyle = 'rgba(20, 24, 20, 0.5)';
    g.strokeRect(x + 1.5, y + 1.5, b - 3, l - 3);
  };
  for (let row = 0; row < 2; row++) {
    const unten = row === 1, y0 = row * H;
    for (let k = 0; k < 4; k++) {
      const x = (k + 0.5) * (w / 4), b = 0.46 * m, tuer = unten && k === 2;
      const top = y0 + (tuer ? 0.62 : 0.78) * m * 0.72, l = (tuer ? 2.35 : 1.4) * m * 0.72 + (tuer ? 28 : 0);
      // Gewände aus hellem Stein, Schatten in der Laibung
      g.fillStyle = '#d3cabb';
      g.fillRect(x - b - 9, top - 11, b * 2 + 18, l + 18);
      g.fillStyle = tuer ? '#5d4430' : '#1b2228';
      g.fillRect(x - b, top, b * 2, l);
      if (tuer) {
        g.strokeStyle = 'rgba(20, 12, 6, 0.6)';
        for (let i = 1; i < 6; i++) g.strokeRect(x - b + (i * b) / 3, top, 0.5, l);
      } else {
        const f = g.createLinearGradient(0, top, 0, top + l);
        f.addColorStop(0, 'rgba(8, 10, 12, 0.7)');
        f.addColorStop(0.3, 'rgba(120, 146, 168, 0.5)');
        f.addColorStop(1, 'rgba(60, 76, 90, 0.2)');
        g.fillStyle = f;
        g.fillRect(x - b, top, b * 2, l);
        g.fillStyle = '#cfc9bd';
        g.fillRect(x - 2.5, top, 5, l);
        g.fillRect(x - b, top + l * 0.36, b * 2, 4);
        // Sims mit Schatten
        g.fillRect(x - b - 13, top + l, b * 2 + 26, 9);
        g.fillStyle = 'rgba(40, 32, 24, 0.3)';
        g.fillRect(x - b - 13, top + l + 9, b * 2 + 26, 7);
        if ((k + row) % 4 === 1) laden(x - b, top, b * 2, l);
        else if ((k + row * 2) % 4 !== 3) {
          laden(x - b * 2 - 6, top, b, l);
          laden(x + b + 6, top, b, l);
        }
      }
      g.fillStyle = 'rgba(12, 10, 8, 0.5)';
      g.fillRect(x - b, top, b * 2, 7);
    }
    if (unten) {
      // Sockel
      g.fillStyle = 'rgba(96, 82, 66, 0.42)';
      g.fillRect(0, h - 0.6 * m * 0.72, w, 0.6 * m * 0.72);
      g.fillStyle = 'rgba(40, 32, 24, 0.35)';
      g.fillRect(0, h - 0.6 * m * 0.72, w, 2);
    }
  }
});

/** Dachziegel: Mönch und Nonne in Reihen, von Ziegel zu Ziegel andere Farbe (eine Kachel = 2 m) */
const roofTexture = () => canvasTexture(256, 256, (g, w, h) => {
  let s = 19;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const n = 8, z = 6, b = w / n, l = Math.ceil(h / z);
  for (let j = 0; j < z; j++) {
    for (let i = 0; i < n; i++) {
      const x = i * b, y = Math.round((j * h) / z), v = 205 + rand() * 50, t = rand() * 14;
      const f = g.createLinearGradient(x, 0, x + b, 0);
      const c = (k) => `rgb(${v * k}, ${(v - t) * k}, ${(v - t * 1.5) * k})`;
      f.addColorStop(0, c(0.42));
      f.addColorStop(0.3, c(0.95));
      f.addColorStop(0.55, c(1));
      f.addColorStop(0.85, c(0.7));
      f.addColorStop(1, c(0.42));
      g.fillStyle = f;
      g.fillRect(x, y, b, l);
      g.fillStyle = 'rgba(20, 8, 4, 0.5)';
      g.fillRect(x, y + l - 5, b, 5);
    }
  }
});

/** Straße: Asphalt mit hellen Randlinien und gestricheltem Mittelstreifen (Grau 0,23 mal helle Farbe, _paveRoads) */
const roadTexture = () => canvasTexture(128, 256, (g, w, h) => {
  g.fillStyle = 'rgb(132, 132, 132)';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.07)';
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2 + Math.random() * 3);
  }
  // Fahrspuren etwas dunkler, Ränder brüchig und sandig
  for (const x of [w * 0.27, w * 0.73]) {
    g.fillStyle = 'rgba(0, 0, 0, 0.09)';
    g.fillRect(x - 13, 0, 26, h);
  }
  for (let y = 0; y < h; y += 3) {
    g.fillStyle = 'rgba(214, 196, 160, 0.4)';
    g.fillRect(0, y, 2 + Math.random() * 4, 3);
    g.fillRect(w - 2 - Math.random() * 4, y, 6, 3);
  }
  g.fillStyle = 'rgba(246, 244, 236, 0.8)';
  g.fillRect(8, 0, 2.5, h);
  g.fillRect(w - 10.5, 0, 2.5, h);
  g.fillRect(w / 2 - 1.5, 0, 3, h * 0.45);
});

const ZERO_UV = [0, 0];

/**
 * Täler durch die Berge: Straßen, Wadis und der Fluss laufen auf flachem Grund, die Hänge steigen erst seitlich
 * an. Vorher kletterten sie über die Gipfel und sahen aus wie auf den Hang gemalt. Wadis und Fluss graben sich
 * auch in die Hügel ein (deep), Straßen nur in die Berge. Die Strecken liegen in einem Raster, jede in allen
 * Feldern, die ihr Tal berührt: eine Abfrage braucht dann nur ein Feld.
 */
class Vales {
  constructor(lines) {
    this.cell = 100;
    this.cells = new Map();
    for (const { pts, flat, side, deep } of lines) {
      const R = flat + side;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        // Straßen brauchen nur in den Bergen ein Tal
        if (!deep && Math.max(Math.hypot(ax, az), Math.hypot(bx, bz)) < MOUNT0 - R) continue;
        const seg = [ax, az, bx, bz, flat, side, deep ? 1 : 0];
        const c = this.cell;
        for (let ci = Math.floor((Math.min(ax, bx) - R) / c); ci <= Math.floor((Math.max(ax, bx) + R) / c); ci++) {
          for (let cj = Math.floor((Math.min(az, bz) - R) / c); cj <= Math.floor((Math.max(az, bz) + R) / c); cj++) {
            const k = (ci + 2048) * 4096 + (cj + 2048);
            let l = this.cells.get(k);
            if (!l) this.cells.set(k, (l = []));
            l.push(seg);
          }
        }
      }
    }
  }

  /** wie sehr (x, z) im Tal liegt, 0 bis 1: out.m für die Berge, out.h für die Hügel */
  at(x, z, out) {
    out.m = out.h = 0;
    const l = this.cells.get((Math.floor(x / this.cell) + 2048) * 4096 + (Math.floor(z / this.cell) + 2048));
    if (!l) return out;
    for (let i = 0; i < l.length; i++) {
      const [ax, az, bx, bz, flat, side, deep] = l[i];
      const dx = bx - ax, dz = bz - az;
      const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d >= flat + side) continue;
      const v = 1 - smooth(flat, flat + side, d);
      if (v > out.m) out.m = v;
      if (deep && v > out.h) out.h = v;
    }
    return out;
  }
}
const _vale = { m: 0, h: 0 };

/** Dreiecke sammeln: Lage, Normale, Farbe, Textur-Koordinaten, Mitte des Dings (für die Druckwelle) */
class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.uv = [];
    this.mid = [];
  }

  /** ebenes, konvexes Vieleck; von außen gesehen gegen den Uhrzeigersinn (dann zeigt die Normale nach außen) */
  poly(pts, color, mid, uvs = null) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    for (let i = 1; i + 1 < pts.length; i++) {
      for (const k of [0, i, i + 1]) {
        const p = pts[k], t = uvs ? uvs[k] : ZERO_UV;
        this.pos.push(p[0], p[1], p[2]);
        this.nor.push(nx, ny, nz);
        this.col.push(color[0], color[1], color[2]);
        this.uv.push(t[0], t[1]);
        this.mid.push(mid[0], mid[1], mid[2]);
      }
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    const set = (name, list, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    set('position', this.pos, 3);
    set('normal', this.nor, 3);
    set('color', this.col, 3);
    set('uv', this.uv, 2);
    set('mid', this.mid, 3);
    return g;
  }
}

/** Kasten aus vier Seiten und Deckel; T(u, y, v) rechnet in Weltkoordinaten um */
function box(B, T, u, v, hw, hd, y0, y1, color, mid) {
  const loop = [[u - hw, v + hd], [u + hw, v + hd], [u + hw, v - hd], [u - hw, v - hd]];
  for (let i = 0; i < 4; i++) {
    const [pu, pv] = loop[i], [qu, qv] = loop[(i + 1) % 4];
    B.poly([T(pu, y0, pv), T(qu, y0, qv), T(qu, y1, qv), T(pu, y1, pv)], color, mid);
  }
  B.poly(loop.map(([pu, pv]) => T(pu, y1, pv)), color, mid);
}

/** Mantel eines (schrägen) Zylinders oder Kegels um (cx, cz), dazu wahlweise Deckel und Boden */
function cylinder(B, cx, cz, y0, y1, r0, r1, n, color, mid, top = true, bottom = false) {
  const P = (a, y, r) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    B.poly([P(a1, y0, r0), P(a0, y0, r0), P(a0, y1, r1), P(a1, y1, r1)], color, mid);
  }
  if (top && r1 > 0) B.poly(Array.from({ length: n }, (_, i) => P(-(i / n) * Math.PI * 2, y1, r1)), color, mid);
  if (bottom) B.poly(Array.from({ length: n }, (_, i) => P((i / n) * Math.PI * 2, y0, r0)), color, mid);
}

/** Halbkugel (Kuppel) mit Mitte (cx, y, cz) */
function dome(B, cx, y, cz, r, n, rings, color, mid, flat = 1) {
  const P = (a, phi) => [cx + Math.cos(a) * Math.cos(phi) * r, y + Math.sin(phi) * r * flat, cz + Math.sin(a) * Math.cos(phi) * r];
  for (let k = 0; k < rings; k++) {
    const p0 = (k / rings) * (Math.PI / 2), p1 = ((k + 1) / rings) * (Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      if (k + 1 === rings) B.poly([P(a1, p0), P(a0, p0), P(a0, p1)], color, mid);
      else B.poly([P(a1, p0), P(a0, p0), P(a0, p1), P(a1, p1)], color, mid);
    }
  }
}

/** konvexe Hülle von Punkten [x, z] (für die aufgemalten Schatten) */
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}

// Bäume der Landschaft: welche Vorlage aus baumvorlagen.js
const SORTE = { palm: 'palme', leaf: 'laub', fir: 'tanne', olive: 'olive', pine: 'pinie' };

export class Landscape {
  constructor(scene, sunDir, assets) {
    this.scene = scene;
    this.assets = assets;
    this.sun = sunDir;
    this.group = new THREE.Group();
    this.group.name = 'Landschaft';
    this.group.visible = false;
    scene.add(this.group);
    // Nachbarschaft der Karte für die Sicht am Boden
    this.near = new THREE.Group();
    this.near.name = 'Nachbarschaft';
    scene.add(this.near);
    this.kind = null;
    this.plan = null;
    this.over = null;
    const mat = (name, opts = {}, squash = '') => {
      const m = simpleMaterial(new THREE.MeshStandardMaterial({ name, ...opts }));
      if (squash) {
        m.uniforms.uBlast = BLAST;
        m.vertexShader = m.vertexShader
          .replace('void main() {', `uniform vec3 uBlast;\n${squash === 'mid' ? 'attribute vec3 mid;\n' : ''}void main() {`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 c = ${squash === 'mid' ? 'mid' : '(instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz'};
    float hit = smoothstep(0.0, 70.0, uBlast.z - distance(c.xz, uBlast.xy));
    ${squash === 'mid' ? 'transformed.y = mix(transformed.y, c.y + (transformed.y - c.y) * 0.16, hit);' : 'transformed *= vec3(1.0, 1.0 - 0.86 * hit, 1.0);'}
  }`);
      }
      return m;
    };
    this.grain = bodenTextur(sunDir);
    this._mat = mat;
    this.mats = {
      land: new THREE.ShaderMaterial({
        name: 'Landschaft Boden',
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          ...LIGHT,
          uSnow: SNOW,
          uGrain: { value: this.grain },
          uOver: { value: CLEAR },
          uNah: { value: CLEAR },
          uNahR: { value: 0 },
          uBusch: { value: new THREE.Vector3(0.08, 0.08, 0.035) },
          uErde: { value: new THREE.Vector3(0.3, 0.24, 0.13) },
          uRelief: { value: CLEAR },
          uReliefDa: { value: 0 },
          uOverRect: { value: new THREE.Vector4(-PAINT.half, -PAINT.half, 1 / (2 * PAINT.half), 1 / (2 * PAINT.half)) },
        },
        vertexShader: GROUND_VERT,
        fragmentShader: GROUND_FRAG,
        vertexColors: true,
        fog: true,
      }),
      walls: mat('Landschaft Wände', { vertexColors: true, map: facadeTexture() }, 'mid'),
      roofs: mat('Landschaft Dächer', { vertexColors: true, map: roofTexture(), side: THREE.DoubleSide }, 'mid'),
      solid: mat('Landschaft Bauten', { vertexColors: true }, 'mid'),
      things: mat('Landschaft Dinge', {}, 'instance'),
      fels: mat('Landschaft Felsen', { vertexColors: true, map: assets.textures.kalkfels.diff }, 'instance'),
      kleinteil: mat('Landschaft Kleinteile', { vertexColors: true }, 'instance'),
      road: mat('Landschaft Straßen', { vertexColors: true, map: roadTexture(), side: THREE.DoubleSide }),
      shadow: new THREE.MeshBasicMaterial({
        name: 'Landschaft Schatten', color: 0x0c0a12, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }),
    };
    // im Winter geräumt (sonst findet man sich aus der Luft nicht zurecht)
    this.mats.road.uniforms.uSnow = { value: 0 };
    this.mats.road.polygonOffset = true;
    this.mats.road.polygonOffsetFactor = -2;
    this.mats.road.polygonOffsetUnits = -2;
  }

  /** Druckwelle der Atombombe: alles im Umkreis r um (x, z) liegt flach; r < 0 = heil */
  blast(x, z, r) {
    BLAST.value.set(x, z, r);
  }

  // Hügel ohne geebnete Flächen
  _hill(x, z, K) {
    const away = smooth(FLAT0, FLAT1, Math.hypot(x, z));
    const n = fbm(x / 260, z / 260, K.seed) - 0.5;
    // an der Küste keine Senken: Dort lag sonst ein ganzer Ort unter dem Meeresspiegel
    return away * Math.max(K.ships ? 1.4 : -6, n * 2 * K.hills);
  }

  // Berge in einem Ring, noch ohne Täler; zum Rand des Geländes hin fallen sie wieder ab (sonst wären sie
  // abgeschnitten)
  _mount(x, z, K) {
    let far = smooth(MOUNT0, MOUNT1, Math.hypot(x, z)) * (1 - 0.9 * smooth(1380, 1690, Math.max(Math.abs(x), Math.abs(z))));
    // an der Küste keine Steilwände
    if (K.ships) far *= smooth(20, 420, 33 + Math.max(0, Math.abs(x) - 50) * 0.95 - Math.abs(z));
    if (far <= 0) return 0;
    const ridge = 1 - Math.abs(fbm(x / 420, z / 420, K.seed + 50) * 2 - 1);
    return far * ridge * ridge * K.peaks * 1.6;
  }

  /** Höhe des Geländes (Meter) */
  height(x, z) {
    // Insel: das eigene Gelände der Karte (flach, an der Küste unter Wasser)
    if (MAP.land === 'meer') return MAP.groundY ? MAP.groundY(x, z) : 0;
    const K = KIND[this.kind] || KIND.wueste;
    let hill = this._hill(x, z, K);
    let mount = this._mount(x, z, K);
    // Täler für Straßen, Wadis und Fluss
    if (this.vales) {
      const v = this.vales.at(x, z, _vale);
      mount *= 1 - v.m;
      if (v.h > 0 && hill > 0) hill *= 1 - v.h;
    }
    // geebnete Flächen (Orte, Flugplatz, Kreisfelder); dort weichen auch die Berge
    const flats = this.plan?.flats;
    if (flats) {
      for (const f of flats) {
        const dx = x - f.x, dz = z - f.z;
        if (Math.abs(dx) > f.reach || Math.abs(dz) > f.reach) continue;
        let d;
        if (f.round) d = Math.max(0, Math.hypot(dx, dz) - f.hu);
        else {
          const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
          d = Math.hypot(Math.max(0, Math.abs(dx * c + dz * s) - f.hu), Math.max(0, Math.abs(-dx * s + dz * c) - f.hv));
        }
        const w = 1 - smooth(0, f.margin, d);
        if (w > 0) {
          hill = mix(hill, f.level, w);
          mount *= 1 - w;
        }
      }
    }
    let h = -0.4 + hill + mount;
    // Küste: Land nur hinter den beiden Enden der Mole, sonst Meer
    if (K.ships) h = mix(-14, h, this._land(x, z));
    return h;
  }

  // Hafen: 1 auf dem Land, 0 im Meer (weicher Übergang am Strand)
  _land(x, z) {
    const ax = Math.abs(x);
    const wave = (noise(x / 90, z / 90, 91) - 0.5) * 60 * smooth(60, 160, ax);
    const halfWidth = 33 + Math.max(0, ax - 50) * 0.95 + wave;
    return smooth(-6, 22, halfWidth - Math.abs(z)) * smooth(43, 47.5, ax);
  }

  build() {
    // Insel: ringsum nur Meer, das zeigt schon die große Wasserfläche der Arena
    if (MAP.land === 'meer') {
      this.clearAll();
      return;
    }
    const kind = MAP.land || 'wueste';
    // die Gegend hängt auch von der Karte ab (Zufahrt, Vorplatz, was drumherum steht)
    const key = `${kind}/${MAP.id}`;
    if (this.key === key) return;
    this.key = key;
    this._empty();
    this.over?.dispose();
    const t0 = performance.now();
    this.kind = kind;
    const K = KIND[kind];
    this.plan = null;
    this.vales = null;
    const api = {
      hill: (x, z) => this._hill(x, z, K),
      mount: (x, z) => this._mount(x, z, K),
      land: (x, z) => (K.ships ? this._land(x, z) : 1),
      water: MAP.water ?? 0,
      map: MAP.id,
      size: MAP.size || [66, 46],
    };
    this.api = api;
    this.nah?.dispose();
    this.nah = null;
    const plan = planLand(kind, K, api);
    this.plan = plan;
    Object.assign(plan, { umland: umlandPlan(kind, K, plan, api) });
    this.mats.land.uniforms.uBusch.value.fromArray(BUSCHFARBE[kind]);
    this.mats.land.uniforms.uErde.value.fromArray(ERDFARBE[kind]);
    this.vales = new Vales([
      ...plan.roads.map((pts) => ({ pts, flat: VALE.road[0], side: VALE.road[1], deep: false })),
      ...plan.beds.map((b) => ({ pts: b.pts, flat: b.width / 2 + VALE.bed[0], side: VALE.bed[1], deep: true })),
    ]);
    this._ground(K);
    this.over = paintLand(plan, kind, this.sun, api);
    this.mats.land.uniforms.uOver.value = this.over;
    this._paveRoads(K, plan.roads);
    this._buildings(plan, this.group);
    this._plants(plan, this.group);
    this._things(K, plan, this.group);
    this._umland(plan.umland);
    this._freeze(this.group);
    const close = this._part((x, z) => Math.hypot(x, z) < CLOSE);
    this._nearGround();
    this._paveRoads(K, plan.roads, this.near, CLOSE + 14);
    this._buildings(close, this.near);
    this._plants(close, this.near);
    this.setDetail();
    this._freeze(this.near);
    this.stats = { ms: Math.round(performance.now() - t0), houses: plan.houses.length, trees: plan.trees.length };
  }

  // nichts davon bewegt sich: die Lage nicht in jedem Bild neu rechnen
  _freeze(group) {
    group.traverse((o) => {
      o.updateMatrix();
      o.matrixAutoUpdate = false;
      if (o.isInstancedMesh) o.frustumCulled = false;
    });
    group.updateMatrixWorld(true);
  }

  _empty() {
    for (const g of [this.group, this.near]) {
      for (const o of [...g.children]) {
        g.remove(o);
        // Bäume teilen sich ihre Vorlagen (baumvorlagen.js)
        if (!o.geometry.userData.vorlage) o.geometry.dispose();
        o.dispose?.();
      }
    }
  }

  // der Plan, nur was an den Stellen steht, für die ok(x, z) gilt
  _part(ok) {
    const p = this.plan;
    const at = (o) => ok(o.mx ?? o.x, o.mz ?? o.z);
    return {
      houses: p.houses.filter(at), specials: p.specials.filter(at), solids: p.solids.filter(at), trees: p.trees.filter(at),
      rocks: p.rocks.filter(at), piers: p.piers, ships: p.ships,
    };
  }

  // Boden rings um die Karte bis dorthin, wo die Aufnahme beginnt (unter der Karte liegt er tiefer als ihr Boden)
  _nearGround() {
    const [mw, md] = MAP.size || [66, 46];
    const R = Math.hypot(mw, md) / 2;
    const r0 = Math.min(mw, md) / 2 - 2, rings = 11, segs = 72;
    const pos = [], col = [], idx = [], ort = [], o2 = [0, 0];
    const K = KIND[this.kind];
    for (let j = 0; j <= rings; j++) {
      const r = r0 + (Math.max(CLOSE + 40, R + 40) - r0) * (j / rings);
      for (let k = 0; k <= segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r, h = this.height(x, z);
        pos.push(x, h, z);
        col.push(...this.groundColor(K, x, z, h, 0));
        ort.push(...bodenOrt(K, x, z, o2));
        if (j < rings && k < segs) {
          const i = j * (segs + 1) + k, n = i + segs + 1;
          idx.push(i, i + 1, n, i + 1, n + 1, n);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aOrt', new THREE.Float32BufferAttribute(ort, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.mats.land);
    m.name = 'Nachbarboden';
    this.near.add(m);
  }

  /** Farbe des Geländes an einer Stelle (h: Höhe, steep: Steigung) */
  groundColor(K, x, z, h, steep) {
    let c = mix3(K.low, K.high, clamp01(fbm(x / 120, z / 120, K.seed + 9)));
    // Fels an steilen Hängen und oben auf den Bergen
    const [s0, s1] = K.steepAt || [0.22, 0.6];
    c = mix3(c, K.rock, smooth(s0, s1, steep));
    const [r0, r1] = K.rockAt || [60, 180];
    c = mix3(c, K.rock, 0.55 * smooth(r0, r1, h));
    // Bergwald (grün): dunkler Boden, wo der Plan Bäume setzt (gleiche Regel wie in landplan.js), nur an
    // Felswänden nicht
    if (K.woods) {
      const m = this._mount(x, z, K);
      const wood = smooth(WOOD - 0.03, WOOD + 0.03, woodAt(x, z, K)) * smooth(3, 12, m) * (1 - smooth(100, 135, m));
      c = mix3(c, K.woods, wood * (1 - smooth(1.1, 1.6, steep)));
    }
    if (K.beach) c = mix3(c, K.beach, 1 - smooth(-1.2, 2.6, h));
    const shade = (0.8 + 0.4 * noise(x / 31, z / 31, K.seed + 3)) * 1.5;
    return [c[0] * shade, c[1] * shade, c[2] * shade];
  }

  /** Texturen schon beim Laden auf die Grafikkarte (sonst ruckelt es beim Einsteigen) */
  prepare(renderer) {
    for (const t of [this.over, this.nah, this.grain, this.mats.walls.uniforms.map?.value, this.mats.roofs.uniforms.map?.value, this.mats.road.uniforms.map?.value]) {
      if (t) renderer.initTexture(t);
    }
  }

  // Gelände: in der Mitte fein, außen grob
  _ground(K) {
    const at = (i) => {
      const u = (i / N) * 2 - 1;
      return Math.sign(u) * Math.abs(u) ** 1.55 * (SIZE / 2);
    };
    this._at = at;
    this.zs = K.ships ? this._kuestenzeilen(at) : null;
    const zAt = (i, j) => (this.zs ? this.zs[j * (N + 1) + i] : at(j));
    const pos = [], col = [], idx = [], ort = [], o2 = [0, 0];
    const hs = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const x = at(i), z = zAt(i, j);
        const h = this.height(x, z);
        hs[j * (N + 1) + i] = h;
        pos.push(x, h, z);
      }
    }
    this.hs = hs;
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const k = j * (N + 1) + i;
        const x = pos[k * 3], z = pos[k * 3 + 2], h = hs[k];
        const hx = hs[j * (N + 1) + Math.min(N, i + 1)] - hs[j * (N + 1) + Math.max(0, i - 1)];
        const hz = hs[Math.min(N, j + 1) * (N + 1) + i] - hs[Math.max(0, j - 1) * (N + 1) + i];
        const w = at(Math.min(N, i + 1)) - at(Math.max(0, i - 1)) || 1;
        const wz = this.zs ? zAt(i, Math.min(N, j + 1)) - zAt(i, Math.max(0, j - 1)) || 1 : w;
        const steep = Math.hypot(hx / w, hz / wz);
        col.push(...this.groundColor(K, x, z, h, steep));
        ort.push(...bodenOrt(K, x, z, o2));
      }
    }
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i, b = a + 1, d = a + N + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('aOrt', new THREE.Float32BufferAttribute(ort, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const land = new THREE.Mesh(geo, this.mats.land);
    land.name = 'Gelände';
    this.group.add(land);
  }

  /**
   * Hafen: Die Zeilen des Netzes laufen an der Küste entlang, am Ufer alle 5 m eine. Bis 01.01.2027 lagen sie gerade, und
   * die Küste sah aus wie eine Säge.
   */
  _kuestenzeilen(at) {
    const zs = new Float32Array((N + 1) * (N + 1)), M = N / 2, innen = 27, ufer = 7;
    for (let i = 0; i <= N; i++) {
      const x = at(i);
      for (const s of [-1, 1]) {
        let zc = 20;
        while (Math.abs(x) > 46 && zc < 1600 && this._land(x, s * zc) > 0.5) zc += 2;
        const a = zc - 18, b = zc + 16;
        for (let k = 0; k <= M; k++) {
          const z = k <= innen ? a * (k / innen) ** 1.25 : k <= innen + ufer ? a + ((b - a) * (k - innen)) / ufer : b + (SIZE / 2 - b) * ((k - innen - ufer) / (M - innen - ufer)) ** 1.6;
          zs[(M + s * k) * (N + 1) + i] = s * z;
        }
      }
    }
    return zs;
  }

  /** Höhe des Bodens, wie er gezeichnet ist (zwischen den Ecken des Netzes gerade) */
  meshY(x, z) {
    if (!this.hs || MAP.land === 'meer') return this.height(x, z);
    const inv = (v) => ((Math.sign(v) * (Math.min(1, Math.abs(v) / (SIZE / 2)) ** (1 / 1.55)) + 1) / 2) * N;
    const i = Math.min(N - 1, Math.max(0, Math.floor(inv(x))));
    if (this.zs) {
      // schräge Zeilen: erst die Zeile suchen, dann im Dreieck rechnen (Ecken a b oben, d e unten, Schräge von b nach d)
      const W = N + 1, Z = this.zs, xa = this._at(i), f = clamp01((x - xa) / (this._at(i + 1) - xa)), q = Math.max(-SIZE / 2, Math.min(SIZE / 2, z));
      const zeile = (k) => Z[k * W + i] + (Z[k * W + i + 1] - Z[k * W + i]) * f;
      let j0 = 0, j1 = N;
      while (j1 - j0 > 1) {
        const k = (j0 + j1) >> 1;
        if (zeile(k) <= q) j0 = k;
        else j1 = k;
      }
      const a = j0 * W + i, b = a + 1, d = a + W, e = d + 1, h = this.hs;
      if (q <= Z[d] + (Z[b] - Z[d]) * f) return h[a] + f * (h[b] - h[a]) + clamp01((q - Z[a] - f * (Z[b] - Z[a])) / (Z[d] - Z[a])) * (h[d] - h[a]);
      return h[e] + (1 - f) * (h[d] - h[e]) + clamp01((q - Z[e] - (1 - f) * (Z[d] - Z[e])) / (Z[b] - Z[e])) * (h[b] - h[e]);
    }
    const j = Math.min(N - 1, Math.max(0, Math.floor(inv(z))));
    const x0 = this._at(i), x1 = this._at(i + 1), z0 = this._at(j), z1 = this._at(j + 1);
    const fx = clamp01((x - x0) / (x1 - x0)), fz = clamp01((z - z0) / (z1 - z0));
    const H = (a, b) => this.hs[b * (N + 1) + a];
    const ha = H(i, j), hb = H(i + 1, j), hd = H(i, j + 1), he = H(i + 1, j + 1);
    return fx + fz <= 1 ? ha + (hb - ha) * fx + (hd - ha) * fz : he + (hd - he) * (1 - fx) + (hb - he) * (1 - fz);
  }

  _paveRoads(K, roads, into = this.group, bis = Infinity) {
    const b = new Builder();
    // das Bild ist mittelgrau, damit die Striche heller sein können als der Belag
    const c = K.road.map((v) => v * 4.4);
    const water = (MAP.water ?? 0) - 0.3;
    const [mw, md] = MAP.size || [66, 46];
    for (const pts of roads) {
      let len = 0;
      // Zufahrten zur Karte (near) sind schmaler, reichen bis an ihren Rand und liegen 2 cm über der
      // Hauptstraße, von der sie abzweigen (sonst flimmert die Stelle, wo beide übereinanderliegen)
      const half = (pts.w ?? ROAD) / 2, lift = pts.near ? 0.37 : 0.35, edge = pts.near ? 0.3 : 12;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
        if (Math.hypot(x0, z0) > bis) continue;
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1;
        len += l;
        const y0 = this.meshY(x0, z0), y1 = this.meshY(x1, z1);
        // unter Wasser (nur an der Küste), durch Berge oder auf der Karte: keine Straße. Bis 04.12.2026 galt
        // auch auf dem Land „tiefer als -1 m = Wasser“: Senken und geebnete Orte liegen dort aber oft tiefer,
        // so fehlten ganze Stücke, und Straßen hörten mitten im Sand auf
        if ((K.ships && Math.min(y0, y1) < water) || Math.max(y0, y1) > 60 || Math.abs(y1 - y0) > 9) continue;
        if (Math.abs(x0) < mw / 2 + edge && Math.abs(z0) < md / 2 + edge) continue;
        // Ecken: Mittel der Richtung davor und danach, damit Kurven keine Lücken haben
        const dir = (k) => {
          const p = pts[Math.max(0, k - 1)], q = pts[Math.min(pts.length - 1, k + 1)];
          const ex = q[0] - p[0], ez = q[1] - p[1], el = Math.hypot(ex, ez) || 1;
          return [(-ez / el) * half, (ex / el) * half];
        };
        const [ax, az] = dir(i), [bx, bz] = dir(i + 1);
        const v0 = (len - l) / 16, v1 = len / 16;
        // jede Ecke auf den Boden darunter: am schrägen Hang versinkt sonst ein Rand im Gelände
        const P = (px, pz) => [px, this.meshY(px, pz) + lift, pz];
        b.poly([P(x0 - ax, z0 - az), P(x1 - bx, z1 - bz), P(x1 + bx, z1 + bz), P(x0 + ax, z0 + az)], c, [0, 0, 0], [[0, v0], [0, v1], [1, v1], [1, v0]]);
      }
    }
    if (!b.pos.length) return;
    // Straßen zeigen immer nach oben (die Reihenfolge der Ecken hängt von der Richtung ab)
    const n = b.nor;
    for (let i = 0; i < n.length; i += 3) {
      if (n[i + 1] < 0) {
        n[i] = -n[i];
        n[i + 1] = -n[i + 1];
        n[i + 2] = -n[i + 2];
      }
    }
    const m = new THREE.Mesh(b.geometry(), this.mats.road);
    m.name = 'Straßen';
    m.frustumCulled = false;
    into.add(m);
  }

  // Boden unter einem Haus: tiefste Ecke (damit nichts schwebt)
  _footY(x, z, W, D, c, s) {
    let y = this.meshY(x, z);
    for (const [u, v] of [[-W, -D], [W, -D], [W, D], [-W, D]]) y = Math.min(y, this.meshY(x + u * c - v * s, z + u * s + v * c));
    return y;
  }

  // ---------- Häuser, besondere Bauten, Kästen, Mole und die aufgemalten Schatten ----------
  _buildings(plan, into) {
    const B = { walls: new Builder(), roofs: new Builder(), solid: new Builder(), shade: new Builder() };
    const sy = Math.max(0.3, this.sun.y);
    this._sx = -this.sun.x / sy;
    this._sz = -this.sun.z / sy;
    for (const h of plan.houses) this._house(h, B);
    for (const sp of plan.specials) this._special(sp, B);
    for (const b of plan.solids) this._kasten(b, B.solid);
    for (const p of plan.piers) {
      const T = (u, y, v) => [p.x + u, y, p.z + v];
      box(B.solid, T, 0, 0, p.hu, p.hv, -15, p.top, [0.4, 0.39, 0.37], [p.x, p.top, p.z]);
      // Kante zum Wasser: dunkle Fender, an den Seiten längs x (Containermole) oder längs z (Kaiplatte der Karte)
      for (const s of [-1, 1]) {
        if (p.edge === 'z') box(B.solid, T, 0, s * (p.hv + 0.3), p.hu - 2, 0.3, p.top - 2.4, p.top - 0.4, [0.05, 0.05, 0.05], [p.x, p.top, p.z]);
        else box(B.solid, T, s * (p.hu + 0.3), 0, 0.3, p.hv - 2, p.top - 2.4, p.top - 0.4, [0.05, 0.05, 0.05], [p.x, p.top, p.z]);
      }
    }
    const add = (b, mat, name) => {
      if (!b.pos.length) return;
      const o = new THREE.Mesh(b.geometry(), mat);
      o.name = name;
      o.frustumCulled = false;
      into.add(o);
    };
    add(B.walls, this.mats.walls, 'Wände');
    add(B.roofs, this.mats.roofs, 'Dächer');
    add(B.solid, this.mats.solid, 'Bauten');
    add(B.shade, this.mats.shadow, 'Schatten');
  }

  // aufgemalter Schatten: Grundriss und der in Sonnenrichtung verschobene Umriss in der Höhe h
  _shadow(B, corners, h, y) {
    const pts = hull([...corners, ...corners.map(([x, z]) => [x + this._sx * h, z + this._sz * h])]);
    for (let i = 1; i + 1 < pts.length; i++) {
      B.shade.poly([[pts[0][0], y, pts[0][1]], [pts[i + 1][0], y, pts[i + 1][1]], [pts[i][0], y, pts[i][1]]], [1, 1, 1], [0, 0, 0]);
    }
  }

  /** Haus: Wände mit Fenstern, Flachdach mit Brüstung und Aufbauten, Giebel- oder Walmdach. Gibt die Höhe des Fußes zurück. */
  _house(h, B) {
    let { w, d, yaw } = h;
    const { x, z } = h;
    if (d > w) {
      [w, d] = [d, w];
      yaw += Math.PI / 2;
    }
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const W = w / 2, D = d / 2;
    // base: fester Fuß (Speicher auf der Kaiplatte am Hafen, Anbauten an der Mauer der Karte)
    const y0 = h.base ?? this._footY(x, z, W, D, c, s) - 0.4;
    const T = (u, y, v) => [x + u * c - v * s, y0 + y, z + u * s + v * c];
    const mid = [x, y0, z];
    const flat = h.roof === 'flat';
    const top = h.h + (flat ? h.par : 0);
    const wallB = h.plain ? B.solid : B.walls;
    // Fenster nur bis zur Decke, die Brüstung des Flachdachs darüber ist glatt
    const decke = flat ? h.h : top;
    const los = (Math.abs(Math.round(x * 7.3 + z * 3.1)) % 4) / 4;
    const wall = (a, b, len) => {
      const u = Math.max(1, Math.round(len / 5)) / 2, v = Math.max(1, Math.round(decke / 3.4)) / 2;
      wallB.poly([T(a[0], 0, a[1]), T(b[0], 0, b[1]), T(b[0], decke, b[1]), T(a[0], decke, a[1])], h.wall, mid, [[los, 0], [los + u, 0], [los + u, v], [los, v]]);
      if (flat) B.solid.poly([T(a[0], decke, a[1]), T(b[0], decke, b[1]), T(b[0], top, b[1]), T(a[0], top, a[1])], h.wall, mid);
    };
    wall([-W, D], [W, D], w);
    wall([W, -D], [-W, -D], w);
    wall([W, D], [W, -D], d);
    wall([-W, -D], [-W, D], d);
    const Y = h.h;
    let shadowH = top;
    if (flat) {
      const p = h.par, t = 0.32;
      B.solid.poly([T(-W, Y, D), T(W, Y, D), T(W, Y, -D), T(-W, Y, -D)], h.top, mid);
      const inner = h.wall.map((v) => v * 0.8);
      const loop = [[-W, D], [W, D], [W, -D], [-W, -D]];
      const inset = [[-W + t, D - t], [W - t, D - t], [W - t, -D + t], [-W + t, -D + t]];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const [pu, pv] = loop[i], [qu, qv] = loop[j], [iu, iv] = inset[i], [ju, jv] = inset[j];
        B.solid.poly([T(ju, Y, jv), T(iu, Y, iv), T(iu, Y + p, iv), T(ju, Y + p, jv)], inner, mid);
        B.solid.poly([T(pu, Y + p, pv), T(qu, Y + p, qv), T(ju, Y + p, jv), T(iu, Y + p, iv)], h.wall, mid);
      }
      for (const e of h.extras || []) box(B.solid, T, e.u, e.v, e.w / 2, e.d / 2, Y, Y + e.h, e.c || h.wall, mid);
    } else {
      const pitch = h.pitch ?? 0.6, o = 0.5;
      const g = Y + pitch * D, e = Y - pitch * o;
      const sl = Math.hypot(D + o, g - e) / 2;
      const R = B.roofs;
      if (h.roof === 'gable') {
        const a = (-W - o) / 2, b = (W + o) / 2;
        R.poly([T(-W - o, e, D + o), T(W + o, e, D + o), T(W + o, g, 0), T(-W - o, g, 0)], h.top, mid, [[a, 0], [b, 0], [b, sl], [a, sl]]);
        R.poly([T(W + o, e, -D - o), T(-W - o, e, -D - o), T(-W - o, g, 0), T(W + o, g, 0)], h.top, mid, [[b, 0], [a, 0], [a, sl], [b, sl]]);
        B.solid.poly([T(W, Y, D), T(W, Y, -D), T(W, g, 0)], h.wall, mid);
        B.solid.poly([T(-W, Y, -D), T(-W, Y, D), T(-W, g, 0)], h.wall, mid);
        // Traufe und Ortgang: Das Dach hat eine Kante
        const holz = [0.24, 0.17, 0.11], k = 0.18;
        for (const q of [1, -1]) {
          const u = (W + o) * q, v = (D + o) * q;
          B.solid.poly([T(-u, e - k, v), T(u, e - k, v), T(u, e, v), T(-u, e, v)], holz, mid);
          B.solid.poly([T(u, e - k, v), T(u, g - k, 0), T(u, g, 0), T(u, e, v)], holz, mid);
          B.solid.poly([T(u, g - k, 0), T(u, e - k, -v), T(u, e, -v), T(u, g, 0)], holz, mid);
        }
      } else {
        const r = Math.max(0, W - D);
        const a = (-W - o) / 2, b = (W + o) / 2, q = (D + o) / 2;
        R.poly([T(-W - o, e, D + o), T(W + o, e, D + o), T(r, g, 0), T(-r, g, 0)], h.top, mid, [[a, 0], [b, 0], [r / 2, sl], [-r / 2, sl]]);
        R.poly([T(W + o, e, -D - o), T(-W - o, e, -D - o), T(-r, g, 0), T(r, g, 0)], h.top, mid, [[b, 0], [a, 0], [-r / 2, sl], [r / 2, sl]]);
        R.poly([T(W + o, e, D + o), T(W + o, e, -D - o), T(r, g, 0)], h.top, mid, [[q, 0], [-q, 0], [0, sl]]);
        R.poly([T(-W - o, e, -D - o), T(-W - o, e, D + o), T(-r, g, 0)], h.top, mid, [[q, 0], [-q, 0], [0, sl]]);
      }
      if (!h.plain && los < 0.7) box(B.solid, T, W * (0.35 - los), D * 0.4, 0.35, 0.35, Y, g + 0.5, h.wall.map((v) => v * 0.8), mid);
      shadowH = Y + pitch * D * 0.6;
    }
    // ohne aufgemalten Schatten, wo er neben einer Kaiplatte über dem Wasser schweben würde
    if (!h.noShadow) {
      const corners = [[-W, -D], [W, -D], [W, D], [-W, D]].map(([u, v]) => [x + u * c - v * s, z + u * s + v * c]);
      this._shadow(B, corners, shadowH, this.meshY(x, z) + 0.3);
    }
    return y0;
  }

  _special(sp, B) {
    const S = B.solid;
    const ground = this.meshY(sp.x, sp.z);
    const mid = [sp.x, ground - 0.3, sp.z];
    const shadowRound = (r, h) => {
      const pts = [];
      for (let i = 0; i < 8; i++) pts.push([sp.x + Math.cos((i / 8) * Math.PI * 2) * r, sp.z + Math.sin((i / 8) * Math.PI * 2) * r]);
      this._shadow(B, pts, h, ground + 0.3);
    };
    if (sp.type === 'dome') {
      // Halle mit Kuppel und vier kleinen Ecktürmen
      const y0 = this._house({ x: sp.x, z: sp.z, w: sp.w, d: sp.d, yaw: sp.yaw, h: sp.h, wall: sp.wall, roof: 'flat', par: 1, top: [0.6, 0.58, 0.54], extras: [] }, B);
      const m = [sp.x, y0, sp.z];
      cylinder(S, sp.x, sp.z, y0 + sp.h, y0 + sp.h + 1.6, sp.r, sp.r, 16, sp.wall, m, false);
      dome(S, sp.x, y0 + sp.h + 1.6, sp.z, sp.r, 16, 5, sp.cap, m, 1.05);
      cylinder(S, sp.x, sp.z, y0 + sp.h + 1.6 + sp.r * 1.05, y0 + sp.h + 4 + sp.r * 1.05, 0.25, 0.05, 5, [0.6, 0.5, 0.2], m);
      const c = Math.cos(sp.yaw), s = Math.sin(sp.yaw);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const tx = sp.x + (u * c - v * s) * (sp.w / 2 - 1.2), tz = sp.z + (u * s + v * c) * (sp.d / 2 - 1.2);
        cylinder(S, tx, tz, y0 + sp.h, y0 + sp.h + 3.2, 1.2, 1.2, 8, sp.wall, m, false);
        dome(S, tx, y0 + sp.h + 3.2, tz, 1.2, 8, 2, sp.cap, m);
      }
      shadowRound(sp.r, sp.h + sp.r);
    } else if (sp.type === 'tower') {
      // Wasserturm: vier Beine, Tank, flaches Kegeldach
      const y0 = ground - 0.3, top = y0 + sp.h;
      const legs = sp.r * 0.62;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const T = (a, y, b) => [sp.x + a, y, sp.z + b];
        box(S, T, u * legs, v * legs, 0.3, 0.3, y0, top - 5, [0.4, 0.39, 0.37], mid);
      }
      cylinder(S, sp.x, sp.z, top - 5, top, sp.r, sp.r, 12, sp.c, mid, false, true);
      cylinder(S, sp.x, sp.z, top, top + 1.8, sp.r + 0.2, 0.3, 12, sp.c.map((v) => v * 0.8), mid);
      shadowRound(sp.r, sp.h);
    } else if (sp.type === 'church') {
      // Kirche: Schiff mit Satteldach, Turm mit spitzem Dach am Ende
      const y0 = this._house({ x: sp.x, z: sp.z, w: sp.w, d: sp.d, yaw: sp.yaw, h: sp.h, wall: sp.wall, roof: 'gable', top: sp.roof, pitch: 0.9 }, B);
      const c = Math.cos(sp.yaw), s = Math.sin(sp.yaw);
      const tu = -sp.w / 2 - 3;
      const tx = sp.x + tu * c, tz = sp.z + tu * s;
      const T = (u, y, v) => [tx + u * c - v * s, y0 + y, tz + u * s + v * c];
      const m = [tx, y0, tz];
      const tw = 3.2;
      const loop = [[-tw, tw], [tw, tw], [tw, -tw], [-tw, -tw]];
      for (let i = 0; i < 4; i++) {
        const [pu, pv] = loop[i], [qu, qv] = loop[(i + 1) % 4];
        S.poly([T(pu, 0, pv), T(qu, 0, qv), T(qu, sp.tower, qv), T(pu, sp.tower, pv)], sp.wall, m);
        // Schallfenster unter dem Dach, darunter ein schmales Licht, Gesimse
        const loch = (b, y0r, y1r, c, vor = 0.05) => {
          const F = (k, y) => T(((pu + qu) / 2) * (1 + vor / tw) + ((qu - pu) / 2) * k, y, ((pv + qv) / 2) * (1 + vor / tw) + ((qv - pv) / 2) * k);
          S.poly([F(-b, y0r), F(b, y0r), F(b, y1r), F(-b, y1r)], c, m);
        };
        const dunkel = [0.045, 0.05, 0.06], sims = sp.wall.map((x) => x * 0.72);
        loch(0.3, sp.tower - 5.6, sp.tower - 1.8, dunkel);
        loch(0.12, sp.tower * 0.5, sp.tower * 0.5 + 2, dunkel);
        loch(1, sp.tower - 7, sp.tower - 6.5, sims, 0.08);
        loch(1, sp.tower - 0.6, sp.tower, sims, 0.08);
        S.poly([T(pu, sp.tower, pv), T(qu, sp.tower, qv), T(0, sp.tower + 9, 0)], sp.roof.map((x) => x * 0.7), m);
      }
      const corners = loop.map(([u, v]) => [tx + u * c - v * s, tz + u * s + v * c]);
      this._shadow(B, corners, sp.tower + 3, ground + 0.3);
    } else if (sp.type === 'silo') {
      const y0 = ground - 0.3;
      cylinder(S, sp.x, sp.z, y0, y0 + sp.h, sp.r, sp.r, 12, [0.46, 0.47, 0.48], mid, false);
      dome(S, sp.x, y0 + sp.h, sp.z, sp.r, 12, 3, [0.36, 0.37, 0.38], mid, 0.6);
      shadowRound(sp.r, sp.h + sp.r * 0.3);
    } else if (sp.type === 'hangar') {
      // Halle mit Tonnendach, das Tor zur Rollbahn
      const c = Math.cos(sp.yaw), s = Math.sin(sp.yaw);
      const W = sp.w / 2, D = sp.d / 2;
      const y0 = this._footY(sp.x, sp.z, W, D, c, s) - 0.4;
      const T = (u, y, v) => [sp.x + u * c - v * s, y0 + y, sp.z + u * s + v * c];
      const wallC = [0.36, 0.37, 0.34], roofC = [0.42, 0.43, 0.42];
      box(S, T, 0, 0, W, D, 0, sp.h, wallC, mid);
      const arch = [];
      for (let k = 0; k <= 8; k++) {
        const a = (k / 8) * Math.PI;
        arch.push([D * Math.cos(a), sp.h + D * 0.42 * Math.sin(a)]);
      }
      for (let k = 0; k < 8; k++) {
        const [v0, h0] = arch[k], [v1, h1] = arch[k + 1];
        S.poly([T(-W, h0, v0), T(W, h0, v0), T(W, h1, v1), T(-W, h1, v1)], roofC, mid);
      }
      S.poly([T(W, sp.h, D), T(W, sp.h, -D), ...arch.slice(1, -1).reverse().map(([v, h]) => T(W, h, v))], wallC, mid);
      S.poly([T(-W, sp.h, -D), T(-W, sp.h, D), ...arch.slice(1, -1).map(([v, h]) => T(-W, h, v))], wallC, mid);
      S.poly([T(W - 3, 0.1, -D - 0.06), T(-W + 3, 0.1, -D - 0.06), T(-W + 3, sp.h - 1, -D - 0.06), T(W - 3, sp.h - 1, -D - 0.06)], [0.12, 0.13, 0.12], mid);
      const corners = [[-W, -D], [W, -D], [W, D], [-W, D]].map(([u, v]) => [sp.x + u * c - v * s, sp.z + u * s + v * c]);
      this._shadow(B, corners, sp.h + D * 0.3, ground + 0.3);
    } else if (sp.type === 'ctower') {
      // Tower: Schaft, Kanzel mit dunklen Scheiben, Dach
      const y0 = ground - 0.3;
      const c = Math.cos(sp.yaw), s = Math.sin(sp.yaw);
      const T = (u, y, v) => [sp.x + u * c - v * s, y, sp.z + u * s + v * c];
      box(S, T, 0, 0, 2.2, 2.2, y0, y0 + sp.h, [0.62, 0.6, 0.56], mid);
      box(S, T, 0, 0, 3.6, 3.6, y0 + sp.h, y0 + sp.h + 3.4, [0.06, 0.08, 0.09], mid);
      box(S, T, 0, 0, 4.1, 4.1, y0 + sp.h + 3.4, y0 + sp.h + 3.9, [0.55, 0.54, 0.5], mid);
      shadowRound(3, sp.h + 3);
    } else if (sp.type === 'shed') {
      this._house({ x: sp.x, z: sp.z, w: sp.w, d: sp.d, yaw: sp.yaw, h: sp.h, wall: [0.44, 0.45, 0.46], roof: 'gable', top: [0.3, 0.32, 0.34], pitch: 0.22, plain: true }, B);
    } else if (sp.type === 'lighthouse') {
      const y0 = ground - 0.3, H = sp.h, r = sp.r;
      cylinder(S, sp.x, sp.z, y0, y0 + H * 0.55, r, r * 0.84, 12, [0.82, 0.82, 0.8], mid, false);
      cylinder(S, sp.x, sp.z, y0 + H * 0.55, y0 + H * 0.72, r * 0.84, r * 0.78, 12, [0.55, 0.08, 0.05], mid, false);
      cylinder(S, sp.x, sp.z, y0 + H * 0.72, y0 + H, r * 0.78, r * 0.72, 12, [0.82, 0.82, 0.8], mid, false);
      cylinder(S, sp.x, sp.z, y0 + H, y0 + H + 0.5, r + 0.7, r + 0.7, 12, [0.08, 0.08, 0.08], mid, true, true);
      cylinder(S, sp.x, sp.z, y0 + H + 0.5, y0 + H + 3.2, r * 0.55, r * 0.55, 10, [0.1, 0.13, 0.13], mid, false);
      cylinder(S, sp.x, sp.z, y0 + H + 3.2, y0 + H + 5, r * 0.7, 0.2, 10, [0.5, 0.08, 0.05], mid);
      shadowRound(r, H);
    }
  }

  // ---------- Bäume und Palmen: je Art eine Instanz-Gruppe ----------
  /** Stoffe der Bäume: Laub und Rinde für die Nachbarschaft, das Bild des ganzen Baums für alles weiter weg */
  _plantMats() {
    const v = baumVorlagen(this.assets);
    const laub = (name, map) => this._mat(name, { map, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, userData: { simple: { laub: 0.5 } } }, 'instance');
    // auf Blättern bleibt weniger Schnee liegen als auf Dächern: Kronen sind gepudert, nicht grau
    const duenn = (m) => {
      m.uniforms.uSnow = { get value() { return SNOW.value * 0.1; } };
      return m;
    };
    return (this.plantMats ||= {
      laub: duenn(laub('Landschaft Laub', baumTextur(v, 'zweige', true))),
      fern: duenn(laub('Landschaft Bäume', baumTextur(v, 'fern', false))),
      rinde: this._mat('Landschaft Rinde', { map: this.assets.textures.baeume.diff, vertexColors: true }, 'instance'),
    });
  }

  /** Grafikstufe: Schwache Rechner zeigen auch die Bäume hinter den Mauern nur als Bild */
  setDetail(level = this.level ?? 1) {
    this.level = level;
    // nach der Arena und ihrem Boden zeichnen, vor dem Himmel: Von unten steht fast überall eine Mauer davor, und was
    // verdeckt ist, wird dann nicht gerechnet (auf Intel ein Zehntel der Bildzeit)
    for (const o of this.near.children) if (!o.material?.transparent) o.renderOrder = 8;
    for (const o of this.near.children) if (o.userData.baum) o.visible = (o.userData.baum === 'fern') === level < 2;
    for (const o of this.group.children) {
      const { ab, bis = 4, anzahl } = o.userData;
      if (ab !== undefined) o.visible = level >= ab && level <= bis;
      if (anzahl) o.count = anzahl[level];
    }
    this._nahbild();
    const leicht = level < 2, land = this.mats.land;
    if (leicht !== ('LEICHT' in land.defines)) {
      if (leicht) land.defines.LEICHT = '';
      else delete land.defines.LEICHT;
      land.needsUpdate = true;
    }
  }

  /** Luftbild rund um die Karte noch einmal fein, ab Mittel; gemalt beim Laden oder wenn jemand die Stufe höher stellt */
  _nahbild() {
    const u = this.mats.land.uniforms, da = this.level >= 2 && this.plan && MAP.land !== 'meer';
    if (!da) {
      this.nah?.dispose();
      this.nah = null;
      u.uNah.value = CLEAR;
    } else if (!this.nah) {
      this.nah = paintLand(this.plan, this.kind, this.sun, this.api, NAHBILD);
      u.uNah.value = this.nah;
    }
    u.uNahR.value = da ? NAHBILD.half : 0;
  }

  _plants(plan, into) {
    const byKind = {};
    for (const t of plan.trees) (byKind[t.k] ||= []).push(t);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const color = new THREE.Color();
    const { arten } = baumVorlagen(this.assets), mats = this._plantMats();
    // was über die Mauern der Karte schaut, aus Stamm und Büscheln, der Rest als Bild auf gekreuzten Karten
    const nah = into === this.near;
    for (const [k, list] of Object.entries(byKind)) {
      const sorten = nah ? arten[SORTE[k]].slice(0, 1) : arten[SORTE[k]];
      sorten.forEach((sorte, j) => {
        const teil = list.filter((_, i) => i % sorten.length === j);
        if (!teil.length) return;
        for (const [was, geo] of nah ? [...Object.entries(sorte.stufen.at(-1)), ['fern', sorte.fern]] : [['fern', sorte.fern]]) {
          const mesh = new THREE.InstancedMesh(geo, mats[was], teil.length);
          mesh.name = `Pflanzen ${k} ${was}`;
          mesh.userData.baum = was;
          teil.forEach((t, i) => {
            const y = this.meshY(t.x, t.z) - 0.3, b = t.w / sorte.breit;
            m.compose(p.set(t.x, y, t.z), q.setFromAxisAngle(up, t.rot), s.set(b, t.h / sorte.hoehe, b));
            mesh.setMatrixAt(i, m);
            mesh.setColorAt(i, color.setRGB(t.tint, t.tint * (0.95 + 0.1 * ((i * 7) % 3) / 2), t.tint));
          });
          into.add(mesh);
        }
      });
    }
  }

  // ---------- Felsen und Schiffe ----------
  _things(K, plan, into) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const color = new THREE.Color();
    const add = (geo, list, name) => {
      if (!list.length) {
        geo.dispose();
        return;
      }
      const mesh = new THREE.InstancedMesh(geo, geo.attributes.color ? this.mats.fels : this.mats.things, list.length);
      mesh.name = name;
      list.forEach((t, i) => {
        m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.yaw || 0), s.set(t.w, t.h, t.d));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, color.setRGB(t.c[0], t.c[1], t.c[2]));
      });
      into.add(mesh);
    };
    // Schiffe: Rumpf, Aufbau und Ladung aus Kästen (die festgemachten am Hafen und weitere draußen)
    let seed = K.seed * 31 + 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const plain = [];
    const ship = (x, z, len, yaw) => {
      const wid = len * 0.16;
      const dir = [Math.sin(yaw), Math.cos(yaw)];
      const y = (MAP.water ?? 0) - 2;
      plain.push({ x, y, z, w: wid, h: 7, d: len, yaw, c: rand() < 0.5 ? [0.28, 0.06, 0.05] : [0.06, 0.1, 0.17] });
      plain.push({ x: x - dir[0] * len * 0.36, y: y + 7, z: z - dir[1] * len * 0.36, w: wid * 0.8, h: 10, d: len * 0.12, yaw, c: [0.7, 0.7, 0.68] });
      for (let k = 0; k < 5; k++) {
        const f = -0.2 + k * 0.15;
        plain.push({ x: x + dir[0] * len * f, y: y + 7, z: z + dir[1] * len * f, w: wid * 0.82, h: 2.5 + rand() * 4, d: len * 0.12, yaw, c: [[0.5, 0.14, 0.08], [0.12, 0.25, 0.45], [0.16, 0.36, 0.2], [0.7, 0.4, 0.08]][Math.floor(rand() * 4)] });
      }
    };
    for (const sh of plan.ships) ship(sh.x, sh.z, sh.len, sh.rot);
    for (let i = 0; i < (K.ships || 0); i++) {
      const side = i % 2 ? 1 : -1;
      const x = (rand() - 0.5) * 900, z = side * (130 + rand() * 560), yaw = rand() * Math.PI;
      if (this._land(x, z) > 0.02 || plan.piers.some((pr) => Math.abs(pr.x - x) < pr.hu + 90 && Math.abs(pr.z - z) < pr.hv + 90)) continue;
      ship(x, z, 46 + rand() * 70, yaw);
    }
    add(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), plain, 'Schiffe');
  }

  // ---------- Felsgruppen, Büsche, Mauern, Autos, Masten (umland.js) ----------
  _umland(U) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
    // ab, bis: Grafikstufen, auf denen es zu sehen ist (setDetail)
    const add = (geo, mat, list, name, lage, ab = 0, bis = 4) => {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.name = name;
      Object.assign(mesh.userData, { ab, bis });
      list.forEach((t, i) => {
        lage(t);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, color);
      });
      this.group.add(mesh);
      return mesh;
    };
    // Felsen: fein ab Hoch; darunter zwei einfache Formen ohne Geröll und nur die nächsten (so viele Aufrufe und Dreiecke wie
    // früher die runden Brocken)
    const ton = { wueste: [1.2, 0.97, 0.76], gruen: [0.9, 0.89, 0.84], kueste: [1, 0.93, 0.82] }[this.kind];
    const stein = (f) => {
      p.set(f.x, this.meshY(f.x, f.z) - 0.35 * f.g, f.z);
      q.setFromAxisAngle(up, f.rot);
      s.set(f.g * f.q, f.g, f.g / f.q);
      color.setRGB(ton[0] * f.ton, ton[1] * f.ton, ton[2] * f.ton);
    };
    const nah = [...U.felsen].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    for (const art of [0, 1]) {
      const teil = nah.filter((f) => f.art % 2 === art);
      add(felsGruppe(art ? 1 : 0, true), this.mats.fels, teil, 'Felsen grob', stein, 0, 2).userData.anzahl = FELSEN.map((n) => Math.min(teil.length, n >> 1));
    }
    for (let art = 0; art < 4; art++) add(felsGruppe(art, false), this.mats.fels, U.felsen.filter((f) => f.art === art), 'Felsen', stein, 3);
    // Büsche nach Nähe sortiert: schwache Rechner zeigen nur den Anfang, alle in einem Aufruf und jeden mit sechs statt 24 Dreiecken
    const { arten } = baumVorlagen(this.assets), fern = this._plantMats().fern;
    const formen = this.kind === 'gruen' ? arten.laub : [arten.olive[0], arten.laub[0]];
    const lage = (b) => {
      p.set(b.x, this.meshY(b.x, b.z) - 0.05, b.z);
      q.setFromAxisAngle(up, b.rot);
      s.set(b.w * 0.56, b.h * 0.86, b.w * 0.5);
      const t = b.ton * 0.76;
      color.setRGB(t * (1 + 0.16 * b.warm), t, t * (1 - 0.14 * b.warm));
    };
    add(buschNetz(formen[0].fern, true), fern, U.buesche.slice(0, BUESCHE[2]), 'Büsche grob', lage, 0, 2).userData.anzahl = BUESCHE.map((n) => Math.min(n, BUESCHE[2], U.buesche.length));
    formen.forEach((sorte, k) => {
      const teil = U.buesche.filter((_, i) => i % formen.length === k);
      add(buschNetz(sorte.fern, false), fern, teil, 'Büsche', lage, 3).userData.anzahl = BUESCHE.map((n) => Math.min(teil.length, Math.floor(n / formen.length)));
    });
    for (const [teil, ab] of [[U.mauern, 1], [U.hoefe, 2]]) {
      const B = new Builder();
      for (const b of teil) this._kasten(b, B);
      if (!B.pos.length) continue;
      const o = new THREE.Mesh(B.geometry(), this.mats.solid);
      o.name = ab > 1 ? 'Hofmauern' : 'Feldmauern';
      o.frustumCulled = false;
      o.userData.ab = ab;
      this.group.add(o);
    }
    const stell = (a) => {
      p.set(a.x, this.meshY(a.x, a.z) + (a.h ? 0 : 0.06), a.z);
      q.setFromAxisAngle(up, -a.yaw);
      s.setScalar(1);
      color.setRGB(...a.c);
    };
    if (U.autos.length) add(autoNetz(), this.mats.kleinteil, U.autos, 'Autos', stell, 2);
    if (U.masten.length) add(mastNetz(), this.mats.kleinteil, U.masten, 'Masten', stell, 1);
  }

  // Kasten auf dem Boden. y: feste Höhe; lift: so hoch über dem Boden (Teile übereinander, etwa bei Fahrzeugen)
  _kasten(b, solid) {
    const ground = this.meshY(b.x, b.z) - 0.2;
    const y0 = b.y ?? ground + (b.lift || 0);
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    const T = (u, y, v) => [b.x + u * c - v * s, y, b.z + u * s + v * c];
    box(solid, T, 0, 0, b.w / 2, b.d / 2, y0, y0 + b.h, b.c, [b.mx ?? b.x, b.base ?? (b.lift ? ground : y0), b.mz ?? b.z]);
  }

  /** alles abbauen (Karte ohne Landschaft) */
  clearAll() {
    if (this.key === 'meer') return;
    this.key = 'meer';
    this._empty();
    this.over?.dispose();
    this.over = null;
    this.mats.land.uniforms.uOver.value = CLEAR;
    this.plan = null;
    this._nahbild();
    this.vales = null;
    this.hs = null;
  }

  // Berge von oben: erst laden, wenn jemand abhebt (am Boden sieht man sie nie)
  _reliefLaden() {
    const datei = `${MAP.id}-relief.webp`, u = this.mats.land.uniforms;
    if (this.relief === datei) return;
    this.relief = datei;
    u.uReliefDa.value = 0;
    new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}assets/textures/fern/${datei}`).then((t) => {
      if (this.relief !== datei) {
        t.dispose();
        return;
      }
      t.flipY = false;
      t.anisotropy = 4;
      if (u.uRelief.value !== CLEAR) u.uRelief.value.dispose();
      u.uRelief.value = t;
      u.uReliefDa.value = 1;
    }).catch(() => {});
  }

  show(on) {
    if (on) this.build();
    if (on && MAP.land !== 'meer') this._reliefLaden();
    this.group.visible = on && MAP.land !== 'meer';
    this.near.visible = !on;
    if (!on) this.blast(0, 0, -1);
  }
}
