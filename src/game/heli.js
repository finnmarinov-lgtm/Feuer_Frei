import * as THREE from 'three';
import { HELI, KILLERS, ROCKETS, TICK, WEAPONS } from '../config.js';
import { skinDetail } from '../engine/haut.js';
import { LEVEL } from '../settings.js';
import { MAP } from '../world/map.js';
import { hitBoxes } from './flight.js';
import { packHeli } from './plane.js';
import { FLAG } from './remote.js';

// Kampfhubschrauber (Abschussserie, Finns Wunsch vom 11.12.2026): wie den Bomber fliegt man ihn selbst, aber
// langsam und auch im Schwebeflug, damit man mit dem MG unter der Nase richtig zielen kann (ein Jet wäre für die
// kleinen Ziele zu schnell). Die Maus zielt, der Hubschrauber dreht sich mit. W A S D fliegen vor, zur Seite und
// zurück, Leertaste steigt, Shift sinkt (am Handy: Stick, Springen und Ducken). Linksklick schießt, das MG wird
// dabei heiß; Rechtsklick holt das Ziel heran (Sicht aus dem Turm). R feuert (seit 12.12.2026) Raketen aus den
// Behältern an den Stummelflügeln, abwechselnd links und rechts, gehalten eine nach der anderen (am Handy der
// Raketenknopf). Zu Beginn fliegt er einige Sekunden von allein heran (Anflug, HELI.intro): Man sieht ihn von der
// Seite, kann noch nichts tun und ist so lange auch nicht zu treffen. Auf Dächern und am Boden kann man landen, an
// Wänden gleitet er entlang. Der eigene Körper ist so lange weg vom Boden (unsichtbar, nicht zu treffen), der
// Hubschrauber selbst lässt sich abschießen, auch von der KI und mit Lenkraketen. Nach HELI.time Sekunden ist
// der Sprit alle: Er fliegt allein davon, und man steht wieder dort, wo man ihn gerufen hat.
//
// Seit 13.12.2026 (Finns Wünsche): Der MG-Turm schwenkt nur so weit wie beim echten M230 des Apache (HELI.gun
// side, up, down) und braucht für schnelle Schwenks einen Moment (slew); der kleine Kreis in der Anzeige zeigt, wohin
// er gerade zeigt. Weiter als side zur Seite lässt sich nicht zielen, dafür muss sich der Hubschrauber drehen. Er
// wackelt in der Luft (HELI.wobble): Rumpf und MG sind nie ganz ruhig, im schnellen Flug noch weniger, und jeder
// Schuss stößt das MG etwas weg. F wirft Täuschkörper (game/flares.js): Lenkraketen fliegen ihnen hinterher, auch
// die Fliegerfaust der KI (ai/bot.js).
//
// Seit 27.12.2026 ist er dem AH-64D Apache nachgebaut, mit Cockpit, Besatzung und gemalter Haut (blender/apache.py und
// apache_textur.py): Die Raketen kommen aus den einzelnen Rohren der Behälter. Es gibt zwei Fassungen mit derselben Haut,
// die feine zeigt nur, wer auf Hoch oder Ultra dicht dran ist (FEIN).
//
// Die anderen sehen ihn wie den Bomber: seine Lage steht im eigenen Zustand (Feld "hc", siehe plane.js), die
// Schüsse kommen als gewöhnliche Schüsse (Ereignis "f" mit der Waffe 'hubschrauber', siehe duel.js), Treffer auf
// ihn wie beim Bomber in der Zone 'plane' (Flight.damage gibt sie hierher weiter).

const DEG = Math.PI / 180;
const GUN = KILLERS.hubschrauber;
const S = HELI.speed;
const WOB = HELI.wobble;
// Räder: so weit unter dem Mittelpunkt (Meter); so dicht kommt der Rumpf an Wände
const SKID = 1.36;
const RADIUS = 2.4;
// außerhalb der Arena fliegt er so viel höher übers Gelände (Häuser und Bäume dort sind nicht fest)
const OUTSIDE = 9;
// Kamera: Drehpunkt über der Nabe, dahinter und darüber; im Visier am MG-Turm unter der Nase
const PIVOT = 1.9;
const CAM_BACK = 13;
const CAM_UP = 2.6;
const SIGHT = new THREE.Vector3(0, -0.8, -4.8);
const FOV = 72;
const FOV_SIGHT = 28;
// Trefferkästen [Mitte, halbe Größe], Nase nach -Z: Rumpf mit Kanzel und Seitenkästen, Triebwerke, Heckausleger,
// Seitenflosse, Stummelflügel mit Raketenbehältern und Lenkflugkörpern (Modell: blender/apache.py, mit den Maßen des
// echten AH-64D)
const BOXES = [
  [[0, 0.4, -1.55], [0.8, 1.1, 4.45]],
  [[0, 1.0, 0.72], [1.3, 0.41, 1.85]],
  [[0, 0.45, 5.6], [0.32, 0.45, 2.9]],
  [[0, 1.15, 8.35], [0.4, 1.1, 0.85]],
  [[0, -0.15, -0.42], [2.62, 0.45, 0.86]],
];
// Halbmesser der Rotorscheiben (Meter): 14,63 m und 2,79 m Durchmesser wie beim echten Apache
const MAIN_R = 7.3;
const TAIL_R = 1.4;
// Rotoren: Umdrehungen pro Sekunde
const SPIN = 4.6;
const TAIL_SPIN = 21;
// feine Fassung (rund 18.000 Dreiecke statt 5.400) nur ab dieser Grafikstufe (LEVEL: Hoch) und näher als FEIN Meter
const FEIN_AB = 3;
const FEIN = 40;
// die 19 Rohre eines Raketenbehälters, gemessen von seiner Mitte (wie ROHRE in blender/apache.py): eins in der Mitte,
// sechs darum, zwölf außen; gefeuert wird von außen nach innen
const TUBES = [[12, 0.153, Math.PI / 12], [6, 0.079, 0], [1, 0, 0]].flatMap(([n, r, a0]) => Array.from(
  { length: n },
  (_, k) => [r * Math.cos(a0 + (k * 2 * Math.PI) / n), r * Math.sin(a0 + (k * 2 * Math.PI) / n)],
));
// so lange fliegt er nach Ablauf der Zeit allein davon (Sekunden)
const LEAVE = 6;
// unter dieser Höhe wirbelt der Rotor Staub auf (Meter)
const WASH = 14;
// Leuchtspur des MG (bei den anderen ebenso, siehe duel.js _onFire)
export const HELI_TRACER = { width: 1.3, speed: 600, streak: 6 };

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Vector3();
const _a = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
// nur für die Kamera beim Anflug (_camPos braucht die anderen)
const _ia = new THREE.Vector3();
const _ib = new THREE.Vector3();
const _ic = new THREE.Vector3();
const _iq = new THREE.Quaternion();
const _iq2 = new THREE.Quaternion();
const _im = new THREE.Matrix4();

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const dirOf = (out, pitch, yaw) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
// Wackeln: drei Schwingungen mit Phasen je Flug (Kanal c hat ph[3c] bis ph[3c + 2]), ergibt etwa -1 bis 1
const wob = (ph, t, c) => {
  const k = 0.85 + ((c * 0.618) % 1) * 0.3;
  const i = c * 3;
  return 0.5 * Math.sin(t * 1.7 * k + ph[i]) + 0.33 * Math.sin(t * 3.9 * k + ph[i + 1]) + 0.17 * Math.sin(t * 11 * k + ph[i + 2]);
};

/** Strahl gegen einen Kampfhubschrauber (root: sein Modell): Entfernung des Treffers vor maxDist oder null */
export function hitHeli(root, origin, dir, maxDist) {
  return hitBoxes(root, origin, dir, maxDist, BOXES);
}

/**
 * Verwischte Rotorblätter: vier Schlieren, vorn scharf (dort ist das Blatt gerade) und nach hinten auslaufend, dazu ein
 * Hauch über der ganzen Scheibe und ein heller Ring von den Blattspitzen. chord: Blatttiefe und root: Blattanfang, beide
 * als Anteil am Halbmesser; at: Winkel der vier Blätter; lag: Länge der Schliere (Bogenmaß)
 */
function rotorTexture(size, chord, root, at, lag) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const TAU = Math.PI * 2;
  const step = (a, b, x) => smooth((x - a) / (b - a));
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i += 4) {
      const u = ((x + 0.5) / size) * 2 - 1, v = 1 - ((y + 0.5) / size) * 2;
      const r = Math.hypot(u, v);
      if (r > 1 || r < root * 0.8) continue;
      const a = Math.atan2(v, u);
      // Abstand hinter der Vorderkante des nächsten Blatts, das hier schon vorbei ist
      let back = TAU;
      for (const w of at) back = Math.min(back, (((w - a) % TAU) + TAU) % TAU);
      const width = chord / r;
      // das Blatt selbst, weich begrenzt, und dahinter die Schliere
      const front = step(0, 0.05, back);
      const blade = front * (0.2 * (1 - step(width * 0.6, width * 1.6, back)) + 0.2 * Math.max(0, 1 - back / (width + lag)) ** 2);
      const edge = step(root * 0.8, root, r) * (1 - step(0.975, 1, r));
      const tip = Math.exp(-(((r - 0.955) / 0.012) ** 2));
      const alpha = edge * (0.055 + blade + tip * 0.07);
      const k = 20 + 150 * tip * (0.07 / (0.07 + blade));
      img.data[i] = k;
      img.data[i + 1] = k + 1;
      img.data[i + 2] = k;
      img.data[i + 3] = Math.min(255, alpha * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Drehscheibe eines Rotors in der Ebene XY, zum Rand hin um cone Meter angehoben (im Flug biegen sich die Blätter hoch) */
function rotorDisc(r, r0, cone, map) {
  const geo = new THREE.RingGeometry(r0, r, 48, cone ? 3 : 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, cone * (Math.hypot(p.getX(i), p.getY(i)) / r) ** 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
  }));
  return m;
}

/**
 * Modell (blender/apache.py): Rumpf, Scheiben und Blinklichter je ein Zeichenaufruf, dazu Rotorkopf, Kanone und die beiden
 * Drehscheiben. Rumpf, Rotorkopf und Kanone gibt es fein und grob (Namen auf Fein und Grob), zu sehen ist immer nur eins.
 */
function heliModel(src) {
  src.traverse((o) => {
    if (!o.isMesh) return;
    // ohne Nebel: vom Boden aus soll man ihn gut sehen (und abschießen können)
    o.material.fog = false;
    if (o.material.name === 'HeliGlas') {
      // Scheiben: spiegeln den Himmel, dahinter sieht man die Besatzung
      Object.assign(o.material, { transparent: true, opacity: 0.34, metalness: 1, roughness: 0.04, depthWrite: false, side: THREE.FrontSide });
      o.material.color.set(0x8a9c9e);
      o.renderOrder = 1;
    }
    // auch die Vorschau im Menü (game.js _showcaseModel) nimmt dieses Modell: dort reicht die grobe Fassung
    if (o.name.endsWith('Fein')) o.visible = false;
  });
  const model = src.clone();
  // im Flug sieht man statt der Blätter verwischte Scheiben (die Blätter selbst flimmerten nur)
  for (const n of ['RotorBlades', 'TailBlades']) {
    const b = model.getObjectByName(n);
    if (b) b.visible = false;
  }
  const quarter = Math.PI / 2;
  const main = rotorDisc(MAIN_R, 1.2, 0.3, rotorTexture(512, 0.073, 0.2, [0.5, 1.5, 2.5, 3.5].map((k) => k * quarter), 0.42));
  main.geometry.rotateX(-quarter);
  main.position.y = 0.02;
  main.name = 'RotorDisc';
  model.getObjectByName('Rotor')?.add(main);
  // Heckrotor: die Blätter stehen wie eine Schere, nicht im rechten Winkel
  const tail = rotorDisc(TAIL_R, 0.16, 0, rotorTexture(256, 0.18, 0.12, [0.32, 0.68, 1.32, 1.68].map((k) => k * Math.PI), 0.7));
  tail.geometry.rotateY(quarter);
  tail.name = 'TailDisc';
  model.getObjectByName('TailRotor')?.add(tail);
  const root = new THREE.Group();
  root.name = 'Kampfhubschrauber';
  root.rotation.order = 'YXZ';
  root.add(model);
  return root;
}

/** bewegliche Teile eines Exemplars */
function partsOf(root) {
  const turret = root.getObjectByName('Turret');
  if (turret) turret.rotation.order = 'YXZ';
  const both = (end) => ['Heli', 'Kopf', 'Kanone'].map((n) => root.getObjectByName(n + end)).filter(Boolean);
  return {
    root,
    rotor: root.getObjectByName('Rotor'),
    tail: root.getObjectByName('TailRotor'),
    turret,
    muzzle: root.getObjectByName('Muzzle'),
    smoke: root.getObjectByName('Smoke'),
    // Mitte der Raketenbehälter vorn: links, rechts
    pods: [root.getObjectByName('RocketL'), root.getObjectByName('RocketR')],
    discs: [root.getObjectByName('RotorDisc'), root.getObjectByName('TailDisc')],
    blades: [root.getObjectByName('RotorBlades'), root.getObjectByName('TailBlades')],
    fine: both('Fein'),
    rough: both('Grob'),
    near: false,
    spin: Math.random() * Math.PI * 2,
    tailSpin: 0,
  };
}

export class Heli {
  constructor(game) {
    this.g = game;
    this.template = heliModel(game.assets.models.heli);
    this.template.traverse((o) => { if (o.material?.name === 'HeliSkin') this.skin = o.material; });
    this.setDetail(LEVEL[game._quality()]);
    // 'fly' = man fliegt ihn, 'crash' = abgeschossen, die Kamera schaut dem Absturz zu, null = am Boden
    this.state = null;
    this.root = null;
    this.parts = null;
    this.pos = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    // Lage fürs Bild (zwischen zwei Simulationsschritten überblendet)
    this.rpos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = this.pitch = this.roll = this.yawRate = 0;
    this.aimYaw = this.aimPitch = 0;
    this.hp = HELI.hp;
    this.t = 0;
    this.sight = 0;
    this.hitT = 0;
    this.fireT = 0;
    this.heat = 0;
    this.hot = false;
    this.gunT = 0;
    this.dryT = 0;
    this.farWarn = false;
    this.groundY = 0;
    this.engine = null;
    this.smokeT = 0;
    this.washT = 0;
    // Punkt unter dem Fadenkreuz
    this.aim = new THREE.Vector3();
    // MG-Turm: Winkel gegenüber dem Rumpf (er schwenkt langsamer, als man zielt), Rückstoß, Richtung in der Welt und
    // der Punkt, auf den er gerade zeigt (für den kleinen Kreis in der Anzeige); stopT: so lange schon am Anschlag;
    // edgeT: die Maus stößt seitlich an die Grenze (dann zeigt die Anzeige kurz „Kanone am Anschlag“)
    this.gunYaw = this.gunPitch = 0;
    this.kickYaw = this.kickPitch = 0;
    this.gunDir = new THREE.Vector3(0, 0, -1);
    this.gunAim = new THREE.Vector3();
    this.stopT = this.edgeT = 0;
    this.aimT = 0;
    // Wackeln: Zeit, Stärke (wächst mit dem Tempo), Phasen (je Flug neu), Ausschlag gerade
    this.wt = 0;
    this.wobK = 0;
    this.wobPh = new Array(24).fill(0);
    this.wb = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0, gy: 0, gp: 0 };
    // Täuschkörper: übrige Salven, Wartezeit bis zur nächsten
    this.flares = HELI.flares.count;
    this.flareT = 0;
    // Raketen: übrig, Wartezeit bis zur nächsten, so viele sollen noch hinaus, Behälter der nächsten (0 links)
    this.rockets = HELI.rockets.count;
    this.rkT = 0;
    this.rkQueue = 0;
    this.rkSide = 0;
    // Anflug: verbleibende Zeit, Start, Ziel, Richtung des Ausschwingens (siehe _planIntro)
    this.intro = 0;
    this.from = new THREE.Vector3();
    this.to = new THREE.Vector3();
    this.side = new THREE.Vector3();
    // die nach Ablauf der Zeit allein davonfliegen (eigene und fremde): { root, parts, vel, t, engine }
    this.leavers = [];
    // fremde Hubschrauber (Figur -> { root, parts, enemy, engine, hp, ... })
    this.others = new Map();
    // abgeschossene Hubschrauber (eigene und fremde), die abstürzen oder als Wrack brennen (siehe _crash)
    this.crashes = [];
    // eigener Absturz: sein Eintrag in crashes, Ort der Kamera, so lange schaut sie nach dem Aufschlag noch hin, Wackeln
    this.crash = null;
    this.crashCam = new THREE.Vector3();
    // Platz der Kamera nach dem Aufschlag (einmal gesucht, siehe _wreckView)
    this.crashGoal = null;
    this.crashWatch = 0;
    this.crashShake = 0;
    // Raketenwarner: wer gerade auf einen zielt, Zeit bis zur nächsten Warnung
    this.locked = null;
    this.lockT = 0;
  }

  /** Grafikstufe (game.js) */
  setDetail(level) {
    this.level = level;
    skinDetail(this.skin, level);
  }

  // feine Fassung nur nah und nur auf den hohen Grafikstufen; etwas Spielraum, damit sie an der Grenze nicht flackert
  _detail(parts) {
    const far = parts.root.position.distanceTo(this.g.camera.position);
    const near = this.level >= FEIN_AB && far < FEIN + (parts.near ? 3 : 0);
    if (near === parts.near) return;
    parts.near = near;
    for (const o of parts.fine) o.visible = near;
    for (const o of parts.rough) o.visible = !near;
  }

  /** man fliegt gerade den Hubschrauber */
  get flying() {
    return this.state === 'fly';
  }

  /** der eigene Körper ist nicht am Boden */
  get busy() {
    return this.state !== null;
  }

  /** eigener Hubschrauber abgeschossen: Die Kamera schaut ihm beim Absturz zu */
  get crashing() {
    return this.state === 'crash';
  }

  /** so weit reichen Kugeln, solange ein feindlicher Hubschrauber in der Luft ist */
  get reach() {
    for (const o of this.others.values()) if (o.enemy) return HELI.gun.range;
    return 0;
  }

  /** Lage fürs Netz (siehe plane.js) */
  packed() {
    const w = this.wb, d = this.gunDir;
    _v.set(this.pos.x + w.x, this.pos.y + w.y, this.pos.z + w.z);
    // statt der Zielrichtung die des MG: Die anderen sehen den Turm dorthin zeigen
    return packHeli(_v, this.yaw + w.yaw, this.pitch + w.pitch, this.roll + w.roll, this.hp, Math.atan2(-d.x, -d.z), Math.asin(clamp(d.y, -1, 1)));
  }

  // ---------- Anfang und Ende ----------
  begin() {
    const g = this.g;
    const p = g.player;
    this.reset();
    this.state = 'fly';
    g.landscape.build();
    // Ziel des Anflugs: über der Stelle, an der man ihn ruft, mit Blick in die eigene Richtung (etwas nach unten)
    this.to.set(p.feet.x, Math.max(p.feet.y, 0) + HELI.height, p.feet.z);
    this._planIntro(p.yaw);
    this.intro = HELI.intro.time;
    this.pos.copy(this.from);
    this.prev.copy(this.pos);
    this.rpos.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.yaw = this.aimYaw = this._introYaw(0);
    this.aimPitch = -0.08;
    this.pitch = this.roll = this.yawRate = 0;
    this.hp = HELI.hp;
    this.t = this.sight = this.hitT = this.fireT = this.heat = this.gunT = this.dryT = 0;
    this.hot = false;
    this.farWarn = false;
    this.rockets = HELI.rockets.count;
    this.rkT = this.rkQueue = this.rkSide = 0;
    this.gunYaw = this.kickYaw = this.kickPitch = this.stopT = this.edgeT = this.aimT = 0;
    this.gunPitch = -0.1;
    this.wt = this.wobK = 0;
    for (let i = 0; i < this.wobPh.length; i++) this.wobPh[i] = Math.random() * Math.PI * 2;
    for (const k in this.wb) this.wb[k] = 0;
    this.flares = HELI.flares.count;
    this.flareT = 0;
    this.root = this.template.clone();
    this.parts = partsOf(this.root);
    g.scene.add(this.root);
    this.groundY = this._groundAt(this.pos.x, this.pos.z, this.pos.y + 0.5);
    this._place(this.pos);
    // der eigene Körper ist so lange nicht am Boden
    p.collider.setEnabled(false);
    p.vel.set(0, 0, 0);
    g.weapons.ads = 0;
    g.weapons.adsToggled = false;
    g.airstrikes.cancel();
    if (g.buyMenu.open) g.closeBuyMenu();
    this.engine = g.audio.loop('heli');
    g.hud.message('Kampfhubschrauber im Anflug', 'Gleich übernimmst du das Steuer', HELI.intro.time - 0.4);
  }

  // Anflug planen: Start HELI.intro.dist hinter dem Ziel (er fliegt dorthin, wohin man schaut, und man übernimmt
  // mit Blick nach vorn); liegt auf dem Weg ein Berg, eine andere Richtung
  _planIntro(yaw) {
    const cfg = HELI.intro;
    let best = null;
    for (const da of [0, 0.7, -0.7, 1.4, -1.4, Math.PI]) {
      const a = yaw + da;
      const sx = this.to.x + Math.sin(a) * cfg.dist, sz = this.to.z + Math.cos(a) * cfg.dist;
      // knappster Abstand zum Boden unter dem Weg
      let free = Infinity;
      for (let i = 0; i <= 12; i++) {
        const k = i / 12;
        const x = sx + (this.to.x - sx) * k, z = sz + (this.to.z - sz) * k;
        const y = this.to.y + cfg.climb * (1 - k * k);
        free = Math.min(free, y - this._groundAt(x, z, y + 0.5));
      }
      if (!best || free > best.free) best = { a, sx, sz, free };
      if (free > 12) break;
    }
    this.from.set(best.sx, this.to.y + cfg.climb, best.sz);
    // zur Seite ausschwingen (zufällig links oder rechts); von dort schaut am Anfang die Kamera
    const sgn = Math.random() < 0.5 ? -1 : 1;
    this.side.set(Math.cos(best.a) * sgn, 0, -Math.sin(best.a) * sgn);
  }

  /** Ort auf dem Anflug bei Fortschritt s (0 Start, 1 Ziel): erst hoch und zur Seite ausgeschwungen, dann tiefer */
  _introAt(s, out) {
    out.lerpVectors(this.from, this.to, s);
    out.y = this.to.y + (this.from.y - this.to.y) * (1 - s * s);
    return out.addScaledVector(this.side, HELI.intro.swing * Math.sin(Math.PI * s) ** 2);
  }

  /** Flugrichtung auf dem Anflug bei Fortschritt s */
  _introYaw(s) {
    const k = HELI.intro.swing * Math.PI * Math.sin(2 * Math.PI * s);
    return Math.atan2(-(this.to.x - this.from.x + this.side.x * k), -(this.to.z - this.from.z + this.side.z * k));
  }

  /** alles weg, der Körper steht wieder am Boden (neue Runde, neue Partie) */
  reset() {
    const g = this.g;
    if (this.state !== null) g.player.collider.setEnabled(true);
    this.state = null;
    this.intro = 0;
    this.crash = null;
    this.locked = null;
    this.lockT = 0;
    if (this.root) {
      g.scene.remove(this.root);
      this.root = null;
      this.parts = null;
    }
    this.engine?.stop();
    this.engine = null;
    g.hud?.heli(null);
  }

  /** neue Partie: auch die Hubschrauber der anderen weg */
  clear() {
    this.reset();
    this.g.flares?.clear();
    for (const l of this.leavers) this._drop1(l);
    this.leavers = [];
    for (const o of this.others.values()) this._drop1(o);
    this.others.clear();
    for (const c of this.crashes) this._dropCrash(c);
    this.crashes = [];
  }

  /** Runde vorher vorbei: zurück auf den Boden, der Hubschrauber fliegt allein davon */
  abort() {
    if (this.state !== 'fly') return;
    this._leave();
  }

  // Zeit um oder Runde vorbei: Er fliegt allein davon (nur noch zu sehen), man steht wieder am Boden
  _leave() {
    const g = this.g;
    if (this.root) {
      this.engine?.stop();
      this.leavers.push({
        root: this.root, parts: this.parts, vel: this.vel.clone(), t: 0,
        engine: g.audio.loop('heli', { position: this.pos, ref: 14 }),
      });
      this.root.visible = true;
      this.root = null;
      this.parts = null;
      this.engine = null;
    }
    this.reset();
  }

  /** Treffer auf den eigenen Hubschrauber; liefert den Schaden, der ankam */
  damage(amount, by, weapon) {
    // beim Anflug ist er nicht zu treffen (man kann ja noch nichts tun)
    if (this.state !== 'fly' || this.hp <= 0 || this.intro > 0) return 0;
    // gepanzert: Kugeln richten nur den Anteil HELI.armor aus, Raketen den vollen Schaden; Raketenwerfer und
    // Panzerkanone holen ihn mit einem Treffer herunter (HELI.oneShot)
    const def = WEAPONS[weapon];
    const k = def && !def.rocket ? HELI.armor : 1;
    const dealt = HELI.oneShot.includes(weapon) ? this.hp : Math.min(this.hp, Math.max(1, Math.round(amount * k)));
    this.hp -= dealt;
    this.hitT = 0.35;
    this.g.audio.play('planeHit');
    this.g.hud.hurt(5);
    if (this.hp <= 0) this._shotDown(by, weapon);
    return dealt;
  }

  // abgeschossen: Feuerball am Rumpf, dann stürzt er ab (siehe _crash), und die Kamera schaut zu. Man ist sofort
  // ausgeschaltet (es zählt der Treffer, nicht erst der Aufschlag)
  _shotDown(by, weapon) {
    const g = this.g;
    const root = this.root, parts = this.parts, engine = this.engine;
    this.root = this.parts = this.engine = null;
    const vel = this.vel.clone();
    g.effects.explosion(this.rpos, null, 1.3);
    g.audio.play('explosion', { volume: 1.1 });
    g.audio.play('heliAlarm');
    this.reset();
    if (root) {
      this.crash = this._crash(root, parts, vel, engine, true);
      this.state = 'crash';
      this.crashCam.copy(g.camera.position);
      this.crashGoal = null;
      this.crashWatch = HELI.crash.watch;
      this.crashShake = 0.35;
    } else engine?.stop();
    const p = g.player;
    p.alive = false;
    p.health = 0;
    g.viewmodel.root.visible = false;
    g.match.onLocalDeath?.({ by, w: weapon, head: false });
    g.hud.message('Dein Hubschrauber wurde abgeschossen', by === g.myKey ? '' : `${g.match.name(by)} hat dich vom Himmel geholt`, 2.4);
  }

  /** Feuerball in der Luft */
  burst(pos) {
    const fx = this.g.effects;
    for (let i = 0; i < 4; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5).add(pos);
      fx.explosion(_v, null, 1.7);
    }
  }

  /** Atombombe trifft: Der eigene Hubschrauber ist sofort hin und stürzt ab */
  destroy() {
    if (this.state !== 'fly') return;
    const root = this.root, parts = this.parts, engine = this.engine;
    this.root = this.parts = this.engine = null;
    const vel = this.vel.clone();
    this.g.effects.explosion(this.rpos, null, 1.3);
    this.g.audio.play('explosion', { volume: 1.3 });
    this.reset();
    if (root) this._crash(root, parts, vel, engine, false);
    else engine?.stop();
  }

  /** Mündung des MG am Hubschrauber dieser Figur (für ihre Schüsse); false: sie hat keinen */
  muzzleOf(r, out) {
    const o = this.others.get(r);
    if (!o?.parts?.muzzle) return false;
    o.parts.muzzle.getWorldPosition(out);
    return true;
  }

  // ---------- Steuern ----------
  /** Maus (Zähler) und Wischen (Grad) verschieben die Zielrichtung; wie zu Fuß, im Visier entsprechend feiner */
  steer(mouse, look) {
    if (this.state !== 'fly' || this.intro > 0) return;
    const g = this.g;
    const fov = FOV + (FOV_SIGHT - FOV) * smooth(this.sight);
    const zoom = Math.tan((fov * DEG) / 2) / Math.tan(((g.settings.fov || 90) * DEG) / 2);
    const k = g.settings.sensitivity * 0.022 * DEG * zoom;
    // zur Seite höchstens so weit, wie der MG-Turm schwenken kann: weiter herum muss sich der Hubschrauber drehen
    const side = HELI.gun.side * DEG;
    const want = wrap(this.aimYaw - mouse.x * k - look.x * DEG * zoom - this.yaw);
    if (Math.abs(want) > side + 0.5 * DEG) this.edgeT = 0.4;
    this.aimYaw = wrap(this.yaw + clamp(want, -side, side));
    this.aimPitch = clamp(this.aimPitch - mouse.y * k - look.y * DEG * zoom, -1.35, 0.6);
  }

  /** pro Simulationsschritt */
  tick(dt, input) {
    const g = this.g;
    this.prev.copy(this.pos);
    // beim Warten auf jemanden ohne Verbindung steht auch der Hubschrauber still (und beim Absturz lenkt man nichts mehr)
    if (this.state !== 'fly' || g.match.waiting) return;
    if (g.match.phase !== 'live') {
      this.abort();
      return;
    }
    this.hitT = Math.max(0, this.hitT - dt);
    this.fireT = Math.max(0, this.fireT - dt);
    // Anflug: Er fliegt von allein (Tasten zählen nicht, auch nicht für danach)
    if (this.intro > 0) {
      input.consume('reload');
      input.consume('inspect');
      this._intro(dt);
      return;
    }
    this.t += dt;
    let fwd = 0, side = 0, up = 0, fire = false;
    // in der Pause (online läuft die Welt weiter) bleibt er in der Luft stehen
    if (g.state === 'playing') {
      if (input.isDown('forward')) fwd += 1;
      if (input.isDown('back')) fwd -= 1;
      if (input.isDown('right')) side += 1;
      if (input.isDown('left')) side -= 1;
      if (input.isDown('jump')) up += 1;
      if (input.isDown('sprint')) up -= 1;
      if (input.touch) {
        fwd += input.moveY;
        side += input.moveX;
        // am Handy ist Ducken ein Schalter: so lange sinkt er
        if (input.isDown('crouch')) up -= 1;
      }
      this.sight = clamp(this.sight + (input.alt ? dt : -dt) * 5, 0, 1);
      fire = input.fire;
      // R: ein Druck zwei Raketen (links und rechts), gehalten eine nach der anderen
      if (input.consume('reload')) this.rkQueue = Math.max(this.rkQueue, 2);
      else if (input.isDown('reload') && this.rkQueue < 1) this.rkQueue = 1;
      // F: Täuschkörper
      if (input.consume('inspect')) this._flare();
    }
    this.flareT = Math.max(0, this.flareT - dt);
    this.edgeT = Math.max(0, this.edgeT - dt);
    if (this.t > HELI.time) {
      g.hud.message('Der Sprit ist alle', 'Der Hubschrauber fliegt allein zurück', 2);
      this._leave();
      return;
    }
    this._move(dt, clamp(fwd, -1, 1), clamp(side, -1, 1), clamp(up, -1, 1));
    this._wobble(dt);
    this._aimGun(dt);
    this._place(this.pos);
    this._gunWorld();
    this._gun(dt, fire);
    this._salvo(dt);
  }

  // Anflug: Er fliegt von allein heran, legt sich in die Kurve und bremst am Ende mit hochgezogener Nase ab. Das
  // Tempo bleibt in der ersten Hälfte gleich, in der zweiten nimmt es gleichmäßig bis zum Schweben ab.
  _intro(dt) {
    const t = 1 - (this.intro = Math.max(0, this.intro - dt)) / HELI.intro.time;
    const s = t < 0.5 ? (4 / 3) * t : (4 / 3) * (0.75 - (1 - t) ** 2);
    this._introAt(s, _v);
    // nie in den Boden oder auf ein Dach
    this.groundY = this._groundAt(_v.x, _v.z, _v.y + 0.5);
    _v.y = Math.max(_v.y, this.groundY + SKID + 3);
    this.vel.subVectors(_v, this.pos).divideScalar(Math.max(dt, 1e-4));
    this.pos.copy(_v);
    const yaw = this._introYaw(Math.min(s, 0.999));
    this.yawRate = wrap(yaw - this.yaw) / Math.max(dt, 1e-4);
    this.yaw = this.aimYaw = yaw;
    this.aimPitch = -0.08 - 0.22 * smooth(t);
    // Nase: im schnellen Flug unten, beim Abbremsen oben, am Ende waagerecht; in der Kurve schräg
    const wantPitch = t < 0.45 ? -0.2 : t < 0.85 ? 0.2 : 0.2 * (1 - (t - 0.85) / 0.15);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const wantRoll = clamp(this.yawRate * 0.6 * clamp(speed / 30, 0, 1), -0.4, 0.4);
    this.pitch += (wantPitch - this.pitch) * Math.min(1, dt * 3);
    this.roll += (wantRoll - this.roll) * Math.min(1, dt * 3);
    // das MG zeigt in die Blickrichtung (etwas nach unten)
    this.gunYaw = 0;
    this.gunPitch = clamp(this.aimPitch - this.pitch, -HELI.gun.down * DEG, HELI.gun.up * DEG);
    this._place(this.pos);
    this._gunWorld();
    if (this.intro <= 0) this._takeOver();
  }

  // Ende des Anflugs: Jetzt steuert man selbst
  _takeOver() {
    const g = this.g;
    this.vel.set(0, 0, 0);
    this.yawRate = 0;
    this.aimT = 0;
    g.hud.message('Du fliegst den Kampfhubschrauber', g.input.touch ? 'Wischen zielt · Feuerknopf schießt' : 'Maus zielt · Linksklick schießt', 3);
  }

  // Bewegung: Nase folgt der Zielrichtung, Schub vor, zur Seite, hoch und runter; Wände, Boden und Grenzen
  _move(dt, fwd, side, up) {
    const turn = clamp(wrap(this.aimYaw - this.yaw) * 4, -S.yaw * DEG, S.yaw * DEG);
    this.yawRate += (turn - this.yawRate) * Math.min(1, dt * 8);
    this.yaw = wrap(this.yaw + this.yawRate * dt);
    const f = fwd > 0 ? fwd * S.forward : fwd * S.back;
    const s = side * S.side;
    const sy = Math.sin(this.aimYaw), cy = Math.cos(this.aimYaw);
    // ohne Eingabe bremst er etwas sanfter ab
    const a = (fwd || side ? S.accel : S.accel * 0.75) * dt;
    _v.set(-sy * f + cy * s - this.vel.x, 0, -cy * f - sy * s - this.vel.z);
    const len = _v.length();
    if (len > a) _v.multiplyScalar(a / len);
    this.vel.x += _v.x;
    this.vel.z += _v.z;
    this.vel.y += clamp(up * S.climb - this.vel.y, -14 * dt, 14 * dt);
    this._walls(dt);
    this.pos.addScaledVector(this.vel, dt);
    // Boden, Dächer, Wasser: Er setzt auf (aufschlagen kann er nicht)
    this.groundY = this._groundAt(this.pos.x, this.pos.z, this.pos.y + 0.5);
    const floor = this.groundY + SKID;
    if (this.pos.y < floor) {
      this.pos.y = Math.max(this.pos.y + (floor - this.pos.y) * Math.min(1, dt * 14), floor - 0.5);
      if (this.vel.y < 0) this.vel.y = 0;
    }
    // nicht zu hoch: über der Karte HELI.ceiling, über Bergen etwas darüber
    const ceil = Math.max(HELI.ceiling, this.groundY + 45);
    if (this.pos.y > ceil) {
      this.pos.y = Math.max(ceil, this.pos.y - 10 * dt);
      if (this.vel.y > 0) this.vel.y = 0;
    }
    // nicht zu weit weg: an der Grenze geht es nach außen nicht weiter
    const r = Math.hypot(this.pos.x, this.pos.z);
    this.farWarn = r > HELI.warn;
    if (r > HELI.far) {
      const nx = this.pos.x / r, nz = this.pos.z / r;
      this.pos.x = nx * HELI.far;
      this.pos.z = nz * HELI.far;
      const out = this.vel.x * nx + this.vel.z * nz;
      if (out > 0) {
        this.vel.x -= nx * out;
        this.vel.z -= nz * out;
      }
    }
    // Lage: Nase runter beim Vorwärtsfliegen, in die Kurve legen beim Seitwärtsfliegen und Drehen
    const vf = -(this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw));
    const vs = this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw);
    const wantPitch = clamp((-vf / S.forward) * 0.2 - (f - vf) * 0.006, -0.32, 0.22);
    const wantRoll = clamp((-vs / S.side) * 0.2 - (s - vs) * 0.01 + this.yawRate * 0.12 * clamp(vf / S.forward, 0, 1), -0.42, 0.42);
    this.pitch += (wantPitch - this.pitch) * Math.min(1, dt * 3);
    this.roll += (wantRoll - this.roll) * Math.min(1, dt * 3);
  }

  // in der Nähe der Arena: Wände und Dächer halten ihn auf (er gleitet an ihnen entlang), von unten auch Decken
  _walls(dt) {
    const g = this.g;
    if (!this._nearArena(this.pos)) return;
    for (let pass = 0; pass < 2; pass++) {
      const vh = Math.hypot(this.vel.x, this.vel.z);
      if (vh < 0.05) break;
      _d.set(this.vel.x / vh, 0, this.vel.z / vh);
      let hitAny = false;
      for (const h of [0.6, -0.9]) {
        _c.copy(this.pos);
        _c.y += h;
        const hit = g.physics.raycast(_c, _d, vh * dt + RADIUS);
        if (!hit) continue;
        _w.set(hit.normal.x, 0, hit.normal.z);
        if (_w.lengthSq() < 1e-4) continue;
        _w.normalize();
        const into = this.vel.x * _w.x + this.vel.z * _w.z;
        if (into < 0) {
          this.vel.x -= _w.x * into;
          this.vel.z -= _w.z * into;
          hitAny = true;
        }
      }
      if (!hitAny) break;
    }
    if (this.vel.y > 0) {
      _c.copy(this.pos);
      _c.y += 2.4;
      if (g.physics.raycast(_c, UP, this.vel.y * dt + 0.3)) this.vel.y = 0;
    }
  }

  _nearArena(p) {
    const b = MAP.bounds;
    return p.y < 70 && p.x > b.x0 - 20 && p.x < b.x1 + 20 && p.z > b.z0 - 20 && p.z < b.z1 + 20;
  }

  // Höhe dessen, worauf er unter sich (ab der Höhe top) landen würde: Dach oder Boden der Arena, Gelände,
  // Wasser. Außerhalb der Arena etwas höher, Häuser und Bäume dort sind nicht fest.
  _groundAt(x, z, top) {
    const g = this.g;
    let y = Math.max(g.landscape.meshY(x, z), MAP.water ?? -Infinity);
    const b = MAP.bounds;
    const out = Math.max(b.x0 - x, x - b.x1, b.z0 - z, z - b.z1, 0);
    y += OUTSIDE * smooth((out - 6) / 24);
    if (out < 40) {
      _a.set(x, top, z);
      const hit = g.physics.raycast(_a, DOWN, Math.max(1, top + 60));
      if (hit) y = Math.max(y, top - hit.distance);
    }
    return y;
  }

  // ---------- MG ----------
  _gun(dt, fire) {
    const g = this.g;
    const cfg = HELI.gun;
    // kühlt immer ab, überhitzt etwas schneller; weiter geht es erst unter cfg.cool
    this.heat = Math.max(0, this.heat - cfg.cooling * dt * (this.hot ? 1.6 : 1));
    if (this.hot && this.heat < cfg.cool) this.hot = false;
    this.dryT = Math.max(0, this.dryT - dt);
    if (!fire || this.hot || g.match.fireBlocked) {
      if (fire && this.hot && this.dryT <= 0) {
        g.audio.play('dry');
        this.dryT = 0.35;
      }
      this.gunT = Math.max(0, this.gunT - dt);
      return;
    }
    this.gunT -= dt;
    for (let n = 0; this.gunT <= 0 && n < 3; n++) {
      this._shoot();
      this.gunT += 60 / cfg.rpm;
      this.heat += cfg.heat;
      if (this.heat >= 1) {
        this.heat = 1;
        this.hot = true;
        g.audio.play('dry');
        this.dryT = 0.35;
        break;
      }
    }
  }

  // ein Schuss: von der Mündung dorthin, wohin das MG gerade zeigt (der Turm folgt dem Fadenkreuz mit etwas
  // Verspätung und wackelt), etwas gestreut
  _shoot() {
    const g = this.g;
    g.match.onAttack?.();
    if (this.parts?.muzzle) this.parts.muzzle.getWorldPosition(_m);
    else _m.copy(this.pos);
    _d.copy(this.gunDir);
    // Streuung in einem Kegel, mit der Hitze größer
    _w.set(_d.z, 0, -_d.x);
    if (_w.lengthSq() < 1e-6) _w.set(1, 0, 0);
    _w.normalize();
    _v.crossVectors(_w, _d);
    const a = Math.random() * Math.PI * 2;
    const r = (HELI.gun.spread + HELI.gun.bloom * this.heat) * DEG * Math.sqrt(Math.random());
    _d.addScaledVector(_w, Math.cos(a) * r).addScaledVector(_v, Math.sin(a) * r).normalize();
    const ends = [];
    const end = g.weapons._trace(_m, _d, GUN, ends, HELI.gun.range);
    g.effects.tracer(_m, end, HELI_TRACER);
    g.effects.muzzleFlash(_m);
    g.audio.shot('chopper');
    g.match.shotFx?.(GUN, _m, ends, true);
    g.match.onShot();
    this.fireT = 0.06;
    // Rückstoß: Jeder Schuss stößt das MG ein wenig hoch und zur Seite
    this.kickPitch = Math.min(1.2 * DEG, this.kickPitch + WOB.kick * DEG * (0.4 + 0.6 * Math.random()));
    this.kickYaw = clamp(this.kickYaw + (Math.random() - 0.5) * 2 * WOB.kick * DEG, -DEG, DEG);
  }

  // ---------- Raketen ----------
  _salvo(dt) {
    const g = this.g;
    this.rkT = Math.max(0, this.rkT - dt);
    if (this.rkQueue <= 0 || this.rkT > 0) return;
    if (this.rockets <= 0) {
      this.rkQueue = 0;
      g.audio.play('dry');
      g.hud.message('Keine Raketen mehr', '', 1.2);
      return;
    }
    if (g.match.fireBlocked) {
      this.rkQueue = 0;
      return;
    }
    this._rocket();
    this.rkQueue--;
    this.rkT = HELI.rockets.interval;
  }

  // eine Rakete: aus dem Behälter (abwechselnd links und rechts) auf den Punkt unter dem Fadenkreuz, etwas gestreut.
  // Flug, Treffer und Explosion wie beim Raketenwerfer (weapons/rockets.js, Typ 'hydra'), die anderen sehen sie mit.
  _rocket() {
    const g = this.g;
    g.match.onAttack?.();
    this._aimPoint(this.aim);
    const pod = this.parts?.pods[this.rkSide];
    this.rkSide = 1 - this.rkSide;
    // jede aus dem nächsten Rohr
    const tube = TUBES[((HELI.rockets.count - this.rockets) >> 1) % TUBES.length];
    if (pod) pod.localToWorld(_m.set(tube[0], tube[1], 0));
    else _m.copy(this.pos);
    _d.subVectors(this.aim, _m).normalize();
    const r = HELI.rockets.spread * DEG;
    _d.x += (Math.random() * 2 - 1) * r;
    _d.y += (Math.random() * 2 - 1) * r;
    _d.z += (Math.random() * 2 - 1) * r;
    _d.normalize();
    const id = g.rockets.fire('hydra', _m, _d, { owner: g.myKey });
    g.match.rocketFx?.(id, 'hydra', _m, _d, null);
    this.rockets--;
    g.audio.play('rocketLaunch');
    g.effects.muzzleFlash(_m);
    g.rockets.backblast(_c.copy(_m).addScaledVector(_d, 0.9), _d);
    this.fireT = 0.1;
  }

  // ---------- Täuschkörper ----------
  // F: eine Salve Flares zu beiden Seiten des Hecks (game/flares.js); Lenkraketen, die auf ihn zufliegen, folgen ihnen
  _flare() {
    const g = this.g;
    if (this.flareT > 0) return;
    if (this.flares <= 0) {
      g.audio.play('dry');
      g.hud.message('Keine Flares mehr', '', 1.2);
      this.flareT = 0.5;
      return;
    }
    this.flares--;
    this.flareT = HELI.flares.wait;
    // Auswurf am Heckausleger, hinter dem Rumpf
    _m.set(0, -0.1, 3.4).applyEuler(_e.set(this.pitch, this.yaw, this.roll, 'YXZ')).add(this.pos);
    const seed = 1 + Math.floor(Math.random() * 1e9);
    g.flares.salvo(g.myKey, _m, this.vel, this.yaw, seed);
    g.match.flareFx?.(_m, this.vel, this.yaw, seed);
    g.rockets.decoy(g.myKey);
    g.audio.play('flare', { count: HELI.flares.per });
  }

  // Punkt unter dem Fadenkreuz: Strahl aus der Kamera bis zur ersten Wand, Figur, Klappziel, Drohne oder
  // einem fremden Fluggerät; ohne Treffer weit voraus. Gesucht wird erst ab der Höhe des Hubschraubers (sonst
  // träfe der Strahl eine Wand hinter ihm).
  _aimPoint(out) {
    const g = this.g;
    const range = HELI.gun.range;
    dirOf(_d, this.aimPitch, this.aimYaw);
    this._camPos(_c, this.pos);
    const t0 = Math.max(0, _a.subVectors(this.pos, _c).dot(_d));
    _c.addScaledVector(_d, t0);
    const world = g.physics.raycast(_c, _d, range);
    let dist = world ? world.distance : range;
    const hit = g.weapons._hitscan(_c, _d, dist);
    if (hit) dist = hit.distance;
    return out.copy(_c).addScaledVector(_d, dist);
  }

  // ---------- Bild für Bild ----------
  _place(at) {
    const r = this.root;
    if (!r) return;
    // mit dem Wackeln (beim Anflug ist es aus)
    const w = this.wb;
    r.position.set(at.x + w.x, at.y + w.y, at.z + w.z);
    r.rotation.set(this.pitch + w.pitch, this.yaw + w.yaw, this.roll + w.roll);
    this.parts?.turret?.rotation.set(this.gunPitch + w.gp + this.kickPitch, this.gunYaw + w.gy + this.kickYaw, 0);
    r.updateMatrixWorld(true);
  }

  // Wackeln: Die Stärke folgt dem Tempo (im schnellen Flug mehr), der Rückstoß klingt ab
  _wobble(dt) {
    const speed = clamp(Math.hypot(this.vel.x, this.vel.z) / S.forward, 0, 1);
    this.wobK += (1 + (WOB.fast - 1) * speed - this.wobK) * Math.min(1, dt * 2);
    this.wt += dt;
    const k = Math.exp(-10 * dt);
    this.kickYaw *= k;
    this.kickPitch *= k;
    this._wobbleAt(this.wt);
  }

  // Ausschlag zur Zeit time: Ort und Lage des Rumpfs, Winkel des MG
  _wobbleAt(time) {
    const ph = this.wobPh, k = this.wobK, w = this.wb;
    const m = WOB.move * (0.7 + 0.3 * k), a = WOB.tilt * DEG * (0.7 + 0.3 * k), gun = WOB.gun * DEG * k;
    w.x = wob(ph, time, 0) * m;
    w.y = wob(ph, time, 1) * m * 1.3;
    w.z = wob(ph, time, 2) * m;
    w.pitch = wob(ph, time, 3) * a * 0.7;
    w.roll = wob(ph, time, 4) * a;
    w.yaw = wob(ph, time, 5) * a * 0.4;
    w.gy = wob(ph, time, 6) * gun;
    w.gp = wob(ph, time, 7) * gun;
  }

  // MG-Turm: schwenkt zum Punkt unter dem Fadenkreuz, so weit er kann (HELI.gun side, up, down) und so schnell er
  // kann (slew); liegt das Ziel außerhalb, bleibt er am Anschlag stehen
  _aimGun(dt) {
    const cfg = HELI.gun;
    this.aimT -= dt;
    if (this.aimT <= 0) {
      // den Punkt unter dem Fadenkreuz nicht in jedem Schritt neu suchen (die Strahlen kosten Rechenzeit)
      this.aimT = 0.025;
      this._aimPoint(this.aim);
    }
    if (this.parts?.turret) this.parts.turret.getWorldPosition(_m);
    else _m.copy(this.pos);
    const w = this.wb;
    _q.setFromEuler(_e.set(this.pitch + w.pitch, this.yaw + w.yaw, this.roll + w.roll, 'YXZ')).invert();
    _d.subVectors(this.aim, _m).normalize().applyQuaternion(_q);
    const yaw = Math.atan2(-_d.x, -_d.z), pitch = Math.asin(clamp(_d.y, -1, 1));
    const wy = clamp(yaw, -cfg.side * DEG, cfg.side * DEG);
    const wp = clamp(pitch, -cfg.down * DEG, cfg.up * DEG);
    this.stopT = Math.abs(yaw - wy) > 2 * DEG || Math.abs(pitch - wp) > 2 * DEG ? this.stopT + dt : 0;
    const step = cfg.slew * DEG * dt;
    this.gunYaw += clamp(wy - this.gunYaw, -step, step);
    this.gunPitch += clamp(wp - this.gunPitch, -step, step);
  }

  // wohin das MG gerade zeigt (in der Welt), und der Punkt in der Entfernung des Ziels (für den kleinen Kreis)
  _gunWorld() {
    const t = this.parts?.turret;
    if (t) this.gunDir.set(0, 0, -1).applyQuaternion(t.getWorldQuaternion(_q));
    else dirOf(this.gunDir, this.aimPitch, this.aimYaw);
    if (this.parts?.muzzle) this.parts.muzzle.getWorldPosition(_m);
    else _m.copy(this.pos);
    this.gunAim.copy(_m).addScaledVector(this.gunDir, Math.max(8, _m.distanceTo(this.aim)));
  }

  // MG-Turm eines fremden Hubschraubers in die Richtung seines MG drehen (gegenüber dem Rumpf), so weit er kann
  _turret(root, parts, aimYaw, aimPitch) {
    if (!parts?.turret) return;
    dirOf(_w, aimPitch, aimYaw);
    _q.setFromEuler(_e.set(root.rotation.x, root.rotation.y, root.rotation.z, 'YXZ')).invert();
    _w.applyQuaternion(_q);
    const yaw = clamp(Math.atan2(-_w.x, -_w.z), -HELI.gun.side * DEG, HELI.gun.side * DEG);
    const pitch = clamp(Math.asin(clamp(_w.y, -1, 1)), -HELI.gun.down * DEG, HELI.gun.up * DEG);
    parts.turret.rotation.set(pitch, yaw, 0);
  }

  // turn: so schnell dreht der Heckrotor noch (Anteil)
  _rotors(parts, dt, turn = 1) {
    if (!parts) return;
    parts.spin = (parts.spin + dt * SPIN * Math.PI * 2) % (Math.PI * 2);
    parts.tailSpin = (parts.tailSpin + dt * turn * TAIL_SPIN * Math.PI * 2) % (Math.PI * 2);
    if (parts.rotor) parts.rotor.rotation.y = parts.spin;
    if (parts.tail) parts.tail.rotation.x = parts.tailSpin;
    this._detail(parts);
  }

  /** eigener Hubschrauber, die der anderen, die davonfliegen, Anzeige */
  update(dt) {
    const g = this.g;
    if (this.root) {
      this._interp();
      this._rotors(this.parts, dt);
      const speed = this.vel.length();
      this.engine?.set(0.62 + 0.3 * clamp(speed / S.forward, 0, 1) + 0.12 * clamp(Math.abs(this.vel.y) / S.climb, 0, 1));
      this._smoke(dt, this, this.hp / HELI.hp);
      this._wash(dt, this, this.rpos, this.rpos.y - SKID - this.groundY);
      g.hud.heli(this.intro > 0 ? null : this);
      if (this.state === 'fly') this._lockWarn(dt);
    }
    this._leavers(dt);
    this._others(dt);
    this._crashes(dt);
  }

  // Lage fürs Bild: zwischen den letzten beiden Simulationsschritten überblendet (Kamera und Modell gleich)
  _interp() {
    const alpha = clamp((this.g.acc ?? TICK) / TICK, 0, 1);
    this.rpos.lerpVectors(this.prev, this.pos, alpha);
    // das Wackeln ebenso zwischen den Schritten (beim Anflug ist es aus)
    if (this.intro <= 0) this._wobbleAt(this.wt - (1 - alpha) * TICK);
    this._place(this.rpos);
    this._gunWorld();
  }

  // Rauch hinter den Triebwerken, wenn er getroffen ist (o: eigener oder fremder Hubschrauber)
  _smoke(dt, o, health) {
    o.smokeT -= dt;
    if (o.smokeT > 0 || health > 0.65) return;
    o.smokeT = 0.05;
    const fx = this.g.effects;
    const node = (o.parts || o).smoke;
    if (node) node.getWorldPosition(_v);
    else _v.copy(o.root.position);
    const k = 0.1 + Math.random() * 0.08;
    fx.dust.spawn(_v, _w.set(0, 1.5, 0), { color: [k, k, k], life: 2.2, size0: 0.8, size1: 4, alpha: 0.65 * (1.1 - health), drag: 0.4 });
    if (health < 0.35) fx.flames.spawn(_v, _w.set(0, 0.8, 0), { color: [1.3, 1.2, 1.1], life: 0.45, size0: 0.6, size1: 1.2, drag: 0.5 });
  }

  // Abwind: dicht über dem Boden wirbelt der Rotor Staub auf
  _wash(dt, o, pos, above) {
    o.washT = (o.washT ?? 0) - dt;
    if (o.washT > 0 || above > WASH) return;
    o.washT = 0.05;
    const k = 1 - Math.max(0, above) / WASH;
    const fx = this.g.effects;
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 4;
      _v.set(pos.x + Math.cos(a) * r, pos.y - Math.max(0, above) - SKID + 0.3, pos.z + Math.sin(a) * r);
      fx.dust.spawn(_v, _w.set(Math.cos(a) * 8, 0.8, Math.sin(a) * 8), {
        color: [0.34, 0.31, 0.26], life: 1.3, size0: 1.2, size1: 5, alpha: 0.32 * k, drag: 1.2,
      });
    }
  }

  // nach Ablauf der Zeit: geradeaus, schneller und höher, dann weg
  _leavers(dt) {
    for (let i = this.leavers.length - 1; i >= 0; i--) {
      const l = this.leavers[i];
      l.t += dt;
      const r = l.root;
      _d.set(-Math.sin(r.rotation.y), 0, -Math.cos(r.rotation.y));
      l.vel.addScaledVector(_d, 9 * dt);
      l.vel.y += 4 * dt;
      r.position.addScaledVector(l.vel, dt);
      r.rotation.x += (-0.25 - r.rotation.x) * Math.min(1, dt * 2);
      r.rotation.z += (0 - r.rotation.z) * Math.min(1, dt * 2);
      r.updateMatrixWorld(true);
      this._rotors(l.parts, dt);
      l.engine?.move(r.position);
      if (l.t > LEAVE) {
        this._drop1(l);
        this.leavers.splice(i, 1);
      }
    }
  }

  // Hubschrauber der anderen: zeigen, solange ihr Zustand einen meldet
  _others(dt) {
    const g = this.g;
    const m = g.match;
    for (const r of g.others) {
      const hc = r.active && !r.hidden && r.shown ? r.state.hc : null;
      let o = this.others.get(r);
      if (!hc) {
        if (!o) continue;
        this.others.delete(r);
        if (r.dead) {
          // abgeschossen: Feuerball dort, wo er zuletzt war, dann stürzt er ab (siehe _crash)
          g.effects.explosion(o.root.position, null, 1.3);
          g.audio.play('explosion', { position: o.root.position, volume: 1.2 });
          this._crash(o.root, o.parts, o.vel, o.engine, false);
        } else {
          // Zeit um (oder Runde vorbei): Er fliegt allein davon
          this.leavers.push({ root: o.root, parts: o.parts, vel: o.vel, t: 0, engine: o.engine });
        }
        continue;
      }
      if (!o) {
        const team = m.teamMode ? r.team : null;
        const enemy = team ? team !== m.myTeam : true;
        o = {
          root: this.template.clone(), enemy, smokeT: 0, washT: 0, hp: hc.hp, vel: new THREE.Vector3(),
          engine: g.audio.loop('heli', { position: { x: hc.x, y: hc.y, z: hc.z }, ref: 14 }),
        };
        o.parts = partsOf(o.root);
        o.root.position.set(hc.x, hc.y, hc.z);
        g.scene.add(o.root);
        this.others.set(r, o);
        if (enemy && g.player.alive && !g.airborne) g.hud.message('Feindlicher Kampfhubschrauber!', 'Schieß ihn ab, bevor er dich erwischt', 2.2);
      }
      // Geschwindigkeit schätzen (fürs Davonfliegen)
      _v.set(hc.x, hc.y, hc.z);
      if (dt > 1e-4) o.vel.lerp(_w.subVectors(_v, o.root.position).divideScalar(dt), Math.min(1, dt * 6));
      o.root.position.copy(_v);
      o.root.rotation.set(hc.pitch, hc.yaw, hc.roll);
      this._turret(o.root, o.parts, hc.aimYaw, hc.aimPitch);
      o.hp = hc.hp;
      o.root.updateMatrixWorld(true);
      this._rotors(o.parts, dt);
      o.engine?.move(o.root.position);
      this._smoke(dt, o, hc.hp / HELI.hp);
      o.washY = o.washY ?? 0;
      o.groundT = (o.groundT ?? 0) - dt;
      if (o.groundT <= 0) {
        // Boden darunter nur ab und zu suchen
        o.groundT = 0.25;
        o.washY = this._groundAt(hc.x, hc.z, hc.y + 0.5);
      }
      this._wash(dt, o, o.root.position, hc.y - SKID - o.washY);
    }
    // Figuren, die es nicht mehr gibt (Partie vorbei)
    for (const [r, o] of this.others) {
      if (g.others.includes(r)) continue;
      this._drop1(o);
      this.others.delete(r);
    }
  }

  // ---------- Warnung beim Zielen ----------
  // Zielt ein Gegner mit dem Habicht (oder die KI mit ihrer Fliegerfaust) auf den eigenen Hubschrauber, piept es und
  // die Anzeige warnt, schon bevor die Rakete fliegt (der echte Apache meldet erst den Abschuss; hier reicht aber ein
  // Treffer). Wer jetzt Flares wirft, ist erst einmal sicher, die KI setzt dann sogar ab. Erkennbar an der Waffe in
  // der Hand, dem Anschlag und der Blickrichtung: Das steht im Zustand jedes Spielers, auch der KI (bot.js)
  _lockWarn(dt) {
    const g = this.g;
    const m = g.match;
    this.lockT = Math.max(0, this.lockT - dt);
    if (this.intro > 0) return;
    const cos = Math.cos(HELI.warn.cone * DEG);
    let who = null;
    for (const r of g.others) {
      const s = r.state;
      if (!r.active || !r.alive || r.weaponId !== 'habicht' || !(s.f & FLAG.ADS)) continue;
      if (m.teamMode && r.team === m.myTeam) continue;
      _v.set(s.pos.x, s.pos.y + 1.55, s.pos.z);
      _w.subVectors(this.pos, _v);
      const dist = _w.length();
      if (dist < 5 || dist > ROCKETS.lenk.lockRange) continue;
      if (dirOf(_d, s.pitch, s.yaw).dot(_w) < dist * cos) continue;
      who = r;
      break;
    }
    if (!who) {
      this.locked = null;
      return;
    }
    if (who === this.locked && this.lockT > 0) return;
    this.locked = who;
    this.lockT = HELI.warn.again;
    g.audio.play('lockWarn');
    g.hud.message('Raketenwarnung!', this.flares > 0 ? `Ein Gegner zielt auf dich · Flares mit ${g.hint('flares')}` : 'Ein Gegner zielt auf dich · keine Flares mehr', HELI.warn.again);
  }

  // ---------- Absturz ----------
  // Ein abgeschossener Hubschrauber (eigener oder fremder) stürzt ab: Ohne Heckrotor dreht sich der Rumpf gegen den
  // Hauptrotor (beim Apache von oben gesehen im Uhrzeigersinn) immer schneller, die Nase kippt, er fällt, qualmt und
  // brennt. Am Boden explodiert er, das Wrack brennt aus und versinkt später. Nur fürs Bild: Jeder rechnet ihn selbst
  // (den Abschuss melden der Tod und der fehlende Zustand des Piloten), Schaden richtet er dabei keinen an
  _crash(root, parts, vel, engine, own) {
    const c = {
      root, parts, vel: vel.clone(), engine, own, state: 'fall', t: 0, spin: 0, roll0: root.rotation.z,
      side: Math.random() < 0.5 ? -1 : 1, ground: null, groundT: 0, smokeT: 0, fireT: 0, fire: null, mats: [],
    };
    // Schwung vom Treffer
    c.vel.y += 1.5;
    root.visible = true;
    this.crashes.push(c);
    return c;
  }

  _crashes(dt) {
    for (let i = this.crashes.length - 1; i >= 0; i--) {
      const c = this.crashes[i];
      c.t += dt;
      if (c.state === 'fall') this._fall(dt, c);
      else if (!this._burn(dt, c)) {
        this._dropCrash(c);
        this.crashes.splice(i, 1);
      }
    }
  }

  _fall(dt, c) {
    const C = HELI.crash;
    const r = c.root;
    const v = c.vel;
    c.spin = Math.min(C.spin, c.spin + C.spinUp * dt);
    r.rotation.y -= c.spin * dt;
    r.rotation.x += (C.pitch - r.rotation.x) * Math.min(1, dt * 0.9);
    r.rotation.z = c.roll0 * Math.max(0, 1 - c.t) + c.side * (0.16 + 0.1 * Math.sin(c.t * 4.2));
    v.y -= 9.81 * C.fall * dt;
    const drag = Math.max(0, 1 - C.drag * dt);
    v.x *= drag;
    v.z *= drag;
    // an Wänden und Häusern abprallen, dann an ihnen hinunter
    const flat = Math.hypot(v.x, v.z);
    if (flat > 0.5) {
      _d.set(v.x / flat, 0, v.z / flat);
      if (this.g.physics.raycast(r.position, _d, flat * dt + RADIUS)) {
        v.x *= -0.15;
        v.z *= -0.15;
      }
    }
    r.position.addScaledVector(v, dt);
    // Boden darunter: weiter oben nur ab und zu, kurz davor in jedem Bild
    c.groundT -= dt;
    if (c.ground === null || c.groundT <= 0 || r.position.y - c.ground < 15) {
      c.groundT = 0.15;
      c.ground = this._groundAt(r.position.x, r.position.z, r.position.y + 0.5);
    }
    r.updateMatrixWorld(true);
    // der Rotor wird langsamer, das Triebwerk erstirbt
    const turn = Math.max(0.3, 1 - c.t * 0.18);
    this._rotors(c.parts, dt * turn, 0.04);
    this._blades(c, turn);
    c.engine?.move(r.position);
    c.engine?.set(Math.max(0.05, 0.62 - c.t * 0.2));
    this._trail(dt, c);
    if (r.position.y - SKID * 0.8 <= c.ground || c.t > C.max) this._impact(c);
  }

  // Der ausgefallene Heckrotor zeigt sofort seine Blätter, der Hauptrotor erst, wenn er langsam genug dreht: Seine
  // Scheibe (eigene Kopie des Materials) verblasst dabei
  _blades(c, turn) {
    const { discs: [disc, tailDisc], blades: [blades, tailBlades] } = c.parts;
    if (tailDisc?.visible) {
      tailDisc.visible = false;
      if (tailBlades) tailBlades.visible = true;
    }
    if (turn > 0.8 || !disc || !blades) return;
    if (!blades.visible) {
      blades.visible = true;
      disc.material = disc.material.clone();
      c.mats.push(disc.material);
    }
    disc.material.opacity = smooth((turn - 0.35) / 0.45);
  }

  // Rauchfahne und Flammen am Triebwerk
  _trail(dt, c) {
    c.smokeT -= dt;
    if (c.smokeT > 0) return;
    c.smokeT = 0.03;
    const fx = this.g.effects;
    if (c.parts?.smoke) c.parts.smoke.getWorldPosition(_v);
    else _v.copy(c.root.position);
    const k = 0.05 + Math.random() * 0.06;
    fx.dust.spawn(_v, _w.set((Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2), { color: [k, k, k], life: 3.2, size0: 1.4, size1: 6.5, alpha: 0.85, drag: 0.5 });
    fx.flames.spawn(_v, _w.set((Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3), { color: [1.3, 1.2, 1.1], life: 0.4 + Math.random() * 0.25, size0: 1, size1: 1.9, drag: 1 });
  }

  // Aufschlag: Explosion am Boden, das Wrack bleibt verkohlt und schief liegen und brennt
  _impact(c) {
    const g = this.g;
    const C = HELI.crash;
    const r = c.root;
    c.state = 'burn';
    c.t = 0;
    const ground = c.ground ?? r.position.y - SKID;
    r.position.y = ground + C.rest;
    r.rotation.x = -0.1;
    r.rotation.z = c.side * 0.35;
    r.updateMatrixWorld(true);
    g.effects.explosion(_c.set(r.position.x, ground + 0.6, r.position.z), ground, 2.2);
    this.burst(_c.set(r.position.x, ground + 2.5, r.position.z));
    g.audio.play('explosion', { position: r.position, volume: 1.7 });
    const near = g.camera.position.distanceTo(r.position);
    if (c.own) this.crashShake = 0.9;
    else if (near < 50) g.shake(0.6 * (1 - near / 50));
    c.engine?.stop();
    c.engine = null;
    c.fire = g.audio.loop('fire', { position: r.position, ref: 6 });
    this._char(c);
  }

  // ausgebrannt: alles dunkel und matt (eigene Kopien der Materialien, die Vorlage teilen alle), der Rotor steht
  _char(c) {
    for (const d of c.parts.discs) if (d) d.visible = false;
    for (const b of c.parts.blades) if (b) b.visible = true;
    // beide Fassungen, auch die gerade unsichtbare
    const burnt = new Map();
    c.root.traverse((o) => {
      if (!o.isMesh || c.parts.discs.includes(o)) return;
      let b = burnt.get(o.material);
      if (!b) {
        b = o.material.clone();
        b.color?.multiplyScalar(0.14);
        b.emissive?.setRGB(0, 0, 0);
        if (b.roughness !== undefined) b.roughness = 1;
        if (b.metalness !== undefined) b.metalness = 0.1;
        if (b.transparent) b.opacity = 0.75;
        // man läuft durch das Wrack hindurch: von innen soll es die Sicht nicht versperren
        b.side = THREE.FrontSide;
        burnt.set(o.material, b);
        c.mats.push(b);
      }
      o.material = b;
    });
  }

  // Wrack: brennt, qualmt danach nur noch und versinkt zum Schluss; false = weg
  _burn(dt, c) {
    const C = HELI.crash;
    const r = c.root;
    if (c.t > C.keep) return false;
    const burning = c.t < C.burn;
    if (c.fire && !burning) {
      c.fire.stop();
      c.fire = null;
    }
    if (c.t > C.keep - 2) {
      r.position.y -= dt * 1.6;
      r.updateMatrixWorld(true);
    }
    this._detail(c.parts);
    c.fireT -= dt;
    if (c.fireT > 0) return true;
    c.fireT = burning ? 0.05 : 0.25;
    const fx = this.g.effects;
    // zum Ende hin kleiner werdende Flammen
    const k = burning ? Math.min(1, (C.burn - c.t) / 4) : 0;
    if (c.parts?.smoke) c.parts.smoke.getWorldPosition(_m);
    else _m.copy(r.position);
    if (burning) {
      for (let i = 0; i < 2; i++) {
        _v.set(_m.x + (Math.random() - 0.5) * 4, _m.y - 0.6 + Math.random() * 0.8, _m.z + (Math.random() - 0.5) * 4);
        fx.flames.spawn(_v, _w.set((Math.random() - 0.5) * 0.8, 2 + Math.random() * 2, (Math.random() - 0.5) * 0.8), {
          color: [1.3, 1.2, 1.1], life: 0.5 + Math.random() * 0.4, size0: 0.4 + 0.8 * k, size1: 0.6 + 1.3 * k, drag: 0.6, alpha: 0.95,
        });
      }
    }
    const s = 0.05 + Math.random() * 0.05;
    _v.set(_m.x + (Math.random() - 0.5) * 2, _m.y + 0.8, _m.z + (Math.random() - 0.5) * 2);
    fx.dust.spawn(_v, _w.set((Math.random() - 0.5) * 0.6, 2.6 + Math.random(), (Math.random() - 0.5) * 0.6), {
      color: [s, s, s], life: 4.5, size0: 1.5, size1: burning ? 8 : 4, alpha: burning ? 0.7 : 0.35, drag: 0.2,
    });
    return true;
  }

  _dropCrash(c) {
    this.g.scene.remove(c.root);
    c.engine?.stop();
    c.fire?.stop();
    for (const mat of c.mats) mat.dispose();
  }

  // Kamera beim eigenen Absturz: Sie bleibt hinter dem Hubschrauber, dreht sich aber nicht mit (sonst würde einem
  // schwindlig), folgt ihm schräg von oben nach unten und schaut nach dem Aufschlag noch kurz auf das Wrack
  _crashCam(dt) {
    const g = this.g;
    const c = this.crash;
    // wieder im Spiel (neues Leben) oder das Wrack ist schon weg: Schluss
    if (!c || g.player.alive || !this.crashes.includes(c)) return this._endCrash();
    if (c.state !== 'fall') {
      this.crashWatch -= dt;
      if (this.crashWatch <= 0) return this._endCrash();
    }
    const cam = g.camera;
    const t = c.root.position;
    if (c.state === 'fall') {
      // im Fallen: von der bisherigen Seite schräg von oben hinterher
      _d.subVectors(this.crashCam, t).setY(0);
      if (_d.lengthSq() < 0.01) _d.set(0, 0, 1);
      _d.normalize().multiplyScalar(18.5);
      _w.copy(t).add(_d);
      _w.y = Math.max(t.y + 7.5, this._groundAt(_w.x, _w.z, _w.y + 20) + 2.5);
    } else {
      // am Boden: einmal einen Platz suchen, von dem aus man das Wrack sieht
      this.crashGoal ||= this._wreckView(t, this.crashCam);
      _w.copy(this.crashGoal);
    }
    this.crashCam.lerp(_w, 1 - Math.exp(-dt * 2.5));
    // auf dem Weg dorthin doch etwas dazwischen: näher heran (beginnt der Strahl in einer Kiste, bleibt es so)
    _a.set(t.x, t.y + 1.2, t.z);
    _m.subVectors(this.crashCam, _a);
    const len = _m.length();
    if (len > 0.01) {
      _m.divideScalar(len);
      const hit = g.physics.raycast(_a, _m, len);
      if (hit && hit.distance > 1) this.crashCam.copy(_a).addScaledVector(_m, Math.max(6, hit.distance - 0.8));
    }
    cam.position.copy(this.crashCam);
    if (this.crashShake > 0) {
      const s = this.crashShake;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
      this.crashShake = Math.max(0, s - dt * 0.9);
    }
    cam.lookAt(t);
    g.setFov(FOV);
    cam.updateMatrixWorld();
    return true;
  }

  _endCrash() {
    this.state = null;
    this.crash = null;
    this.crashGoal = null;
    return false;
  }

  // Platz für die Kamera am Wrack: von der bisherigen Seite schräg von oben (35 Grad, außerhalb der Rauchsäule);
  // steht dort etwas im Weg (Mauer, Haus), steiler oder von einer anderen Seite. Sonst der freiste Platz
  _wreckView(t, from) {
    const g = this.g;
    const far = 24;
    const base = Math.atan2(from.x - t.x, from.z - t.z);
    // Strahlen aus der Mitte des Wracks (man soll es ja sehen, nicht nur den Rauch darüber); steckt die Mitte in
    // einer Kiste, aus etwas weiter oben
    _a.set(t.x, t.y + 1.2, t.z);
    if (g.physics.raycast(_a, UP, 0.05)) _a.y = t.y + 3.2;
    const best = new THREE.Vector3();
    let bestLen = -1;
    for (const up of [0.6, 0.85, 1.1]) {
      for (const turn of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
        const yaw = base + turn;
        _m.set(Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up));
        const hit = g.physics.raycast(_a, _m, far);
        const len = hit ? hit.distance : far;
        if (len > bestLen) {
          bestLen = len;
          best.copy(_a).addScaledVector(_m, hit ? Math.max(4, len - 1) : far);
        }
        if (!hit) return best;
      }
    }
    return best;
  }

  // einen Hubschrauber (fremd oder davonfliegend) aus der Welt nehmen
  _drop1(o) {
    this.g.scene.remove(o.root);
    o.engine?.stop();
  }

  /** Kamera: hinter dem Hubschrauber mit Blick in die Zielrichtung, im Visier am MG-Turm */
  camera(dt) {
    if (this.state === 'crash') return this._crashCam(dt);
    if (this.state !== 'fly') return false;
    if (this.intro > 0) return this._introCam();
    const g = this.g;
    const cam = g.camera;
    const s = smooth(this.sight);
    this._interp();
    this._camPos(cam.position, this.rpos);
    const fl = g.freeLook;
    if (fl.active) {
      dirOf(_d, this.aimPitch, this.aimYaw);
      _w.copy(cam.position).addScaledVector(_d, 40);
      if (s > 0.5) fl.apply(cam, cam.position, _w);
      else fl.apply(cam, _c.copy(this.rpos).setY(this.rpos.y + PIVOT), _w, 2);
    } else {
      const wob = this.hitT * 0.03 + this.fireT * 0.04;
      cam.rotation.set(
        this.aimPitch + (Math.random() - 0.5) * wob,
        this.aimYaw + (Math.random() - 0.5) * wob,
        -(this.roll + this.wb.roll * 0.6) * 0.15 * (1 - s),
      );
    }
    if (this.root) this.root.visible = s < 0.6;
    g.setFov(FOV + (FOV_SIGHT - FOV) * s);
    cam.updateMatrixWorld();
    return true;
  }

  // Kamera beim Anflug: erst von der Seite (außen neben der Kurve, Blick auf ihn), dann gleitet sie auf einem Bogen
  // um ihn herum (nicht quer durchs Heck) hinter den Hubschrauber, genau dorthin, wo sie danach beim Fliegen sitzt
  _introCam() {
    const g = this.g;
    const cam = g.camera;
    this._interp();
    const t = 1 - this.intro / HELI.intro.time;
    const k = smooth((t - 0.3) / 0.65);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    // beide Stellen gemessen vom Hubschrauber aus: seitlich, und dahinter wie beim Fliegen
    _ia.set(this.side.x * 14 - fx * 3, 2.5, this.side.z * 14 - fz * 3);
    this._camPos(_ic, this.rpos).sub(this.rpos);
    const a0 = Math.atan2(_ia.x, _ia.z), r0 = Math.hypot(_ia.x, _ia.z);
    const a = a0 + wrap(Math.atan2(_ic.x, _ic.z) - a0) * k, r = r0 + (Math.hypot(_ic.x, _ic.z) - r0) * k;
    const p = cam.position.set(this.rpos.x + Math.sin(a) * r, this.rpos.y + _ia.y + (_ic.y - _ia.y) * k, this.rpos.z + Math.cos(a) * r);
    if (k < 1) p.y = Math.max(p.y, Math.max(g.landscape.meshY(p.x, p.z), MAP.water ?? -Infinity) + 1.5);
    _ib.set(this.rpos.x + fx * 1.5, this.rpos.y + 0.4, this.rpos.z + fz * 1.5);
    _im.lookAt(p, _ib, UP);
    _iq.setFromRotationMatrix(_im);
    _iq2.setFromEuler(_e.set(this.aimPitch, this.aimYaw, -this.roll * 0.15, 'YXZ'));
    cam.quaternion.slerpQuaternions(_iq, _iq2, k);
    if (this.root) this.root.visible = true;
    g.setFov(FOV);
    cam.updateMatrixWorld();
    return true;
  }

  // Kamera hinter und über dem Hubschrauber (vor Wänden, über dem Boden); im Visier am MG-Turm (base: Lage)
  _camPos(out, base) {
    const g = this.g;
    const s = smooth(this.sight);
    dirOf(_d, this.aimPitch, this.aimYaw);
    _c.copy(base);
    _c.y += PIVOT;
    _w.copy(_c).addScaledVector(_d, -CAM_BACK);
    _w.y += CAM_UP;
    _v.subVectors(_w, _c);
    const len = _v.length();
    _v.divideScalar(len);
    const hit = g.physics.raycast(_c, _v, len);
    if (hit) _w.copy(_c).addScaledVector(_v, Math.max(1.5, hit.distance - 0.4));
    _w.y = Math.max(_w.y, Math.max(g.landscape.meshY(_w.x, _w.z), MAP.water ?? -Infinity) + 1);
    if (s <= 0) return out.copy(_w);
    _m.copy(SIGHT).applyAxisAngle(UP, this.yaw).add(base);
    return out.lerpVectors(_w, _m, s);
  }

  /** Strahl gegen feindliche Hubschrauber: nächster Treffer vor maxDist */
  raycast(origin, dir, maxDist) {
    let best = null;
    for (const [r, o] of this.others) {
      if (!o.enemy) continue;
      const t = hitHeli(o.root, origin, dir, best ? best.distance : maxDist);
      if (t === null) continue;
      best = { plane: true, who: r, zone: 'plane', distance: t, point: new THREE.Vector3().copy(origin).addScaledVector(dir, t), normal: new THREE.Vector3().copy(dir).negate() };
    }
    return best;
  }

  /** alle Hubschrauber in der Luft (für die KI): wem er gehört, wo er ist, sein Modell */
  targets() {
    const g = this.g;
    const out = [];
    // beim Anflug noch nicht (dann ist er nicht zu treffen)
    if (this.flying && this.root && this.intro <= 0) out.push({ key: g.myKey, pos: this.root.position, root: this.root, heli: true });
    for (const [r, o] of this.others) if (r.key) out.push({ key: r.key, pos: o.root.position, root: o.root, heli: true });
    return out;
  }

  /** für die Anzeige */
  get speedKmh() {
    return Math.hypot(this.vel.x, this.vel.z) * 3.6;
  }

  get altitude() {
    return Math.max(0, this.rpos.y - SKID - this.groundY);
  }
}
