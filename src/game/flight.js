import * as THREE from 'three';
import { NUKE } from '../config.js';
import { skinDetail } from '../engine/haut.js';
import { flattenParts } from '../engine/merge.js';
import { sparkTexture } from '../effects/textures.js';
import { LEVEL } from '../settings.js';
import { MAP } from '../world/map.js';
import { packPlane } from './plane.js';

// Flug im Bomber (Abschussserie Atombombe): Man sitzt selbst im Flugzeug, mit Blick von hinten darauf.
// Die Maus (oder Wischen) verschiebt die Zielrichtung, das Flugzeug legt sich in die Kurve und folgt ihr
// träge. W und S geben Schub und bremsen, A und D drehen, Linksklick oder Leertaste wirft die Bombe ab,
// Rechtsklick zeigt das Bombenvisier. Der eigene Körper ist so lange weg vom Boden (unsichtbar, nicht zu
// treffen), der Bomber selbst lässt sich abschießen.
//
// Die anderen sehen den Bomber am Himmel: seine Lage steht im eigenen Zustand (Feld "pl") und wird wie
// die Position einer Figur zwischen zwei Zuständen überblendet (siehe remote.js).

const DEG = Math.PI / 180;
const SPEED = { min: 72, max: 124, start: 98, push: 20 };
// Querlage in der Kurve, Rollen und Nicken (Radiant, Radiant pro Sekunde)
const BANK = 60 * DEG;
const ROLL = 1.25;
const PITCH = 0.42;
const PITCH_MAX = 42 * DEG;
// Kurve: Drehen pro Sekunde bei 45 Grad Querlage
const TURN = 0.36;
// Höhen (Meter über dem Boden) und wie weit man sich von der Karte entfernen darf
const LOW = 70;
const HIGH = 560;
const FAR_WARN = 1500;
const FAR_TURN = 1750;
// Bombenklappen gehen so weit vor dem Ziel auf
const DOORS = 620;
// Absturz (Finns Wunsch vom 11.12.2026): Man kann in Berge, auf den Boden, ins Wasser oder in ein Haus fliegen.
// Unter LOW_WARN Metern im Sinkflug (oder ganz knapp über dem Boden) warnt die Anzeige, so lange schaut die
// Kamera nach dem Aufprall noch auf die Stelle (Sekunden)
const LOW_WARN = 110;
const CRASH_CAM = 1.8;
// Trefferkästen am Bomber: [Mitte, halbe Größe], Nase zeigt nach -Z
const BOXES = [
  [[0, 0, 0], [3.4, 1.5, 5.6]],
  [[7.6, 0, 2.2], [4.6, 0.8, 3.2]],
  [[-7.6, 0, 2.2], [4.6, 0.8, 3.2]],
  [[13.6, 0, 4.4], [3.4, 0.7, 2]],
  [[-13.6, 0, 4.4], [3.4, 0.7, 2]],
];

// Kondensstreifen: so viele Stützpunkte im Abstand von so vielen Metern
const TRAIL = 42;
const TRAIL_STEP = 4.5;
const TRAIL_MATERIAL = new THREE.ShaderMaterial({
  name: 'Kondensstreifen',
  vertexShader: /* glsl */ `
    attribute float alpha;
    varying float vA;
    void main() {
      vA = alpha;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    varying float vA;
    void main() {
      gl_FragColor = vec4(vec3(0.97), vA);
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
});
// Flügelspitzen im Modell
const TIPS = [new THREE.Vector3(16.6, 0, 5.4), new THREE.Vector3(-16.6, 0, 5.4)];
// was am Bomber zuerst aufsetzt: Nase, Bauch, Heck und die Flügelspitzen (Maße aus dem Modell); so weit vor der Mitte
// steckt die Nase in einer Wand
const TOUCH = [new THREE.Vector3(0, -1, -6.4), new THREE.Vector3(0, -1.1, -1), new THREE.Vector3(0, -0.45, 7), ...TIPS];
const NOSE = 7;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * Strahl gegen die Trefferkästen eines Fluggeräts (root: sein Modell, Drehung in der Reihenfolge YXZ; boxes:
 * [Mitte, halbe Größe], Nase nach -Z): Entfernung des Treffers vor maxDist oder null
 */
export function hitBoxes(root, origin, dir, maxDist, boxes) {
  _o.subVectors(origin, root.position);
  if (_o.lengthSq() > (maxDist + 25) ** 2) return null;
  // in die Richtung des Bombers drehen, dann gegen die Kästen prüfen
  _q.setFromEuler(_e.set(root.rotation.x, root.rotation.y, root.rotation.z, 'YXZ')).invert();
  _o.applyQuaternion(_q);
  _d.copy(dir).applyQuaternion(_q);
  let best = null;
  for (const [c, h] of boxes) {
    let t0 = 0, t1 = best ?? maxDist;
    for (let i = 0; i < 3; i++) {
      const oo = _o.getComponent(i) - c[i], dd = _d.getComponent(i);
      if (Math.abs(dd) < 1e-9) {
        if (Math.abs(oo) > h[i]) t1 = -1;
        continue;
      }
      let a = (-h[i] - oo) / dd, b = (h[i] - oo) / dd;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
    }
    if (t1 >= t0) best = t0;
  }
  return best;
}

/** Strahl gegen einen Bomber (root: sein Modell): Entfernung des Treffers vor maxDist oder null */
export function hitPlane(root, origin, dir, maxDist) {
  return hitBoxes(root, origin, dir, maxDist, BOXES);
}

/** Bomber (blender/bomber.py): Rumpf samt Schacht ein Zeichenaufruf, dazu Positionslichter und die Bombenklappen
 * (beweglich, gleiche Haut). nuke: Modell der Bombe, sie hängt bis zum Abwurf im Schacht. */
function bomberModel(src, nuke) {
  const model = src.clone();
  const doors = [];
  for (const s of ['L', 'R']) {
    const panel = model.getObjectByName(`DoorPanel${s}`);
    if (!panel) continue;
    doors.push([`Door${s}`, panel]);
    panel.removeFromParent();
  }
  flattenParts(model, ['BomberSkin', 'BomberLightL', 'BomberLightR', 'BomberBeacon'], ['DoorL', 'DoorR', 'Drop', 'EngL', 'EngR']);
  for (const [n, panel] of doors) model.getObjectByName(n)?.add(panel);
  const bomb = nuke.clone();
  bomb.getObjectByName('Chute')?.removeFromParent();
  flattenParts(bomb, [], []);
  bomb.name = 'Bombe';
  bomb.position.y = -0.2;
  bomb.scale.setScalar(1.05);
  bomb.visible = false;
  model.add(bomb);
  // ohne Nebel: sonst sähe man ihn vom Boden aus nicht kommen
  model.traverse((o) => { if (o.isMesh) o.material.fog = false; });
  // Glühen der Triebwerke
  const glow = new THREE.SpriteMaterial({
    map: sparkTexture(), color: new THREE.Color(2.6, 1.2, 0.5), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  for (const n of ['EngL', 'EngR']) {
    const s = new THREE.Sprite(glow);
    // flach wie der Auslass, sonst verdeckte der Schein die Abgasrinne
    s.scale.set(1.9, 0.6, 1);
    model.getObjectByName(n)?.add(s);
  }
  const root = new THREE.Group();
  root.name = 'Bomber';
  root.rotation.order = 'YXZ';
  root.add(model);
  return root;
}

/** Kondensstreifen: ein Band hinter einer Flügelspitze, das zur Kamera zeigt und nach hinten verblasst */
class Trail {
  constructor(scene) {
    this.scene = scene;
    this.points = [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(TRAIL * 2), 1).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i + 1 < TRAIL; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, TRAIL_MATERIAL);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  /** neue Stelle p (pro Bild), camera = wohin das Band zeigt */
  update(p, camera) {
    const list = this.points;
    if (!list.length || list[0].distanceToSquared(p) > TRAIL_STEP * TRAIL_STEP) {
      list.unshift(p.clone());
      if (list.length > TRAIL - 1) list.pop();
    }
    const n = list.length + 1;
    const pos = this.mesh.geometry.attributes.position.array;
    const alpha = this.mesh.geometry.attributes.alpha.array;
    for (let i = 0; i < n; i++) {
      const a = i === 0 ? p : list[i - 1];
      const b = i + 1 < n ? list[i] : null;
      const prev = i === 0 ? null : i === 1 ? p : list[i - 2];
      if (b) _w.subVectors(a, b);
      else if (prev) _w.subVectors(prev, a);
      _v.subVectors(camera.position, a);
      _w.cross(_v).normalize();
      const k = i / TRAIL;
      const half = 0.25 + 1.2 * k;
      pos[i * 6] = a.x + _w.x * half;
      pos[i * 6 + 1] = a.y + _w.y * half;
      pos[i * 6 + 2] = a.z + _w.z * half;
      pos[i * 6 + 3] = a.x - _w.x * half;
      pos[i * 6 + 4] = a.y - _w.y * half;
      pos[i * 6 + 5] = a.z - _w.z * half;
      alpha[i * 2] = alpha[i * 2 + 1] = 0.15 * (1 - k) * Math.min(1, i / 3);
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, Math.max(0, n - 1) * 6);
    g.attributes.position.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
  }
}

export class Flight {
  constructor(game) {
    this.g = game;
    this.template = bomberModel(game.assets.models.bomber, game.assets.models.atombombe);
    this.template.traverse((o) => { if (o.material?.name === 'BomberSkin') this.skin = o.material; });
    this.setDetail(LEVEL[game._quality()]);
    // 'fly' = man steuert, 'away' = Bombe ist abgeworfen, der Bomber fliegt allein weiter, 'crash' = gerade
    // abgestürzt (die Kamera schaut noch kurz hin); null = am Boden
    this.state = null;
    this.wreck = new THREE.Vector3();
    this.crashT = 0;
    this.lowWarn = false;
    this.warnT = 0;
    this.plane = null;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = this.pitch = this.roll = 0;
    this.rollRate = this.pitchRate = 0;
    this.speed = SPEED.start;
    this.aimYaw = this.aimPitch = 0;
    this.camYaw = this.camPitch = 0;
    this.impact = new THREE.Vector3();
    this.inZone = false;
    this.doors = 0;
    this.hp = NUKE.hp;
    this.t = 0;
    this.auto = false;
    this.sight = 0;
    this.hitT = 0;
    // fremde Bomber (Figur -> { root, ... })
    this.others = new Map();
    this.smokeT = 0;
    this.engine = null;
    // unsichtbares Muster: so wird der Shader der Kondensstreifen schon beim Laden übersetzt
    new Trail(game.scene).mesh.visible = false;
    // Zielkreis um die Karte und Einschlagpunkt, beide auch durch Dächer zu sehen
    const ring = (r0, r1, color, opacity) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
        color, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide,
      }));
      m.visible = false;
      m.renderOrder = 6;
      game.scene.add(m);
      return m;
    };
    this.zone = ring(NUKE.zone - 4, NUKE.zone, 0xff4a2a, 0.75);
    this.zoneIn = ring(22, 24.5, 0xff4a2a, 0.75);
    this.mark = ring(9, 12, 0xffd24a, 0.95);
  }

  /** Grafikstufe (game.js) */
  setDetail(level) {
    skinDetail(this.skin, level);
  }

  /** man steuert gerade den Bomber */
  get flying() {
    return this.state === 'fly';
  }

  /** Bomber ist unterwegs (auch noch nach dem Abwurf): der eigene Körper ist nicht am Boden */
  get busy() {
    return this.state !== null;
  }

  /** so weit reichen Kugeln (weiter, wenn es am Himmel etwas zu treffen gibt) */
  get reach() {
    // die Bombe ist schon gefallen: den Bomber abzuschießen bringt nichts mehr
    if (this.g.nuke.falling) return 0;
    for (const o of this.others.values()) if (o.enemy) return NUKE.reach;
    return 0;
  }

  /** Lage fürs Netz (siehe plane.js) */
  packed() {
    return packPlane(this.pos, this.yaw, this.pitch, this.roll, this.hp);
  }

  // ---------- Anfang und Ende ----------
  begin() {
    const g = this.g;
    const m = g.match;
    this.reset();
    this.state = 'fly';
    g.landscape.build();
    // Anflug von der eigenen Seite her, ein wenig versetzt
    const side = m.side === 'east' ? 0 : Math.PI;
    const a = side + (Math.random() - 0.5) * 1.1;
    this.pos.set(Math.cos(a) * NUKE.start, NUKE.height, Math.sin(a) * NUKE.start);
    // dort draußen sind schon Berge
    this.pos.y = Math.max(NUKE.height, g.landscape.height(this.pos.x, this.pos.z) + 110);
    this.yaw = Math.atan2(this.pos.x, this.pos.z);
    this.pitch = this.roll = this.rollRate = this.pitchRate = 0;
    this.speed = SPEED.start;
    this.aimYaw = this.camYaw = this.yaw;
    this.aimPitch = this.camPitch = -0.05;
    this.t = 0;
    this.hp = NUKE.hp;
    this.auto = false;
    this.doors = 0;
    this.sight = 0;
    this.lowWarn = false;
    this.warnT = 0;
    this.dropped = false;
    this.plane = this.template.clone();
    g.scene.add(this.plane);
    this._place();
    this.trails = TIPS.map(() => new Trail(g.scene));
    // der eigene Körper ist so lange nicht am Boden
    g.player.collider.setEnabled(false);
    g.player.vel.set(0, 0, 0);
    g.weapons.ads = 0;
    g.weapons.adsToggled = false;
    g.airstrikes.cancel();
    if (g.buyMenu.open) g.closeBuyMenu();
    this.engine = g.audio.loop('bomber');
    // der Alarm der Atombombe (Funkknistern und Sirene) schon beim Start (Wunsch von Finn, 02.12.2026); er
    // heult, bis die Bombe einschlägt oder der Bomber abgeschossen wird (04.12.2026)
    g.audio.alarm(true, NUKE.flyTime + NUKE.fall + 5);
    g.hud.message('Du sitzt im Bomber', g.input.touch ? 'Wischen lenkt · roter Knopf wirft die Bombe ab' : 'Maus lenkt · Linksklick wirft die Bombe ab', 4);
  }

  /** alles weg, der Körper steht wieder am Boden (neue Runde, neue Partie) */
  reset() {
    const g = this.g;
    if (this.state !== null) g.player.collider.setEnabled(true);
    this.state = null;
    if (this.plane) {
      g.scene.remove(this.plane);
      this.plane = null;
    }
    for (const t of this.trails ?? []) t.dispose();
    this.trails = null;
    this.engine?.stop();
    this.engine = null;
    this.zone.visible = this.zoneIn.visible = this.mark.visible = false;
    g.hud?.flight(null);
  }

  /** neue Partie: auch die Bomber der anderen weg */
  clear() {
    this.reset();
    for (const o of this.others.values()) this._drop1(o);
    this.others.clear();
  }

  /** Runde vorher vorbei: zurück auf den Boden, die Serie gibt es wieder */
  abort() {
    if (this.state !== 'fly') return;
    this.reset();
    const g = this.g;
    g.audio.alarm(false);
    g.match.earned.atombombe = 1;
    g.hud.message('Zurück am Boden', 'Die Atombombe behältst du', 2);
  }

  /** Treffer auf den eigenen Bomber; liefert den Schaden, der ankam */
  damage(amount, by, weapon) {
    // Treffer am eigenen Kampfhubschrauber kommen auf demselben Weg an (Zone 'plane', siehe heli.js)
    if (this.g.heli?.flying) return this.g.heli.damage(amount, by, weapon);
    if (this.state !== 'fly' || this.hp <= 0) return 0;
    const dealt = Math.min(this.hp, Math.round(amount));
    this.hp -= dealt;
    this.hitT = 0.4;
    this.g.audio.play('planeHit');
    this.g.hud.hurt(6);
    if (this.hp <= 0) this._shotDown(by, weapon);
    return dealt;
  }

  // abgeschossen: der Bomber explodiert, man ist ausgeschaltet
  _shotDown(by, weapon) {
    const g = this.g;
    this.burst(this.pos);
    g.audio.play('bombExplode');
    g.audio.alarm(false);
    this.reset();
    const p = g.player;
    p.alive = false;
    p.health = 0;
    g.viewmodel.root.visible = false;
    g.match.onLocalDeath?.({ by, w: weapon, head: false });
    g.hud.message('Dein Bomber wurde abgeschossen', by === g.myKey ? '' : `${g.match.name(by)} hat dich vom Himmel geholt`, 2.4);
  }

  // abgestürzt: Feuerball und Staub an der Stelle, man ist ausgeschaltet (wie abgeschossen, nur selbst schuld).
  // Die Kamera bleibt noch CRASH_CAM Sekunden stehen und schaut auf die Stelle (Zustand 'crash').
  _crash(at) {
    const g = this.g;
    this.wreck.copy(at);
    this.burst(this.wreck);
    const fx = g.effects;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 22;
      _v.set(this.wreck.x + Math.cos(a) * r, this.wreck.y + 1, this.wreck.z + Math.sin(a) * r);
      const k = 0.16 + Math.random() * 0.12;
      fx.dust.spawn(_v, _w.set(Math.cos(a) * 6, 3 + Math.random() * 5, Math.sin(a) * 6), {
        color: [k * 1.15, k, k * 0.85], life: 3.5, size0: 6, size1: 26, alpha: 0.75, drag: 0.6,
      });
    }
    g.audio.play('bombExplode', { position: this.wreck });
    g.audio.alarm(false);
    this.engine?.stop();
    this.engine = null;
    if (this.plane) {
      g.scene.remove(this.plane);
      this.plane = null;
    }
    for (const t of this.trails ?? []) t.dispose();
    this.trails = null;
    this.zone.visible = this.zoneIn.visible = this.mark.visible = false;
    g.hud.flight(null);
    this.state = 'crash';
    this.crashT = CRASH_CAM;
    const p = g.player;
    p.alive = false;
    p.health = 0;
    g.viewmodel.root.visible = false;
    g.match.onLocalDeath?.({ by: g.myKey, w: 'atombombe', head: false });
    g.hud.message('Abgestürzt', 'Dein Bomber ist zerschellt, die Bombe mit ihm', 2.6);
  }

  /**
   * Höhe der Fläche, auf der man bei (x, z) wirklich aufsetzt: Gelände oder Wasser, an der Karte auch ihr Boden und
   * ihre Dächer (unterhalb von top). Bis 26.12.2026 galt überall mindestens 0: Die Felder liegen aber bis 6 m tiefer,
   * dort zerschellte der Bomber in der Luft (Finn: „kurz über der Oberfläche geflogen und trotzdem abgestürzt“).
   */
  _floor(x, z, top) {
    const g = this.g;
    let y = Math.max(g.landscape.meshY(x, z), MAP.water ?? -Infinity);
    const b = MAP.bounds;
    if (x > b.x0 - 40 && x < b.x1 + 40 && z > b.z0 - 40 && z < b.z1 + 40) {
      const hit = g.physics.raycast(_o.set(x, top, z), DOWN, 80);
      if (hit) y = Math.max(y, top - hit.distance);
    }
    return y;
  }

  // Rumpf oder eine Flügelspitze berührt Berg, Boden, Wasser oder ein Dach, oder die Nase steckt in einem Haus der
  // Karte: liefert die Stelle des Aufpralls (sonst null)
  _impactPoint(dt) {
    const g = this.g;
    this._place();
    for (const p of TOUCH) {
      _w.copy(p).applyMatrix4(this.plane.matrixWorld);
      const f = this._floor(_w.x, _w.z, _w.y + 1);
      if (_w.y < f) return _w.setY(f);
    }
    // Häuser und Mauern gibt es nur auf der Karte, weit unten
    const v = this.vel.length();
    if (v > 1 && this.pos.y < 60) {
      _d.copy(this.vel).divideScalar(v);
      const hit = g.physics.raycast(this.pos, _d, v * dt + NOSE);
      if (hit) return _w.copy(this.pos).addScaledVector(_d, hit.distance);
    }
    return null;
  }

  /** großer Feuerball am Himmel */
  burst(pos) {
    const fx = this.g.effects;
    for (let i = 0; i < 7; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14).add(pos);
      fx.explosion(_v, null, 3.2);
    }
  }

  // ---------- Steuern ----------
  /** Maus (Zähler) und Wischen (Grad) verschieben die Zielrichtung */
  steer(mouse, look) {
    if (this.state !== 'fly') return;
    const g = this.g;
    const k = g.settings.sensitivity * 0.022 * DEG * 0.62 * (1 - 0.6 * this.sight);
    const t = DEG * 0.75 * (1 - 0.6 * this.sight);
    this.aimYaw = wrap(this.aimYaw - mouse.x * k - look.x * t);
    this.aimPitch = clamp(this.aimPitch - mouse.y * k - look.y * t, -PITCH_MAX, PITCH_MAX * 0.8);
  }

  /** pro Simulationsschritt */
  tick(dt, input) {
    const g = this.g;
    // beim Warten auf jemanden ohne Verbindung steht auch der Bomber still
    if (this.state === null || g.match.waiting) return;
    if (this.state === 'crash') {
      this.crashT -= dt;
      if (this.crashT <= 0) this.reset();
      return;
    }
    this.t += dt;
    this.hitT = Math.max(0, this.hitT - dt);
    if (this.state === 'away') {
      // allein weiter: geradeaus und hoch, weg von der Bombe
      this.aimPitch += (0.22 - this.aimPitch) * Math.min(1, dt);
      this.speed = Math.min(SPEED.max, this.speed + 20 * dt);
      this._fly(dt, 0);
      return;
    }
    if (g.match.phase !== 'live') {
      this.abort();
      return;
    }
    let turn = 0;
    let push = 0;
    // in der Pause (online läuft die Welt weiter) fliegt der Bomber geradeaus weiter
    if (g.state === 'playing') {
      if (input.isDown('left')) turn += 1;
      if (input.isDown('right')) turn -= 1;
      if (input.isDown('forward')) push += 1;
      if (input.isDown('back')) push -= 1;
      if (input.touch) {
        turn -= input.moveX;
        push += input.moveY;
      }
      this.sight = clamp(this.sight + (input.alt ? dt : -dt) * 4, 0, 1);
      if (input.firePressed || input.consume('jump')) {
        input.firePressed = false;
        if (g.nuke.cur) g.hud.message('Es fällt schon eine Atombombe', '', 1.2);
        else if (this.inZone) this._drop();
        else g.hud.message('Noch zu weit weg', 'Der gelbe Ring muss im roten Kreis sein', 1.2);
      }
    }
    if (this.state !== 'fly') return;
    if (turn) this.aimYaw = wrap(this.aimYaw + clamp(turn, -1, 1) * 0.62 * dt);
    const want = push > 0.05 ? SPEED.max : push < -0.05 ? SPEED.min : SPEED.start;
    this.speed += clamp(want - this.speed, -SPEED.push * dt, SPEED.push * dt);
    // Zeit um: der Autopilot übernimmt, hält auf das Ziel zu und wirft selbst ab
    if (this.t > NUKE.flyTime) {
      if (!this.auto) {
        this.auto = true;
        g.hud.message('Der Autopilot übernimmt', 'Die Bombe fällt von selbst', 2);
      }
      this._steerTo(-this.pos.x, -this.pos.z, dt, 1.4);
      this.aimPitch += (0 - this.aimPitch) * Math.min(1, dt);
    }
    this._limits(dt);
    this._fly(dt, turn);
    const hit = this._impactPoint(dt);
    if (hit) {
      this._crash(hit);
      return;
    }
    this._warnLow(dt);
    this._predict();
    const near = Math.hypot(this.pos.x, this.pos.z) < DOORS;
    this.doors = clamp(this.doors + (near ? dt : -dt) * 0.9, 0, 1);
    if (this.auto && !g.nuke.cur && this.impact.length() < NUKE.zone * 0.45) this._drop();
  }

  // Zielrichtung langsam auf eine Richtung (x, z) drehen
  _steerTo(x, z, dt, rate) {
    const want = Math.atan2(-x, -z);
    this.aimYaw = wrap(this.aimYaw + clamp(wrap(want - this.aimYaw), -rate * dt, rate * dt));
  }

  // nicht zu hoch und nicht zu weit weg. Zu tief darf man selbst fliegen (dann stürzt man ab); nur der Autopilot
  // und die Pause (online fliegt der Bomber dann weiter) ziehen von selbst hoch.
  _limits(dt) {
    const ground = Math.max(this.g.landscape.height(this.pos.x, this.pos.z), 0);
    const above = this.pos.y - ground;
    const guard = this.auto || this.g.state !== 'playing';
    if (guard && above < LOW + 40) this.aimPitch = Math.max(this.aimPitch, (LOW + 40 - above) * 0.006);
    if (this.pos.y > HIGH - 60) this.aimPitch = Math.min(this.aimPitch, (HIGH - this.pos.y) * 0.004);
    const r = Math.hypot(this.pos.x, this.pos.z);
    this.farWarn = r > FAR_WARN;
    if (r > FAR_TURN) this._steerTo(-this.pos.x, -this.pos.z, dt, 1.8);
  }

  // Bodenwarnung: Anzeige rot, dazu schnelles Piepen
  _warnLow(dt) {
    const g = this.g;
    const above = this.pos.y - this._floor(this.pos.x, this.pos.z, this.pos.y);
    this.lowWarn = (above < LOW_WARN && this.vel.y < -2) || above < 45;
    this.warnT -= dt;
    if (this.lowWarn && this.warnT <= 0) {
      this.warnT = above < 60 ? 0.22 : 0.4;
      g.audio.play('beep', { freq: 1320 });
    }
  }

  // Bewegung: in die Kurve legen, drehen, nicken, vorwärts
  _fly(dt, turn) {
    const head = wrap(this.aimYaw - this.yaw);
    const wantRoll = clamp(head * 2 + turn * 0.12, -BANK, BANK);
    const rr = clamp((wantRoll - this.roll) * 2.4, -ROLL, ROLL);
    this.rollRate += (rr - this.rollRate) * Math.min(1, dt * 5);
    this.roll += this.rollRate * dt;
    this.yaw = wrap(this.yaw + (TURN * Math.tan(this.roll) * (SPEED.start / this.speed) + clamp(head * 0.5, -0.07, 0.07)) * dt);
    const pr = clamp((this.aimPitch - this.pitch) * 2, -PITCH, PITCH);
    this.pitchRate += (pr - this.pitchRate) * Math.min(1, dt * 4);
    this.pitch = clamp(this.pitch + this.pitchRate * dt, -PITCH_MAX, PITCH_MAX);
    // im Sturzflug schneller, im Steigflug langsamer
    const v = this.speed * (1 - 0.28 * Math.sin(this.pitch));
    const cp = Math.cos(this.pitch);
    this.vel.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).multiplyScalar(v);
    this.pos.addScaledVector(this.vel, dt);
    // allein nach dem Abwurf nie zu tief (selbst gesteuert schon, siehe _impactPoint)
    if (this.state !== 'fly') {
      const ground = Math.max(this.g.landscape.height(this.pos.x, this.pos.z), 0);
      this.pos.y = Math.max(ground + LOW * 0.5, this.pos.y);
    }
  }

  // wo die Bombe einschlüge, würde sie jetzt fallen
  _predict() {
    this.impact.set(this.pos.x + this.vel.x * NUKE.carry, 0, this.pos.z + this.vel.z * NUKE.carry);
    this.inZone = Math.hypot(this.impact.x, this.impact.z) <= NUKE.zone;
  }

  // Abwurf: ab jetzt fällt die Bombe, der Bomber fliegt allein davon
  _drop() {
    const g = this.g;
    this._predict();
    this.state = 'away';
    this.zone.visible = this.zoneIn.visible = this.mark.visible = false;
    this.doors = 1;
    this._place();
    const drop = { p: new THREE.Vector3(), v: this.vel.clone(), i: this.impact.clone() };
    (this.plane.getObjectByName('Drop') || this.plane).getWorldPosition(drop.p);
    this.aimYaw = wrap(this.yaw + (Math.random() < 0.5 ? 0.5 : -0.5));
    g.hud.flight(null);
    g.audio.play('bombRelease');
    g.match.nukeDropped(drop);
  }

  // ---------- Bild für Bild ----------
  _place() {
    const p = this.plane;
    p.position.copy(this.pos);
    p.rotation.set(this.pitch, this.yaw, this.roll);
    this._doors(p, this.doors, this.state === 'fly');
    p.updateMatrixWorld(true);
  }

  // Klappen auf (k = 1) oder zu; loaded: die Bombe hängt noch im Schacht (zu sehen nur bei offenen Klappen)
  _doors(root, k, loaded) {
    const bomb = root.getObjectByName('Bombe');
    if (bomb) bomb.visible = loaded && k > 0.02;
    const l = root.getObjectByName('DoorL'), r = root.getObjectByName('DoorR');
    if (l) l.rotation.z = -1.35 * smooth(k);
    if (r) r.rotation.z = 1.35 * smooth(k);
  }

  /** eigener Bomber, Bomber der anderen, Anzeige */
  update(dt) {
    const g = this.g;
    if (this.plane) {
      this._place();
      this.engine?.set(0.55 + (0.45 * (this.speed - SPEED.min)) / (SPEED.max - SPEED.min));
      this.trails?.forEach((t, i) => t.update(_o.copy(TIPS[i]).applyMatrix4(this.plane.matrixWorld), g.camera));
      this._smoke(dt, this.pos, this.hp / NUKE.hp);
    }
    if (this.state === 'fly') {
      this.zone.visible = this.zoneIn.visible = this.mark.visible = true;
      this.zone.position.y = this.zoneIn.position.y = 1;
      this.mark.position.set(this.impact.x, 1.5, this.impact.z);
      this.mark.material.color.set(this.inZone ? 0x58ff7a : 0xffd24a);
      g.hud.flight(this);
    }
    this._others(dt);
  }

  // Rauch und Feuer, wenn der Bomber getroffen ist
  _smoke(dt, pos, health) {
    this.smokeT -= dt;
    if (this.smokeT > 0) return;
    this.smokeT = 0.03;
    if (health < 0.7) this._burning(pos, this.plane.quaternion, health);
  }

  _burning(pos, quat, health) {
    const g = this.g;
    _v.set(-3.7, 0.4, 3.6).applyQuaternion(quat).add(pos);
    const k = 0.1 + Math.random() * 0.1;
    g.effects.dust.spawn(_v, _w.set(0, 1, 0), { color: [k, k, k], life: 2.6, size0: 1.6, size1: 6.5, alpha: 0.7 * (1.1 - health), drag: 0.3 });
    if (health < 0.4) g.effects.flames.spawn(_v, _w.set(0, 0.8, 0), { color: [1.3, 1.2, 1.1], life: 0.55, size0: 1.3, size1: 2.4, drag: 0.5 });
  }

  // Bomber der anderen: zeigen, solange ihr Zustand einen meldet
  _others(dt) {
    const g = this.g;
    const m = g.match;
    for (const r of g.others) {
      const pl = r.active && !r.hidden && r.shown ? r.state.pl : null;
      let o = this.others.get(r);
      if (!pl) {
        if (!o) continue;
        // abgeschossen: Feuerball dort, wo er zuletzt war
        if (r.dead && !o.gone) {
          this.burst(o.root.position);
          g.audio.play('bombExplode', { position: o.root.position });
        }
        this._drop1(o);
        this.others.delete(r);
        // kein Bomber mehr in der Luft und keine Bombe im Fall (abgeschossen, Runde vorbei): Alarm aus
        if (this.state === null && this.others.size === 0 && !g.nuke.cur) g.audio.alarm(false);
        continue;
      }
      if (!o) {
        const team = m.teamMode ? r.team : null;
        o = { root: this.template.clone(), doors: 0, enemy: team ? team !== m.myTeam : true, engine: g.audio.loop('bomber', { position: { x: pl.x, y: pl.y, z: pl.z }, ref: 90 }), smokeT: 0, trails: TIPS.map(() => new Trail(g.scene)) };
        g.scene.add(o.root);
        this.others.set(r, o);
      }
      o.root.position.set(pl.x, pl.y, pl.z);
      o.root.rotation.set(pl.pitch, pl.yaw, pl.roll);
      o.hp = pl.hp;
      o.doors = clamp(o.doors + (Math.hypot(pl.x, pl.z) < DOORS ? dt : -dt) * 0.9, 0, 1);
      this._doors(o.root, o.doors, !g.nuke.cur);
      o.root.updateMatrixWorld(true);
      o.trails.forEach((t, i) => t.update(_o.copy(TIPS[i]).applyMatrix4(o.root.matrixWorld), g.camera));
      o.engine?.move(o.root.position);
      o.engine?.set(0.8);
      o.smokeT -= dt;
      if (o.smokeT <= 0 && pl.hp < NUKE.hp * 0.7) {
        o.smokeT = 0.05;
        this._burning(o.root.position, o.root.quaternion, pl.hp / NUKE.hp);
      }
    }
    // Figuren, die es nicht mehr gibt (Partie vorbei)
    for (const [r, o] of this.others) {
      if (g.others.includes(r)) continue;
      this._drop1(o);
      this.others.delete(r);
    }
  }

  // Bomber eines anderen aus der Welt nehmen
  _drop1(o) {
    this.g.scene.remove(o.root);
    o.engine?.stop();
    for (const t of o.trails) t.dispose();
  }

  /** Kamera: hinter dem Bomber mit Blick in Zielrichtung, oder das Bombenvisier */
  camera(dt) {
    if (this.state === 'crash') {
      // stehen bleiben und auf die Absturzstelle schauen
      const cam = this.g.camera;
      _w.subVectors(this.wreck, cam.position);
      cam.rotation.set(Math.atan2(_w.y, Math.hypot(_w.x, _w.z)), Math.atan2(-_w.x, -_w.z), 0, 'YXZ');
      cam.updateMatrixWorld();
      return true;
    }
    if (this.state !== 'fly') return false;
    const g = this.g;
    const cam = g.camera;
    const k = 1 - Math.exp(-dt * 7);
    this.camYaw = wrap(this.camYaw + wrap(this.aimYaw - this.camYaw) * k);
    this.camPitch += (this.aimPitch - this.camPitch) * k;
    const s = smooth(this.sight);
    const cp = Math.cos(this.camPitch);
    _d.set(-Math.sin(this.camYaw) * cp, Math.sin(this.camPitch), -Math.cos(this.camYaw) * cp);
    const wobble = this.hitT * 1.6;
    // mit C umsehen (game.freeLook): Kamera kreist um den Bomber bzw. der Blick dreht sich im Visier
    const fl = g.freeLook;
    if (s < 0.5) {
      // nahe am Ziel schaut die Kamera mehr nach unten, damit man Ring und Einschlag sieht
      const tilt = -0.3 * (1 - smooth((this.distance - 260) / 480));
      this.tilt = (this.tilt ?? 0) + (tilt - (this.tilt ?? 0)) * Math.min(1, dt * 2.5);
      // etwas versetzt nach oben, damit das Flugzeug unter dem Zielkreis liegt
      cam.position.copy(this.pos).addScaledVector(_d, -46);
      cam.position.y += 10.5 - this.tilt * 30;
      const ground = Math.max(g.landscape.height(cam.position.x, cam.position.z), 0);
      cam.position.y = Math.max(cam.position.y, ground + 12);
      if (fl.active) {
        const p = this.camPitch + this.tilt, cp2 = Math.cos(p);
        _w.set(-Math.sin(this.camYaw) * cp2, Math.sin(p), -Math.cos(this.camYaw) * cp2).multiplyScalar(46).add(cam.position);
        fl.apply(cam, this.pos, _w, 12);
        cam.rotateZ(-this.roll * 0.12);
      } else {
        cam.rotation.set(
          this.camPitch + this.tilt + (Math.random() - 0.5) * 0.02 * wobble,
          this.camYaw + (Math.random() - 0.5) * 0.02 * wobble,
          -this.roll * 0.12,
        );
      }
    } else {
      // Bombenvisier: unter dem Rumpf, Blick auf den Einschlagpunkt
      cam.position.copy(this.pos);
      cam.position.y -= 3.2;
      _w.subVectors(this.impact, cam.position);
      if (fl.active) {
        fl.apply(cam, cam.position, this.impact);
        cam.rotateZ(-this.roll * 0.25);
      } else {
        cam.rotation.set(Math.atan2(_w.y, Math.hypot(_w.x, _w.z)), Math.atan2(-_w.x, -_w.z), -this.roll * 0.25);
      }
    }
    this.plane.visible = s < 0.5;
    g.setFov(s < 0.5 ? 68 : 30);
    cam.updateMatrixWorld();
    return true;
  }

  /** Strahl gegen feindliche Bomber: nächster Treffer vor maxDist */
  raycast(origin, dir, maxDist) {
    let best = null;
    for (const [r, o] of this.others) {
      if (!o.enemy || o.gone) continue;
      const t = hitPlane(o.root, origin, dir, best ? best.distance : maxDist);
      if (t === null) continue;
      best = { plane: true, who: r, zone: 'plane', distance: t, point: new THREE.Vector3().copy(origin).addScaledVector(dir, t), normal: new THREE.Vector3().copy(dir).negate() };
    }
    return best;
  }

  /** alle Bomber, die ihre Bombe noch haben (für die KI): wem er gehört, wo er ist, sein Modell */
  bombers() {
    const g = this.g;
    const out = [];
    if (g.nuke.falling) return out;
    if (this.flying && this.plane) out.push({ key: g.myKey, pos: this.pos, root: this.plane });
    for (const [r, o] of this.others) if (!o.gone && r.key) out.push({ key: r.key, pos: o.root.position, root: o.root });
    return out;
  }

  /** Strecke bis zur Kartenmitte (Meter) für die Anzeige */
  get distance() {
    return Math.hypot(this.pos.x, this.pos.z);
  }

  /** Punkte für Zielkreis und Nasenkreuz */
  aimPoint(out) {
    const cp = Math.cos(this.aimPitch);
    return out.set(-Math.sin(this.aimYaw) * cp, Math.sin(this.aimPitch), -Math.cos(this.aimYaw) * cp).multiplyScalar(900).add(this.pos);
  }

  nosePoint(out) {
    return out.copy(this.vel).normalize().multiplyScalar(900).add(this.pos);
  }

  get speedKmh() {
    return this.vel.length() * 3.6;
  }

  get altitude() {
    return this.pos.y - (MAP.water ?? 0);
  }
}
