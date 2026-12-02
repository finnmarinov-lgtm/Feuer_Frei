import * as THREE from 'three';

// Umsehen in der Luftansicht (Wunsch von Finn, 02.12.2026): Im Bomber, beim Fall der Bombe und bei der
// Explosion die Ducken-Taste (C) halten, dann dreht die Maus (am Handy: Wischen) die Kamera um Bomber,
// Bombe oder Pilz statt zu lenken. Lässt man los, schwenkt die Kamera langsam in die alte Sicht zurück.

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);
const _off = new THREE.Vector3();
const _tgt = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Hinweis mit der eigenen Taste (am Handy gibt es kein Umsehen: leer) */
export function lookHint(input) {
  return input.touch ? '' : `${input.label('crouch', 'KeyC')} halten und Maus bewegen: umsehen`;
}

export class FreeLook {
  /** ground(x, z): Höhe des Bodens, damit die Kamera beim Herumdrehen nicht darin verschwindet */
  constructor(ground = () => 0) {
    this.yaw = 0;
    this.pitch = 0;
    this.held = false;
    this.ground = ground;
  }

  reset() {
    this.yaw = this.pitch = 0;
    this.held = false;
  }

  /** Maus (Zähler) und Wischen (Grad) drehen die Kamera; wie beim Umsehen zu Fuß */
  turn(mouse, look, sensitivity) {
    const k = sensitivity * 0.022 * DEG;
    this.yaw = wrap(this.yaw - mouse.x * k - look.x * DEG);
    this.pitch = Math.max(-1.15, Math.min(1.15, this.pitch - mouse.y * k - look.y * DEG));
  }

  /** Taste los: zurück in die normale Sicht (auf dem kürzeren Weg) */
  relax(dt) {
    if (this.held) return;
    const k = Math.exp(-dt * 2.6);
    this.yaw = Math.abs(this.yaw) < 1e-3 ? 0 : wrap(this.yaw) * k;
    this.pitch = Math.abs(this.pitch) < 1e-3 ? 0 : this.pitch * k;
  }

  /** Kamera weicht gerade von der normalen Sicht ab */
  get active() {
    return this.held || this.yaw !== 0 || this.pitch !== 0;
  }

  /**
   * Kamera samt Blickpunkt um center drehen (center = Kamera selbst: nur der Blick dreht sich).
   * Davor stehen Position und Blickpunkt der normalen Sicht in cam.position und look; clearance: so weit
   * bleibt die Kamera mindestens über dem Boden.
   */
  apply(cam, center, look, clearance = null) {
    _off.subVectors(cam.position, center);
    _tgt.subVectors(look, center);
    _fwd.subVectors(look, cam.position).normalize();
    _right.crossVectors(_fwd, UP);
    if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0);
    _right.normalize();
    // erst hoch und runter (um die Querachse der Kamera), dann zur Seite (um die Senkrechte)
    _q.setFromAxisAngle(UP, this.yaw).multiply(_q2.setFromAxisAngle(_right, this.pitch));
    _off.applyQuaternion(_q);
    _tgt.applyQuaternion(_q).add(center);
    cam.position.copy(center).add(_off);
    if (clearance !== null) cam.position.y = Math.max(cam.position.y, this.ground(cam.position.x, cam.position.z) + clearance);
    cam.up.set(0, 1, 0);
    cam.lookAt(_tgt);
  }
}
