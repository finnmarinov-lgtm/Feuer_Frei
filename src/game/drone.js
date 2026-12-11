import * as THREE from 'three';
import { DRONE } from '../config.js';
import { flattenParts } from '../engine/merge.js';
import { MAP } from '../world/map.js';

// Spähdrohne (Abschussserie): steigt beim Spieler auf, kreist über der Karte und sucht alle paar Sekunden
// nach Gegnern. Das eigene Team sieht sie dann kurz auf dem Radar und als Zeichen im Bild, auch durch
// Wände. Alle sehen und hören die Drohne; die Gegner können sie abschießen. Aus Startpunkt und Zufallszahl
// (seed) fliegt sie bei allen gleich, übertragen werden nur Start und Treffer.

const PERIOD = 15;
const LEAVE = 1.6;
// Zieldrohnen im freien Training (Finns Wunsch vom 11.12.2026): drei feindliche Drohnen auf festen Bahnen,
// zum Üben mit den Raketenwerfern (der Habicht schaltet auf sie auf) und mit Gewehren. Abgeschossen kommt jede
// nach TARGET_BACK Sekunden wieder. Sie suchen nicht nach einem und zählen wie Klappziele für die Serien.
const TARGET_BACK = 4;
const TARGET_PATHS = [
  // über der Karte auf der Bahn der Spähdrohne, aber andersherum
  (t, o) => {
    const m = MAP.drone;
    const a = (-t * Math.PI * 2) / 16;
    return o.set(Math.cos(a) * m.rx, m.y + 1.5 + Math.sin(t * 1.3) * 0.5, Math.sin(a) * m.rz);
  },
  // eine liegende Acht über die Karte hinweg
  (t, o) => {
    const a = (t * Math.PI * 2) / 28;
    return o.set(Math.sin(a) * 58, 18 + Math.sin(a * 2) * 3, Math.sin(a * 2) * 26);
  },
  // weit draußen im großen Kreis
  (t, o) => {
    const a = (t * Math.PI * 2) / 50 + 1;
    return o.set(Math.cos(a) * 120, 30 + Math.sin(t * 0.4) * 4, Math.sin(a) * 120);
  },
];
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _v = new THREE.Vector3();
const COLOR = { rot: 0xff4030, host: 0xff4030, blau: 0x4a8dff, guest: 0x4a8dff, ich: 0x58e07a };

const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** rotes Blinklicht der Zieldrohnen: weicher Punkt, auch von weitem gut zu sehen */
function beaconTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,190,170,0.95)');
  grad.addColorStop(0.45, 'rgba(255,60,30,0.45)');
  grad.addColorStop(1, 'rgba(255,40,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Rotorscheibe: verwischte Blätter, dreht sich */
function bladeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 32);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const k = 0.5 + 0.5 * Math.cos(a * 2);
    g.fillStyle = `rgba(20, 20, 24, ${0.08 + 0.4 * k * k})`;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 30, a, a + Math.PI / 11);
    g.fill();
  }
  return new THREE.CanvasTexture(c);
}

export class Drones {
  constructor(game) {
    this.g = game;
    this.list = [];
    const src = game.assets.models.drohne.clone();
    const blades = [];
    src.traverse((o) => { if (/^Blade/.test(o.name)) blades.push(o); });
    for (const o of blades) o.removeFromParent();
    // Gehäuse ein Zeichenaufruf, die Lichter für sich (Teamfarbe)
    flattenParts(src, ['DroneLed'], ['RotorRF', 'RotorRB', 'RotorLF', 'RotorLB']);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.3, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: bladeTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    disc.name = 'Scheibe';
    for (const n of ['RotorRF', 'RotorRB', 'RotorLF', 'RotorLB']) src.getObjectByName(n)?.add(disc.clone());
    src.scale.setScalar(1.35);
    this.template = src;
    this.ringGeo = new THREE.RingGeometry(0.955, 1, 72).rotateX(-Math.PI / 2);
    this.coneGeo = new THREE.ConeGeometry(0.42, 1, 20, 1, true).translate(0, -0.5, 0);
    // Zieldrohnen (Training): wann welche Bahn wieder eine Drohne bekommt
    this.back = [];
    this.serial = 0;
  }

  /** Zieldrohnen fürs freie Training losschicken (eine auf jeder Bahn) */
  targets() {
    for (let slot = 0; slot < TARGET_PATHS.length; slot++) this._target(slot, Math.random() * 20);
  }

  _target(slot, t0 = 0) {
    const g = this.g;
    const root = this.template.clone();
    const color = new THREE.Color(COLOR.rot);
    root.traverse((o) => {
      if (o.isMesh && o.material.name === 'DroneLed') {
        o.material = o.material.clone();
        o.material.color.copy(color);
        o.material.emissive.copy(color);
      }
    });
    // Blinklicht: immer etwa gleich groß im Bild und ohne Nebel, damit man auch die weite Drohne findet
    this.beaconMat ||= new THREE.SpriteMaterial({
      map: beaconTexture(), color: 0xff4a30, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: false,
    });
    const beacon = new THREE.Sprite(this.beaconMat.clone());
    beacon.scale.setScalar(0.011);
    beacon.position.y = 0.32;
    root.add(beacon);
    g.scene.add(root);
    const d = {
      root, ring: null, cone: null, color, owner: 'ziel', ours: false, mine: false, seed: ++this.serial, team: 'rot',
      target: true, slot, path: TARGET_PATHS[slot], beacon,
      from: new THREE.Vector3(), pos: new THREE.Vector3(), angle: 0, dir: 1,
      t: t0, hp: DRONE.hp, scanT: Infinity, pulse: -1, down: false,
      rotors: ['RotorRF', 'RotorRB', 'RotorLF', 'RotorLB'].map((n) => root.getObjectByName(n)).filter(Boolean),
      hum: null,
    };
    this._place(d);
    d.hum = g.audio.loop('drone', { position: d.pos, ref: 5 });
    this.list.push(d);
    return d;
  }

  /** Drohne losschicken: from = wo sie aufsteigt, owner = wem sie gehört */
  start(from, seed, owner) {
    const g = this.g;
    const m = g.match;
    const mine = owner === g.myKey;
    const ours = mine || (!!m.teamOf && m.teamOf(owner) === m.myTeam);
    const team = m.teamOf?.(owner) ?? (mine ? 'ich' : 'rot');
    const root = this.template.clone();
    const color = new THREE.Color(m.duel ? COLOR[team] ?? COLOR.rot : COLOR.ich);
    root.traverse((o) => {
      if (o.isMesh && o.material.name === 'DroneLed') {
        o.material = o.material.clone();
        o.material.color.copy(color);
        o.material.emissive.copy(color);
      }
    });
    const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.visible = false;
    ring.renderOrder = 3;
    const cone = new THREE.Mesh(this.coneGeo, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.055, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    g.scene.add(root, ring, cone);
    const d = {
      root, ring, cone, color, owner, ours, mine, seed, team,
      from: new THREE.Vector3(from.x, from.y + 1.9, from.z), pos: new THREE.Vector3(),
      angle: ((seed % 360) / 360) * Math.PI * 2, dir: seed % 2 ? 1 : -1,
      t: 0, hp: DRONE.hp, scanT: DRONE.rise + 0.35, pulse: -1, down: false,
      rotors: ['RotorRF', 'RotorRB', 'RotorLF', 'RotorLB'].map((n) => root.getObjectByName(n)).filter(Boolean),
      hum: g.audio.loop('drone', { position: from, ref: 5 }),
    };
    d.pos.copy(d.from);
    this._place(d);
    this.list.push(d);
    g.audio.play('droneUp', { position: d.from });
    if (mine) g.hud.message('Spähdrohne ist in der Luft', 'Gegner erscheinen auf dem Radar', 2);
    else if (ours) g.hud.message('Spähdrohne deines Teams', `${m.name(owner)} hat sie gestartet`, 2);
    else g.hud.message('Feindliche Spähdrohne!', 'Schieß sie ab, sonst sieht sie dich', 2.4);
    if (!ours) g.audio.play('airWarn');
    return d;
  }

  clear() {
    for (const d of this.list) this._remove(d);
    this.list = [];
    this.back = [];
  }

  _remove(d) {
    this.g.scene.remove(d.root);
    if (d.ring) {
      this.g.scene.remove(d.ring, d.cone);
      d.ring.material.dispose();
      d.cone.material.dispose();
    }
    d.beacon?.material.dispose();
    d.hum?.stop();
  }

  /** Ort zur Zeit t (Sekunden seit dem Start) */
  _at(d, t, out) {
    if (d.path) return d.path(t, out);
    const o = MAP.drone;
    const a = d.angle + d.dir * Math.max(0, t - DRONE.rise) * ((Math.PI * 2) / PERIOD);
    out.set(Math.cos(a) * o.rx, o.y + Math.sin(t * 1.7) * 0.3, Math.sin(a) * o.rz);
    if (t < DRONE.rise) {
      const k = smooth(t / DRONE.rise);
      // erst hoch, dann zur Seite
      const up = smooth(t / (DRONE.rise * 0.7));
      out.set(d.from.x + (out.x - d.from.x) * k, d.from.y + (out.y - d.from.y) * up, d.from.z + (out.z - d.from.z) * k);
    }
    if (t > DRONE.time) out.y += (t - DRONE.time) ** 2 * 9;
    return out;
  }

  _place(d) {
    this._at(d, d.t, d.pos);
    this._at(d, d.t + 0.08, _q);
    d.root.position.copy(d.pos);
    const dx = _q.x - d.pos.x, dz = _q.z - d.pos.z;
    d.root.rotation.order = 'YXZ';
    d.root.rotation.set(-0.16, Math.atan2(-dx, -dz), d.dir * -0.14);
  }

  /** Strahl gegen feindliche Drohnen; liefert den Treffer vor maxDist */
  raycast(origin, dir, maxDist) {
    let best = null;
    const r = DRONE.radius;
    for (const d of this.list) {
      if (d.ours || d.down) continue;
      const ox = origin.x - d.pos.x, oy = origin.y - d.pos.y, oz = origin.z - d.pos.z;
      const b = ox * dir.x + oy * dir.y + oz * dir.z;
      const disc = b * b - (ox * ox + oy * oy + oz * oz - r * r);
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t < 0 || t > maxDist || (best && t > best.distance)) continue;
      const point = new THREE.Vector3().copy(origin).addScaledVector(dir, t);
      best = { drone: d, point, normal: new THREE.Vector3().subVectors(point, d.pos).normalize(), distance: t };
    }
    return best;
  }

  /** Treffer: owner/seed sagen, welche Drohne; by = wer geschossen hat */
  damage(owner, seed, amount, by) {
    const d = this.list.find((x) => x.owner === owner && x.seed === seed && !x.down);
    if (!d) return false;
    d.hp -= amount;
    const g = this.g;
    for (let i = 0; i < 5; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).multiplyScalar(5);
      g.effects.sparks.spawn(d.pos, _v, { color: [3.5, 2.4, 1.2], life: 0.25, size0: 0.04, size1: 0.01, gravity: 9.8, drag: 1 });
    }
    if (d.hp > 0) return false;
    this._crash(d, by);
    return true;
  }

  _crash(d, by) {
    const g = this.g;
    const m = g.match;
    d.down = true;
    g.effects.explosion(d.pos, null, 0.7);
    g.audio.play('droneDown', { position: d.pos });
    for (let i = 0; i < 14; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(6);
      g.effects.chips.spawn(d.pos, _v, { color: [0.08, 0.08, 0.09], life: 1.1 + Math.random() * 0.6, size0: 0.09, size1: 0.07, gravity: 9.8, drag: 0.2 });
    }
    const i = this.list.indexOf(d);
    if (i >= 0) this.list.splice(i, 1);
    this._remove(d);
    if (d.target) {
      this.back.push({ slot: d.slot, at: TARGET_BACK });
      if (by === g.myKey) m.onTargetDrone?.();
      return;
    }
    if (by === g.myKey) m.onDroneKill?.();
    else if (by != null) g.hud.notice(`${m.name?.(by) ?? ''} hat die Spähdrohne abgeschossen`);
    if (d.mine) g.hud.message('Deine Spähdrohne wurde abgeschossen', '', 1.8);
  }

  /** pro Simulationsschritt: Flug und Suche */
  tick(dt) {
    for (let i = this.back.length - 1; i >= 0; i--) {
      const b = this.back[i];
      b.at -= dt;
      if (b.at > 0) continue;
      this.back.splice(i, 1);
      this._target(b.slot, Math.random() * 20);
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.t += dt;
      this._place(d);
      if (d.target) continue;
      if (d.t >= DRONE.time + LEAVE) {
        this._remove(d);
        this.list.splice(i, 1);
        continue;
      }
      d.scanT -= dt;
      if (d.scanT <= 0 && d.t < DRONE.time) {
        d.scanT = DRONE.every;
        this._scan(d);
      }
    }
  }

  // ein Suchlauf: das Team sieht die Gegner, wer erfasst wurde, merkt es
  _scan(d) {
    const g = this.g;
    const m = g.match;
    d.pulse = 0;
    g.audio.play('scan', { position: d.pos, volume: d.ours ? 0.9 : 0.6 });
    if (d.ours) {
      if (!m.duel) {
        for (const t of g.targets.standing()) g.hud.spot(t, _p.copy(t.root.position).setY(t.root.position.y + 2.1));
      }
      for (const f of g.foes) {
        if (!f.alive || f.hidden || f.pilot) continue;
        g.hud.radar.spotted(f);
        g.hud.spot(f, _p.copy(f.root.position).setY(f.root.position.y + 2.15));
      }
    } else if (g.player.alive && !g.flight.flying) {
      g.hud.scanned();
    }
    // KI-Spieler im selben Browser: ihr Team erfährt, wo die Gegner sind
    g.onScan?.(d.owner);
  }

  /** Bild für Bild: Rotoren, Suchring, Lichtkegel, Summen */
  update(dt) {
    for (const d of this.list) {
      for (const [k, r] of d.rotors.entries()) r.rotation.y += dt * (k % 2 ? 31 : -31);
      if (d.target) {
        // Zieldrohne: nur Blinklicht und Summen
        d.beacon.material.opacity = Math.sin(d.t * 7.5) > -0.2 ? 1 : 0.4;
        d.hum?.move(d.pos);
        continue;
      }
      const ground = MAP.water !== undefined && MAP.water > 0 ? MAP.water : 0;
      d.cone.position.copy(d.pos);
      const h = Math.max(1, d.pos.y - ground);
      d.cone.scale.set(h, h, h);
      d.cone.material.opacity = d.t < DRONE.time ? 0.05 + 0.015 * Math.sin(d.t * 5) : 0;
      if (d.pulse >= 0) {
        d.pulse += dt;
        const k = d.pulse / 1.1;
        if (k >= 1) {
          d.pulse = -1;
          d.ring.visible = false;
        } else {
          d.ring.visible = true;
          d.ring.position.set(d.pos.x, ground + 0.07, d.pos.z);
          d.ring.scale.setScalar(2 + 42 * (1 - (1 - k) ** 2));
          d.ring.material.opacity = 0.75 * (1 - k);
        }
      }
      d.hum?.move(d.pos);
    }
  }
}
