import * as THREE from 'three';
import { KILLERS, MOVE, ROCKETS, WEAPONS } from '../config.js';
import { sparkTexture } from '../effects/textures.js';
import { MAP } from '../world/map.js';
import { flugRakete } from './fassung.js';

// Raketen der Werfer Nashorn (fliegt geradeaus) und Habicht (Lenkrakete gegen Bomber und Spähdrohnen), dazu die
// Granate des Panzers (game/tank.js) und die Raketen des Kampfhubschraubers (game/heli.js, Typ 'hydra').
// Wie bei den Granaten rechnet nur das Spiel des Schützen Flug und Aufschlag aus; die anderen sehen eine
// Kopie mitfliegen und lassen sie explodieren, wenn seine Meldung kommt (remoteBoom). Den Schaden am
// eigenen Spieler rechnet dann jedes Spiel selbst aus (wie bei der Splittergranate).
// Seit 13.12.2026: Lenkraketen lassen sich von Täuschkörpern ablenken (game/flares.js, decoy), und die KI schießt
// mit der Fliegerfaust auf Kampfhubschrauber (ai/bot.js, Feld bot): Treffer und Explosion meldet dann sie.

const WEAPON = { gerade: 'nashorn', lenk: 'habicht', panzer: 'panzer', hydra: 'hubschrauber' };
const FORWARD = new THREE.Vector3(0, 0, -1);
const DOWN = { x: 0, y: -1, z: 0 };
// so weit draußen gibt es nichts mehr zu treffen (Meter von der Kartenmitte)
const FAR = 2600;

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _tp = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

/** Granate der Panzerkanone: kurzer Körper mit Spitze entlang -Z, hinten eine helle Leuchtspur */
function shellMesh() {
  const root = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a7a4a, roughness: 0.4, metalness: 0.6 });
  root.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 10).rotateX(Math.PI / 2), metal));
  root.add(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.3), metal));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sparkTexture(), color: 0xffc070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glow.name = 'Glow';
  glow.position.z = 0.25;
  glow.scale.setScalar(0.9);
  root.add(glow);
  root.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  return root;
}

/** Leuchten am Heck: auch von weitem gut zu sehen */
function heckLicht(z, groesse) {
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sparkTexture(), color: 0xffb35c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glow.name = 'Glow';
  glow.position.z = z;
  glow.scale.setScalar(groesse);
  return glow;
}

/** Rakete im Flug: Körper, Spitze und Leitwerk entlang -Z (Spitze vorne), hinten ein Leuchten */
function rocketMesh(type, models) {
  if (type === 'panzer') return shellMesh();
  const s = ROCKETS[type].size;
  const lenk = type === 'lenk';
  // Rakete des Kampfhubschraubers: schlank, hellgrau
  const hydra = type === 'hydra';
  // Nashorn und Habicht haben ihre Rakete im Modell des Werfers (weapons/fassung.js)
  const modell = flugRakete(models, WEAPON[type], s);
  if (modell) {
    const heck = new THREE.Box3().setFromObject(modell).max.z;
    modell.add(heckLicht(heck + 0.08 * s, 0.9 * s));
    return modell;
  }
  const root = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: lenk ? 0x59604f : hydra ? 0x8d918a : 0x4b5733, roughness: 0.55, metalness: 0.25 });
  const tip = new THREE.MeshStandardMaterial({ color: lenk ? 0x15181c : 0x5d6a3c, roughness: 0.4, metalness: 0.4 });
  const fin = new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.6, metalness: 0.5 });
  const r = (lenk || hydra ? 0.035 : 0.042) * s;
  const len = (lenk ? 0.95 : hydra ? 1.0 : 0.6) * s;
  root.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12).rotateX(Math.PI / 2), body));
  // Spitze: beim Nashorn ein dicker Gefechtskopf, beim Habicht ein Suchkopf
  const head = lenk
    ? new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0, -len / 2)
    : new THREE.CylinderGeometry(r * 0.25, r * 1.35, 0.26 * s, 12).rotateX(-Math.PI / 2).translate(0, 0, -len / 2 - 0.13 * s);
  root.add(new THREE.Mesh(head, tip));
  if (!lenk) root.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.35, r * 1.35, 0.12 * s, 12).rotateX(Math.PI / 2).translate(0, 0, -len / 2 + 0.02), tip));
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.07 * s, 0.11 * s), fin);
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    f.position.set(Math.cos(a) * (r + 0.03 * s), Math.sin(a) * (r + 0.03 * s), len / 2 - 0.06 * s);
    f.rotation.z = a - Math.PI / 2;
    root.add(f);
  }
  root.add(heckLicht(len / 2 + 0.08 * s, 0.9 * s));
  root.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  return root;
}

export class Rockets {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.nextId = 0;
    this.templates = { gerade: rocketMesh('gerade', game.assets?.models), lenk: rocketMesh('lenk', game.assets?.models), panzer: rocketMesh('panzer'), hydra: rocketMesh('hydra') };
  }

  /**
   * Rakete abfeuern: pos = Start (Mündung), dir = Flugrichtung. target: Ziel der Lenkrakete
   * ({ kind: 'plane', key } oder { kind: 'drone', owner, seed }) oder null. ghost = Rakete eines
   * anderen (owner): fliegt nur zum Ansehen mit. Gibt die Kennung der Rakete zurück.
   */
  fire(type, pos, dir, { ghost = false, id = null, owner = null, target = null, bot = null } = {}) {
    const g = this.g;
    const cfg = ROCKETS[type];
    if (!cfg) return null;
    // auf einen Hubschrauber, der gerade Flares wirft: Die Rakete folgt gleich einer Fackel
    const flare = target?.kind === 'plane' ? g.flares.decoyFor(target.key) : null;
    const mesh = this.templates[type].clone();
    mesh.position.copy(pos);
    mesh.quaternion.setFromUnitVectors(FORWARD, _d.copy(dir).normalize());
    g.scene.add(mesh);
    const r = {
      id: id ?? ++this.nextId, ghost, owner: owner ?? g.myKey, type, cfg, target: flare ? { kind: 'flare', flare } : target,
      // Fliegerfaust der KI (ai/bot.js): Treffer und Explosion meldet sie selbst
      bot,
      pos: pos.clone(), vel: _d.clone().multiplyScalar(cfg.start), t: 0, mesh, puffT: 0, stopped: false, stopT: 0,
      // Ziel: zuletzt gesehener Ort und geschätzte Geschwindigkeit (für den Vorhalt)
      tpos: null, tvel: new THREE.Vector3(), tposT: 0,
      // die Granate des Panzers hat keinen Motor, der faucht
      hiss: type === 'panzer' ? null : g.audio.loop('rocket', { position: pos, ref: 7 }),
    };
    this.list.push(r);
    // Rakete auf den eigenen Bomber oder Hubschrauber (von einem anderen oder von der KI): Warnung (die eigene
    // Drohne fliegt von allein, da nützt sie nichts)
    const atMe = (ghost || bot) && !flare && target?.kind === 'plane' && target.key === g.myKey;
    if (atMe && g.flight.flying) {
      const last = g.flight.hp <= cfg.plane;
      g.hud.message('Rakete im Anflug!', last ? 'Noch ein Treffer, und der Bomber stürzt ab' : 'Ein Treffer kostet mehr als die Hälfte deiner Trefferpunkte', 2.4);
      g.audio.play('missileWarn');
    } else if (atMe && g.heli.flying) {
      // Lenkraketen holen den Hubschrauber mit einem Treffer herunter (HELI.oneShot)
      g.hud.message('Rakete im Anflug!', g.heli.flares > 0 ? 'Schnell Flares werfen, ein Treffer holt dich herunter' : 'Ein Treffer, und der Hubschrauber stürzt ab', 2.4);
      g.audio.play('missileWarn');
    }
    return r.id;
  }

  /** Ziel der eigenen Aufschaltung (weapons.lock) so, dass es auch die anderen finden */
  descriptor(lock) {
    if (lock.kind === 'drone') return { kind: 'drone', owner: lock.ref.owner, seed: lock.ref.seed };
    return { kind: 'plane', key: this._keyOf(lock.ref) };
  }

  /** Der Hubschrauber key wirft Flares: Lenkraketen, die auf ihn zufliegen, folgen ab jetzt einer Fackel */
  decoy(key) {
    const f = this.g.flares.decoyFor(key);
    if (!f) return;
    for (const r of this.list) {
      if (r.stopped || r.target?.kind !== 'plane' || r.target.key !== key) continue;
      r.target = { kind: 'flare', flare: f };
      r.tpos = null;
      r.tvel.set(0, 0, 0);
    }
  }

  /** fliegt diese Rakete hier schon als eigene (auch die Fliegerfaust einer KI beim Host)? */
  has(id, owner) {
    return this.list.some((r) => !r.ghost && r.id === id && r.owner === owner);
  }

  /** Kennung einer fremden Figur (im 1 gegen 1 hat der Gegner keine, dort ist es seine Rolle) */
  _keyOf(r) {
    return r.key ?? this.g.match.them ?? null;
  }

  /** Das Spiel des Schützen (owner) meldet: seine Rakete ist hier explodiert */
  remoteBoom(id, type, pos, owner) {
    const i = this.list.findIndex((r) => r.ghost && r.id === id && r.owner === owner);
    if (i >= 0) {
      this._remove(this.list[i]);
      this.list.splice(i, 1);
    }
    if (ROCKETS[type]) this._explode(pos, owner, type);
  }

  clear() {
    for (const r of this.list) this._remove(r);
    this.list = [];
  }

  _remove(r) {
    this.g.scene.remove(r.mesh);
    r.hiss?.stop();
    r.hiss = null;
  }

  /** Rückstrahl beim Abschuss: Rauch und Funken nach hinten aus dem Rohr */
  backblast(eye, dir) {
    const g = this.g;
    _a.copy(eye).addScaledVector(dir, -0.9);
    _a.y -= 0.12;
    for (let i = 0; i < 14; i++) {
      _v.copy(dir).multiplyScalar(-(3 + Math.random() * 5)).add(_b.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(2.2));
      const k = 0.55 + Math.random() * 0.2;
      g.effects.dust.spawn(_a, _v, { color: [k, k, k * 0.97], life: 1.2 + Math.random() * 0.8, size0: 0.3, size1: 1.8, alpha: 0.5, drag: 2.5, gravity: -0.3 });
    }
    for (let i = 0; i < 8; i++) {
      _v.copy(dir).multiplyScalar(-(4 + Math.random() * 6)).add(_b.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3));
      g.effects.sparks.spawn(_a, _v, { color: [4, 2, 0.7], life: 0.12 + Math.random() * 0.1, size0: 0.3, size1: 0.1, drag: 4 });
    }
  }

  /** pro Simulationsschritt: Lenkung, Flug, Aufschlag */
  tick(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i];
      r.t += dt;
      if (r.stopped) {
        // fremde Rakete am Ziel: verschwindet still, wenn keine Meldung mehr kommt
        r.stopT += dt;
        if (r.stopT > 2) {
          this._remove(r);
          this.list.splice(i, 1);
        }
        continue;
      }
      const cfg = r.cfg;
      if (r.target) this._guide(r, dt);
      // Schub: schneller bis zur Reisegeschwindigkeit, dazu ein wenig Schwerkraft
      const speed = r.vel.length();
      if (speed < cfg.speed) r.vel.multiplyScalar(Math.min(cfg.speed, speed + cfg.accel * dt) / speed);
      r.vel.y -= cfg.gravity * dt;
      const step = r.vel.length() * dt;
      _d.copy(r.vel).normalize();
      const hit = this._hit(r, _d, step);
      if (hit) {
        r.pos.copy(hit.point);
        if (r.ghost) this._stop(r);
        else {
          this._detonate(r, hit);
          this.list.splice(i, 1);
        }
        continue;
      }
      r.pos.addScaledVector(r.vel, dt);
      // zu lange unterwegs, im Wasser oder weit draußen: zerlegt sich
      const wet = MAP.water !== undefined && r.pos.y < MAP.water;
      if (r.t > cfg.life || wet || Math.abs(r.pos.x) > FAR || Math.abs(r.pos.z) > FAR || r.pos.y > 1500) {
        if (wet) r.pos.y = MAP.water;
        if (r.ghost) this._stop(r);
        else {
          this._detonate(r, { point: r.pos.clone() });
          this.list.splice(i, 1);
        }
      }
    }
  }

  // fremde Rakete angekommen: unsichtbar warten, bis seine Explosionsmeldung kommt
  _stop(r) {
    r.stopped = true;
    r.stopT = 0;
    r.mesh.visible = false;
    r.hiss?.stop();
    r.hiss = null;
  }

  /**
   * Was trifft die Rakete auf diesem Stück Weg? Wand und Boden (auch das Gelände draußen), bei der
   * eigenen auch Gegner, Klappziele, Drohnen und Bomber und am Ziel der Lenkrakete der Abstandszünder.
   */
  _hit(r, dir, step) {
    const g = this.g;
    const world = g.physics.raycast(r.pos, dir, step);
    let best = world ? { point: r.pos.clone().addScaledVector(dir, world.distance), normal: world.normal, distance: world.distance } : null;
    // Gelände außerhalb der Arena (gehört nicht zur Physik)
    if (!best && g.landscape) {
      _a.copy(r.pos).addScaledVector(dir, step);
      if (Math.hypot(_a.x, _a.z) > 60 && _a.y < g.landscape.height(_a.x, _a.z)) best = { point: _a.clone(), distance: step };
    }
    if (r.ghost) {
      // die fremde Rakete hält auch am eigenen Bomber an (Treffer und Explosion meldet ihr Schütze)
      if (r.target && r.tpos && this._near(r, dir, best ? best.distance : step)) return { point: r.pos.clone() };
      return best;
    }
    // die Fliegerfaust der KI will nur den Hubschrauber (Abstandszünder) und trifft sonst nur Wände
    const h = r.bot ? null : g.weapons._hitscan(r.pos, dir, best ? best.distance : step);
    if (h) best = h;
    if (r.target && r.tpos && !best?.drone && !best?.plane) {
      const t = this._near(r, dir, best ? best.distance : step);
      if (t !== null) best = { point: r.pos.clone().addScaledVector(dir, t), prox: true };
    }
    return best;
  }

  /** nächster Punkt zum Ziel auf diesem Stück Weg, wenn er innerhalb des Abstandszünders liegt */
  _near(r, dir, len) {
    _a.subVectors(r.tpos, r.pos);
    const t = Math.max(0, Math.min(len, _a.dot(dir)));
    _b.copy(r.pos).addScaledVector(dir, t);
    return _b.distanceTo(r.tpos) < r.cfg.near[r.target.kind] ? t : null;
  }

  /** Lenkrakete: Ziel suchen, Vorhalt berechnen und höchstens turn rad/s einlenken */
  _guide(r, dt) {
    const tp = this._targetPos(r.target, _tp);
    if (!tp) {
      // Ziel weg (abgeschossen, gelandet): fliegt geradeaus weiter
      r.target = null;
      r.tpos = null;
      return;
    }
    if (!r.tpos) {
      r.tpos = tp.clone();
      r.tposT = r.t;
    } else if (r.tpos.distanceToSquared(tp) > 1e-6) {
      // Geschwindigkeit nur schätzen, wenn sich der Ort geändert hat (fremde Bomber bewegen sich pro Bild)
      const k = r.t - r.tposT;
      if (k > 1e-4) r.tvel.lerp(_a.subVectors(tp, r.tpos).divideScalar(k), 0.35);
      r.tpos.copy(tp);
      r.tposT = r.t;
    }
    // erst kurz nach dem Ausstoß lenken
    if (r.t < 0.15) return;
    const speed = r.vel.length();
    const tgo = Math.min(4, r.pos.distanceTo(r.tpos) / Math.max(40, speed));
    _aim.copy(r.tpos).addScaledVector(r.tvel, tgo).sub(r.pos).normalize();
    _d.copy(r.vel).normalize();
    const angle = _d.angleTo(_aim);
    if (angle < 1e-4) return;
    _q.setFromUnitVectors(_d, _aim);
    _q2.identity().slerp(_q, Math.min(1, (r.cfg.turn * dt) / angle));
    r.vel.copy(_d.applyQuaternion(_q2)).multiplyScalar(speed);
  }

  /** Ort des Ziels (Bomber oder Spähdrohne) oder null, wenn es nicht mehr da ist */
  _targetPos(target, out) {
    const g = this.g;
    // Täuschkörper: solange er brennt
    if (target.kind === 'flare') return target.flare.t <= target.flare.life ? out.copy(target.flare.pos) : null;
    if (target.kind === 'drone') {
      const d = g.drones.list.find((x) => x.owner === target.owner && x.seed === target.seed && !x.down);
      return d ? out.copy(d.pos) : null;
    }
    if (target.key === g.myKey) {
      if (g.flight.flying && g.flight.plane) return out.copy(g.flight.pos);
      return g.heli.flying ? out.copy(g.heli.pos) : null;
    }
    for (const [r, o] of g.flight.others) {
      if (!o.gone && this._keyOf(r) === target.key) return out.copy(o.root.position);
    }
    for (const [r, o] of g.heli.others) {
      if (this._keyOf(r) === target.key) return out.copy(o.root.position);
    }
    return null;
  }

  /** eigene Rakete schlägt ein: Treffer an Drohne oder Bomber melden, dann die Explosion */
  _detonate(r, hit) {
    const g = this.g;
    const def = WEAPONS[WEAPON[r.type]] || KILLERS[WEAPON[r.type]];
    const cfg = r.cfg;
    if (r.bot) {
      // Fliegerfaust der KI: Treffer und Explosion meldet sie übers Netz (auch hier beim Host kommt die Explosion so an)
      this._remove(r);
      r.bot.rocketBoom(r, hit.point, hit.prox && r.target?.kind === 'plane' ? r.target.key : null);
      return;
    }
    // an einer Fackel vorbei: keine Treffer, nur die Explosion in der Luft
    if (hit.prox && r.target && r.target.kind !== 'flare') {
      // Abstandszünder: das aufgeschaltete Ziel bekommt den vollen Treffer
      if (r.target.kind === 'drone') {
        const d = g.drones.list.find((x) => x.owner === r.target.owner && x.seed === r.target.seed && !x.down);
        if (d) g.weapons._hitDrone({ drone: d, point: hit.point, normal: _v.set(0, 1, 0) }, def, cfg.drone);
      } else {
        // Bomber oder Kampfhubschrauber
        let done = false;
        for (const list of [g.flight.others, g.heli.others]) {
          for (const [who, o] of list) {
            if (done || o.gone || !o.enemy || this._keyOf(who) !== r.target.key) continue;
            g.weapons._hitPlane({ plane: true, who, point: hit.point, normal: _v.set(0, 1, 0) }, def, cfg.plane);
            done = true;
          }
        }
      }
    } else if (hit.drone) {
      g.weapons._hitDrone(hit, def, cfg.drone);
    } else if (hit.plane) {
      g.weapons._hitPlane(hit, def, cfg.plane);
    }
    this._remove(r);
    const pos = hit.point;
    // Mitte der Explosion ein Stück zurück auf die Flugbahn, nicht genau auf der Wand (sonst fängt jede
    // Prüfung der Druckwelle in der Wand an und niemand dahinter oder davor bekommt etwas ab)
    if (!hit.prox && !hit.drone && !hit.plane) pos.addScaledVector(_v.copy(r.vel).normalize(), -0.2);
    g.match.boomFx?.(r.id, r.type, pos);
    this._explode(pos, r.owner, r.type);
  }

  /**
   * Explosion: Klappziele trifft nur die eigene Rakete; den Schaden am eigenen Spieler rechnet jedes
   * Spiel selbst (Raketen von Mitspielern schaden nicht, siehe damagePlayer), die KI rechnet mit.
   * Die Druckwelle kommt auch über und um kleine Deckung herum (physics.blastReach): hinter einer Kiste
   * oder einem Mäuerchen gibt es weniger Schaden, aber nicht keinen.
   */
  _explode(pos, owner, type) {
    const g = this.g;
    const cfg = ROCKETS[type];
    const weapon = WEAPON[type];
    const def = WEAPONS[weapon] || KILLERS[weapon];
    const remote = owner !== g.myKey;
    const hit = g.physics.raycast(pos, DOWN, 1.4);
    const ground = hit ? pos.y - hit.distance : null;
    g.effects.explosion(pos, ground, type === 'lenk' ? 0.85 : type === 'panzer' ? 1.4 : 1.25);
    g.audio.play('explosion', { position: pos, volume: type === 'lenk' ? 1 : 1.25, heavy: type === 'panzer' });
    if (remote) g.hud.sound('boom', pos);
    _a.copy(pos);
    // ein Stück vor der Wand, damit die Sichtprüfung nicht in ihr anfängt
    if (hit && pos.y - (ground ?? 0) < 0.15) _a.y += 0.15;
    for (const t of remote ? [] : g.targets.standing()) {
      _b.copy(t.root.position).y += 1.2;
      const d = _a.distanceTo(_b);
      if (d > cfg.radius) continue;
      const reach = g.physics.blastReach(_a, t.root.position);
      const dmg = Math.round(cfg.damage * reach * Math.pow(1 - d / cfg.radius, 1.5));
      if (dmg <= 0) continue;
      const res = g.targets.damage(t, dmg);
      g.hud.damageNumber(_b, res.damage, false);
      g.match.onHit(res.damage, false, false);
      if (res.killed) g.match.onKill(def, false);
    }
    const pl = g.player;
    _b.copy(pl.feet).y += 1.0;
    const d = _a.distanceTo(_b);
    const reach = d < cfg.radius ? g.physics.blastReach(_a, pl.feet, pl.ducked ? MOVE.crouchHeight : MOVE.standHeight) : 0;
    if (reach > 0) {
      const dmg = cfg.damage * reach * Math.pow(1 - d / cfg.radius, 1.5);
      if (dmg >= 1) g.damagePlayer(dmg, { armorPen: cfg.armorPen, from: pos, by: owner, weapon });
    }
    g.blast(_a, cfg.radius, cfg.damage, cfg.armorPen, 1.5, owner, weapon, 'splash');
    g.shake(Math.max(0, 1 - d / (type === 'lenk' ? 18 : 28)));
  }

  /** pro Bild: Modelle nachführen, Rauchfahne und Flamme */
  update(dt) {
    const g = this.g;
    for (const r of this.list) {
      if (r.stopped) continue;
      _d.copy(r.vel).normalize();
      r.mesh.position.copy(r.pos);
      r.mesh.quaternion.setFromUnitVectors(FORWARD, _d);
      r.hiss?.move(r.pos);
      const s = r.cfg.size;
      r.puffT -= dt;
      if (r.puffT > 0) continue;
      r.puffT = 0.018;
      _a.copy(r.pos).addScaledVector(_d, -0.45 * s);
      // Panzergranate: kein Rauch, nur eine kurze helle Leuchtspur
      if (r.type === 'panzer') {
        g.effects.sparks.spawn(_a, _v.copy(_d).multiplyScalar(-30), { color: [4, 2.6, 1.2], life: 0.05, size0: 0.32, size1: 0.08 });
        continue;
      }
      const k = 0.72 + Math.random() * 0.12;
      _v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(0.6);
      // Habicht: dünnere, längere Spur (sieht man am Himmel bis zum Bomber)
      g.effects.dust.spawn(_a, _v, r.type === 'lenk'
        ? { color: [k, k, k], life: 2.6, size0: 0.35, size1: 2.6, alpha: 0.45, drag: 1.2, gravity: -0.15 }
        : { color: [k, k, k * 0.96], life: 1.4, size0: 0.25, size1: 1.5, alpha: 0.55, drag: 1.5, gravity: -0.2 });
      g.effects.sparks.spawn(_a, _v.copy(_d).multiplyScalar(-5), { color: [4, 2.1, 0.7], life: 0.06, size0: 0.4 * s, size1: 0.12 * s });
    }
  }
}
