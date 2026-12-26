import * as THREE from 'three';
import { ARMOR, DUEL, GRENADES, HIP_RECOIL, ITEM_USE, MOVE, NUKE, ROCKETS } from '../config.js';
import { Inventory } from './inventory.js';
import { shotEnd } from '../game/duel.js';

const DEG = Math.PI / 180;
const MAX_RANGE = 250;
// Lenkrakete: so weit über der Mitte des Ziels liegt der zweite Sichtpunkt (m); so lange darf es verdeckt sein (s)
const LOCK_TOP = { plane: 1.8, drone: 0.4 };
const LOCK_GAP = 0.5;

const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pdir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _end = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _to = new THREE.Vector3();

function dirFromAngles(out, pitch, yaw) {
  const cp = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
}

// Schießen, Nachladen, Rückstoß, Streuung, Zielen, Messer und Granatenwurf.
export class WeaponSystem {
  constructor(game) {
    this.g = game;
    this.inv = new Inventory();
    this.time = 0;
    this.drawTimer = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.nextFire = 0;
    this.lastShot = -10;
    this.recoilIndex = 0;
    this.recoil = { pitch: 0, yaw: 0 };
    this.kick = { pitch: 0, yaw: 0 };
    this.fireInacc = 0;
    this.grenade = null;
    // Heilitem oder Schutzplatte in Benutzung: { def, t } (Battle Royale)
    this.using = null;
    this.throwTimer = 0;
    this.pendingKnife = null;
    this.shotCounter = 0;
    this.spread = 0;
    // Zielen (Kimme und Korn, Rotpunkt oder Zielfernrohr): 0 = aus der Hüfte, 1 = voll im Anschlag
    this.ads = 0;
    this.adsToggled = false;
    this.adsBlockUntil = 0;
    this.sprintLock = 0;
    this.sprintBlock = false;
    this.shotBuffer = 0;
    // nach dem Bestätigen des Luftschlags: erst loslassen, dann wird wieder geschossen
    this.holdFire = false;
    // Habicht: Aufschaltung auf einen Bomber oder eine Spähdrohne
    // ({ kind, ref, pos, t, locked }, pos zeigt auf den Ort des Ziels) oder null
    this.lock = null;
    // ausgeworfenes Magazin schlägt kurz darauf am Boden auf
    game.viewmodel.onMagDrop = () => game.audio.play('magDrop', { delay: 0.35 });
    game.viewmodel.onToss = (k) => game.audio.play(k === 'up' ? 'swing' : 'knifeCatch', { volume: k === 'up' ? 0.45 : 1 });
  }

  get active() {
    return this.inv.active;
  }

  get def() {
    return this.inv.active.def;
  }

  /** Zielfernrohr (oder Optik eines Raketenwerfers) voll angelegt: Bild durch das Glas statt Waffe in der Hand */
  get scoped() {
    const def = this.inv.active?.def;
    return !!(def?.scope || def?.optic) && this.ads >= 0.98;
  }

  resetForRound() {
    this.reloading = false;
    this.ads = 0;
    this.adsToggled = false;
    this.adsBlockUntil = 0;
    this.grenade = null;
    this.using = null;
    this.throwTimer = 0;
    this.pendingKnife = null;
    this.lock = null;
    this.recoil.pitch = this.recoil.yaw = 0;
    this.recoilIndex = 0;
    this.fireInacc = 0;
    this.nextFire = this.time;
    if (!this.inv.active) this.inv.current = this.inv.bestSlot();
    this.equip(this.inv.current, true);
  }

  equip(slot, force = false) {
    if (!this.inv.slots[slot]) return;
    if (slot === this.inv.current && !force) return;
    this.reloading = false;
    this.ads = 0;
    this.adsToggled = false;
    this.adsBlockUntil = 0;
    this.grenade = null;
    this.using = null;
    this.pendingKnife = null;
    this.lock = null;
    if (slot !== this.inv.current) this.inv.last = this.inv.current;
    this.inv.current = slot;
    const def = this.def;
    this.drawTimer = def.draw;
    this.nextFire = this.time;
    this.recoilIndex = 0;
    this.fireInacc = 0;
    this.g.viewmodel.equip(def);
    // Raketenwerfer: ohne Rakete ist das Rohr vorne leer
    this.g.viewmodel.setRound((this.inv.active?.mag ?? 1) > 0);
    this.g.audio.play('draw');
    this.g.hud.onWeaponChange();
  }

  /** Nach einem Kauf: neue Waffe gleich in die Hand nehmen, wenn sie die aktuelle ersetzt */
  onBought(slot) {
    if (slot === this.inv.current || slot === 'primary' || slot === 'launcher' || (slot === 'secondary' && !this.inv.slots.primary)) {
      this.equip(slot, true);
    }
    this.g.hud.onWeaponChange();
  }

  /**
   * Battle Royale: etwas vom Boden aufgehoben (drops.js). fresh: neu auf einem Platz (nicht nur Munition oder eine
   * Granate mehr auf dem Stapel). Wie in Fortnite bleibt in der Hand, was man hält, außer beim Tauschen, mit dem
   * Messer in der Hand und wenn ein Gewehr oder Werfer kommt, während man die Pistole hält.
   */
  onPicked(slot, fresh) {
    const inv = this.inv;
    const cur = inv.active?.def.slot;
    const neu = inv.slots[slot]?.def.slot;
    if (fresh && (slot === inv.current || !cur || cur === 'knife' || (cur === 'secondary' && (neu === 'primary' || neu === 'launcher')))) {
      this.equip(slot, true);
    }
    this.g.hud.onWeaponChange();
  }

  currentSpread(def) {
    const s = def.spread;
    if (!s) return 0;
    const p = this.g.player;
    let base = s.base;
    let move = s.move;
    let fire = this.fireInacc;
    if (def.scope) {
      if (this.scoped) base = s.scoped;
    } else if (def.ads && this.ads > 0) {
      const k = 1 + (def.ads.spread - 1) * this.ads;
      base *= k;
      // auch die Ungenauigkeit durchs Dauerfeuer: Ohne das brachte Zielen beim Wolf ab dem zweiten
      // Schuss fast nichts (Grundstreuung 1,4 statt 3,5, aber +7 pro Schuss; Rückmeldung 06.11.2026)
      fire *= k;
      move *= 1 - 0.25 * this.ads;
    }
    if (p.ducked) base *= 0.75;
    const max = def.speed;
    const speed = p.horizontalSpeed;
    const moveFrac = Math.min(1, Math.max(0, (speed - MOVE.accurateSpeed * max) / (max * (1 - MOVE.accurateSpeed))));
    return base + move * moveFrac + (p.onGround ? 0 : s.air) + fire;
  }

  /** Öffnung des Schrotkegels in Milliradiant (im Anschlag etwas enger) */
  pelletCone(def) {
    const k = def.ads ? 1 + (def.ads.spread - 1) * this.ads : 1;
    return def.pelletSpread * k;
  }

  /** nach längeren Salven steigt kurz Rauch aus der Mündung, sobald man aufhört (nicht vor dem Visier) */
  _barrelSmoke(dt) {
    if (!(this.heat > 0)) return;
    this.heat = Math.max(0, this.heat - dt * 0.45);
    this.heatWait -= dt;
    if (this.heat < 0.35 || this.heatWait > 0 || this.ads > 0.4 || !this.g.player.alive || this.active?.def.item) return;
    this.heatWait = 0.05;
    this.g.player.eyePosition(_eye);
    this.g.viewmodel.muzzleWorld(_muzzle, _eye);
    this.g.effects.barrelSmoke(_muzzle, Math.min(1, this.heat));
  }

  tick(dt, input) {
    this._barrelSmoke(dt);
    this.time += dt;
    const inv = this.inv;
    const p = this.g.player;

    let target = null;
    for (let i = 1; i <= inv.keys.length; i++) {
      if (input.consume('slot' + i)) {
        const k = inv.keys[i - 1];
        if (inv.slots[k]) target = k;
      }
    }
    if (input.consume('lastWeapon') && inv.slots[inv.last]) target = inv.last;
    const wheel = input.takeWheel();
    if (wheel) target = inv.cycle(wheel > 0 ? 1 : -1);
    if (target && target !== inv.current && this.throwTimer <= 0 && p.alive) this.equip(target);

    if (this.throwTimer > 0) {
      this.throwTimer -= dt;
      // noch Granaten auf dem Stapel (Battle Royale): die nächste in die Hand, sonst zurück zur Waffe
      if (this.throwTimer <= 0) this.equip(inv.active ? inv.current : inv.slots[inv.last] ? inv.last : inv.bestSlot(), true);
    }
    if (!p.alive || !inv.active) {
      this.lock = null;
      this.using = null;
      return;
    }
    const w = inv.active;
    const def = w.def;
    this.drawTimer = Math.max(0, this.drawTimer - dt);

    if (input.consume('inspect') && this.drawTimer <= 0 && !this.reloading && !this.using) this.g.viewmodel.inspect();

    // Sprinten: Waffe gesenkt, danach kurz Pause bis schussbereit. Schießen, Zielen, Nachladen
    // und eine gezogene Granate halten den Sprint an; ein Klick währenddessen wird vorgemerkt.
    p.sprintSpeed = def.sprint ?? def.speed;
    p.sprintBlocked = input.fire || input.alt || this.reloading || !!this.grenade || !!this.using;
    if (p.sprinting && (input.fire || input.alt)) p.sprintSuppressed = true;
    if (p.sprinting) {
      this.sprintLock = def.sprintOut ?? 0.15;
      this.ads = 0;
      this.adsToggled = false;
    } else {
      this.sprintLock = Math.max(0, this.sprintLock - dt);
    }
    this.sprintBlock = p.sprinting || this.sprintLock > 0;
    if (this.sprintBlock && input.firePressed) this.shotBuffer = 0.35;
    else this.shotBuffer = Math.max(0, this.shotBuffer - dt);

    // im Duell ist in der Kaufzeit Feuerpause; beim Legen, Entschärfen und Zielen für den
    // Luftschlag ist die Waffe unten
    if (this.holdFire && !input.fire) this.holdFire = false;
    const blocked = this.g.match.fireBlocked || p.busy || p.mantle || this.holdFire;
    if (p.busy) this.shotBuffer = 0;
    if (def.use) {
      this._tickUse(dt, input, w, blocked);
    } else if (def.grenade) {
      if (!blocked && !this.sprintBlock) this._tickGrenade(dt, input, w);
    } else if (def.slot === 'knife') {
      if (!blocked && !this.sprintBlock) this._tickKnife(input);
    } else {
      this._tickGun(dt, input, w, blocked || this.sprintBlock);
    }
    if (def.lock) this._tickLock(dt, w);
    else this.lock = null;

    p.maxSpeed = def.ads ? def.speed * (1 + (def.ads.speed - 1) * this.ads) : def.speed;
    // Heilen und Platten einschieben geht nur im langsamen Gehen
    if (this.using) p.maxSpeed *= ITEM_USE.slow;

    if (def.spread) this.fireInacc *= Math.exp(-dt / def.spread.recovery);
    const interval = def.rpm ? 60 / def.rpm : 0.4;
    // Rückstoß baut sich ab, sobald man nicht mehr im Takt schießt. Beim Scharfschützengewehr schon
    // während des Repetierens: sonst blieb er fast 2 s stehen und zog den Blick erst nach unten, als
    // man längst wieder im Zielfernrohr war. Bei den Raketenwerfern genauso schon während des Nachladens
    // (vorher fast 4 s: Nach dem Nachladen im Anschlag rutschte die Optik nach unten, Finn 11.12.2026)
    const settle = def.scope || def.rocket ? 0.35 : interval * 1.3;
    if (this.time - this.lastShot > settle) {
      const k = Math.exp(-dt * 9);
      this.recoil.pitch *= k;
      this.recoil.yaw *= k;
      this.recoilIndex = Math.max(0, this.recoilIndex - dt * (def.recoil?.decay ?? 10));
    }
    const kk = Math.exp(-dt * 14);
    this.kick.pitch *= kk;
    this.kick.yaw *= kk;
    this.spread = this.currentSpread(def) + (def.pellets ? this.pelletCone(def) : 0);
  }

  // ---------- Schusswaffen ----------
  _tickGun(dt, input, w, blocked = false) {
    const def = w.def;
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (def.shellReload) {
        if (this.reloadTimer <= 0) {
          if (w.mag < def.mag && w.reserve > 0) {
            w.mag++;
            w.reserve--;
            this.g.audio.play('shellIn');
            this.g.viewmodel.shellIn();
            this.g.hud.onAmmo();
          }
          if (w.mag >= def.mag || w.reserve <= 0) this._endShellReload(true);
          else this.reloadTimer = def.reload;
        }
        // Wie in CS: ein Schuss bricht das Nachladen ab
        if (this.reloading && input.firePressed && w.mag > 0) this._endShellReload(false);
      } else if (this.reloadTimer <= 0) {
        const take = Math.min(def.mag - w.mag, w.reserve);
        w.mag += take;
        w.reserve -= take;
        this.reloading = false;
        this.g.hud.onAmmo();
      }
    }
    if (input.consume('reload')) this.startReload(w);
    if (def.ads) this._tickAds(dt, input);
    const wants = !blocked && (def.auto ? input.fire : input.firePressed || this.shotBuffer > 0);
    if (wants && this.drawTimer <= 0 && !this.reloading && this.time >= this.nextFire) {
      if (w.mag > 0) {
        if (def.rocket) this._launch(w);
        else this._shoot(w);
      } else {
        if (input.firePressed) this.g.audio.play('dry');
        this.nextFire = this.time + 0.2;
        this.startReload(w);
      }
    } else if (w.mag === 0 && w.reserve > 0 && !this.reloading && this.time >= this.nextFire && !input.fire) {
      this.startReload(w);
    }
  }

  // Rechte Maustaste: halten (Standard) oder umschalten. Beim Nachladen, Ziehen und
  // Repetieren des Scharfschützengewehrs geht es nicht.
  _tickAds(dt, input) {
    const def = this.def;
    let want;
    // auf dem Touchscreen immer umschalten (Knopf antippen statt halten)
    if (this.g.settings.adsToggle || input.touch) {
      if (input.altPressed) this.adsToggled = !this.adsToggled;
      want = this.adsToggled;
    } else {
      want = input.alt;
    }
    if (this.reloading || this.drawTimer > 0) {
      want = false;
      this.adsToggled = false;
    }
    if (this.g.player.busy) this.adsToggled = false;
    if (this.time < this.adsBlockUntil || this.sprintBlock || this.g.player.busy || this.g.player.mantle) want = false;
    const wasScoped = this.scoped;
    const step = dt / def.ads.time;
    this.ads = want ? Math.min(1, this.ads + step) : Math.max(0, this.ads - step);
    if ((def.scope || def.optic) && !wasScoped && this.scoped) this.g.audio.play('scope');
  }

  startReload(w) {
    const def = w.def;
    if (this.reloading || !def.mag || w.mag >= def.mag || w.reserve <= 0 || this.drawTimer > 0) return;
    this.reloading = true;
    const a = this.g.audio;
    if (def.shellReload) {
      this.reloadTimer = def.reloadStart;
      this.g.viewmodel.shellReload(true);
      return;
    }
    this.reloadTimer = def.reload;
    this.g.viewmodel.reload(def, def.reload);
    // Finns Aufnahme vom Nachladen nur bei Hauptwaffen (Gewehre), Pistolen klingen wie früher (Finn, 04.12.2026)
    const rifle = def.slot === 'primary' || def.slot === 'launcher';
    if (def.rocket) {
      // neue Rakete vorne ins Rohr schieben, dann einrasten
      a.play('magIn', { delay: def.reload * 0.55, rifle });
      a.play('rack', { delay: def.reload * 0.8 });
      return;
    }
    a.play('magOut', { delay: def.reload * 0.12, rifle });
    a.play('magIn', { delay: def.reload * 0.67, rifle });
    a.play('rack', { delay: def.reload * 0.84, mag: true, rifle });
  }

  _endShellReload(pump) {
    this.reloading = false;
    this.g.viewmodel.shellReload(false);
    if (pump) {
      this.g.viewmodel.pump(0.1);
      this.g.audio.play('pump', { delay: 0.12 });
    }
  }

  _shoot(w) {
    const def = w.def;
    const p = this.g.player;
    this.g.match.onAttack?.();
    this.shotBuffer = 0;
    w.mag--;
    const interval = 60 / def.rpm;
    this.nextFire = (this.time - this.nextFire < 0.03 ? this.nextFire : this.time) + interval;
    this.lastShot = this.time;
    this.shotCounter++;

    // Rückstoß vor dem Schuss (der erste Schuss sitzt genau); aus der Hüfte stärker als im Anschlag
    const rc = def.recoil;
    const hip = 1 + (HIP_RECOIL.aim - 1) * (1 - this.ads);
    const idx = Math.floor(this.recoilIndex);
    if (idx >= 1) {
      let up, side;
      if (rc.pattern && idx < rc.pattern.length) {
        [up, side] = rc.pattern[idx];
      } else {
        up = rc.up * (0.85 + Math.random() * 0.3);
        side = (Math.random() * 2 - 1) * rc.side;
      }
      this.recoil.pitch += up * hip;
      // im Anschlag schwingt das Muster weniger zur Seite (wirkte beim Wolf sehr wackelig)
      this.recoil.yaw -= side * hip * (1 - 0.3 * this.ads);
    }
    this.recoilIndex += 1;

    const spread = this.currentSpread(def) / 1000;
    p.eyePosition(_eye);
    const pitch = p.pitch + this.recoil.pitch * DEG;
    const yaw = p.yaw + this.recoil.yaw * DEG;
    dirFromAngles(_dir, pitch, yaw);
    _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    _up.crossVectors(_right, _dir);
    const a = Math.random() * Math.PI * 2;
    const r = spread * Math.random();
    _dir.addScaledVector(_right, Math.cos(a) * r).addScaledVector(_up, Math.sin(a) * r).normalize();

    if (!rc.pattern && idx === 0) {
      // Pistolen und Schrot: Rückstoß wirkt auf den nächsten Schuss
      this.recoil.pitch += rc.up * (0.85 + Math.random() * 0.3) * hip;
      this.recoil.yaw -= (Math.random() * 2 - 1) * rc.side * hip;
    }
    const kickScale = 0.65 + (HIP_RECOIL.view - 0.65) * (1 - this.ads);
    this.kick.pitch += rc.viewKick * (0.8 + Math.random() * 0.4) * kickScale;
    this.kick.yaw += (Math.random() - 0.5) * rc.viewKick * 0.4 * kickScale;
    this.fireInacc += def.spread.fire;

    this.g.viewmodel.fire(def);
    this.g.audio.shot(def.sound);
    this.g.viewmodel.muzzleWorld(_muzzle, _eye);
    this.g.effects.muzzleFlash(_muzzle);
    // der Lauf wird warm (smoke)
    this.heat = Math.min(1.6, (this.heat || 0) + (def.pellets || def.scope ? 0.7 : 0.09));
    this.heatWait = 0.12;
    // Endpunkte für das Spiel des Gegners (Leuchtspur, Einschläge)
    const ends = [];
    let tracer = false;
    if (def.pellets) {
      this._firePellets(_eye, _dir, def, ends);
    } else {
      const end = this._trace(_eye, _dir, def, ends);
      tracer = !!def.tracer && this.shotCounter % def.tracer === 0;
      if (tracer) this.g.effects.tracer(_muzzle, end);
    }
    this.g.match.shotFx?.(def, _muzzle, ends, tracer);
    this.g.match.onShot();
    this.g.hud.onAmmo();
    if (w.mag === 0) this.g.viewmodel.onMagEmpty();

    if (def.scope) {
      // Zoom geht raus, nach dem Repetieren wieder rein, solange die Taste gehalten wird
      this.ads = 0;
      this.adsBlockUntil = this.nextFire;
      this.g.viewmodel.bolt();
      this.g.audio.play('bolt', { delay: 0.3 });
    }
    if (def.anim === 'shotgun') {
      this.g.viewmodel.pump(0.14);
      this.g.audio.play('pump', { delay: 0.3 });
    }
  }

  // ---------- Raketenwerfer ----------
  /**
   * Rakete abfeuern: Sie kommt aus dem Rohr und fliegt auf den Punkt, auf den man zielt (Streuung wie
   * bei den Gewehren). Mit Aufschaltung (Habicht) lenkt sie sich selbst ins Ziel.
   */
  _launch(w) {
    const def = w.def;
    const g = this.g;
    const p = g.player;
    g.match.onAttack?.();
    this.shotBuffer = 0;
    w.mag--;
    // gleich danach darf nachgeladen werden (Feuerrate ergibt sich aus dem Nachladen)
    this.nextFire = this.time + 0.5;
    this.lastShot = this.time;
    this.shotCounter++;
    p.eyePosition(_eye);
    const spread = this.currentSpread(def) / 1000;
    const pitch = p.pitch + this.recoil.pitch * DEG;
    const yaw = p.yaw + this.recoil.yaw * DEG;
    dirFromAngles(_dir, pitch, yaw);
    _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    _up.crossVectors(_right, _dir);
    const a = Math.random() * Math.PI * 2;
    const r = spread * Math.random();
    _dir.addScaledVector(_right, Math.cos(a) * r).addScaledVector(_up, Math.sin(a) * r).normalize();
    const world = g.physics.raycast(_eye, _dir, 300);
    _end.copy(_eye).addScaledVector(_dir, world ? Math.max(world.distance, 3) : 300);
    // Start an der Mündung; steckt das Rohr in einer Wand, am Auge
    g.viewmodel.muzzleWorld(_muzzle, _eye);
    _to.subVectors(_muzzle, _eye);
    const reach = _to.length();
    const blocked = !Number.isFinite(reach) || (reach > 0.01 && g.physics.raycast(_eye, _to.normalize(), reach));
    const start = (blocked ? _eye : _muzzle).clone();
    _vel.subVectors(_end, start).normalize();
    const target = def.lock && this.lock?.locked ? g.rockets.descriptor(this.lock) : null;
    const id = g.rockets.fire(def.rocket, start, _vel, { target });
    g.match.rocketFx?.(id, def.rocket, start, _vel, target);
    this.lock = null;
    // Rückstoß: ein kräftiger Ruck nach oben
    const rc = def.recoil;
    this.kick.pitch += rc.viewKick * (0.8 + Math.random() * 0.4);
    this.kick.yaw += (Math.random() - 0.5) * rc.viewKick * 0.3;
    this.recoil.pitch += rc.up;
    this.recoil.yaw -= (Math.random() * 2 - 1) * rc.side;
    g.viewmodel.fire(def);
    g.audio.shot(def.sound);
    g.audio.play('rocketLaunch');
    g.effects.muzzleFlash(_muzzle);
    g.rockets.backblast(_eye, _dir);
    g.shake(0.25);
    g.match.shotFx?.(def, _muzzle, [], false);
    g.match.onShot();
    g.hud.onAmmo();
  }

  /**
   * Habicht: Im Anschlag (rechte Maustaste) sucht der Suchkopf feindliche Bomber und Spähdrohnen in
   * einem kleinen Kreis um die Bildmitte. Bleibt das Ziel lockTime Sekunden drin, ist es aufgeschaltet.
   * Schnelles Piepen beim Suchen, schnelleres beim Aufgeschaltet-Sein.
   */
  _tickLock(dt, w) {
    const g = this.g;
    const cfg = ROCKETS[w.def.rocket];
    if (this.ads < 0.85 || w.mag <= 0 || this.reloading || this.drawTimer > 0) {
      this.lock = null;
      return;
    }
    const p = g.player;
    p.eyePosition(_eye);
    dirFromAngles(_dir, p.pitch, p.yaw);
    const cone = Math.cos(cfg.lockCone * DEG);
    // das bisherige Ziel darf etwas weiter aus der Mitte wandern, bevor es verloren geht
    const keep = Math.cos(cfg.lockCone * 1.7 * DEG);
    let best = null, bestDot = -2, hidden = null;
    const look = (kind, ref, pos) => {
      _to.subVectors(pos, _eye);
      const d = _to.length();
      if (d < 4 || d > cfg.lockRange) return;
      const dot = _to.dot(_dir) / d;
      const held = this.lock?.ref === ref;
      if (dot < (held ? keep : cone)) return;
      // das gehaltene Ziel geht vor, sonst das, was am nächsten an der Mitte ist
      const score = dot + (held ? 1 : 0);
      if (score <= bestDot) return;
      // Sicht frei? (Mauern und Dächer der Arena) Schaut nur der obere Teil heraus, genügt das auch.
      if (g.physics.raycast(_eye, _to.divideScalar(d), d)) {
        _to.subVectors(pos, _eye);
        _to.y += LOCK_TOP[kind];
        const l = _to.length();
        if (g.physics.raycast(_eye, _to.divideScalar(l), l)) {
          if (held) hidden = { kind, ref, pos };
          return;
        }
      }
      best = { kind, ref, pos };
      bestDot = score;
    };
    for (const [r, o] of g.flight.others) if (o.enemy && !o.gone) look('plane', r, o.root.position);
    // ein Hubschrauber, der gerade Flares wirft, lässt sich nicht aufschalten (der Suchkopf sieht nur die Fackeln)
    for (const [r, o] of g.heli.others) if (o.enemy && !g.flares.burning(g.rockets._keyOf(r))) look('plane', r, o.root.position);
    for (const d of g.drones.list) if (!d.ours && !d.down) look('drone', d, d.pos);
    // Fliegt das Ziel kurz hinter einem Turm oder Baum durch, hält der Suchkopf es fest: Das Aufschalten steht
    // so lange still und fängt nicht von vorn an.
    if (hidden && this.lock.lost + dt <= LOCK_GAP) {
      this.lock.lost += dt;
      this.lock.pos = hidden.pos;
      return;
    }
    if (!best) {
      this.lock = null;
      return;
    }
    if (this.lock?.ref !== best.ref) this.lock = { kind: best.kind, ref: best.ref, pos: best.pos, t: 0, lost: 0, locked: false, beep: 0 };
    const l = this.lock;
    l.pos = best.pos;
    l.lost = 0;
    l.t += dt;
    if (!l.locked && l.t >= cfg.lockTime) l.locked = true;
    l.beep -= dt;
    if (l.beep <= 0) {
      g.audio.play('lockTone', { locked: l.locked });
      l.beep = l.locked ? 0.1 : 0.26;
    }
  }

  /**
   * Nächster Treffer auf einem Klappziel, einem Gegner, einer feindlichen Spähdrohne, einem feindlichen
   * Bomber oder Kampfhubschrauber (vor der Wand in maxDist). Mitspieler im eigenen Team zählen nicht: Kugeln
   * fliegen an ihnen vorbei (kein Eigenbeschuss).
   */
  _hitscan(eye, dir, maxDist) {
    const g = this.g;
    let best = g.targets.raycast(eye, dir, maxDist);
    for (const r of g.foes) {
      const h = r.raycast(eye, dir, best ? best.distance : maxDist);
      if (h) best = h;
    }
    if (g.drones.list.length) best = g.drones.raycast(eye, dir, best ? best.distance : maxDist) || best;
    if (g.flight.reach) best = g.flight.raycast(eye, dir, best ? best.distance : maxDist) || best;
    if (g.heli.reach) best = g.heli.raycast(eye, dir, best ? best.distance : maxDist) || best;
    return best;
  }

  /** Schaden eines Treffers vor Weste und Helm: Zone und Entfernung */
  _rawDamage(def, hit, base = def.damage) {
    const zone = hit.zone === 'head' ? def.headMul : hit.zone === 'legs' ? DUEL.legMul : 1;
    return base * zone * Math.pow(def.rangeMod, hit.distance / 10);
  }

  // maxRange: so weit (sonst weiter, solange ein feindliches Fluggerät in der Luft ist)
  _trace(eye, dir, def, ends, maxRange = null) {
    const range = maxRange ?? Math.max(MAX_RANGE, this.g.flight.reach, this.g.heli.reach);
    const world = this.g.physics.raycast(eye, dir, range);
    const worldDist = world ? world.distance : range;
    const hit = this._hitscan(eye, dir, worldDist);
    if (hit) {
      if (hit.drone) this._hitDrone(hit, def, def.damage);
      else if (hit.plane) this._hitPlane(hit, def, def.damage * Math.pow(def.rangeMod, Math.min(hit.distance, NUKE.falloff) / 10));
      else if (hit.remote) this._hitRemote(hit, def, this._rawDamage(def, hit));
      else if (hit.zone) this._damageTarget(hit, def, this._rawDamage(def, hit));
      else {
        this.g.effects.impact(hit.point, hit.normal, 'metal');
        this.g.audio.play('impact', { position: hit.point, surface: 'metal' });
      }
      ends.push(shotEnd(hit.point));
      return _end.copy(hit.point);
    }
    _end.copy(eye).addScaledVector(dir, worldDist);
    if (world) {
      this.g.effects.impact(_end, world.normal, world.surface);
      if (world.cover) this.g.covers.hit(world.cover, def.damage);
      this.g.audio.play('impact', { position: _end, surface: world.surface, volume: 0.8 });
    }
    ends.push(shotEnd(_end, world?.surface, world?.normal));
    return _end;
  }

  // Schrot: jede Kugel einzeln verfolgen, Schaden pro Ziel zusammenzählen (ein Treffer, ein Klang)
  _firePellets(eye, aim, def, ends) {
    const cone = this.pelletCone(def) / 1000;
    _right.set(aim.z, 0, -aim.x).normalize();
    if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0);
    _up.crossVectors(_right, aim).normalize();
    const hits = new Map();
    // an jedem Gegner pro Zone zusammenzählen, weil Weste und Helm je Zone anders schützen
    const remotes = new Map();
    // an einer Spähdrohne und am Bomber alles zusammen
    const flying = new Map();
    let firstImpact = null;
    for (let i = 0; i < def.pellets; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = cone * Math.sqrt(Math.random());
      _pdir.copy(aim).addScaledVector(_right, Math.cos(a) * r).addScaledVector(_up, Math.sin(a) * r).normalize();
      const world = this.g.physics.raycast(eye, _pdir, MAX_RANGE);
      const worldDist = world ? world.distance : MAX_RANGE;
      const hit = this._hitscan(eye, _pdir, worldDist);
      if (hit?.drone || hit?.plane) {
        const key = hit.drone || hit.who;
        const f = flying.get(key) || { hit, damage: 0 };
        f.damage += def.damage * Math.pow(def.rangeMod, hit.distance / 10);
        flying.set(key, f);
        ends.push(shotEnd(hit.point));
      } else if (hit?.remote) {
        let rh = remotes.get(hit.who);
        if (!rh) {
          rh = { head: 0, body: 0, legs: 0, point: hit.point.clone() };
          remotes.set(hit.who, rh);
        }
        rh[hit.zone] += this._rawDamage(def, hit);
        if (!hit.who.protected) this.g.effects.bloodHit(hit.point, hit.normal, hit.zone === 'head');
        ends.push(shotEnd(hit.point));
      } else if (hit) {
        const head = hit.zone === 'head';
        this.g.effects.targetHit(hit.point, hit.normal, head);
        ends.push(shotEnd(hit.point));
        if (!hit.zone) continue;
        let h = hits.get(hit.target);
        if (!h) {
          h = { target: hit.target, damage: 0, head: false, point: hit.point.clone() };
          hits.set(hit.target, h);
        }
        h.damage += this._rawDamage(def, hit);
        if (head) h.head = true;
      } else if (world) {
        const point = eye.clone().addScaledVector(_pdir, worldDist);
        this.g.effects.impact(point, world.normal, world.surface);
        if (world.cover) this.g.covers.hit(world.cover, def.damage);
        ends.push(shotEnd(point, world.surface, world.normal));
        if (!firstImpact) firstImpact = { point, surface: world.surface };
      }
    }
    if (firstImpact) this.g.audio.play('impact', { position: firstImpact.point, surface: firstImpact.surface });
    for (const f of flying.values()) {
      if (f.hit.drone) this._hitDrone(f.hit, def, f.damage);
      else this._hitPlane(f.hit, def, f.damage);
    }
    for (const h of hits.values()) {
      const res = this.g.targets.damage(h.target, Math.round(h.damage));
      this.g.audio.play(h.head ? 'dingHead' : 'ding', { position: h.point });
      if (h.head) this._headSound(res.killed);
      this.g.hud.hitmarker(h.head, res.killed);
      this.g.hud.damageNumber(h.point, res.damage, h.head);
      this.g.match.onHit(res.damage, h.head);
      if (res.killed) this.g.match.onKill(def, h.head);
    }
    if (remotes.size) {
      let head = false, shielded = true;
      for (const [r, rh] of remotes) {
        if (rh.head > 0) head = true;
        if (!r.protected) shielded = false;
      }
      if (shielded) {
        this.g.audio.play('shield');
        this.g.hud.hitmarker(false, false, true);
      } else {
        this.g.audio.play(head ? 'hitHead' : 'hitBody');
        this.g.hud.hitmarker(head, false);
      }
      this.g.match.onHit(0, head);
      for (const [r, rh] of remotes) {
        for (const zone of ['head', 'body', 'legs']) {
          if (rh[zone] > 0) this.g.match.sendHit?.(rh[zone], zone, def, rh.point, r);
        }
      }
    }
  }

  // Treffer an einer feindlichen Spähdrohne: zählt sofort, die anderen bekommen ihn gemeldet
  _hitDrone(hit, def, raw) {
    const g = this.g;
    const damage = Math.max(1, Math.round(raw));
    const d = hit.drone;
    g.effects.impact(hit.point, hit.normal, 'metal', false);
    g.audio.play('hitBody');
    g.hud.hitmarker(false, d.hp <= damage);
    g.hud.damageNumber(hit.point, Math.min(damage, Math.ceil(d.hp)), false);
    g.match.onHit(0, false);
    g.match.droneHit?.(d, damage);
    g.drones.damage(d.owner, d.seed, damage, g.myKey);
  }

  // Treffer an einem feindlichen Bomber: den Schaden zieht sein Pilot ab und meldet ihn zurück
  _hitPlane(hit, def, raw) {
    const g = this.g;
    g.effects.impact(hit.point, hit.normal, 'metal', false);
    g.audio.play('hitBody');
    g.hud.hitmarker(false, false);
    g.match.onHit(0, false);
    g.match.sendHit?.(Math.max(1, raw), 'plane', def, hit.point, hit.who);
  }

  // Treffer am Gegner: sofort Rückmeldung, den Schaden rechnet sein Spiel aus.
  // Hat er Spawn-Schutz, gibt es eine blaue Markierung statt Blut (sein Spiel ignoriert den Treffer).
  _hitRemote(hit, def, raw) {
    const head = hit.zone === 'head';
    if (hit.who.protected) {
      this.g.audio.play('shield');
      this.g.hud.hitmarker(false, false, true);
    } else {
      this.g.effects.bloodHit(hit.point, hit.normal, head);
      this.g.audio.play(head ? 'hitHead' : 'hitBody');
      this.g.hud.hitmarker(head, false);
    }
    this.g.match.onHit(0, head);
    this.g.match.sendHit?.(raw, hit.zone, def, hit.point, hit.who);
  }

  // Kopftreffer auf ein Klappziel klingt wie einer am Gegner, umgelegt dazu der Abschuss-Klang
  _headSound(killed) {
    this.g.audio.play('hitHead');
    if (killed) this.g.audio.play('headshotKill', { delay: 0.05 });
  }

  _damageTarget(hit, def, raw) {
    const head = hit.zone === 'head';
    const res = this.g.targets.damage(hit.target, Math.round(raw));
    this.g.effects.targetHit(hit.point, hit.normal, head);
    this.g.audio.play(head ? 'dingHead' : 'ding', { position: hit.point });
    if (head) this._headSound(res.killed);
    this.g.hud.hitmarker(head, res.killed);
    this.g.hud.damageNumber(hit.point, res.damage, head);
    this.g.match.onHit(res.damage, head);
    if (res.killed) this.g.match.onKill(def, head);
  }

  // ---------- Messer ----------
  _tickKnife(input) {
    const def = this.def;
    if (this.pendingKnife && this.time >= this.pendingKnife.at) {
      this._knifeHit(this.pendingKnife.attack);
      this.pendingKnife = null;
    }
    if (this.drawTimer > 0 || this.time < this.nextFire) return;
    let attack = null, kind = null;
    if (input.alt) { attack = def.stab; kind = 'stab'; }
    else if (input.fire || this.shotBuffer > 0) { attack = def.slash; kind = 'slash'; }
    if (!attack) return;
    this.shotBuffer = 0;
    this.nextFire = this.time + attack.rate;
    this.pendingKnife = { at: this.time + (kind === 'stab' ? 0.16 : 0.08), attack };
    this.g.viewmodel.knife(kind);
    this.g.audio.play('swing');
    this.g.match.swingFx?.();
    this.g.match.onAttack?.();
    this.g.match.onShot();
  }

  _knifeHit(attack) {
    const p = this.g.player;
    p.eyePosition(_eye);
    let best = null;
    for (const off of [0, -4, 4, -8, 8]) {
      dirFromAngles(_dir, p.pitch, p.yaw + off * DEG);
      const world = this.g.physics.raycast(_eye, _dir, attack.range);
      const limit = world ? world.distance : attack.range;
      const t = this._hitscan(_eye, _dir, limit);
      if (t && t.zone && !t.plane) { best = { t }; break; }
      if (!best && world) best = { world, point: _eye.clone().addScaledVector(_dir, world.distance) };
    }
    if (!best) return;
    if (best.t?.remote) {
      // Messer: fester Schaden, egal wo (ein Treffer reicht)
      this._hitRemote(best.t, this.def, attack.damage);
      this.g.audio.play('knifeHit', { position: best.t.point });
    } else if (best.t) {
      const def = this.def;
      this._damageTarget(best.t, def, attack.damage);
      this.g.audio.play('knifeHit', { position: best.t.point });
    } else {
      this.g.effects.knifeSpark(best.point, best.world.normal);
      this.g.audio.play('impact', { position: best.point, surface: best.world.surface });
    }
  }

  // ---------- Heilitems und Schutzplatten (Battle Royale, ITEMS in config.js) ----------
  /** warum das Stück gerade nichts bringt (oder null) */
  _useless(def) {
    const p = this.g.player;
    if (def.use === 'cover') return this.g.covers.place(p) ? null : 'Hier ist kein Platz für die Deckung';
    if (def.use === 'armor') return p.armor >= ARMOR.points ? 'Die Weste ist schon voll' : null;
    if (p.health >= 100) return 'Lebenspunkte sind schon voll';
    if (p.health >= def.max) return `Ein ${def.short} heilt nur bis ${def.max} Lebenspunkte`;
    return null;
  }

  // Linke Maustaste (am Handy der Feuerknopf) drücken und halten, bis der Balken voll ist
  _tickUse(dt, input, w, blocked) {
    const def = w.def;
    const u = this.using;
    if (!u) {
      const pressed = input.firePressed || (this.shotBuffer > 0 && input.fire);
      if (!pressed || blocked || this.sprintBlock || this.drawTimer > 0) return;
      this.shotBuffer = 0;
      const why = this._useless(def);
      if (why) {
        this.g.audio.play('deny');
        this.g.hud.useNote(why);
        return;
      }
      this.using = { def, t: 0 };
      this.g.viewmodel.setUse(0);
      this.g.audio.play(def.use === 'heal' ? 'healStart' : 'plateStart');
      return;
    }
    // loslassen oder etwas anderes (Pause, Fahrzeug …) bricht ab
    if (!input.fire || blocked) {
      this.using = null;
      this.g.viewmodel.setUse(null);
      return;
    }
    u.t += dt;
    this.g.viewmodel.setUse(Math.min(1, u.t / def.time));
    if (u.t >= def.time) this._used(w);
  }

  _used(w) {
    const def = w.def;
    const p = this.g.player;
    const inv = this.inv;
    if (def.use === 'cover' && !this.g.covers.build(p)) {
      // inzwischen steht etwas im Weg: behalten, der Hinweis sagt warum
      this.using = null;
      this.holdFire = true;
      this.g.viewmodel.setUse(null);
      this.g.audio.play('deny');
      this.g.hud.useNote(this._useless(def) || '');
      return;
    }
    if (def.use === 'armor') p.armor = Math.min(ARMOR.points, p.armor + def.armor);
    else if (def.use === 'heal') p.health = Math.max(p.health, Math.min(def.max, p.health + def.heal));
    this.g.audio.play(def.use === 'cover' ? 'coverUp' : def.use === 'armor' ? 'plateIn' : 'healDone');
    this.using = null;
    this.g.viewmodel.setUse(null);
    if ((w.count ?? 1) > 1) w.count--;
    else inv.remove(inv.current);
    // wie nach einem Wurf: das nächste vom Stapel bleibt in der Hand, sonst zurück zur Waffe
    if (inv.active) this.g.hud.onWeaponChange();
    else this.equip(inv.slots[inv.last] ? inv.last : inv.bestSlot(), true);
    // die Taste ist noch gedrückt: nicht gleich schießen
    this.holdFire = true;
  }

  // ---------- Granaten ----------
  _tickGrenade(dt, input, w) {
    if (this.throwTimer > 0 || this.drawTimer > 0) return;
    if (!this.grenade) {
      if (input.firePressed || input.altPressed || (this.shotBuffer > 0 && (input.fire || input.alt))) {
        this.shotBuffer = 0;
        this.grenade = { t: 0, lob: !input.fire, both: input.fire && input.alt };
        this.g.viewmodel.grenadePull();
        this.g.audio.play('pin');
      }
      return;
    }
    const gr = this.grenade;
    gr.t += dt;
    if (input.fire && input.alt) gr.both = true;
    if (!input.fire && !input.alt && gr.t >= 0.35) {
      this._throw(w, gr.both ? 'medium' : gr.lob ? 'lob' : 'full');
    }
  }

  _throw(w, mode) {
    const p = this.g.player;
    p.eyePosition(_eye);
    let pitchDeg = p.pitch / DEG;
    pitchDeg += (10 * (90 - Math.abs(pitchDeg))) / 90;
    dirFromAngles(_dir, pitchDeg * DEG, p.yaw);
    const speed = mode === 'full' ? GRENADES.throwSpeed : mode === 'lob' ? GRENADES.lobSpeed : (GRENADES.throwSpeed + GRENADES.lobSpeed) / 2;
    _vel.copy(_dir).multiplyScalar(speed).add(p.vel);
    if (mode === 'lob') _vel.y += 1.5;
    const wall = this.g.physics.raycast(_eye, _dir, 0.4);
    const start = _eye.clone().addScaledVector(_dir, wall ? Math.max(0, wall.distance - 0.12) : 0.35);
    start.y -= mode === 'lob' ? 0.35 : 0.05;
    const id = this.g.grenades.throw(w.def.grenade, start, _vel);
    this.g.match.nadeFx?.(id, w.def.grenade, start, _vel);
    this.g.match.onAttack?.();
    this.g.viewmodel.grenadeThrow();
    this.g.audio.play('throw');
    if ((w.count ?? 1) > 1) w.count--;
    else this.inv.remove(this.inv.current);
    this.grenade = null;
    this.throwTimer = 0.4;
    this.g.match.onGrenade();
    this.g.hud.onWeaponChange();
  }
}
