import * as THREE from 'three';
import { DROP, MOVE, TICK } from '../config.js';
import { flattenParts } from '../engine/merge.js';
import { LEVEL } from '../settings.js';
import { MAP } from '../world/map.js';
import { Raptor } from './f22.js';

// Absprung im Battle Royale (Finns Wunsch vom 12.12.2026: „Man soll mit dem Flugzeug reinkommen und dann so abspringen
// können“, nach einem echten Vorbild: ein Transportflugzeug, aus dem wirklich Soldaten abspringen). Zu Beginn sitzen
// alle in einer C-130 Hercules, die in 300 m Höhe über die Insel fliegt. Beim Countdown leuchtet an der offenen Rampe
// rotes Licht, dann grünes: Ab jetzt springt man mit der Leertaste (am Handy mit dem Sprung-Knopf), am Ende der
// Strecke wird man hinausgeschickt. Im Freifall lenkt man mit Maus und WASD (W und steil nach unten schauen:
// Sturzflug), unter DROP.chute.manual Metern über dem Boden zieht die Leertaste den Fallschirm, bei DROP.chute.auto
// geht er von selbst auf. Am Schirm gleitet man in Blickrichtung, W schneller, S langsamer. Gelandet wird, wo man
// aufkommt (auch auf Dächern), aber nur auf der Insel: Wer weiter hinaus will, den treibt der Wind zurück.
//
// Die KI springt ebenso: Jede hat ihren Platz (royale.js, _placeSpots), springt dort ab, wo die Flugbahn ihm am
// nächsten kommt, und gleitet hin. Ihre Körper bewegt diese Klasse (bot.js wartet so lange), die anderen sehen sie über
// ihre Zustände mit FLAG.SKY und FLAG.CHUTE (remote.js: Bauchlage bzw. am Schirm). In der Luft ist niemand zu treffen,
// und die Zone wartet, bis alle unten sind (holding).
//
// Begleitschutz (seit 23.12.2026): Zwei F-22 kommen beim Countdown von hinten heran, eine ganz nah an der Kamera vorbei,
// fliegen ein Stück mit der C-130 und ziehen dann mit Nachbrenner nach oben weg. Nur fürs Auge, jeder sieht seine eigenen.

const DEG = Math.PI / 180;
const DOWN = { x: 0, y: -1, z: 0 };
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const rand = (a, b) => a + Math.random() * (b - a);
// Kamera neben dem Flugzeug (Abstand in Metern; seit 14.12.2026 44 statt 50, damit man die Hercules besser sieht),
// Absprungstelle hinter der Rampe, falls das Modell keine hat
const CAM_R = 44;
const DOOR = new THREE.Vector3(0, -2.5, 10.6);
// Propeller: 4,1 m Durchmesser wie beim echten C-130H, im Spiel als verwischte Scheiben
const PROP_R = 2.05;
// die Gurte des Schirms hängen an den Schultern, so weit unter den Augen
const SHOULDER = 0.22;
// Begleitjäger: Platz in der Formation (Meter vor, neben und über der C-130; side 1 = Seite der Kamera), Zeit bis sie dort
// sind (Sekunden, von so weit hinten kommen sie) und wie lange nach dem grünen Licht sie noch bleiben
const ESCORT = {
  spots: [{ x: 21, y: 0.5, z: -27, wide: 5, side: 1, stay: 4.5 }, { x: 15, y: 7, z: -42, wide: 36, side: -1, stay: 3.4 }],
  join: 4.2, from: 190,
};
// Sichtfeld im Freifall: etwas weiter, je schneller man fällt
const FOV_FALL = 8;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * Verwischter Propeller: Bei 1.020 Umdrehungen in der Minute dreht sich ein Blatt in einer kurzen Belichtung rund 25 Grad
 * weiter. Man sieht also vier breite, durchsichtige Fächer statt einer grauen Scheibe: an der Nabe dicht (dort ist das
 * Blatt im Verhältnis zum Weg breit), nach außen dünner, die gelben Spitzen als Bogen. Das Bild ist ein Fächer in
 * Polarkoordinaten (quer = Winkel, hoch = Radius), die Fläche ist wie das Blatt angestellt, damit auch von der Seite etwas
 * zu sehen ist.
 */
const FAN = 56 * DEG;
function propeller() {
  const w = 128, h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const blur = 25 * DEG;
  for (let j = 0; j < h; j++) {
    const r = (1 - (j + 0.5) / h) * PROP_R;
    // Blattbreite in Flugrichtung gesehen, als Winkel; an den Enden rund
    const chord = (0.3 + 0.12 * Math.sin(Math.min(1, r / 1.5) * Math.PI)) * Math.sqrt(clamp((PROP_R - r) / 0.09, 0, 1)) * smooth((r - 0.3) / 0.12);
    const blade = Math.min(blur, chord / Math.max(r, 0.35));
    const tip = smooth((r - PROP_R + 0.17) / 0.02);
    for (let i = 0; i < w; i++) {
      const a = Math.abs((i + 0.5) / w - 0.5) * FAN;
      // Anteil der Belichtung, in dem das Blatt hier vorbeikam (Trapez)
      const cover = (blade / blur) * smooth(((blur + blade) / 2 - a) / Math.max(blade, 0.05));
      const k = (j * w + i) * 4;
      // zur Vorderkante hin etwas heller: dort fängt das Blatt das Licht
      const light = 40 + 34 * (i / w);
      img.data[k] = light + (196 - light) * tip;
      img.data[k + 1] = light + 1 + (156 - light) * tip;
      img.data[k + 2] = light + 4 + (34 - light) * tip;
      img.data[k + 3] = 255 * Math.min(0.92, cover * 0.95);
    }
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const pos = [], uv = [], idx = [];
  const A = 7, R = [0.15, 0.45, 1];
  for (let b = 0; b < 4; b++) {
    for (let i = 0; i <= A; i++) {
      const t = i / A - 0.5;
      const a = (b * Math.PI) / 2 + t * FAN;
      R.forEach((f, j) => {
        pos.push(Math.cos(a) * f * PROP_R, Math.sin(a) * f * PROP_R, t * 0.2);
        uv.push(i / A, f);
        if (i < A && j < 2) {
          const n = (b * (A + 1) + i) * 3 + j;
          idx.push(n, n + 1, n + 3, n + 1, n + 4, n + 3);
        }
      });
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(idx);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.name = 'Propeller';
  return { geometry, material };
}

/** Bild halb so groß (schwache Rechner: ein Viertel des Grafikspeichers) */
function half(t) {
  const { width, height } = t.image;
  const c = document.createElement('canvas');
  c.width = width / 2;
  c.height = height / 2;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(t.image, 0, 0, c.width, c.height);
  const s = new THREE.CanvasTexture(c);
  s.colorSpace = t.colorSpace;
  s.flipY = t.flipY;
  s.wrapS = t.wrapS;
  s.wrapT = t.wrapT;
  return s;
}

const SKIN_MAPS = ['map', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'normalMap'];
// Licht im Laderaum: rot, bis gesprungen werden darf, danach weiß mit einem Hauch Grün (0 bis 1 je Farbe)
const HOLD_RED = new THREE.Color(1.5, 0.12, 0.07);
const HOLD_GREEN = new THREE.Color(0.72, 1.12, 0.74);

/** Flugzeug: Haut samt Laderaum ein Zeichenaufruf (blender/hercules.py), die vier Propeller drehen sich als Fächer */
function transportModel(src) {
  const model = src.clone();
  const names = ['Prop0', 'Prop1', 'Prop2', 'Prop3'];
  flattenParts(model, ['TransportSkin', 'TransportLightR', 'TransportLightL', 'TransportBeacon'], [...names, 'Door']);
  const { geometry, material } = propeller();
  const props = [];
  names.forEach((n, i) => {
    const node = model.getObjectByName(n);
    if (!node) return;
    node.add(new THREE.Mesh(geometry, material));
    node.rotation.z = i * 0.7;
    props.push(node);
  });
  let skin = null;
  model.traverse((o) => { if (o.material?.name === 'TransportSkin') skin = o.material; });
  return { model, props, skin, door: model.getObjectByName('Door') };
}

/** Körper (eigener oder der einer KI) nach der Landung hinstellen; spawn() hieße ein neues Leben (Munitionskisten) */
function place(body, pos, yaw) {
  body.feet.copy(pos);
  body.prevFeet.copy(pos);
  body.vel.set(0, 0, 0);
  body.yaw = yaw;
  body.onGround = true;
  body.collider.setEnabled(true);
  body._syncCollider();
}

/** Fallschirm (blender/fluggeraet.py, build_chute): ein Zeichenaufruf, Ursprung an den Schultern. Der eigene kommt
 * ohne Leinen, Gurte und Slider: Die Leinen laufen zu den eigenen Schultern, also fast in die Kamera hinein, und
 * wirkten aus der Ich-Sicht wie dicke Stacheln. */
function chuteModel(src, lines = true) {
  const model = src.clone();
  if (!lines) {
    for (const n of ['Lines', 'Risers', 'Slider']) {
      const o = model.getObjectByName(n);
      if (o) o.visible = false;
    }
    // eigene Geometrie für die Kappe: flattenParts merkt sich fertige Modelle am ersten Teil und gäbe sonst das mit
    // Leinen heraus
    const canopy = model.getObjectByName('Canopy');
    if (canopy) canopy.geometry = canopy.geometry.clone();
  }
  flattenParts(model, [], []);
  return model;
}

export class Drop {
  constructor(game) {
    this.g = game;
    const t = transportModel(game.assets.models.transport);
    this.root = t.model;
    this.props = t.props;
    this.door = t.door;
    this.skin = t.skin;
    this.setDetail(LEVEL[game._quality()]);
    this.root.visible = false;
    game.scene.add(this.root);
    // Vorlagen zum Vorübersetzen der Shader (game.js, precompile): sichtbar, aber nicht in der Szene
    this.template = this.root.clone();
    this.template.visible = true;
    this.chuteTemplate = chuteModel(game.assets.models.chute);
    this.chute = chuteModel(game.assets.models.chute, false);
    this.chute.visible = false;
    game.scene.add(this.chute);
    // Flugbahn: Richtung, Punkt neben der Inselmitte (dort ist s = 0), Kurs; s = Weg des Flugzeugs (m)
    this.dir = new THREE.Vector3(1, 0, 0);
    this.center = new THREE.Vector3();
    this.planeYaw = 0;
    this.s = 0;
    this.planePos = new THREE.Vector3();
    this.planePrev = new THREE.Vector3();
    // Absprungstelle an der Rampe (einmal pro Takt ausgerechnet)
    this.doorPos = new THREE.Vector3();
    // eigener Springer: Augen (pos), Tempo, Blick, Richtung des Schirms
    this.pos = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.rpos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = this.pitch = this.heading = this.roll = 0;
    this.camYaw = this.camPitch = 0;
    this.agl = 0;
    this.open = 0;
    this.edgeT = 0;
    this.msgT = 0;
    this.t = 0;
    this.jumpers = [];
    this.engine = null;
    this.wind = null;
    // active: Flugzeug und KI unterwegs; state: was man selbst gerade tut (plane, sky, chute, off)
    this.active = false;
    this.state = 'off';
  }

  /** man selbst ist noch nicht gelandet (Körper nicht am Boden, siehe game.js airborne) */
  get busy() {
    return this.state !== 'off';
  }

  /** die Zone wartet, solange noch jemand in der Luft oder im Flugzeug ist (höchstens eine Minute) */
  get holding() {
    return this.active && this.t < 60 && (this.state !== 'off' || this.jumpers.some((j) => j.state !== 'off'));
  }

  /** wo man auf dem Radar steht und wohin man schaut */
  get mapPos() {
    return this.state === 'plane' ? this.planePos : this.rpos;
  }

  get mapYaw() {
    return this.state === 'plane' ? this.planeYaw : this.yaw;
  }

  /** Schirm für eine fremde Figur (remote.js): teilt Geometrie und Material mit dem eigenen */
  makeChute() {
    const c = this.chuteTemplate.clone();
    c.visible = false;
    return c;
  }

  /** Grafikstufe (game.js): unter Mittel die Haut halb so groß und ohne Relief, das spart Speicher und Rechenzeit */
  setDetail(level) {
    const m = this.skin;
    if (!m) return;
    const big = (this.maps ||= Object.fromEntries(SKIN_MAPS.map((k) => [k, m[k]])));
    for (const k of SKIN_MAPS) if (big[k]) big[k].anisotropy = 8;
    const low = level < 2;
    if (low && !this.small) {
      const done = new Map();
      this.small = Object.fromEntries(SKIN_MAPS.map((k) => {
        const t = k === 'normalMap' ? null : big[k];
        if (t && !done.has(t)) done.set(t, half(t));
        return [k, t ? done.get(t) : null];
      }));
    }
    const maps = low ? this.small : big;
    if (m.map === maps.map) return;
    Object.assign(m, maps);
    m.needsUpdate = true;
  }

  // ---------- Start ----------
  /** neue Partie: Flugbahn auslosen, alle ins Flugzeug, die KI plant ihren Absprung */
  begin(match) {
    const g = this.g;
    this.clear();
    const a = Math.random() * Math.PI * 2;
    const dir = this.dir.set(Math.sin(a), 0, Math.cos(a));
    const off = rand(-1, 1) * DROP.offset;
    this.center.set(-dir.z * off, DROP.alt, dir.x * off);
    this.planeYaw = Math.atan2(-dir.x, -dir.z);
    // am Ende des Countdowns ist es lead Meter vor der Inselmitte
    this.s = -DROP.lead - DROP.speed * Math.max(0, match.timer || 0);
    this._planeAt(this.s, this.planePos);
    this.planePrev.copy(this.planePos);
    this._doorAt(this.doorPos);
    this.agl = DROP.alt;
    this.root.visible = true;
    this.active = true;
    this.second = false;
    this.state = 'plane';
    this.t = 0;
    // zu Beginn schräg von hinten, eher von der Seite (54° neben der Längsachse, vorher 34°: Da wirkte der Rumpf kurz,
    // und Triebwerke und Tanks verschwammen zu einem Haufen), und zwar auf der Seite, auf die die Sonne scheint (die
    // Flugrichtung wird ausgelost, von der Schattenseite sah das Flugzeug fast schwarz aus)
    this.camYaw = this.planeYaw + 0.95;
    const sun = g.env?.sun;
    if (sun) {
      _w.subVectors(sun.position, sun.target.position);
      const other = this.planeYaw - 0.95;
      if (Math.sin(other) * _w.x + Math.cos(other) * _w.z > Math.sin(this.camYaw) * _w.x + Math.cos(this.camYaw) * _w.z) this.camYaw = other;
    }
    this.camPitch = -0.13;
    this.yaw = this.planeYaw;
    this.pitch = -0.45;
    this.pos.copy(this.doorPos);
    this.prev.copy(this.pos);
    this.rpos.copy(this.pos);
    // eigener Körper: ohne Kollision, bis man gelandet ist
    g.player.collider.setEnabled(false);
    this._planBots(match);
    this.engine = g.audio.loop('transport', { position: this.planePos, ref: 70 });
    this._startEscort();
  }

  /** zwei F-22 hinter der C-130 bereitstellen (die Modelle entstehen einmal und bleiben) */
  _startEscort() {
    const g = this.g;
    this.escort ||= ESCORT.spots.map((spot) => ({ spot, jet: new Raptor(g.assets.models.f22, false) }));
    // auf welcher Seite der C-130 die Kamera steht (1 = rechts)
    this.camSide = Math.sin(this.camYaw - this.planeYaw) > 0 ? 1 : -1;
    this.escortT = 0;
    this.escortLive = 0;
    for (const e of this.escort) {
      e.gone = false;
      e.free = null;
      g.scene.add(e.jet.root);
    }
    g.audio.play('jet', { duration: 4 });
  }

  /** Begleitjäger bewegen (at: Ort der C-130 in diesem Bild) */
  _moveEscort(dt, at) {
    const g = this.g;
    if (!this.escort || this.second) return;
    this.escortT += dt;
    if (g.match.phase === 'live') this.escortLive += dt;
    const t = this.escortT;
    for (const e of this.escort) {
      if (e.gone) continue;
      const { spot, jet } = e;
      const root = jet.root;
      const side = spot.side * this.camSide;
      if (this.escortLive < spot.stay) {
        // heranfliegen: erst weit außen (nicht durch Flügel und Leitwerk der C-130), dann an den Platz
        const k = smooth(t / ESCORT.join);
        const out = 1 - smooth((t - ESCORT.join * 0.62) / 1.8);
        _d.set(side * (spot.x + spot.wide * out) + Math.sin(t * 0.7 + side) * 0.3, spot.y + 2.5 * out + Math.sin(t * 1.1 + side * 2) * 0.25, spot.z + ESCORT.from * (1 - k));
        root.position.copy(_d.applyAxisAngle(UP, this.planeYaw)).add(at);
        // langsamer Flug: Nase leicht angehoben
        root.rotation.set(0.03 + 0.07 * k, this.planeYaw, side * 0.12 * out * (1 - out) * 4 + Math.sin(t * 0.9 + side) * 0.02);
        jet.update(dt, 0.5 * (1 - smooth((t - 1.5) / 2)), 0);
        continue;
      }
      // wegziehen: voller Nachbrenner, in die Schräglage und steil nach oben
      if (!e.free) {
        e.free = { t: 0, speed: DROP.speed, pitch: root.rotation.x, yaw: root.rotation.y };
        if (spot.side > 0) g.audio.play('jet', { duration: 4 });
      }
      const f = e.free;
      f.t += dt;
      f.speed = Math.min(210, f.speed + 38 * dt);
      const pull = smooth(f.t / 1.4);
      f.pitch += (0.62 - f.pitch) * (1 - Math.exp(-dt * 0.9 * pull * 2));
      f.yaw -= side * 0.16 * pull * dt;
      root.rotation.set(f.pitch, f.yaw, -side * 0.95 * smooth(f.t / 1.1));
      _d.set(-Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), -Math.cos(f.yaw) * Math.cos(f.pitch));
      root.position.addScaledVector(_d, f.speed * dt);
      jet.update(dt, smooth(f.t / 0.5), pull * (1 - smooth((f.t - 2.6) / 2)));
      if (f.t > 9) this._dropEscort(e);
    }
  }

  _dropEscort(e) {
    e.gone = true;
    this.g.scene.remove(e.jet.root);
  }

  /** jede KI springt dort ab, wo die Flugbahn ihrem Platz am nächsten kommt (etwas früher, der Fahrtwind trägt) */
  _planBots(match) {
    const carry = DROP.speed / DROP.fall.ease;
    for (const bot of match.squad?.bots.values() || []) {
      const spot = this._landingPoint(match._spotOf(bot.key).pos);
      const sc = (spot.x - this.center.x) * this.dir.x + (spot.z - this.center.z) * this.dir.z;
      const s = clamp(sc - carry + rand(-40, 25), -DROP.lead + rand(2, 30), DROP.after - rand(10, 40));
      const j = {
        bot, s, target: new THREE.Vector3(spot.x, 0, spot.z), state: 'plane', pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        heading: this.planeYaw, open: DROP.chute.auto + rand(0, 45), t: 0, ground: 0, groundT: 0,
      };
      bot.drop = j;
      bot.body.collider.setEnabled(false);
      j.pos.copy(this.doorPos);
      this.jumpers.push(j);
    }
  }

  /** Landeplatz der KI: ihr Platz oder, liegt er unter einem Dach, ein freier Fleck daneben (vom Dach käme sie
   * sonst womöglich nicht herunter) */
  _landingPoint(spot) {
    const free = (x, z) => this._ground(_w.set(x, DROP.alt, z)) <= spot.y + 0.4;
    if (free(spot.x, spot.z)) return new THREE.Vector3(spot.x, 0, spot.z);
    for (let r = 3; r <= 18; r += 3) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const x = spot.x + Math.cos(a) * r, z = spot.z + Math.sin(a) * r;
        if (Math.hypot(x, z) < DROP.edge - 2 && free(x, z)) return new THREE.Vector3(x, 0, z);
      }
    }
    return new THREE.Vector3(spot.x, 0, spot.z);
  }

  _planeAt(s, out) {
    return out.copy(this.center).addScaledVector(this.dir, s);
  }

  /** Absprungstelle hinter der offenen Rampe (in der Welt) */
  _doorAt(out) {
    if (this.door) {
      this.root.position.copy(this.planePos);
      this.root.rotation.set(0, this.planeYaw, 0);
      this.root.updateMatrixWorld(true);
      return this.door.getWorldPosition(out);
    }
    return out.copy(DOOR).applyAxisAngle(UP, this.planeYaw).add(this.planePos);
  }

  /** Boden (oder Dach) unter p; über dem Meer die Wasserfläche */
  _ground(p) {
    const hit = this.g.physics.raycast(p, DOWN, 800);
    return hit ? p.y - hit.distance : MAP.water ?? 0;
  }

  // ---------- Simulation ----------
  tick(dt, input) {
    if (!this.active) return;
    const g = this.g;
    const live = g.match.phase === 'live';
    this.t += dt;
    this.msgT = Math.max(0, this.msgT - dt);
    this.s += DROP.speed * dt;
    this.planePrev.copy(this.planePos);
    this._planeAt(this.s, this.planePos);
    this._doorAt(this.doorPos);
    for (const j of this.jumpers) this._tickBot(j, dt, live);
    if (this.state === 'plane') {
      this.prev.copy(this.pos);
      this.pos.copy(this.doorPos);
      const jump = input.consume('jump');
      if (live && (jump || this.s >= DROP.after)) this._jump(!jump);
      else if (jump) this._say('Noch rotes Licht', 'Bei grünem Licht darfst du springen');
    } else if (this.state !== 'off') {
      this._fly(dt, input);
    }
    // alles vorbei: man selbst und die KI unten, das Flugzeug längst über alle Berge
    if (this.state === 'off' && this.s > DROP.after + 900 && !this.jumpers.some((j) => j.state !== 'off')) this._finish();
  }

  _say(title, sub) {
    if (this.msgT > 0) return;
    this.msgT = 1.6;
    this.g.hud.message(title, sub, 1.6);
  }

  /** raus aus dem Flugzeug: erst trägt einen der Fahrtwind noch mit (forced: am Ende der Strecke hinausgeschickt) */
  _jump(forced) {
    const g = this.g;
    this.state = 'sky';
    this.pos.copy(this.doorPos);
    this.prev.copy(this.pos);
    // Höhe gleich ausrechnen, sonst zeigten Anzeige und Nebel ein Bild lang 0 m
    this.agl = Math.max(0, this.pos.y - MOVE.eyeStand - this._ground(this.pos));
    this.vel.copy(this.dir).multiplyScalar(DROP.speed);
    this.vel.y = -3;
    this.yaw = this.planeYaw;
    this.pitch = -0.5;
    this.open = 0;
    this.edgeT = 0;
    g.audio.play('jumpOut');
    this.wind = g.audio.loop('wind');
    if (forced) g.hud.message('Raus mit dir!', 'Das Flugzeug ist über die Insel hinweg', 1.8);
  }

  /** Zweite Chance im Battle Royale: noch einmal vom Himmel, ohne Flugzeug (über x und z von at, alt Meter hoch) */
  again(at, yaw, alt) {
    const g = this.g;
    this.active = true;
    this.second = true;
    this.state = 'sky';
    this.pos.set(at.x, alt + MOVE.eyeStand, at.z);
    this.prev.copy(this.pos);
    this.rpos.copy(this.pos);
    this.agl = Math.max(0, alt - this._ground(this.pos));
    this.vel.set(0, -12, 0);
    this.yaw = yaw;
    this.pitch = -0.75;
    this.roll = 0;
    this.open = 0;
    this.edgeT = 0;
    g.player.collider.setEnabled(false);
    g.audio.play('jumpOut');
    this.wind?.stop();
    this.wind = g.audio.loop('wind');
  }

  _fly(dt, input) {
    // Tasten und Stick (Handy) zusammen, wie beim Laufen
    const ay = (input.isDown('forward') ? 1 : 0) - (input.isDown('back') ? 1 : 0) + (input.moveY || 0);
    const ax = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0) + (input.moveX || 0);
    const fwd = ay > 0.3 ? 1 : ay < -0.3 ? -1 : 0;
    const side = ax > 0.3 ? 1 : ax < -0.3 ? -1 : 0;
    this.prev.copy(this.pos);
    const eye = MOVE.eyeStand;
    const ground = this._ground(this.pos);
    this.agl = Math.max(0, this.pos.y - eye - ground);
    if (this.state === 'sky') this._sky(dt, fwd, side, input);
    else this._chute(dt, fwd, side);
    this._edge(dt);
    this._walls(dt);
    this.pos.addScaledVector(this.vel, dt);
    // Landung: die Füße hängen unter den Augen
    if (this.pos.y - eye <= ground + 0.02 || this.pos.y - eye <= this._ground(this.pos) + 0.02) this._land();
  }

  /** Freifall: Bauchlage, W gleitet nach vorn (steil nach unten schauen: Sturzflug), S bremst, A/D seitwärts */
  _sky(dt, fwd, side, input) {
    const F = DROP.fall;
    const dive = fwd > 0 ? smooth((-this.pitch - 0.35) / 0.6) : 0;
    const vyT = -(fwd < 0 ? F.slow : F.base + (F.dive - F.base) * dive);
    this.vel.y += (vyT - this.vel.y) * (1 - Math.exp(-dt * 0.8));
    const f = fwd > 0 ? F.glide * (1 - 0.55 * dive) : fwd < 0 ? 0 : F.drift;
    const s = side * F.side;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const k = 1 - Math.exp(-dt * F.ease);
    this.vel.x += (-sy * f + cy * s - this.vel.x) * k;
    this.vel.z += (-cy * f - sy * s - this.vel.z) * k;
    this.roll += (-side * 0.12 - this.roll) * Math.min(1, dt * 4);
    // Schirm: von selbst bei auto Metern, vorher mit der Leertaste (aber nicht zu hoch oben)
    const pull = input.consume('jump');
    if (this.agl < DROP.chute.auto) this._openChute();
    else if (pull && this.agl < DROP.chute.manual) this._openChute();
    else if (pull) this._say('Noch zu hoch', `Den Fallschirm kannst du unter ${DROP.chute.manual} m ziehen`);
  }

  _openChute() {
    if (this.state !== 'sky') return;
    this.state = 'chute';
    this.open = 0;
    this.heading = this.yaw;
    this.g.audio.play('chute');
  }

  /** am Schirm: er dreht sich der Blickrichtung hinterher (A/D lenken mit), W gleitet schneller, S bremst */
  _chute(dt, fwd, side) {
    const C = DROP.chute;
    this.open = Math.min(1, this.open + dt / C.open);
    const o = smooth(this.open);
    const rate = C.turn * DEG;
    const turn = clamp(wrap(this.yaw - this.heading) * 2.5 - side * 0.9, -rate, rate) * o;
    this.heading = wrap(this.heading + turn * dt);
    this.roll += (turn * 0.25 - this.roll) * Math.min(1, dt * 3);
    const sink = fwd > 0 ? C.sinkFast : fwd < 0 ? C.sinkSlow : C.sink;
    const spd = fwd > 0 ? C.fast : fwd < 0 ? C.slow : C.fwd;
    // beim Öffnen bremst er das Fallen in knapp einer Sekunde ab
    const vyT = -(sink + (DROP.fall.base - sink) * (1 - o));
    this.vel.y += (vyT - this.vel.y) * (1 - Math.exp(-dt * 5));
    const k = 1 - Math.exp(-dt * 1.6);
    this.vel.x += (-Math.sin(this.heading) * spd - this.vel.x) * k;
    this.vel.z += (-Math.cos(this.heading) * spd - this.vel.z) * k;
  }

  /** nur auf der Insel landen: draußen nicht weiter hinaus, und der Wind treibt einen zurück */
  _edge(dt) {
    const p = this.pos, v = this.vel;
    const r = Math.hypot(p.x, p.z);
    this.edgeT = Math.max(0, this.edgeT - dt);
    if (r <= DROP.edge) return;
    const nx = p.x / r, nz = p.z / r;
    const out = v.x * nx + v.z * nz;
    const want = -Math.min(14, 3 + (r - DROP.edge) * 0.12);
    if (out > want) {
      const k = Math.min(1, dt * 2.5);
      v.x -= nx * (out - want) * k;
      v.z -= nz * (out - want) * k;
      this.edgeT = 0.5;
    }
  }

  /** nah am Boden nicht durch Wände und Türme gleiten, sondern an ihnen entlang */
  _walls(dt) {
    const v = this.vel;
    const sp = Math.hypot(v.x, v.z);
    if (sp < 0.1 || this.agl > 40) return;
    _d.set(v.x / sp, 0, v.z / sp);
    for (const h of [0, -0.9, -1.5]) {
      const hit = this.g.physics.raycast(_w.copy(this.pos).setY(this.pos.y + h), _d, sp * dt + 0.45);
      if (!hit) continue;
      const n = hit.normal;
      const into = v.x * n.x + v.z * n.z;
      if (into < 0) {
        v.x -= n.x * into;
        v.z -= n.z * into;
      }
      return;
    }
  }

  /** unten: der eigene Körper steht jetzt hier (auch auf einem Dach), Waffe und Steuerung wie immer */
  _land() {
    const g = this.g;
    const p = g.player;
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > DROP.edge) {
      this.pos.x *= DROP.edge / r;
      this.pos.z *= DROP.edge / r;
    }
    _v.copy(this.pos).setY(Math.max(this.pos.y, 2));
    _v.y = Math.max(this._ground(_v), 0) + 0.02;
    place(p, _v, this.yaw);
    p.pitch = clamp(this.pitch, -1.2, 1.2);
    p.landImpact = 0.6;
    g.audio.play('land', { volume: 1.6 });
    this.state = 'off';
    this.chute.visible = false;
    this.wind?.stop();
    this.wind = null;
  }

  // ---------- KI ----------
  _tickBot(j, dt, live) {
    if (j.state === 'off') return;
    const bot = j.bot;
    const b = bot.body;
    if (!bot.drop || !b.alive) {
      j.state = 'off';
      return;
    }
    if (j.state === 'plane') {
      j.pos.copy(this.doorPos);
      b.feet.copy(j.pos);
      b.prevFeet.copy(j.pos);
      if (!live || this.s < j.s) return;
      j.state = 'sky';
      j.vel.copy(this.dir).multiplyScalar(DROP.speed);
      j.vel.y = -3;
      j.heading = this.planeYaw;
      return;
    }
    const F = DROP.fall, C = DROP.chute;
    const p = j.pos, v = j.vel;
    // Boden: hoch oben reicht die flache Insel, weiter unten nachsehen (nah am Boden in jedem Schritt)
    j.groundT -= dt;
    if (p.y < 60 && (j.groundT <= 0 || p.y - j.ground < 8)) {
      j.groundT = 0.1;
      j.ground = this._ground(_w.copy(p).setY(p.y + 1.8));
    }
    const agl = p.y - j.ground;
    _d.set(j.target.x - p.x, 0, j.target.z - p.z);
    const dist = _d.length();
    let left, max, ease;
    if (j.state === 'sky') {
      if (agl < j.open) {
        j.state = 'chute';
        j.t = 0;
      }
      left = Math.max(1, (agl - j.open) / F.base + j.open / C.sink);
      max = F.glide;
      ease = F.ease;
      v.y += (-F.base - v.y) * (1 - Math.exp(-dt * 0.8));
    } else {
      j.t += dt;
      const o = smooth(j.t / C.open);
      // 15 m über dem Boden schon über dem Platz sein: Das letzte Stück geht senkrecht hinunter, so streift sie
      // kein Dach daneben (ihr Platz ist frei, siehe _landingPoint)
      left = Math.max(0.5, (agl - 15) / C.sink);
      max = C.fast;
      ease = 1.6;
      v.y += (-(C.sink + (F.base - C.sink) * (1 - o)) - v.y) * (1 - Math.exp(-dt * 5));
    }
    if (dist > 0.01) _d.multiplyScalar(Math.min(max, dist / left) / dist);
    const k = 1 - Math.exp(-dt * ease);
    v.x += (_d.x - v.x) * k;
    v.z += (_d.z - v.z) * k;
    if (Math.hypot(v.x, v.z) > 1.5) j.heading = Math.atan2(-v.x, -v.z);
    p.addScaledVector(v, dt);
    if (p.y <= j.ground + 0.02) {
      place(b, _w.set(p.x, j.ground + 0.02, p.z), j.heading);
      j.state = 'off';
      bot.landed();
      return;
    }
    // die Füße der Figur hängen hier (remote.js zeigt Bauchlage bzw. Schirm)
    b.prevFeet.copy(b.feet);
    b.feet.copy(p);
    b.yaw = j.heading;
    b.pitch = 0;
  }

  // ---------- Anzeige ----------
  steer(mouse, look) {
    const g = this.g;
    const k = g.settings.sensitivity * 0.022 * DEG;
    if (this.state === 'plane') {
      this.camYaw = wrap(this.camYaw - mouse.x * k - look.x * DEG);
      this.camPitch = clamp(this.camPitch - mouse.y * k - look.y * DEG, -1.25, 0.55);
      return;
    }
    this.yaw = wrap(this.yaw - mouse.x * k - look.x * DEG);
    this.pitch = clamp(this.pitch - mouse.y * k - look.y * DEG, -1.5, 1.2);
  }

  /** Kamera: im Flugzeug von außen (die Maus kreist um das Flugzeug), danach aus den eigenen Augen */
  camera(dt) {
    if (this.state === 'off') return false;
    const g = this.g;
    const cam = g.camera;
    const alpha = clamp((g.acc ?? TICK) / TICK, 0, 1);
    if (this.state === 'plane') {
      _v.lerpVectors(this.planePrev, this.planePos, alpha);
      const cp = Math.cos(this.camPitch);
      cam.position.set(_v.x + Math.sin(this.camYaw) * cp * CAM_R, _v.y - Math.sin(this.camPitch) * CAM_R + 3, _v.z + Math.cos(this.camYaw) * cp * CAM_R);
      cam.lookAt(_v.x, _v.y + 1.5, _v.z);
      this.rpos.lerpVectors(this.prev, this.pos, alpha);
      g.setFov(g.settings.fov || 90);
      cam.updateMatrixWorld();
      return true;
    }
    this.rpos.lerpVectors(this.prev, this.pos, alpha);
    cam.position.copy(this.rpos);
    // im Freifall rüttelt der Wind, am Schirm schaukelt man sacht
    const fall = clamp(-this.vel.y / DROP.fall.dive, 0, 1);
    const shake = this.state === 'sky' ? 0.002 + fall * 0.004 : 0.001;
    const sway = this.state === 'chute' ? Math.sin(this.t * 1.3) * 0.02 * smooth(this.open) : 0;
    cam.rotation.set(this.pitch + (Math.random() - 0.5) * shake + sway * 0.5, this.yaw + (Math.random() - 0.5) * shake, this.roll + sway);
    g.setFov((g.settings.fov || 90) + (this.state === 'sky' ? FOV_FALL * fall : 0));
    cam.updateMatrixWorld();
    return true;
  }

  update(dt) {
    const g = this.g;
    if (!this.active) {
      g.hud.drop(null);
      return;
    }
    const alpha = clamp((g.acc ?? TICK) / TICK, 0, 1);
    _v.lerpVectors(this.planePrev, this.planePos, alpha);
    this.root.position.copy(_v);
    this.root.rotation.set(0, this.planeYaw, 0);
    // von hinten gesehen im Uhrzeigersinn, wie beim echten T56
    for (const p of this.props) p.rotation.z -= dt * 11;
    // Sprunglampe: Rot beim Countdown, dann Grün; sie färbt den ganzen Laderaum
    if (this.skin) this.skin.emissive.lerp(g.match.phase === 'live' ? HOLD_GREEN : HOLD_RED, 1 - Math.exp(-dt * 8));
    this._moveEscort(dt, _v);
    this.engine?.move(_v);
    // eigener Schirm über den Schultern: beim Öffnen faltet er sich auf
    const chute = this.state === 'chute';
    this.chute.visible = chute;
    if (chute) {
      const o = smooth(this.open);
      this.chute.position.copy(this.rpos);
      this.chute.position.y -= SHOULDER;
      _q.setFromAxisAngle(UP, this.heading);
      this.chute.quaternion.copy(_q);
      this.chute.rotateZ(this.roll * 0.6);
      this.chute.scale.set(0.2 + 0.8 * o, 0.35 + 0.65 * o, 0.25 + 0.75 * o);
    }
    if (this.wind) this.wind.set(this.state === 'sky' ? clamp(-this.vel.y / DROP.fall.dive, 0, 1) : 0.15);
    if (this.busy) g.airBlend(this.state === 'plane' ? 1 : smooth((this.agl - 12) / 150));
    g.hud.drop(this.busy ? this : null);
  }

  /** Zeit bis zum Hinausschicken (Sekunden) */
  get leftInPlane() {
    return Math.max(0, (DROP.after - this.s) / DROP.speed);
  }

  _finish() {
    this.active = false;
    this.root.visible = false;
    for (const e of this.escort || []) this._dropEscort(e);
    this.engine?.stop();
    this.engine = null;
    this.jumpers = [];
  }

  /** alles weg (neue Partie, Menü). Die Körper der KI fasst das nicht an: Sie sind dann schon abgeräumt
   * (match.dispose läuft vorher), ein Aufruf an ihre Kollision brächte die Physik zum Absturz */
  clear() {
    for (const j of this.jumpers) {
      if (j.bot.drop === j) j.bot.drop = null;
    }
    if (this.state !== 'off') this.g.player.collider.setEnabled(true);
    this.state = 'off';
    this.chute.visible = false;
    this.wind?.stop();
    this.wind = null;
    this._finish();
    this.g.hud?.drop(null);
  }
}
