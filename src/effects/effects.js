import * as THREE from 'three';
import { ART, Sprites, atlasStufe, atlasTexture } from './sprites.js';
import { muendungsfeuer } from './muendung.js';
import { ringBell } from '../world/clocktower.js';

const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const DECALS = 180;

function randomDir(out, normal, spread) {
  out.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(spread);
  return out.add(normal).normalize();
}

// Zellen je Untergrund im Bild der Einschusslöcher (Spalte, Zeile von oben), dazu die Breite des Bildes in m
const MARKEN = { stein: [[0, 0], [1, 0], [2, 0], [3, 0]], metall: [[0, 1], [1, 1]], holz: [[2, 1], [3, 1]], erde: [[2, 2], [3, 2], [2, 3], [3, 3]] };
// Staubstoß je Untergrund: Maßstab, Dauer in s, Dichte
const STOSS = { sand: [0.75, 1.1, 0.88], stone: [0.5, 1, 0.8], wood: [0.26, 0.7, 0.6], metal: [0.15, 0.35, 0.35] };
const LOCH = { stone: ['stein', 0.15], metal: ['metall', 0.075], wood: ['holz', 0.13], sand: ['erde', 0.2] };

const FIREWORK = [[3, 0.12, 0.06], [0.08, 0.5, 3.2], [3.4, 1.5, 0.05], [0.08, 1.9, 0.18], [2.4, 0.12, 1.7]];

const SURFACE_DUST = {
  sand: [0.52, 0.42, 0.3],
  stone: [0.64, 0.6, 0.54],
  metal: [0.35, 0.33, 0.3],
  wood: [0.5, 0.38, 0.24],
  bell: [0.35, 0.33, 0.3],
};

export class Effects {
  constructor(scene, bilder = {}) {
    atlasTexture(bilder['effekte/atlas_klein.webp']);
    this.scene = scene;
    // ein Topf für alle Teilchen (ein Zeichenaufruf); die Namen sagen nur, was entsteht
    this.sprites = new Sprites(2200);
    const topf = (art) => ({ spawn: (p, v, o) => this.sprites.spawn(o.art ?? art, p, v, o) });
    this.sparks = topf(ART.funke);
    this.dust = topf(ART.rauch);
    this.chips = topf(ART.splitter);
    // lodernde Flammen an Wracks und angeschossenen Fahrzeugen
    this.flames = topf(ART.flamme);
    scene.add(this.sprites.mesh);
    // unsichtbare Vorlage: Beim Laden hängt noch keine Waffe in der Szene, der Shader würde erst beim ersten Schuss
    // übersetzt (Ruckler)
    scene.add(muendungsfeuer());
    // scheint an dieser Stelle die Sonne? (game.js: ein Strahl zur Sonne) Rauch im Schatten bleibt dunkler
    this.imLicht = null;
    // wo die Kamera steht (update)
    this.auge = null;

    // Einschusslöcher als kleine Decals, die ältesten werden wiederverwendet. Ein Bild für alle Untergründe und den
    // Brandfleck (blender/effekte.py): Zellen zu einem Viertel, das Relief kommt als Normalenbild dazu (ab Mittel)
    const markBild = (b, srgb) => {
      const t = new THREE.Texture(b);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = !!b;
      return t;
    };
    this.markNor = markBild(bilder['effekte/marken_nor.webp'], false);
    const markMat = (offset) => {
      const m = new THREE.MeshStandardMaterial({
        map: markBild(bilder['effekte/marken.webp'], true), transparent: true, depthWrite: false, roughness: 0.95,
        polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset,
      });
      m.normalScale.set(1.1, 1.1);
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 iZelle;')
          .replace('#include <uv_vertex>', `#include <uv_vertex>
          vec2 zelle = iZelle.xy + (uv * 0.984 + 0.008) * iZelle.z;
          vMapUv = zelle;
          #ifdef USE_NORMALMAP
          vNormalMapUv = zelle;
          #endif`);
      };
      m.customProgramCacheKey = () => 'marken';
      return m;
    };
    const holeMat = markMat(-4);
    this.scorchMat = markMat(-2);
    this.scorchMat.map = holeMat.map;
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    // alle Einschusslöcher in einem Instanz-Mesh: ein Zeichenaufruf statt einer pro Loch
    const lochGeo = this.decalGeo.clone();
    this.zellen = new THREE.InstancedBufferAttribute(new Float32Array(DECALS * 3), 3).setUsage(THREE.DynamicDrawUsage);
    lochGeo.setAttribute('iZelle', this.zellen);
    this.decals = new THREE.InstancedMesh(lochGeo, holeMat, DECALS);
    this.decals.count = 0;
    this.decals.frustumCulled = false;
    this.decals.receiveShadow = true;
    // Löcher liegen auf Wänden: vor allen anderen durchsichtigen Dingen zeichnen, sonst
    // springt die Reihenfolge zum Rauch je nach Standort um und Löcher schimmern hindurch
    this.decals.renderOrder = -1;
    this.decals.name = 'Einschusslöcher';
    scene.add(this.decals);
    this.decalIndex = 0;
    this._decalObj = new THREE.Object3D();
    this.scorches = [];
    // Brandfleck: das große Feld links unten im Bild
    const n = this.decalGeo.attributes.position.count;
    this.decalGeo.setAttribute('iZelle', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [0, 0, 0.5]).flat(), 3));
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.decalGeo, this.scorchMat);
      m.receiveShadow = true;
      m.visible = false;
      scene.add(m);
      this.scorches.push(m);
    }
    this.scorchIndex = 0;

    // Leuchtspuren
    const tracerGeo = new THREE.BoxGeometry(0.012, 0.012, 1).translate(0, 0, -0.5);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(4, 2.8, 1.4), transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.tracers = [];
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(tracerGeo, tracerMat);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ mesh: m, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, t: 0, active: false });
    }

    // Lichter bleiben immer in der Szene (Intensität 0), sonst würden Shader neu kompiliert
    this.muzzleLight = new THREE.PointLight(0xffb870, 0, 9, 2);
    this.boomLight = new THREE.PointLight(0xff9a4a, 0, 30, 2);
    scene.add(this.muzzleLight, this.boomLight);
    this.muzzleTime = 0;
    this.boomTime = 0;
    this.boomDur = 0.45;
    this.boomPeak = 900;
  }

  /** Grafikstufe (0 bis 4). Sehr niedrig: kein Licht von Mündungsfeuer und Explosionen, weniger Teilchen */
  setDetail(level) {
    this.muzzleLight.visible = this.boomLight.visible = level > 0;
    this.sprites.share = level > 0 ? 1 : 0.5;
    this.sprites.setFein(level >= 2);
    atlasStufe(level);
    // Relief der Löcher erst ab Mittel
    const nor = level >= 2 ? this.markNor : null;
    for (const m of [this.decals.material, this.scorchMat]) {
      if (m.normalMap === nor) continue;
      m.normalMap = nor;
      m.needsUpdate = true;
    }
  }

  /** steht diese Stelle in der Sonne? 1 = ja, sonst der Rest an Streulicht */
  sonne(p) {
    return this.imLicht ? this.imLicht(p) : 1;
  }

  /** Einschusslöcher und Brandflecken entfernen (neue Karte) */
  clearMarks() {
    this.decals.count = 0;
    this.decalIndex = 0;
    for (const s of this.scorches) s.visible = false;
  }

  setViewport(heightPx, fovDeg) {
    // größtes Teilchen: 1024 Bildpunkte (so weit gingen die früheren Punkte), auf feinen Bildschirmen knapp bildhoch
    this.sprites.material.uniforms.uGroesst.value = 2 * Math.tan((fovDeg * Math.PI) / 360) * Math.min(1, Math.max(0.95, 1024 / heightPx));
  }

  _decal(point, normal, size, art = 'stein') {
    // Ringpuffer: das älteste Loch wird überschrieben
    const i = this.decalIndex;
    this.decalIndex = (i + 1) % DECALS;
    const m = this._decalObj;
    m.position.copy(point).addScaledVector(normal, 0.004);
    _p.copy(point).add(normal);
    m.lookAt(_p);
    // Holz splittert längs der Faser: nur leicht verdreht, sonst beliebig
    m.rotateZ(art === 'holz' ? (Math.random() - 0.5) * 0.24 + (Math.random() < 0.5 ? Math.PI : 0) : Math.random() * Math.PI * 2);
    m.scale.setScalar(size * (0.85 + Math.random() * 0.3));
    const zellen = MARKEN[art];
    const [zx, zy] = zellen[Math.floor(Math.random() * zellen.length)];
    this.zellen.setXYZ(i, zx / 4, 0.75 - zy / 4, 0.25);
    this.zellen.needsUpdate = true;
    m.updateMatrix();
    this.decals.setMatrixAt(i, m.matrix);
    this.decals.count = Math.max(this.decals.count, i + 1);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  /** decal = false: ohne Einschussloch (Wiederholung in der Kill-Cam, das Loch gibt es schon) */
  impact(point, normal, surface, decal = true) {
    _n.set(normal.x, normal.y, normal.z);
    // die Glocke schwingt, ein Einschussloch bliebe in der Luft stehen
    if (surface === 'bell') ringBell();
    // am Panzer kein Einschussloch: es bliebe in der Luft stehen, wenn er weiterfährt
    else if (decal && surface !== 'tank') this._decal(point, _n, LOCH[surface]?.[1] ?? 0.15, LOCH[surface]?.[0]);
    const dust = SURFACE_DUST[surface] || SURFACE_DUST.stone;
    const metal = surface === 'metal' || surface === 'bell' || surface === 'tank';
    // Staubstoß von der Fläche weg (Bildfolge aus der Simulation), dazu ein, zwei Schwaden, die stehen bleiben
    const [gross, dauer, dicht] = STOSS[surface] || (metal ? STOSS.metal : STOSS.stone);
    const sonne = this.sonne(point);
    _v.copy(_n).multiplyScalar(0.12);
    // Schaut man gerade auf die Fläche, kommt der Stoß auf einen zu: dann ein runder Ballen, die Folge ist von der Seite
    // gerechnet und sähe aus wie ein kleiner Pilz an der Wand
    if (this.auge && _p.copy(this.auge).sub(point).normalize().dot(_n) > 0.72) {
      this.dust.spawn(point, _v.multiplyScalar(6), { color: dust, life: dauer * (0.7 + Math.random() * 0.3), size0: gross * 0.22, size1: gross * (0.95 + Math.random() * 0.35), alpha: dicht, drag: 4, sonne, immer: true });
    } else this.sprites.spawn(ART.staub, point, _v, { color: dust, life: dauer * (0.85 + Math.random() * 0.3), size0: gross * (0.85 + Math.random() * 0.3), alpha: dicht, zug: 1, sonne, immer: true });
    for (let i = 0; i < (metal ? 1 : 2); i++) {
      randomDir(_v, _n, 0.9).multiplyScalar(0.8 + Math.random() * 1.6);
      this.dust.spawn(point, _v, { color: dust, life: 0.7 + Math.random() * 0.7, size0: 0.1, size1: 0.45 + Math.random() * 0.35, alpha: 0.6, gravity: -0.25, drag: 3.5, start: 3, sonne });
    }
    if (metal) {
      for (let i = 0; i < 10; i++) {
        randomDir(_v, _n, 1.2).multiplyScalar(3 + Math.random() * 7);
        this.sparks.spawn(point, _v, { color: [4, 2.6, 1.2], color2: [2.6, 0.7, 0.1], cool: 1, life: 0.16 + Math.random() * 0.32, size0: 0.022, size1: 0.008, gravity: 9.8, drag: 1, zug: 0.022 });
      }
    } else {
      const chipColor = surface === 'wood' ? [0.42, 0.28, 0.14] : surface === 'sand' ? [0.35, 0.28, 0.2] : [0.55, 0.52, 0.47];
      for (let i = 0; i < 5; i++) {
        randomDir(_v, _n, 1.0).multiplyScalar(1.6 + Math.random() * 3.4);
        this.chips.spawn(point, _v, { color: chipColor, life: 0.5 + Math.random() * 0.4, size0: 0.018 + Math.random() * 0.03, size1: 0.016, gravity: 9.8, drag: 0.5, spin: 24 });
      }
    }
  }

  targetHit(point, normal, head) {
    _n.set(normal.x, normal.y, normal.z);
    for (let i = 0; i < 10; i++) {
      randomDir(_v, _n, 1.3).multiplyScalar(2.5 + Math.random() * 4);
      this.sparks.spawn(point, _v, { color: [3.5, 2.4, 1.2], life: 0.15 + Math.random() * 0.25, size0: 0.03, size1: 0.01, gravity: 9.8, drag: 1.5 });
    }
    const paint = head ? [0.85, 0.3, 0.1] : [0.8, 0.76, 0.66];
    for (let i = 0; i < 4; i++) {
      randomDir(_v, _n, 1.0).multiplyScalar(1.5 + Math.random() * 2);
      this.chips.spawn(point, _v, { color: paint, life: 0.6, size0: 0.03, gravity: 9.8, drag: 0.5 });
    }
  }

  // Treffer am Gegner: dunkelroter Sprühnebel und ein paar Tropfen, am Kopf mehr
  bloodHit(point, normal, head) {
    _n.set(normal.x, normal.y, normal.z);
    const puffs = head ? 7 : 4;
    for (let i = 0; i < puffs; i++) {
      randomDir(_v, _n, 1.1).multiplyScalar(0.6 + Math.random() * 1.4);
      this.dust.spawn(point, _v, { color: [0.32, 0.03, 0.02], life: 0.35 + Math.random() * 0.3, size0: 0.06, size1: 0.3 + Math.random() * 0.2, alpha: 0.85, gravity: 1.5, drag: 4 });
    }
    for (let i = 0; i < (head ? 10 : 6); i++) {
      randomDir(_v, _n, 1.3).multiplyScalar(1.5 + Math.random() * 2.5);
      this.chips.spawn(point, _v, { color: [0.25, 0.02, 0.015], life: 0.4 + Math.random() * 0.3, size0: 0.025, size1: 0.015, gravity: 9.8, drag: 0.8 });
    }
  }

  knifeSpark(point, normal) {
    _n.set(normal.x, normal.y, normal.z);
    for (let i = 0; i < 6; i++) {
      randomDir(_v, _n, 1.2).multiplyScalar(2 + Math.random() * 3);
      this.sparks.spawn(point, _v, { color: [3, 2, 1], life: 0.2, size0: 0.025, gravity: 9.8 });
    }
  }

  /** Leuchtspur; width = Dicke (Vielfaches), speed in m/s, streak = Länge des Strichs */
  tracer(from, to, { width = 1, speed = 420, streak = 5 } = {}) {
    const tr = this.tracers.find((t) => !t.active) || this.tracers[0];
    tr.from.copy(from);
    tr.dir.subVectors(to, from);
    tr.len = tr.dir.length();
    if (tr.len < 2) return;
    tr.dir.divideScalar(tr.len);
    tr.t = 0;
    tr.w = width;
    tr.speed = speed;
    tr.streak = streak;
    tr.active = true;
    tr.mesh.visible = true;
    _p.copy(from).add(tr.dir);
    tr.mesh.position.copy(from);
    tr.mesh.lookAt(_p);
    tr.mesh.rotateY(Math.PI);
  }

  /** Einschlag einer Granate der Bordkanone: Feuerblitz, glühende Splitter, Sandfontäne, Loch im Boden */
  cannonHit(pos, decal = true) {
    _v.set(0, 0.4, 0);
    this.sprites.spawn(ART.feuerball, pos, _v, { color: [2.3, 2.2, 2.1], life: 0.55 + Math.random() * 0.2, size0: 0.38 + Math.random() * 0.12, size1: 0.42, spin: 0.4, sonne: this.sonne(pos), immer: true });
    this.sparks.spawn(pos, _v, { color: [4, 2.7, 1], life: 0.09, size0: 0.8, size1: 1.3, alpha: 0.8 });
    for (let i = 0; i < 7; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 1.1 + 0.35, Math.random() - 0.5).normalize().multiplyScalar(6 + Math.random() * 9);
      this.sparks.spawn(pos, _v, { color: [4, 2.4, 1.1], life: 0.25 + Math.random() * 0.3, size0: 0.045, size1: 0.02, gravity: 9.8, drag: 0.8 });
    }
    for (let i = 0; i < 4; i++) {
      _v.set((Math.random() - 0.5) * 1.4, 2.5 + Math.random() * 3, (Math.random() - 0.5) * 1.4);
      const k = 0.34 + Math.random() * 0.1;
      this.dust.spawn(pos, _v, { color: [k * 1.3, k * 1.05, k * 0.75], life: 1 + Math.random() * 0.8, size0: 0.35, size1: 1.4 + Math.random() * 0.7, alpha: 0.75, gravity: 3, drag: 2.5 });
    }
    for (let i = 0; i < 4; i++) {
      _v.set(Math.random() - 0.5, Math.random() + 0.4, Math.random() - 0.5).normalize().multiplyScalar(3 + Math.random() * 4);
      this.chips.spawn(pos, _v, { color: [0.3, 0.24, 0.17], life: 0.6 + Math.random() * 0.4, size0: 0.05, size1: 0.04, gravity: 9.8, drag: 0.4 });
    }
    if (decal) this._decal(pos, UP, 0.62 + Math.random() * 0.24, 'erde');
    // kurzer Lichtblitz (größere Explosionen haben Vorrang)
    if (this.boomTime > 0 && this.boomPeak > 300) return;
    this.boomLight.position.copy(pos).y += 0.7;
    this.boomLight.color.set(0xffa050);
    this.boomTime = this.boomDur = 0.1;
    this.boomPeak = 240;
  }

  muzzleFlash(pos) {
    this.muzzleLight.position.copy(pos);
    this.muzzleTime = 0.06;
  }

  flashBurst(pos) {
    this.boomLight.position.copy(pos);
    this.boomLight.color.set(0xffffff);
    this.boomTime = this.boomDur = 0.3;
    this.boomPeak = 1600;
    for (let i = 0; i < 20; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(3 + Math.random() * 5);
      this.sparks.spawn(pos, _v, { color: [4, 4, 4], life: 0.15 + Math.random() * 0.15, size0: 0.06, gravity: 4, drag: 2 });
    }
    _v.set(0, 0, 0);
    this.sparks.spawn(pos, _v, { color: [6, 6, 6], life: 0.12, size0: 2.5, size1: 4 });
  }

  /** goldene Banane eingesammelt: goldene Funken nach allen Seiten und ein kurzer Schein */
  goldBurst(pos) {
    for (let i = 0; i < 40; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 0.9 - 0.2, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 4);
      this.sparks.spawn(pos, _v, { color: [4, 2.9, 0.8], life: 0.4 + Math.random() * 0.5, size0: 0.05, size1: 0.01, gravity: 5, drag: 1.6 });
    }
    _v.set(0, 0, 0);
    this.sparks.spawn(pos, _v, { color: [4, 3, 1], life: 0.25, size0: 0.8, size1: 2.2 });
  }

  /** scale: Größe der Explosion (1 = Splittergranate, Bombe und Luftschlag größer) */
  explosion(pos, ground, scale = 1) {
    this.boomLight.position.copy(pos).add(_v.set(0, 0.6 * scale, 0));
    this.boomLight.color.set(0xff9a4a);
    this.boomTime = this.boomDur = 0.45 * Math.sqrt(scale);
    // größere Explosionen leuchten länger, aber kaum heller (sonst glühen die Wände orange)
    this.boomPeak = 560 * Math.sqrt(Math.sqrt(scale));
    const more = Math.min(2, scale);
    // Blitz im ersten Augenblick
    _v.set(0, 0, 0);
    this.sparks.spawn(pos, _v, { color: [7, 5, 2.6], life: 0.11, size0: 2.6 * scale, size1: 4.6 * scale });
    for (let i = 0; i < 10 * more; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar((2 + Math.random() * 4) * scale);
      this.sparks.spawn(pos, _v, { color: [4, 1.8, 0.6], life: 0.25 + Math.random() * 0.25 * scale, size0: (0.5 + Math.random() * 0.5) * scale, size1: 1.4 * scale, gravity: -1, drag: 5, alpha: 0.7 });
    }
    // Feuerball aus der Simulation: ein großer, dazu kleinere ringsum, jeder anders gedreht und gespiegelt; er kühlt
    // von selbst zu dunklem Qualm ab. unten: Höhe, in der die Simulation ihren Boden hat (am Panzer also auf dem Turm,
    // am Boden steckte der Feuerball im Rumpf)
    const boden = ground ?? undefined;
    const unten = Math.max(ground ?? -Infinity, pos.y - 0.45 * scale);
    const sonne = this.sonne(pos);
    const dauer = Math.sqrt(scale);
    _p.set(pos.x, unten, pos.z);
    _v.set(0, 0.12 * scale, 0);
    this.sprites.spawn(ART.feuerball, _p, _v, {
      color: [2.3, 2.2, 2.1], color2: [1.25, 1.2, 1.15], cool: 3.5, life: 2.6 * dauer, size0: 1.32 * scale, size1: 1.12 * scale, dreh: (Math.random() - 0.5) * 0.3, spin: 0.16, sonne, boden, weich: 0.25 * scale, immer: true,
    });
    for (let i = 0; i < 4 * more; i++) {
      const w = ((i + Math.random() * 0.7) / (4 * more)) * Math.PI * 2;
      const q = (0.55 + Math.random() * 0.4) * scale;
      const g = (0.6 + Math.random() * 0.25) * scale;
      _p.set(pos.x + Math.cos(w) * q * 0.4, unten + (0.1 + Math.random() * 0.5) * scale, pos.z + Math.sin(w) * q * 0.4);
      _v.set(Math.cos(w) * q * 3.4, (0.4 + Math.random()) * scale, Math.sin(w) * q * 3.4);
      this.sprites.spawn(ART.feuerball, _p, _v, {
        color: [2, 1.9, 1.8], color2: [1.2, 1.1, 1], cool: 3.5, life: (1.7 + Math.random() * 0.8) * dauer, size0: g, size1: g, start: Math.random() * 2, spin: 0.5, drag: 3.6, sonne, boden, weich: 0.25 * scale,
      });
    }
    for (let i = 0; i < 34 * more; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 0.9 + 0.1, Math.random() - 0.5).normalize().multiplyScalar((6 + Math.random() * 13) * Math.sqrt(scale));
      this.sparks.spawn(pos, _v, { color: [4, 2.5, 1.2], color2: [2.4, 0.5, 0.08], cool: 1.1, life: 0.4 + Math.random() * 0.6, size0: 0.055, size1: 0.02, gravity: 9.8, drag: 0.8, zug: 0.03 });
    }
    // Rauchsäule: steigt erst nach dem Feuer auf und wird oben heller
    for (let i = 0; i < 10 * more; i++) {
      _p.set(pos.x, unten + 0.5 * scale, pos.z);
      _v.set((Math.random() - 0.5) * 4.6, 0.8 + Math.random() * 4.2, (Math.random() - 0.5) * 4.6).multiplyScalar(scale);
      const g = 0.06 + Math.random() * 0.09;
      this.dust.spawn(_p, _v, {
        color: [g, g * 0.95, g * 0.9], color2: [g * 2.4, g * 2.3, g * 2.2], cool: 1, delay: 0.24 + Math.random() * 0.4,
        life: (2 + Math.random() * 1.4) * dauer, size0: 0.9 * scale, size1: (2.5 + Math.random() * 1.5) * scale, alpha: 0.92, gravity: -0.5, drag: 1.6, spin: 0.5, sonne, boden, weich: 0.3 * scale,
      });
    }
    if (ground !== null && ground !== undefined) {
      // Druckwelle am Boden: ein Ring aus Staub, dazu Erdbrocken
      _p.set(pos.x, ground + 0.15, pos.z);
      for (let i = 0; i < 16; i++) {
        const a = ((i + Math.random()) / 16) * Math.PI * 2;
        const sp = (9 + Math.random() * 3) * Math.sqrt(scale);
        _v.set(Math.cos(a) * sp, 0.5, Math.sin(a) * sp);
        this.dust.spawn(_p, _v, { color: [0.46, 0.39, 0.29], life: 0.8 + Math.random() * 0.5, size0: 0.35 * scale, size1: 1.7 * scale, alpha: 0.5, drag: 4.5, gravity: -0.1, start: 2, sonne, boden, weich: 0.35 });
      }
      for (let i = 0; i < 22 * more; i++) {
        _v.set(Math.random() - 0.5, 0.7 + Math.random() * 1.3, Math.random() - 0.5).normalize().multiplyScalar((4 + Math.random() * 8) * Math.sqrt(scale));
        const d = 0.05 + Math.random() * 0.08;
        this.chips.spawn(_p, _v, { color: [d * 1.3, d, d * 0.7], life: 0.9 + Math.random() * 0.7, size0: 0.05 + Math.random() * 0.1, size1: 0.04, gravity: 11, drag: 0.4, spin: 16 });
      }
      const m = this.scorches[this.scorchIndex];
      this.scorchIndex = (this.scorchIndex + 1) % this.scorches.length;
      m.position.set(pos.x, ground + 0.01, pos.z);
      m.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
      m.scale.setScalar(3.6 * scale);
      m.visible = true;
    }
  }

  /** Feuerwerk (Sieg im Battle Royale): eine Kugel aus fallenden Funken, dazu ein heller Kern */
  firework(pos) {
    const c = FIREWORK[Math.floor(Math.random() * FIREWORK.length)];
    _v.set(0, 0, 0);
    this.sparks.spawn(pos, _v, { color: [6, 5.4, 4.4], life: 0.18, size0: 2, size1: 5 });
    const power = 9 + Math.random() * 4;
    for (let i = 0; i < 70; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(power * (0.85 + Math.random() * 0.2));
      // satte Farben: deckend statt aufgehellt, sonst wären sie vor dem hellen Himmel blass
      const p = i % 5 ? this.chips : this.sparks;
      p.spawn(pos, _v, { color: i % 5 ? c : [5, 4.6, 3.8], life: 1.2 + Math.random() * 0.8, size0: 0.75, size1: 0.28, gravity: 2.6, drag: 1.7, art: i % 5 ? ART.leuchten : ART.funke });
    }
  }

  /** ein Hauch Rauch aus dem heißen Lauf (weapons.js) */
  barrelSmoke(pos, k) {
    _v.set((Math.random() - 0.5) * 0.12, 0.25 + Math.random() * 0.15, (Math.random() - 0.5) * 0.12);
    this.dust.spawn(pos, _v, { color: [0.62, 0.62, 0.64], life: 0.7 + Math.random() * 0.5, size0: 0.02, size1: 0.2, alpha: 0.26 * k, gravity: -0.25, drag: 1.2 });
  }

  update(dt, camera) {
    this.sprites.update(dt, camera);
    if (camera) this.auge = camera.position;
    for (const tr of this.tracers) {
      if (!tr.active) continue;
      tr.t += dt;
      const head = tr.t * tr.speed;
      const tail = Math.max(0, head - tr.streak);
      if (tail >= tr.len) {
        tr.active = false;
        tr.mesh.visible = false;
        continue;
      }
      const h = Math.min(head, tr.len);
      tr.mesh.position.copy(tr.from).addScaledVector(tr.dir, tail);
      tr.mesh.scale.set(tr.w, tr.w, Math.max(0.01, h - tail));
    }
    this.muzzleTime = Math.max(0, this.muzzleTime - dt);
    this.muzzleLight.intensity = this.muzzleTime > 0 ? 45 * (this.muzzleTime / 0.06) : 0;
    this.boomTime = Math.max(0, this.boomTime - dt);
    this.boomLight.intensity = this.boomTime > 0 ? this.boomPeak * Math.pow(this.boomTime / this.boomDur, 2) : 0;
  }
}
