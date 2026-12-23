import * as THREE from 'three';
import { MOVE, PLAYER } from '../config.js';
import { GROUP, STATIC, groups } from '../engine/physics.js';

const JUMP_VEL = Math.sqrt(2 * MOVE.gravity * MOVE.jumpHeight);
const DUCK_DELTA = MOVE.standHeight - MOVE.crouchHeight;
// Bewegung stößt an Welt, Rampen und den Gegner; Granaten des Gegners prallen vom Körper ab
const PLAYER_GROUPS = groups(GROUP.PLAYER, GROUP.WORLD | GROUP.CLIP | GROUP.OTHER | GROUP.TANK);
const BODY_GROUPS = groups(GROUP.PLAYER, GROUP.WORLD | GROUP.CLIP | GROUP.OTHER | GROUP.GRENADE);
// KI-Gegner: gehört zur Gruppe des Gegners, stößt an Welt und Spieler (nicht an die eigene Figur)
const BOT_MOVE_GROUPS = groups(GROUP.OTHER, GROUP.WORLD | GROUP.CLIP | GROUP.PLAYER | GROUP.TANK);
const BOT_BODY_GROUPS = groups(GROUP.OTHER, GROUP.WORLD | GROUP.CLIP | GROUP.PLAYER | GROUP.GRENADE);
const DOWN = { x: 0, y: -1, z: 0 };

const _wish = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();

/** Zusatz zur Trefferantwort (ack): a = 1, wenn die Weste etwas abfing, 2, wenn sie dabei zerbrach */
export const vestInfo = (body, dealt) => (dealt > 0 && body.armorHit > 0 ? { a: body.armorBroke ? 2 : 1 } : null);

// Bewegung nach dem Vorbild der Source-Engine: Beschleunigung, Reibung, Luftsteuerung.
export class Player {
  /** opts.bot: Körper eines KI-Gegners (andere Kollisionsgruppe) */
  constructor(physics, audio, opts = {}) {
    this.physics = physics;
    this.audio = audio;
    const R = physics.R;
    this.radius = MOVE.radius;
    this.halfStand = (MOVE.standHeight - 2 * this.radius) / 2;
    this.halfCrouch = (MOVE.crouchHeight - 2 * this.radius) / 2;
    this.moveGroups = opts.bot ? BOT_MOVE_GROUPS : PLAYER_GROUPS;
    this.collider = physics.world.createCollider(
      R.ColliderDesc.capsule(this.halfStand, this.radius).setCollisionGroups(opts.bot ? BOT_BODY_GROUPS : BODY_GROUPS),
    );
    const c = physics.world.createCharacterController(0.02);
    c.disableAutostep();
    c.enableSnapToGround(0.35);
    c.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    c.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    c.setSlideEnabled(true);
    c.setApplyImpulsesToDynamicBodies(false);
    this.controller = c;
    this.standShape = new R.Capsule(this.halfStand, this.radius - 0.02);
    this.duckShape = new R.Capsule(this.halfCrouch, this.radius - 0.03);
    // Hochziehen an Kanten: nur Menschen, das Wegenetz der KI kennt es nicht
    this.climbs = !opts.bot;
    this.mantle = null;
    this.mantleAmount = 0;
    // Höhe, in der man zuletzt stand (so hoch darüber darf eine Kante liegen)
    this.standY = 0;

    this.feet = new THREE.Vector3();
    this.prevFeet = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.ducked = false;
    this.duckAmount = 0;
    this.jumpBuffer = 0;
    this.stepDist = 0;
    this.landImpact = 0;
    this.maxSpeed = 5.5;
    // Sprinten: Tempo kommt von der Waffe, gesperrt beim Schießen, Zielen und Nachladen
    this.sprintSpeed = 7;
    this.sprintBlocked = false;
    // nach Schuss oder Zielen im Sprint: erst Shift loslassen, dann geht es wieder
    this.sprintSuppressed = false;
    this.sprinting = false;
    // Rutschen (beim Sprinten ducken): Restzeit, Pause bis zum nächsten, Ducken-Taste vom letzten Takt,
    // slideAmount 0..1 weich für Kamera-Neigung
    this.sliding = false;
    this.slideLeft = 0;
    this.slideCool = 0;
    this.slideAmount = 0;
    this.crouchWasDown = false;
    this.frozen = false;
    // beim Legen und Entschärfen der Bombe und beim Zielen für den Luftschlag: stillstehen, Waffe unten
    this.busy = false;
    this.health = PLAYER.health;
    this.armor = 0;
    this.helmet = false;
    this.alive = true;
  }

  spawn(pos, yaw) {
    // zählt die Leben mit (z. B. Munitionskisten: nach jedem Neustart wieder alle voll)
    this.spawns = (this.spawns || 0) + 1;
    this.feet.copy(pos);
    this.prevFeet.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.ducked = false;
    this.duckAmount = 0;
    this.collider.setHalfHeight(this.halfStand);
    this.onGround = true;
    this.alive = true;
    this.sprinting = false;
    this.sliding = false;
    this.slideLeft = this.slideCool = this.slideAmount = 0;
    this.busy = false;
    this.landImpact = 0;
    this.mantle = null;
    this.mantleAmount = 0;
    this.standY = pos.y;
    this._syncCollider();
  }

  get half() {
    return this.ducked ? this.halfCrouch : this.halfStand;
  }

  get eyeHeight() {
    return MOVE.eyeStand + (MOVE.eyeCrouch - MOVE.eyeStand) * this.duckAmount;
  }

  get horizontalSpeed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  eyePosition(out, alpha = 1) {
    out.lerpVectors(this.prevFeet, this.feet, alpha);
    out.y += this.eyeHeight;
    return out;
  }

  forward(out) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  _syncCollider() {
    this.collider.setTranslation({ x: this.feet.x, y: this.feet.y + this.radius + this.half, z: this.feet.z });
  }

  // Platz zum Aufstehen: geprüft gegen dasselbe wie die Bewegung (Welt, Rampen, Gegner). Die sichtbaren
  // Treppenstufen zählen nicht: Man läuft auf der Rampe darüber, ihre Kanten ragen ein paar Zentimeter
  // hindurch, und geduckt auf der Treppe kam man sonst nur per Sprung wieder hoch
  _standFree(feetY) {
    return !this.physics.overlaps(this.standShape, {
      x: this.feet.x, y: feetY + this.radius + this.halfStand + 0.01, z: this.feet.z,
    }, this.moveGroups);
  }

  _duck() {
    this.ducked = true;
    this.collider.setHalfHeight(this.halfCrouch);
    if (!this.onGround) {
      // in der Luft werden die Beine angezogen, der Kopf bleibt stehen
      this.feet.y += DUCK_DELTA;
      this.prevFeet.y += DUCK_DELTA;
      this.duckAmount = 1;
    }
    this._syncCollider();
  }

  _tryUnduck() {
    if (!this.onGround && this._standFree(this.feet.y - DUCK_DELTA)) {
      this.feet.y -= DUCK_DELTA;
      this.prevFeet.y -= DUCK_DELTA;
      this.duckAmount = 0;
    } else if (!this._standFree(this.feet.y)) {
      return;
    }
    this.ducked = false;
    this.collider.setHalfHeight(this.halfStand);
    this._syncCollider();
  }

  /**
   * Kante direkt vor einem, min bis max über den Füßen, mit Platz darüber und dahinter? Dann hochziehen (über
   * schmale Mauern hinweg). Gibt true zurück, wenn es losgeht.
   */
  _tryMantle(min, max) {
    if (max <= min) return false;
    const p = this.feet;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const top = p.y + max + 0.05;
    // von oben auf die Kante, bei schmalen Hindernissen (Zaun, mobile Deckung) dicht davor noch einmal; steckt der
    // Strahl schon in der Wand, ist sie zu hoch
    let reach = 0, down = null;
    for (const o of [0.3, 0.07]) {
      reach = this.radius + o;
      down = this.physics.raycast({ x: p.x + fx * reach, y: top, z: p.z + fz * reach }, DOWN, max - min + 0.05, STATIC);
      if (down) break;
    }
    if (!down || down.distance < 0.01 || down.normal.y < 0.7) return false;
    const y = top - down.distance;
    // davor muss wirklich etwas stehen (kein Vordach, unter dem man durchläuft)
    const front = this.physics.raycast({ x: p.x, y: y - 0.12, z: p.z }, { x: fx, y: 0, z: fz }, reach + 0.05, STATIC);
    if (!front || Math.abs(front.normal.y) > 0.5) return false;
    // nur wer ungefähr gerade davor steht
    if (-(front.normal.x * fx + front.normal.z * fz) < 0.5) return false;
    const mid = this.radius + this.halfCrouch + 0.04;
    const free = (x, z) => !this.physics.overlaps(this.duckShape, { x, y: y + mid, z }, this.moveGroups);
    if (!free(p.x, p.z)) return false;
    for (const d of [0.72, 0.5]) {
      const x = p.x + fx * d, z = p.z + fz * d;
      if (!free(x, z)) continue;
      const h = y - p.y;
      this.mantle = { t: 0, dur: 0.24 + 0.15 * h, x0: p.x, y0: p.y, z0: p.z, x, y: y + 0.02, z, fx, fz };
      this.sliding = false;
      this.jumpBuffer = 0;
      this.sprinting = false;
      this.audio.play('mantle', { position: p, surface: down.surface });
      return true;
    }
    return false;
  }

  /** hochziehen: erst die Arme, dann über die Kante; danach steht man oben (geduckt, wenn die Decke niedrig ist) */
  _tickMantle(dt, still) {
    const m = this.mantle;
    m.t = Math.min(1, m.t + dt / m.dur);
    const up = Math.min(1, m.t / 0.72);
    const over = Math.max(0, (m.t - 0.5) / 0.5);
    const e = (k) => k * k * (3 - 2 * k);
    this.feet.set(m.x0 + (m.x - m.x0) * e(over), m.y0 + (m.y - m.y0) * e(up), m.z0 + (m.z - m.z0) * e(over));
    this.vel.set(0, 0, 0);
    this.mantleAmount += (1 - this.mantleAmount) * Math.min(1, dt * 14);
    if (m.t >= 1) {
      this.mantle = null;
      this.standY = this.feet.y;
      this.onGround = true;
      if (!this.ducked && !this._standFree(this.feet.y)) this._duck();
      if (!still) this.vel.set(m.fx * this.maxSpeed * 0.7, 0, m.fz * this.maxSpeed * 0.7);
    }
    this._syncCollider();
  }

  _endSlide() {
    this.sliding = false;
    this.slideLeft = 0;
    this.slideCool = MOVE.slideCooldown;
  }

  _friction(dt) {
    const speed = this.horizontalSpeed;
    if (speed < 0.01) {
      this.vel.x = this.vel.z = 0;
      return;
    }
    const control = Math.max(speed, MOVE.stopSpeed);
    const drop = control * MOVE.friction * dt;
    const k = Math.max(speed - drop, 0) / speed;
    this.vel.x *= k;
    this.vel.z *= k;
  }

  _accelerate(wishdir, wishspeed, accel, dt, cap = Infinity) {
    const capped = Math.min(wishspeed, cap);
    const current = this.vel.x * wishdir.x + this.vel.z * wishdir.z;
    const add = capped - current;
    if (add <= 0) return;
    const step = Math.min(accel * dt * wishspeed, add);
    this.vel.x += step * wishdir.x;
    this.vel.z += step * wishdir.z;
  }

  tick(dt, input) {
    this.prevFeet.copy(this.feet);
    if (!this.alive) return;

    const walk = input.isDown('walk');
    const still = this.frozen || this.busy;
    let f = 0, s = 0;
    if (!still) {
      // Tastatur und Stick (Touch) zusammen; der Stick liefert Zwischenwerte
      f = (input.isDown('forward') ? 1 : 0) - (input.isDown('back') ? 1 : 0) + input.moveY;
      s = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0) + input.moveX;
      if (input.consume('jump')) this.jumpBuffer = 0.12;
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    if (this.mantle) {
      this._tickMantle(dt, still);
      return;
    }
    this.mantleAmount *= Math.exp(-dt * 9);

    const wantDuck = input.isDown('crouch');
    this.slideCool = Math.max(0, this.slideCool - dt);
    // Rutschen: Ducken neu gedrückt, während man (im letzten Takt) am Boden sprintet
    if (wantDuck && !this.crouchWasDown && this.sprinting && this.onGround && !still && this.slideCool <= 0
      && this.horizontalSpeed > this.maxSpeed * 0.9) {
      const sp = this.horizontalSpeed;
      const k = Math.min(MOVE.slideMax, sp * MOVE.slideBoost) / sp;
      this.vel.x *= k;
      this.vel.z *= k;
      this.sliding = true;
      this.slideLeft = MOVE.slideTime;
      this.audio.play('slide', { position: this.feet });
    }
    this.crouchWasDown = wantDuck;
    // Taste los oder festgehalten (Bombe, Luftschlag): Rutschen vorbei
    if (this.sliding && (!wantDuck || still)) this._endSlide();
    if (wantDuck && !this.ducked) this._duck();
    else if (!wantDuck && this.ducked) this._tryUnduck();
    const duckTarget = this.ducked ? 1 : 0;
    const rate = dt / MOVE.duckTime;
    this.duckAmount += Math.max(-rate, Math.min(rate, duckTarget - this.duckAmount));

    // Sprinten nur vorwärts und im Stehen; in der Luft läuft ein Sprint weiter, beginnt aber nicht
    if (!input.isDown('sprint')) this.sprintSuppressed = false;
    const wantSprint = !still && input.isDown('sprint') && f > 0 && !this.ducked && !walk
      && !this.sprintBlocked && !this.sprintSuppressed;
    this.sprinting = wantSprint && (this.onGround || this.sprinting);

    let maxSpeed = this.maxSpeed;
    if (this.sprinting) maxSpeed = this.sprintSpeed;
    else if (this.ducked) maxSpeed *= MOVE.crouchMul;
    else if (walk) maxSpeed *= MOVE.walkMul;

    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _wish.set(0, 0, 0).addScaledVector(_fwd, f).addScaledVector(_right, s);
    // Tasten geben volles Tempo, ein halb gedrückter Stick nur halbes (und damit leise Schritte)
    const amount = Math.min(1, _wish.length());
    if (amount > 0) _wish.normalize();
    const wishspeed = maxSpeed * amount;

    if (this.climbs && !still && f > 0 && !this.ducked) {
      if (this.onGround) {
        if (this.jumpBuffer > 0 && this._tryMantle(MOVE.mantleMin, MOVE.mantleMax)) return;
      } else if (this.vel.y < 3 && input.isDown('jump')
        && this._tryMantle(0.3, Math.min(1.6, this.standY + MOVE.mantleMax - this.feet.y))) return;
    }
    if (this.onGround && this.jumpBuffer > 0) {
      this.vel.y = JUMP_VEL;
      this.onGround = false;
      this.jumpBuffer = 0;
      // Sprung aus dem Rutschen behält den Schwung
      if (this.sliding) this._endSlide();
    }
    if (this.onGround) {
      if (this.sliding) {
        // beim Rutschen keine Reibung und keine Lenkung, nur gleichmäßiges Abbremsen
        const k = Math.exp(-MOVE.slideDrag * dt);
        this.vel.x *= k;
        this.vel.z *= k;
      } else {
        this._friction(dt);
        this._accelerate(_wish, wishspeed, MOVE.accelerate, dt);
      }
      this.vel.y = -1.5;
    } else {
      this._accelerate(_wish, wishspeed, MOVE.airAccelerate, dt, MOVE.airWishCap);
      this.vel.y -= MOVE.gravity * dt;
    }
    if (still && this.onGround) this.vel.x = this.vel.z = 0;

    // Zwei Durchgänge: erst waagerecht, dann senkrecht. In einem gemeinsamen Durchgang
    // wertet Rapier den Bodenkontakt sonst sporadisch als Hindernis und bremst den Spieler.
    const c = this.controller;
    this._move(this.vel.x * dt, 0, this.vel.z * dt);
    this._clipAgainstWalls();

    const dy = this.vel.y * dt;
    const mv = this._move(0, dy, 0);
    const grounded = c.computedGrounded();
    if (this.vel.y > 0 && mv.y < dy - 1e-4) this.vel.y = 0;

    const wasGround = this.onGround;
    this.onGround = grounded && this.vel.y <= 0.01;
    if (this.onGround) this.standY = this.feet.y;
    if (this.onGround && !wasGround) {
      const fall = -this.vel.y;
      if (fall > 4) {
        this.landImpact = Math.min(1, fall / 12);
        this.audio.play('land', { position: this.feet, volume: Math.min(1, fall / 10) });
      }
    }

    // Rutschen endet nach slideTime, an einer Wand (Tempo weg) oder über einer Kante
    if (this.sliding) {
      this.slideLeft -= dt;
      if (this.slideLeft <= 0 || !this.onGround || this.horizontalSpeed < MOVE.slideEnd) this._endSlide();
    }
    this.slideAmount += ((this.sliding ? 1 : 0) - this.slideAmount) * Math.min(1, dt * 10);

    // Schritte sind nur beim Rennen hörbar, Schleichen (Shift) und Ducken sind leise
    const speed = this.horizontalSpeed;
    if (this.onGround && speed > this.maxSpeed * 0.6 && !this.ducked) {
      this.stepDist += speed * dt;
      if (this.stepDist > 2.0) {
        this.stepDist = 0;
        const hit = this.physics.raycast({ x: this.feet.x, y: this.feet.y + 0.2, z: this.feet.z }, DOWN, 0.6);
        this.audio.play('step', { position: this.feet, surface: hit?.surface || 'sand', volume: this.sprinting ? 1.3 : 1 });
      }
    }
    this.landImpact = Math.max(0, this.landImpact - dt * 3);
  }

  // Wie ClipVelocity in Source: nur an Wänden den Anteil in die Wand hinein entfernen,
  // an begehbaren Hängen (Rampe) bleibt das Tempo erhalten.
  _clipAgainstWalls() {
    const c = this.controller;
    for (let i = 0; i < c.numComputedCollisions(); i++) {
      const n = c.computedCollision(i)?.normal1;
      if (!n || Math.abs(n.y) >= 0.7) continue;
      let nx = n.x, nz = n.z;
      const len = Math.hypot(nx, nz);
      if (len < 1e-4) continue;
      nx /= len;
      nz /= len;
      let d = this.vel.x * nx + this.vel.z * nz;
      if (d > 0) {
        nx = -nx;
        nz = -nz;
        d = -d;
      }
      this.vel.x -= nx * d;
      this.vel.z -= nz * d;
    }
  }

  _move(x, y, z) {
    this.controller.computeColliderMovement(this.collider, { x, y, z }, undefined, this.moveGroups);
    const m = this.controller.computedMovement();
    this.feet.x += m.x;
    this.feet.y += m.y;
    this.feet.z += m.z;
    this._syncCollider();
    return { x: m.x, y: m.y, z: m.z };
  }

  /** Körper aus der Physik nehmen (KI-Gegner wird nicht mehr gebraucht) */
  dispose() {
    this.physics.world.removeCharacterController(this.controller);
    this.physics.world.removeCollider(this.collider, false);
  }

  // Weste schützt den Körper, den Kopf nur mit Helm, die Beine nie (wie in CS)
  applyDamage(amount, { armorPen = 0.5, head = false, legs = false } = {}) {
    // was die Weste beim letzten Treffer abbekam und ob sie dabei zerbrach (Rückmeldung an den Schützen)
    this.armorHit = 0;
    this.armorBroke = false;
    if (!this.alive) return 0;
    let dmg = amount;
    if (this.armor > 0 && !legs && (!head || this.helmet)) {
      let healthDmg = dmg * armorPen;
      let armorDmg = (dmg - healthDmg) * 0.5;
      if (armorDmg > this.armor) {
        armorDmg = this.armor;
        healthDmg = dmg - armorDmg * 2;
      }
      this.armorHit = Math.round(armorDmg);
      this.armor = Math.max(0, Math.round(this.armor - armorDmg));
      this.armorBroke = this.armor <= 0;
      dmg = healthDmg;
    }
    // zurück kommt nur, was wirklich abgezogen wurde (kein Überschuss beim letzten Treffer)
    dmg = Math.min(this.health, Math.max(0, Math.round(dmg)));
    this.health -= dmg;
    if (this.health <= 0) this.alive = false;
    return dmg;
  }
}
