import * as THREE from 'three';
import { NUKE } from '../config.js';
import { NukeEffect, DUST } from '../effects/nuke.js';
import { mergeByMaterial } from '../engine/merge.js';
import { lookHint } from './freelook.js';

// Atombombe nach dem Abwurf: Sie fällt am Fallschirm (bei allen gleich, aus Abwurf, Schwung und Einschlag),
// der Alarm vom Start des Bombers heult weiter bis zum Einschlag. Wer sie abgeworfen hat, sieht ihr nach;
// beim Einschlag sehen alle die Explosion
// von weitem. Danach ist die Runde vorbei (das entscheidet der Host, siehe Duel._hostNuke) bzw. es geht im
// Training weiter.

// Kamera von weitem: Abstand und Höhe über dem Boden
const CAM_DIST = 690;
const CAM_HEIGHT = 58;

const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _look = new THREE.Vector3();

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export class Nuke {
  constructor(game) {
    this.g = game;
    this.fx = new NukeEffect(game.scene, game.env.sunDir);
    const src = game.assets.models.atombombe.clone();
    mergeByMaterial(src);
    // ohne Nebel, damit man sie vom Boden aus fallen sieht
    src.traverse((o) => { if (o.isMesh) o.material.fog = false; });
    this.bomb = src;
    this.bomb.visible = false;
    this.bomb.scale.setScalar(1.6);
    game.scene.add(this.bomb);
    this.chute = src.getObjectByName('Chute');
    // gerade fallende oder schon explodierte Bombe
    this.cur = null;
    this.eye = new THREE.Vector3();
    this.shakeT = 0;
    const env = game.env;
    this.base = { exposure: game.renderer.renderer.toneMappingExposure, sun: env.sun.intensity, bounce: env.bounce.intensity, env: game.scene.environmentIntensity, fog: game.scene.fog.color.clone(), haze: env.sky.material.uniforms.uHaze.value.clone() };
    this.lit = 0;
  }

  /** die Bombe ist noch in der Luft */
  get falling() {
    return !!this.cur && !this.cur.hit;
  }

  /** die Explosion ist zu sehen (Kamera von weitem) */
  get cine() {
    return !!this.cur?.hit;
  }

  /** die Luftansicht (Landschaft, weiter Nebel) wird gebraucht */
  get view() {
    return !!this.cur && (this.cur.hit || this.cur.mine);
  }

  /** Sekunden bis zum Einschlag (für die Warnung am Boden) */
  get left() {
    return this.falling ? Math.max(0, NUKE.fall - this.cur.t) : 0;
  }

  /** Sekunden seit dem Einschlag */
  get since() {
    return this.cur?.hit ? this.cur.t - NUKE.fall : 0;
  }

  /** Abwurf: drop = { p, v, i } (Abwurf, Geschwindigkeit, Einschlag), owner = wer geflogen ist */
  drop(drop, owner) {
    const g = this.g;
    if (this.cur) return;
    g.landscape.build();
    const m = g.match;
    const mine = owner === g.myKey;
    const ours = mine || (!!m.teamOf && m.teamOf(owner) === m.myTeam);
    this.cur = { p: drop.p.clone(), v: drop.v.clone(), i: drop.i.clone(), owner, mine, ours, t: 0, hit: false, beep: Math.ceil(NUKE.fall) };
    this.bomb.visible = true;
    // Der Alarm heult seit dem Start des Bombers (Finn, 04.12.2026). Ab hier läuft dieselbe Aufnahme bis zu ihrem Knall
    // durch; nur ohne sie piepen die letzten Sekunden (tick)
    this.cur.recorded = g.audio.alarmFall(NUKE.fall);
    if (mine) g.hud.message('Bombe abgeworfen', lookHint(g.input), 2.6);
    else if (ours) g.hud.message('Atombombe deines Teams', `${m.name(owner)} hat sie abgeworfen`, 3);
    else g.hud.message('Atombombe!', 'Dagegen hilft nichts mehr', 3);
  }

  clear() {
    this.cur = null;
    this.g.audio.alarm(false);
    this.bomb.visible = false;
    this.fx.clear();
    this._light(0);
    this.shakeT = 0;
  }

  /** Ort der Bombe zur Zeit u (0 bis 1) */
  _at(c, u, out) {
    // vorwärts bremst der Fallschirm, nach unten wird sie schneller
    const f = (1 - Math.exp(-3.1 * u)) / (1 - Math.exp(-3.1));
    const d = 0.32 * u + 0.68 * u ** 1.7;
    return out.set(c.p.x + (c.i.x - c.p.x) * f, c.p.y + (c.i.y - c.p.y) * d, c.p.z + (c.i.z - c.p.z) * f);
  }

  /** Runde ist durch die Bombe vorbei, der eigene Einschlag steht aber noch aus (Netz): sofort */
  hitNow() {
    if (this.cur && !this.cur.hit) this._impact();
  }

  tick(dt) {
    const c = this.cur;
    if (!c) return;
    c.t += dt;
    if (!c.hit) {
      const left = Math.ceil(NUKE.fall - c.t);
      if (left !== c.beep) {
        c.beep = left;
        if (left > 0 && left <= 4 && !c.recorded) this.g.audio.play('beep', { freq: left === 1 ? 1180 : 880 });
      }
      if (c.t >= NUKE.fall) this._impact();
      return;
    }
    const m = this.g.match;
    // Training: nach der Explosion weiter
    if (m.free && this.since >= NUKE.trainTime) m.afterNuke();
    // Notnagel: der Host hat die Runde nicht beendet (z. B. gerade neu geladen): zurück ins Spiel
    else if (!m.free && m.phase === 'live' && this.since > 5) {
      this.clear();
      this.g.flight.reset();
    }
  }

  _impact() {
    const g = this.g;
    const c = this.cur;
    c.hit = true;
    c.t = NUKE.fall;
    this.bomb.visible = false;
    this.fx.setSimple(g.renderer.quality.simple === true);
    this.fx.dust = DUST[g.landscape.kind] || DUST.wueste;
    this.fx.start(c.i);
    g.hud.flashbang(0.95, 1);
    // der Alarm hört mit dem Blitz auf. Aufnahme: der Knall schließt direkt an (wie in der Vorlage); sonst erst ein
    // Zischen und der Knall nach 1,15 s
    const recorded = g.audio.hasSample('atom-knall');
    g.audio.alarm(false);
    if (!recorded) g.audio.play('nukeFlash');
    g.audio.play('nukeBlast', { delay: recorded ? 0.02 : 1.15 });
    this.shakeT = 0;
    // Kamera: quer zur Flugrichtung, auf der Seite, auf der die Sonne nicht im Bild steht
    const h = Math.hypot(c.v.x, c.v.z) || 1;
    let nx = -c.v.z / h, nz = c.v.x / h;
    const sun = g.env.sunDir;
    if (nx * sun.x + nz * sun.z < 0) {
      nx = -nx;
      nz = -nz;
    }
    const dist = g.camera.aspect < 1.4 ? CAM_DIST * 1.15 : CAM_DIST;
    this.eye.set(c.i.x + nx * dist, 0, c.i.z + nz * dist);
    this.eye.y = Math.max(0, g.landscape.height(this.eye.x, this.eye.z)) + CAM_HEIGHT;
    this.side = new THREE.Vector3(-nz, 0, nx);
    if (lookHint(g.input)) g.hud.message('', lookHint(g.input), 3.5);
    g.match.onNukeImpact(c.owner);
  }

  /** Bild für Bild: Bombe, Explosion, Licht */
  update(dt) {
    const c = this.cur;
    if (!c) return;
    if (!c.hit) {
      const u = clamp01(c.t / NUKE.fall);
      this._at(c, u, this.bomb.position);
      this._at(c, Math.min(1, u + 0.01), _p).sub(this.bomb.position);
      if (_p.lengthSq() < 1e-6) _p.set(0, -1, 0);
      // Nase in Flugrichtung, der Schirm bremst und richtet sie auf
      _p.normalize().lerp(_q.set(0, -1, 0), 0.75 * smooth(0.1, 0.5, u)).normalize();
      _look.copy(this.bomb.position).add(_p);
      this.bomb.up.set(0, 0, 1);
      this.bomb.lookAt(_look.multiplyScalar(-1).addScaledVector(this.bomb.position, 2));
      if (this.chute) {
        const k = smooth(0.08, 0.2, u);
        this.chute.visible = k > 0.02;
        this.chute.scale.set(Math.max(0.05, k), Math.max(0.05, k), 0.4 + 0.6 * k);
        this.chute.rotation.z = c.t * 0.3;
      }
      return;
    }
    this.fx.update(dt, this.g.camera);
    this.g.landscape.blast(c.i.x, c.i.z, this.fx.shock);
    this._light(this.fx.flash);
  }

  // Blitz und Schein des Feuerballs auf Sonne, Himmel und Nebel
  _light(k) {
    if (k === this.lit && !k) return;
    this.lit = k;
    const g = this.g;
    const env = g.env;
    const b = this.base;
    env.sun.intensity = b.sun * (1 + 4 * k);
    env.bounce.intensity = b.bounce * (1 + 3 * k);
    g.scene.environmentIntensity = b.env * (1 + 1.8 * k);
    env.sky.material.uniforms.uIntensity.value = 1 + 1.6 * k;
    env.syncSimple(k > 0 ? 1 + 2.4 * k : 1);
    // die "Kamera" blendet ab: nach dem Blitz wird das Bild etwas dunkler, so leuchtet die Glut
    g.renderer.renderer.toneMappingExposure = b.exposure * (this.cine ? 1 - 0.2 * smooth(0.2, 1.2, this.since) : 1);
    // der Dunst färbt sich warm
    const warm = Math.min(1, k * 1.3);
    g.scene.fog.color.copy(b.fog).lerp(WARM, warm * 0.75);
    env.sky.material.uniforms.uHaze.value.copy(b.haze).lerp(WARM, warm * 0.75);
  }

  /** Kamera nach dem Abwurf (nur wer abgeworfen hat) und bei der Explosion (alle) */
  camera(dt) {
    const c = this.cur;
    if (!c) return false;
    const g = this.g;
    const cam = g.camera;
    if (!c.hit) {
      if (!c.mine) return false;
      // der Bombe nach: erst von hinten unter dem Bomber, dann schräg daneben mit Blick auf die Karte
      const u = clamp01(c.t / NUKE.fall);
      this._at(c, u, _p);
      const h = Math.hypot(c.v.x, c.v.z) || 1;
      const fx = c.v.x / h, fz = c.v.z / h;
      const k = smooth(0.06, 0.42, u);
      const back = 30 - 9 * k, side = 4 + 17 * k, up = -1 + 10 * k;
      cam.position.set(_p.x - fx * back - fz * side, _p.y + up, _p.z - fz * back + fx * side);
      // Bombe im oberen Drittel, darunter die Karte
      _look.subVectors(c.i, _p);
      const down = _look.length();
      _look.multiplyScalar(Math.min(20 * k, down * 0.5) / Math.max(1, down)).add(_p);
      cam.up.set(0, 1, 0);
      // mit C umsehen: um die fallende Bombe herum
      if (g.freeLook.active) g.freeLook.apply(cam, _p, _look, 3);
      else cam.lookAt(_look);
      g.setFov(66);
      cam.updateMatrixWorld();
      return true;
    }
    const t = this.since;
    // langsam näher und zur Seite; der Blick wandert mit dem Pilz nach oben
    const creep = 60 * smooth(0, 12, t);
    cam.position.copy(this.eye).addScaledVector(this.side, -40 + 80 * smooth(0, 12, t));
    _q.set(c.i.x - this.eye.x, 0, c.i.z - this.eye.z).normalize();
    cam.position.addScaledVector(_q, creep);
    cam.position.y += 10 * smooth(0, 9, t);
    const H = this.fx.height;
    _look.set(c.i.x, Math.max(60, H * 0.66), c.i.z);
    cam.up.set(0, 1, 0);
    // mit C umsehen: einmal um den Pilz herum (nicht unter den Boden)
    if (g.freeLook.active) g.freeLook.apply(cam, _look, _look, 6);
    else cam.lookAt(_look);
    // Druckwelle kommt an: Kamera bebt
    const arrive = cam.position.distanceTo(c.i) / 345;
    const since = t - arrive;
    const sh = since > 0 ? 0.05 * Math.exp(-since * 1.3) : 0;
    const rumble = 0.0035 * Math.exp(-t * 0.25);
    cam.rotation.x += (Math.random() - 0.5) * (sh + rumble);
    cam.rotation.y += (Math.random() - 0.5) * (sh + rumble);
    cam.rotation.z += (Math.random() - 0.5) * (sh + rumble) * 0.6;
    g.setFov(62);
    cam.updateMatrixWorld();
    return true;
  }
}

const WARM = new THREE.Color(1.0, 0.72, 0.46);
