import * as THREE from 'three';
import { KNIFE_SKINS, MOVE, TEAM_KNIFE, WEAPONS, WEAPON_IDS } from '../config.js';
import { GROUP, groups } from '../engine/physics.js';
import { flattenParts, worldMaterial } from '../engine/merge.js';
import { WERFER_HAUT, nurGrob } from '../weapons/fassung.js';
import { muendungsfeuer } from '../effects/muendung.js';
import { applyFinish } from '../weapons/finishes.js';
import { PAINT, emptyLooks, skinOf } from './cosmetics.js';
import { Figur, HUEFTE, schritt } from './figur.js';
import { mixHeli, mixPlane, unpackHeli, unpackPlane } from './plane.js';

// Farben der beiden Seiten (sRGB). Im 1 gegen 1 heißen sie nach den Rollen (Host = Rot), im
// Team-Spiel nach den Teams.
const RED = { name: 'Rot', uniform: '#6b3a30', helmet: '#442a24', mark: '#9a2d1f' };
const BLUE = { name: 'Blau', uniform: '#34455f', helmet: '#262f3d', mark: '#23468c' };
// Tarnmuster und Helmbezug sind im Mittel nur etwa halb so hell wie eine glatte Fläche: damit die Teamfarben
// so hell bleiben, wie sie oben stehen
const HELL_STOFF = 1.5;
const HELL_HELM = 1.35;
export const TEAMS = { host: RED, guest: BLUE, rot: RED, blau: BLUE };

// Bits im Zustand, den jeder Spieler 30-mal pro Sekunde schickt
// BUSY: legt oder entschärft gerade die Bombe, PILOT: sitzt im Bomber (siehe flight.js)
// SKY und CHUTE: Absprung im Battle Royale, im Freifall bzw. am Fallschirm (siehe drop.js)
export const FLAG = { ALIVE: 1, GROUND: 2, RELOAD: 4, ADS: 8, WALK: 16, PROTECT: 32, SPRINT: 64, BUSY: 128, PILOT: 256, SKY: 512, CHUTE: 1024 };
// so hoch über den Füßen hängen die Gurte des Fallschirms (an den Schultern)
const CHUTE_Y = 1.42;

const DOWN = { x: 0, y: -1, z: 0 };
const HIP_CROUCH = 0.55;
// Lage der Waffe in der Faust, wo der Ursprung nicht oben am Griff sitzt
// (Karambit: Ursprung in der Mitte des Fingerrings über der Faust)
const HOLD_OFFSET = { knife: [0, -0.05, -0.05], butterfly: [0, -0.05, -0.05], karambit: [0, 0, 0.01], grenade: [0, -0.015, -0.012] };
// Trefferzonen, etwas größer als der sichtbare Körper: [Knoten, Zone, Mitte, Größe] in Ruhelage (vorne = -Z)
const HITBOXES = [
  ['Head', 'head', [0, 1.645, 0.005], [0.3, 0.3, 0.3]],
  ['Spine', 'body', [0, 1.26, 0], [0.5, 0.5, 0.36]],
  ['Spine', 'body', [0.03, 1.31, -0.3], [0.46, 0.24, 0.4]],
  ['Hips', 'body', [0, 0.95, 0], [0.44, 0.24, 0.3]],
  ['ThighL', 'legs', [-0.1, 0.72, 0], [0.22, 0.46, 0.25]],
  ['ThighR', 'legs', [0.1, 0.72, 0], [0.22, 0.46, 0.25]],
  ['ShinL', 'legs', [-0.1, 0.28, -0.03], [0.2, 0.56, 0.3]],
  ['ShinR', 'legs', [0.1, 0.28, -0.03], [0.2, 0.56, 0.3]],
];
const HITBOX_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// so lange bleiben die Zustände des Gegners gespeichert (für die Kill-Cam)
const HISTORY_MS = 6000;

const _v = new THREE.Vector3();
const _prev = new THREE.Vector3();
// Beine: Seite, Versatz im Schrittzyklus, Richtung nach außen
const BEINE = [['L', 0, -1], ['R', 0.5, 1]];
const _fuss = [0, 0, 0];

/**
 * Zustand zur Zeit rt (in der Uhr des Absenders) aus einer Liste von Zuständen, Ergebnis in s.
 * Zwischen zwei Zuständen wird interpoliert, nach dem letzten kurz weitergerechnet.
 */
export function sampleSnaps(snaps, rt, s) {
  const n = snaps.length;
  if (!n) return false;
  let a = snaps[0];
  let b = null;
  if (rt > a.t) {
    for (let i = n - 1; i >= 0; i--) {
      if (snaps[i].t <= rt) {
        a = snaps[i];
        b = snaps[i + 1] || null;
        break;
      }
    }
  }
  s.t = a.t;
  s.f = a.f;
  s.w = a.w;
  s.pl = a.pl;
  s.hc = a.hc;
  if (!b) {
    s.pos.copy(a.pos);
    s.yaw = a.yaw;
    s.pitch = a.pitch;
    s.duck = a.duck;
    // fehlt ein Paket, kurz in der letzten Richtung weiterlaufen
    const p = snaps[n - 2];
    if (a === snaps[n - 1] && p && a.t > p.t && rt > a.t && a.pos.distanceToSquared(p.pos) < 9) {
      const ex = Math.min(rt - a.t, 120) / (a.t - p.t);
      s.pos.lerpVectors(p.pos, a.pos, 1 + ex);
    }
    return true;
  }
  const k = (rt - a.t) / (b.t - a.t);
  // Bomber: Lage überblenden (beim Einsteigen gleich die neue)
  if (a.pl || b.pl) s.pl = b.pl ? mixPlane(a.pl, b.pl, k) : null;
  // Kampfhubschrauber ebenso; fällt er weg, gilt der alte bis zum nächsten Zustand (wie Leben und Pilot oben: So
  // stürzt ein abgeschossener ab, statt kurz wie nach dem Aussteigen davonzufliegen)
  if (a.hc || b.hc) s.hc = b.hc ? mixHeli(a.hc, b.hc, k) : a.hc;
  if (a.pos.distanceToSquared(b.pos) > 9) {
    // Sprung (Wiederbelebung, neue Runde): nicht quer durch die Arena gleiten
    s.pos.copy(b.pos);
    s.yaw = b.yaw;
    s.pitch = b.pitch;
    s.duck = b.duck;
    s.f = b.f;
    s.w = b.w;
    s.t = b.t;
  } else {
    s.pos.lerpVectors(a.pos, b.pos, k);
    s.yaw = a.yaw + wrap(b.yaw - a.yaw) * k;
    s.pitch = a.pitch + (b.pitch - a.pitch) * k;
    s.duck = a.duck + (b.duck - a.duck) * k;
  }
  return true;
}

// Der Gegner im eigenen Spiel: Modell, Animation, Trefferzonen, Körper für die Kollision
// und flüssige Bewegung trotz Netz (Zustände werden mit kurzer Verzögerung interpoliert).
// Als "ghost" ohne Kollision und Trefferzonen: die eigene Figur in der Kill-Cam.
export class RemotePlayer {
  constructor(game, { ghost = false } = {}) {
    this.g = game;
    this.ghost = ghost;
    this.root = new THREE.Group();
    this.root.name = ghost ? 'Eigene Figur (Kill-Cam)' : 'Gegner';
    this.fall = new THREE.Group();
    this.root.add(this.fall);
    const figur = (this.figur = new Figur(game.assets.models.soldier));
    this.fall.add(figur.root);
    this.n = figur.n;
    this.hipsRestY = this.n.hips.position.y;
    this.anchorRestZ = this.n.anchor.position.z;
    this.uniform = figur.stoffe.Uniform;
    this.helmet = figur.stoffe.Helmet;
    // Netze der Figur; ihre Materialien braucht auch der Schimmer während des Spawn-Schutzes
    this.bodyMeshes = figur.meshes;
    this.bodyMaterials = new Set();
    this._collectBody();
    this.glow = 0;

    // Waffen in der Hand (ohne die Arme aus der Ego-Ansicht); das Messer je nach Team. In der Hand
    // hängt immer nur die Waffe, die der Spieler gerade trägt (siehe _setWeapon).
    this.weapons = {};
    this.knives = {};
    for (const id of WEAPON_IDS) {
      const def = WEAPONS[id];
      if (def.slot === 'knife') {
        for (const [skin, s] of Object.entries(KNIFE_SKINS)) this.knives[skin] = this._weaponModel(def, s.model, skin);
        this.weapons[id] = this.knives[TEAM_KNIFE.guest];
        continue;
      }
      this.weapons[id] = this._weaponModel(def, def.model, def.anim);
    }
    this.flash = muendungsfeuer(1.6);

    // Trefferzonen in Ruhelage an die Gelenke hängen, damit sie jede Bewegung mitmachen
    this.hitboxes = [];
    this.root.updateMatrixWorld(true);
    for (const [name, zone, c, s] of ghost ? [] : HITBOXES) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(...s), HITBOX_MATERIAL);
      box.position.set(...c);
      box.visible = false;
      box.userData.zone = zone;
      this.root.add(box);
      box.updateMatrixWorld(true);
      figur.root.getObjectByName(name).attach(box);
      this.hitboxes.push(box);
    }
    this.raycaster = new THREE.Raycaster();

    const { R, world } = game.physics;
    this.radius = MOVE.radius;
    this.halfStand = (MOVE.standHeight - 2 * this.radius) / 2;
    this.halfCrouch = (MOVE.crouchHeight - 2 * this.radius) / 2;
    this.collider = ghost ? null : world.createCollider(
      R.ColliderDesc.capsule(this.halfStand, this.radius).setCollisionGroups(groups(GROUP.OTHER, GROUP.PLAYER | GROUP.GRENADE)),
    );
    this.collider?.setEnabled(false);
    this.colliderHalf = this.halfStand;

    this.root.visible = false;
    game.scene.add(this.root);
    this.active = false;
    // firstPerson: man schaut gerade durch seine Augen (Kill-Cam), die Figur ist dann ausgeblendet
    this.firstPerson = false;
    this.team = 'guest';
    // Team-Spiel: Kennung und Name des Spielers, Kennung im Netz, über die seine Zustände kommen,
    // und local = KI-Spieler, der im eigenen Browser läuft (beim Host)
    this.key = null;
    this.name = '';
    this.peer = null;
    this.local = false;
    this.looks = emptyLooks();
    this.snaps = [];
    this.history = [];
    this.state = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, duck: 0, f: 0, w: -1, t: 0, pl: null, hc: null };
    this._reset();
  }

  _reset() {
    this.snaps.length = 0;
    this.history.length = 0;
    this.clockOff = null;
    this.hp = 100;
    this.dead = false;
    this.deadAt = 0;
    this.deathT = 0;
    this.inAir = false;
    this.diedFlying = false;
    this.deathSide = 0;
    this.shown = false;
    this.weaponId = null;
    this.speed = 0;
    // Laufrichtung gegen die Blickrichtung (vorne, rechts), geglättet
    this.dirF = 1;
    this.dirR = 0;
    this.phase = 0;
    this.air = 0;
    this.airT = 0;
    this.stepDist = 0;
    this.reload = 0;
    this.reloadT = 0;
    this.kick = 0;
    this.jab = -1;
    this.flashT = 0;
    this.lastFlags = 0;
    this.glow = 0;
    this.sprint = 0;
    this.busy = 0;
    this.busyT = 0;
    this.hidden = false;
    // sitzt gerade im Bomber oder im Hubschrauber (der Körper ist so lange weg)
    this.pilot = false;
    // springt gerade ab (Freifall oder Fallschirm): so lange nicht zu treffen
    this.drop = false;
    if (this.chute) this.chute.visible = false;
    this.state.pl = null;
    this.state.hc = null;
    for (const m of this.bodyMaterials ?? []) m.emissive.setRGB(0, 0, 0);
    // Waffe aus der letzten Partie weglegen, sonst bliebe sie in der Hand sichtbar, egal was
    // der Gegner gerade hält (weaponId fängt ja wieder bei null an)
    for (const w of Object.values(this.weapons ?? {})) w.model.removeFromParent();
    for (const k of Object.values(this.knives ?? {})) k.model.removeFromParent();
    this.flash?.removeFromParent();
    this.fall?.rotation.set(0, 0, 0);
    this.fall?.position.set(0, 0, 0);
    this.figur?.aufstehen();
  }

  _weaponModel(def, name, holdKey) {
    const w = this.g.assets.models[name].clone();
    // wo die linke Hand an dieser Waffe anfasst (die Arme der Ego-Ansicht sitzen genau dort)
    w.updateMatrixWorld(true);
    const left = w.getObjectByName('HandL')?.getWorldPosition(new THREE.Vector3());
    const remove = [];
    w.traverse((o) => {
      if (/^(Hand|Wrist|Sleeve)/.test(o.name)) remove.push(o);
      else if (o.isMesh) {
        o.castShadow = true;
        o.material = worldMaterial(o.material);
      }
    });
    for (const o of remove) o.removeFromParent();
    nurGrob(w);
    // in fremder Hand bewegt sich nichts an der Waffe: ganz zusammenfassen, nur Teile mit Skin
    // (beim Messer je nach Messerart) bleiben für sich
    flattenParts(w, PAINT[def.slot === 'knife' ? holdKey : def.id] || [WERFER_HAUT[def.id]], ['Muzzle']);
    const off = HOLD_OFFSET[holdKey];
    if (off) w.position.set(...off);
    const griff = { pistol: 'pistole', knife: 'frei', grenade: 'frei' }[def.anim] || 'lang';
    return { model: w, muzzle: w.getObjectByName('Muzzle'), def, griff, left: left ? left.toArray() : [-0.02, -0.02, -0.27] };
  }

  /** Gegner ist mit neuer Seite zurück: seine Uhr fängt neu an, alte Zustände passen nicht mehr */
  resetStream() {
    this.snaps.length = 0;
    this.history.length = 0;
    this.clockOff = null;
    this.dead = false;
    this.diedFlying = false;
    this.shown = false;
    this.root.visible = false;
  }

  /** team: Seite des Gegners ('host' oder 'guest') */
  setActive(on, team = 'guest') {
    this.active = on;
    this._reset();
    this.root.visible = false;
    this.firstPerson = false;
    this.collider?.setEnabled(false);
    if (on) {
      this.team = team;
      // Team Rot trägt ein Karambit, Team Blau ein Butterflymesser
      this.weapons.messer = this.knives[TEAM_KNIFE[team]] || this.weapons.messer;
      this.setLooks(this.looks);
    }
  }

  /**
   * Skins des Spielers (aus der Lobby): Waffen, Messer und Uniform. Mit Spieler-Skin zeigt der Helm
   * kräftig die Teamfarbe, damit man Rot und Blau weiter unterscheidet.
   */
  setLooks(looks) {
    this.looks = looks || emptyLooks();
    for (const [id, w] of Object.entries(this.weapons)) {
      if (w.def.slot !== 'knife') applyFinish(w.model, PAINT[id] || [], skinOf(this.looks, id));
    }
    for (const [skin, k] of Object.entries(this.knives)) applyFinish(k.model, PAINT[skin] || [], skinOf(this.looks, 'messer'), 40);
    const t = TEAMS[this.team] || TEAMS.rot;
    const player = skinOf(this.looks, 'spieler');
    this.uniform.color.set(t.uniform).multiplyScalar(HELL_STOFF);
    this.helmet.color.set(player === 'standard' ? t.helmet : t.mark).multiplyScalar(HELL_HELM);
    for (const m of this.bodyMaterials) m.emissive.setRGB(0, 0, 0);
    applyFinish(this.fall, ['Uniform'], player, 8);
    this.figur.auffrischen();
    this._collectBody();
  }

  // Schimmern beim Spawn-Schutz: die aktuellen Materialien der Figur (auch eine neue Uniform)
  _collectBody() {
    this.bodyMaterials.clear();
    for (const o of this.bodyMeshes) if (o.material.emissive) this.bodyMaterials.add(o.material);
  }

  get alive() {
    return this.shown && !this.dead;
  }

  /** Gegner hat gerade Spawn-Schutz (Treffer zählen nicht) */
  get protected() {
    return this.alive && (this.state.f & FLAG.PROTECT) !== 0;
  }

  get position() {
    return this.root.position;
  }

  headPosition(out) {
    return this.n.head.getWorldPosition(out).add(_v.set(0, 0.12, 0));
  }

  muzzlePosition(out) {
    const m = this.weaponId && this.weapons[this.weaponId].muzzle;
    if (!m || !this.shown) return out.copy(this.root.position).add(_v.set(0, 1.4, 0));
    this.root.updateMatrixWorld(true);
    return m.getWorldPosition(out);
  }

  /** Zustand vom Netz (Absenderzeit k in Millisekunden) */
  push(msg) {
    const now = performance.now();
    const off = msg.k - now;
    // das am wenigsten verzögerte Paket gibt den besten Uhrenabgleich
    if (this.clockOff === null || off > this.clockOff) this.clockOff = off;
    else this.clockOff += (off - this.clockOff) * 0.02;
    const last = this.snaps[this.snaps.length - 1];
    if (last && msg.k <= last.t) return;
    const snap = {
      t: msg.k, pos: new THREE.Vector3(msg.p[0] / 100, msg.p[1] / 100, msg.p[2] / 100),
      yaw: msg.y / 1000, pitch: msg.a / 1000, duck: msg.d / 100, f: msg.f, w: msg.w,
      pl: msg.pl ? unpackPlane(msg.pl) : null,
      hc: msg.hc ? unpackHeli(msg.hc) : null,
    };
    this.snaps.push(snap);
    if (this.snaps.length > 40) this.snaps.shift();
    // längerer Verlauf für die Kill-Cam (dieselben Zustände, die nie mehr verändert werden)
    const h = this.history;
    h.push(snap);
    while (h[0].t < snap.t - HISTORY_MS) h.shift();
    this.hp = msg.hp;
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    const last = this.snaps[this.snaps.length - 1];
    this.deadAt = last ? last.t : 0;
    this.deathT = 0;
    this.deathSide = (Math.random() - 0.5) * 0.7;
    this.collider?.setEnabled(false);
    // im Hubschrauber oder Bomber erwischt: kein Körper, der umfällt (siehe update)
    this.diedFlying = !!this.inAir;
  }

  fire(def) {
    this.kick = def.anim === 'shotgun' || def.anim === 'sniper' || def.anim === 'launcher' ? 1 : 0.5;
    this.flashT = 0.05;
    this.flash.visible = true;
    this.flash.userData.wurf();
    this.flash.scale.setScalar({ pistol: 0.25, sniper: 0.48, shotgun: 0.5, launcher: 0.7 }[def.anim] ?? 0.36);
  }

  /** kurzer Stoß nach vorne (Messer, Granatenwurf) */
  jabMove() {
    this.jab = 0;
  }

  /** Puffer gegen Ruckeln im Netz (ms); die KI schickt 60 Zustände pro Sekunde ohne Verzögerung */
  get delay() {
    if (this.local) return 35;
    // Zuschauer: alles kommt über den Host (zwei Wege hintereinander), da darf der Puffer größer sein
    if (this.g.match.spectator) return 220;
    const net = this.g.match.net;
    const mode = this.peer && net?.modeOf ? net.modeOf(this.peer) : net?.mode;
    // im Team-Spiel über den Server kommen weniger Zustände pro Sekunde: mehr Puffer
    if (mode === 'server') return this.g.match.slowServer ? 240 : 170;
    return mode === 'bot' ? 35 : 90;
  }

  // Interpolierter Zustand zur Zeit rt (in der Uhr des Absenders), danach alte Zustände verwerfen
  _sample(rt) {
    const snaps = this.snaps;
    if (!sampleSnaps(snaps, rt, this.state)) return false;
    while (snaps.length > 3 && snaps[1].t < rt - 500) snaps.shift();
    return true;
  }

  _setWeapon(id) {
    if (id === this.weaponId) return;
    if (this.weaponId) this.weapons[this.weaponId].model.removeFromParent();
    this.weaponId = id;
    const w = id && this.weapons[id];
    if (!w) return;
    this.n.anchor.add(w.model);
    this.figur.griff(w.griff, w.griff === 'frei' ? null : w.left);
    if (w.muzzle) w.muzzle.add(this.flash);
    else this.flash.removeFromParent();
  }

  /** at: Zeitpunkt in der Uhr des Absenders (Kill-Cam), sonst "jetzt minus Puffer" */
  update(dt, at = null) {
    if (!this.active) return;
    // Verbindung weg: Figur ausblenden, bis der Gegner zurück ist
    if (this.hidden) {
      this.root.visible = false;
      if (this.collider?.isEnabled()) this.collider.setEnabled(false);
      return;
    }
    // Zeit des Bilds statt "jetzt": gleichmäßige Abstände, egal wie lange das Bild bis hierher brauchte
    if (!this._sample(at ?? (this.g.frameTime || performance.now()) + this.clockOff - this.delay)) return;
    const s = this.state;
    const aliveFlag = (s.f & FLAG.ALIVE) !== 0;
    // falls die Todesmeldung unterwegs verloren ging, reicht auch der Zustand
    if (!aliveFlag && this.shown && !this.dead) this.die();
    // wiederbelebt: ein Zustand nach dem Tod meldet "lebt"
    if (this.dead && aliveFlag && s.t > this.deadAt) {
      this.dead = false;
      this.diedFlying = false;
      this.fall.rotation.set(0, 0, 0);
      this.fall.position.set(0, 0, 0);
      this.figur.aufstehen();
    }
    if (!this.shown) {
      if (!aliveFlag) return;
      this.shown = true;
      this.root.position.copy(s.pos);
    }
    this.root.visible = !this.firstPerson;
    // im Bomber: kein Körper am Boden, nicht zu sehen und nicht zu treffen
    this.pilot = aliveFlag && !this.dead && (s.f & FLAG.PILOT) !== 0;
    // in einem Fluggerät (nicht im Panzer): Stirbt er jetzt, war sein Körper gar nicht am Boden
    this.inAir = this.pilot && !!(s.hc || s.pl);
    if (this.pilot) {
      this.root.visible = false;
      this.root.position.copy(s.pos);
      this.lastFlags = s.f;
      if (this.collider?.isEnabled()) this.collider.setEnabled(false);
      return;
    }
    // im Fluggerät gestorben (Hubschrauber abgeschossen, game/heli.js zeigt den Absturz): keine Leiche am Startplatz
    if (this.dead && this.diedFlying) {
      this.root.visible = false;
      if (this.collider?.isEnabled()) this.collider.setEnabled(false);
      return;
    }
    // Absprung (game/drop.js): im Freifall in Bauchlage, am Fallschirm hängend
    const sky = aliveFlag && !this.dead && (s.f & FLAG.SKY) !== 0;
    const chute = aliveFlag && !this.dead && (s.f & FLAG.CHUTE) !== 0;
    this.drop = sky || chute;
    this._chute(dt, chute);

    _prev.copy(this.root.position);
    this.root.position.copy(s.pos);
    this.root.rotation.y = s.yaw;
    const moved = Math.hypot(s.pos.x - _prev.x, s.pos.z - _prev.z);
    const spd = dt > 0 && moved < 1 ? moved / dt : 0;
    this.speed += (spd - this.speed) * Math.min(1, dt * 10);
    if (moved > 0.002 && moved < 1) {
      // Weg in vorne und rechts zerlegen: Die Beine laufen dahin, wohin er sich bewegt
      const dx = (s.pos.x - _prev.x) / moved, dz = (s.pos.z - _prev.z) / moved;
      const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
      const k = Math.min(1, dt * 12);
      this.dirF += (-dx * sn - dz * cs - this.dirF) * k;
      this.dirR += (dx * cs - dz * sn - this.dirR) * k;
    }
    this._setWeapon(s.w >= 0 ? WEAPON_IDS[s.w] : null);

    const n = this.n;
    const ground = (s.f & FLAG.GROUND) !== 0;
    this.air += ((ground ? 0 : 1) - this.air) * Math.min(1, dt * 8);
    if (this.dead) {
      this._animateDeath(dt);
    } else if (this.drop) {
      this._animateDrop(sky);
    } else {
      this._animateBody(dt, s, moved);
      this._sounds(dt, s, ground, moved);
    }
    this.lastFlags = s.f;

    // Waffe: Rückstoß, Nachladen, Stoß nach vorne
    this.kick = Math.max(0, this.kick - dt * 8);
    const reloading = (s.f & FLAG.RELOAD) !== 0;
    this.reload += ((reloading ? 1 : 0) - this.reload) * Math.min(1, dt * 8);
    this.sprint += ((s.f & FLAG.SPRINT ? 1 : 0) - this.sprint) * Math.min(1, dt * 8);
    this.busy += ((s.f & FLAG.BUSY && !this.dead ? 1 : 0) - this.busy) * Math.min(1, dt * 6);
    let jab = 0;
    if (this.jab >= 0) {
      this.jab += dt / 0.3;
      jab = Math.sin(Math.min(1, this.jab) * Math.PI);
      if (this.jab >= 1) this.jab = -1;
    }
    // beim Legen oder Entschärfen hängt die Waffe nach unten
    n.anchor.rotation.x = this.kick * 0.12 - this.reload * 0.55 - this.sprint * 0.7 - this.busy * 1.1;
    n.anchor.position.z = this.anchorRestZ - jab * 0.18;
    this.reloadT = reloading ? this.reloadT + dt : 0;
    let tot = 0;
    if (this.dead) {
      // die Waffe sinkt auf den Bauch, flach und mit der Mündung zu den Füßen
      tot = this.deathT * this.deathT;
      const a = n.anchor, r = this.figur.ankerRuhe;
      a.position.set(r.x + (0.09 - r.x) * tot, r.y + (0.13 - r.y) * tot, r.z + (-0.25 - r.z) * tot);
      a.rotation.set(a.rotation.x * (1 - tot) - 1.3 * tot, 0.35 * tot, 1.35 * tot);
    }
    this.figur.arme(this.weaponId && !this.dead ? this.reload : 0, this.reloadT, tot);
    this.figur.abstand(this.g.camera, this.root.position);
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0;
    this._protectGlow(dt);

    // Körper für die Kollision mitführen (geduckt niedriger); gegen die KI hat ihr eigener Körper die Kollision
    if (!this.collider) return;
    const on = !this.dead && !this.drop && this.solid !== false;
    if (this.collider.isEnabled() !== on) this.collider.setEnabled(on);
    const half = s.duck > 0.5 ? this.halfCrouch : this.halfStand;
    if (half !== this.colliderHalf) {
      this.colliderHalf = half;
      this.collider.setHalfHeight(half);
    }
    this.collider.setTranslation({ x: s.pos.x, y: s.pos.y + this.radius + half, z: s.pos.z });
  }

  _animateBody(dt, s, moved) {
    const n = this.n;
    const f = this.figur;
    const duck = s.duck;
    // Schrittzyklus nach zurückgelegter Strecke: schneller = längere Schritte
    const v = Math.min(7, this.speed);
    const amp = Math.min(1, v / 1.4) * (1 - this.air);
    const laenge = 0.95 + 0.16 * v;
    this.phase += moved * ((Math.PI * 2) / laenge);
    const p = this.phase / (Math.PI * 2);
    // Rutschen (geduckt und schnell): ein Bein nach vorn gestreckt, das andere darunter
    const slide = Math.min(1, Math.max(0, (duck - 0.4) / 0.4)) * Math.min(1, Math.max(0, (v - 2.6) / 1));
    const go = amp * (1 - slide);
    const h = HUEFTE + (HIP_CROUCH - HUEFTE) * duck - (1 - duck) * (0.008 + 0.014 * amp);
    const tuck = this.air;
    n.hips.position.y = this.hipsRestY - (HUEFTE - h) + tuck * 0.1;
    n.hips.position.x = 0;
    n.hips.rotation.set(0, 0, 0);
    const weit = Math.min(0.40, laenge * 0.27) * (1 - 0.35 * duck);
    const hub = 0.05 + 0.032 * v;
    for (const [side, versatz, sx] of BEINE) {
      schritt(p + versatz, weit, hub, 0.56, _fuss);
      // Stand: links etwas vor, rechts etwas zurück und nach außen; geduckt weiter, hinten auf dem Ballen
      const vorn = side === 'L' ? 1 : -1;
      const vorStand = vorn * (0.065 + 0.125 * duck) + (vorn > 0 ? 0.40 : 0.16) * slide;
      const ballen = vorn < 0 ? duck : 0;
      const halt = 1 - go;
      f.bein(side, h, _fuss[0] * this.dirF * go + vorStand * halt,
        _fuss[0] * this.dirR * go + sx * 0.022 * halt,
        _fuss[1] * go + (0.055 * ballen + (vorn < 0 ? 0.03 : 0) * slide) * halt,
        _fuss[2] * go * this.dirF + (-0.45 * ballen + (vorn > 0 ? 0.35 : -0.35) * slide) * halt);
      n[`thigh${side}`].rotation.y = -sx * 0.10 * halt;
      if (tuck > 0.001) f.haengen(side, vorn > 0 ? 0.62 : 0.36, vorn > 0 ? -0.95 : -0.62, -0.1, tuck);
    }
    // Oberkörper folgt dem Blick nach oben und unten, beim Ducken leicht vorgebeugt
    n.spine.rotation.x = s.pitch * 0.55 - 0.18 * duck - 0.2 * this.sprint - 0.55 * this.busy;
    n.spine.rotation.y = -Math.cos(this.phase) * 0.05 * go;
    n.spine.rotation.z = 0;
    n.head.rotation.x = s.pitch * 0.45 + 0.18 * duck;
    this.fall.rotation.set(0, 0, 0);
    this.fall.position.set(0, 0, 0);
  }

  // Absprung: im Freifall flach in Bauchlage (Kopf voraus und angehoben, Knie angewinkelt wie bei echten Springern),
  // am Fallschirm aufrecht mit hängenden Beinen. Beim Freifall dreht sich die Figur um die Füße nach vorn, die Mitte
  // des Körpers bleibt dabei über dem Platz.
  _animateDrop(sky) {
    const n = this.n;
    n.hips.position.y = this.hipsRestY;
    n.spine.rotation.set(sky ? 0.35 : 0.05, 0, 0);
    n.head.rotation.x = sky ? 0.55 : 0.1;
    n.hips.rotation.set(0, 0, 0);
    n.hips.position.x = 0;
    n.thighL.rotation.y = n.thighR.rotation.y = 0;
    this.figur.haengen('L', sky ? -0.2 : 0.25, sky ? -1.25 : -0.35, sky ? -0.75 : -0.3);
    this.figur.haengen('R', sky ? -0.2 : 0.15, sky ? -1.25 : -0.25, sky ? -0.75 : -0.3);
    if (sky) {
      this.fall.rotation.set(-1.45, 0, 0);
      this.fall.position.set(0, 0.835, 0.94);
    } else {
      this.fall.rotation.set(0, 0, 0);
      this.fall.position.set(0, 0, 0);
    }
    // nach der Landung kommt der Aufprall-Klang (siehe _sounds)
    this.airT = 1;
  }

  /** Schirm über der Figur: geht beim Öffnen in knapp einer Sekunde auf (Vorlage aus drop.js) */
  _chute(dt, on) {
    if (!on) {
      if (this.chute) this.chute.visible = false;
      this.chuteT = 0;
      return;
    }
    if (!this.chute) {
      this.chute = this.g.drop.makeChute();
      this.chute.position.y = CHUTE_Y;
      this.root.add(this.chute);
    }
    if (!this.chute.visible) this.g.audio.play('chute', { position: this.root.position, volume: 0.7 });
    this.chute.visible = true;
    this.chuteT = Math.min(1, (this.chuteT || 0) + dt / 0.9);
    const o = this.chuteT * this.chuteT * (3 - 2 * this.chuteT);
    this.chute.scale.set(0.2 + 0.8 * o, 0.35 + 0.65 * o, 0.25 + 0.75 * o);
  }

  // Spawn-Schutz: Figur schimmert bläulich (pulsierend), damit man sieht, warum Treffer nicht zählen
  _protectGlow(dt) {
    const target = this.protected ? 1 : 0;
    if (target === 0 && this.glow === 0) return;
    this.glow = target ? Math.min(1, this.glow + dt * 6) : Math.max(0, this.glow - dt * 4);
    const pulse = this.glow * (0.65 + 0.35 * Math.sin(performance.now() / 110));
    for (const m of this.bodyMaterials) m.emissive.setRGB(0.12 * pulse, 0.22 * pulse, 0.42 * pulse);
  }

  _animateDeath(dt) {
    // nach hinten umfallen, erst langsam, dann schneller (wie unter Schwerkraft)
    this.deathT = Math.min(1, this.deathT + dt / 0.65);
    const k = this.deathT * this.deathT;
    this.fall.rotation.x = k * 1.45;
    this.fall.rotation.z = k * this.deathSide;
    // so hoch liegt der Rücken mit Rucksack über dem Boden
    this.fall.position.y = k * 0.16;
    // der Körper gibt nach: ein Knie bleibt angewinkelt, Kopf und Schultern sinken zurück
    const f = this.figur;
    f.haengen('L', 0.62, -1.05, -0.35, k * 0.5);
    f.haengen('R', 0.10, -0.16, -0.5, k * 0.5);
    this.n.spine.rotation.x += (-0.08 - this.n.spine.rotation.x) * k * 0.3;
    this.n.head.rotation.x += (0.25 - this.n.head.rotation.x) * k * 0.3;
  }

  _sounds(dt, s, ground, moved) {
    const g = this.g;
    const feet = this.root.position;
    // Schritte nur beim Rennen, Schleichen und Ducken sind leise (wie beim eigenen Spieler)
    if (ground && this.speed > 3.2 && !(s.f & FLAG.WALK) && s.duck < 0.5) {
      this.stepDist += moved;
      if (this.stepDist > 2.0) {
        this.stepDist = 0;
        const hit = g.physics.raycast({ x: feet.x, y: feet.y + 0.2, z: feet.z }, DOWN, 0.6);
        g.audio.play('step', { position: feet, surface: hit?.surface || 'sand', volume: s.f & FLAG.SPRINT ? 1.3 : 1 });
        if (g.foes.includes(this)) g.hud.sound('step', feet, this);
      }
    }
    if (!ground) this.airT += dt;
    else {
      if (this.airT > 0.45) g.audio.play('land', { position: feet, volume: 0.7 });
      this.airT = 0;
    }
    if ((s.f & FLAG.RELOAD) && !(this.lastFlags & FLAG.RELOAD)) {
      // Aufnahme nur bei Gewehren (Hauptwaffen), bei Pistolen der alte Klang
      const rifle = ['primary', 'launcher'].includes(WEAPONS[this.weaponId]?.slot);
      g.audio.play('magOut', { position: feet, delay: 0.3, rifle });
      g.audio.play('magIn', { position: feet, delay: 1.2, rifle });
    }
    // Bombe legen (Tastentöne) oder entschärfen (Klicken) hört man in der Nähe
    if (s.f & FLAG.BUSY) {
      this.busyT -= dt;
      if (this.busyT <= 0) {
        // legt die Bombe (Angreifer) oder entschärft sie
        const planting = g.match.attacker === this.team;
        this.busyT = planting ? 0.32 : 0.45;
        g.audio.play(planting ? 'plantKey' : 'defuseTick', { position: feet });
      }
    } else {
      this.busyT = 0;
    }
  }

  /** Strahl gegen die Trefferzonen. Liefert den nächsten Treffer bis maxDist. */
  raycast(origin, dir, maxDist) {
    if (!this.active || !this.alive || this.hidden || this.pilot || this.drop) return null;
    this.root.updateMatrixWorld(true);
    this.raycaster.set(origin, dir);
    this.raycaster.far = maxDist;
    const hits = this.raycaster.intersectObjects(this.hitboxes, false);
    if (!hits.length) return null;
    const h = hits[0];
    const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : dir.clone().negate();
    return { remote: true, who: this, zone: h.object.userData.zone, point: h.point, normal, distance: h.distance };
  }
}
