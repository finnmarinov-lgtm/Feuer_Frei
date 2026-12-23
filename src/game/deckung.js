import * as THREE from 'three';
import { COVER } from '../config.js';
import { mergeByMaterial } from '../engine/merge.js';

// Mobile Deckung im Battle Royale (seit 23.12.2026): Aus Kisten bekommt man zusammengeklappte ballistische Barrieren,
// wie sie Spezialeinheiten der Polizei tragen: drei Paneele mit Scharnieren, ein schmales Panzerglas-Fenster, hinten
// Stützen. Aufgestellt halten sie Kugeln und Splitter ab, geduckt ist man dahinter verdeckt, im Stehen schießt man
// darüber. Nach genug Treffern kippen sie um. Weil Battle Royale ganz im eigenen Browser läuft, muss nichts ins Netz.

const DOWN = { x: 0, y: -1, z: 0 };
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const smooth = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };

// Paneele: Mitte und zwei leicht nach hinten geklappte Seiten (x, z, Drehung, Breite); vorne ist -z
const PANELS = [
  { x: 0, z: 0, yaw: 0, w: 0.66 },
  { x: -0.56, z: 0.11, yaw: 0.4, w: 0.52 },
  { x: 0.56, z: 0.11, yaw: -0.4, w: 0.52 },
];
const H = COVER.height;
const T = 0.05;

function coverModel() {
  const root = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x5a604c, roughness: 0.92 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x343a40, roughness: 0.55, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x6f8c96, roughness: 0.12, metalness: 0.3 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xc9ccc4, roughness: 0.8 });
  const add = (to, mat, w, h, d, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = m.receiveShadow = true;
    to.add(m);
  };
  PANELS.forEach((p, i) => {
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = p.yaw;
    // Bezug, Stahlrahmen rundherum, zwei Gurtbänder
    add(g, cloth, p.w - 0.03, H - 0.05, T, 0, H / 2 + 0.01, 0);
    for (const y of [0.02, H - 0.012]) add(g, steel, p.w, 0.026, T + 0.014, 0, y, 0);
    for (const s of [-1, 1]) add(g, steel, 0.022, H, T + 0.014, s * (p.w / 2 - 0.011), H / 2, 0);
    for (const y of [0.34, 0.68]) add(g, steel, p.w - 0.04, 0.035, T + 0.008, 0, y, 0);
    if (i === 0) {
      // Sichtfenster und das Feld für den Schriftzug
      add(g, steel, 0.36, 0.15, T + 0.02, 0, H - 0.19, 0);
      add(g, glass, 0.31, 0.1, T + 0.026, 0, H - 0.19, 0);
      add(g, paint, 0.26, 0.045, T + 0.006, 0, 0.5, 0);
    } else {
      // Stütze nach hinten und Tragegriff
      add(g, steel, 0.03, 0.78, 0.03, 0, 0.34, 0.22, -0.52);
      add(g, steel, 0.16, 0.025, 0.03, 0, 0.86, T / 2 + 0.03);
    }
    root.add(g);
  });
  mergeByMaterial(root);
  return root;
}

export class Covers {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.byHandle = new Map();
    this.template = coverModel();
    // Vorschau, solange man eine in der Hand hat: blau, wo sie passt, rot, wo nicht
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.32, depthWrite: false });
    this.ghost = new THREE.Group();
    for (const p of PANELS) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, H, T), this.ghostMat);
      m.position.set(p.x, H / 2, p.z);
      m.rotation.y = p.yaw;
      this.ghost.add(m);
    }
    this.ghost.visible = false;
    game.scene.add(this.ghost);
    this.spot = { pos: new THREE.Vector3(), yaw: 0 };
  }

  clear() {
    for (const c of this.list) this._drop(c);
    this.list = [];
    this.ghost.visible = false;
  }

  _drop(c) {
    this._solid(c, false);
    c.root.removeFromParent();
  }

  // Kollision an oder weg
  _solid(c, on) {
    const ph = this.g.physics;
    if (!on) {
      for (const k of c.colliders) {
        this.byHandle.delete(k.handle);
        ph.surfaces.delete(k.handle);
        ph.world.removeCollider(k, false);
      }
      c.colliders = [];
      return;
    }
    for (const p of PANELS) {
      _v.set(p.x, H / 2, p.z).applyAxisAngle(UP, c.yaw).add(c.pos);
      _q.setFromAxisAngle(UP, c.yaw + p.yaw);
      const k = ph.addBox(_v, { x: p.w / 2, y: H / 2, z: T / 2 + 0.01 }, 'metal', _q);
      c.colliders.push(k);
      this.byHandle.set(k.handle, c);
    }
  }

  /** wo sie vor einem Körper stehen würde; null, wenn dort kein ebener, freier Platz ist (spot bleibt gesetzt) */
  place(body) {
    const ph = this.g.physics;
    const s = this.spot;
    const f = body.feet;
    const fx = -Math.sin(body.yaw), fz = -Math.cos(body.yaw);
    s.yaw = body.yaw;
    s.pos.set(f.x + fx * COVER.ahead, f.y, f.z + fz * COVER.ahead);
    if (!body.onGround) return null;
    // Boden unter Mitte und beiden Seiten, alles ungefähr auf einer Höhe
    let lo = Infinity, hi = -Infinity;
    for (const o of [0, -0.72, 0.72]) {
      const hit = ph.raycast({ x: s.pos.x - fz * o, y: f.y + 0.9, z: s.pos.z + fx * o }, DOWN, 1.6);
      if (!hit || hit.distance < 0.02) return null;
      const y = f.y + 0.9 - hit.distance;
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    if (hi - lo > 0.22 || Math.abs(lo - f.y) > 0.5) return null;
    s.pos.y = lo;
    // nichts davor (Wand, Zaun, andere Barriere) und nichts an ihrer Stelle
    for (const y of [hi + 0.35, hi + H - 0.1]) {
      const a = { x: s.pos.x - fz * 0.78 + fx * 0.02, y, z: s.pos.z + fx * 0.78 + fz * 0.02 };
      const b = { x: s.pos.x + fz * 0.78 + fx * 0.02, y, z: s.pos.z - fx * 0.78 + fz * 0.02 };
      if (!ph.lineOfSight(a, b) || !ph.lineOfSight(b, a) || !ph.lineOfSight({ x: f.x, y, z: f.z }, { x: s.pos.x, y, z: s.pos.z })) return null;
    }
    return s;
  }

  /** aufstellen (weapons.js, wenn der Balken voll ist); false, wenn der Platz inzwischen nicht mehr passt */
  build(body) {
    const s = this.place(body);
    if (!s) return false;
    // zu viele: die älteste fällt um
    const up = this.list.filter((c) => c.hp > 0);
    if (up.length >= COVER.most) this._fall(up[0]);
    const c = { pos: s.pos.clone(), yaw: s.yaw, hp: COVER.hp, colliders: [], root: this.template.clone(), t: 0, dead: -1, tilt: 1 };
    c.root.position.copy(c.pos);
    c.root.rotation.set(0, c.yaw, 0, 'YXZ');
    c.root.scale.set(0.2, 0.7, 1);
    this.g.scene.add(c.root);
    this._solid(c, true);
    this.list.push(c);
    return true;
  }

  /** Treffer: world ist das Ergebnis von physics.raycast (cover gesetzt), damage der Schaden der Kugel */
  hit(c, damage) {
    if (c.hp <= 0) return;
    c.hp -= damage;
    if (c.hp <= 0) this._fall(c);
  }

  blast(center, radius, damage, falloff) {
    for (const c of this.list) {
      if (c.hp <= 0) continue;
      _v.copy(c.pos).y += H / 2;
      const d = Math.max(0, _v.distanceTo(center) - 0.5);
      if (d < radius) this.hit(c, damage * (falloff ? Math.pow(1 - d / radius, falloff) : 1) * 2.5);
    }
  }

  /** eine KI kommt nicht vorbei: Sie wirft um, was im Weg steht (bot.js) */
  shove(feet) {
    for (const c of this.list) {
      if (c.hp > 0 && Math.hypot(c.pos.x - feet.x, c.pos.z - feet.z) < 1.5 && Math.abs(c.pos.y - feet.y) < 1.2) {
        this._fall(c);
        return true;
      }
    }
    return false;
  }

  _fall(c) {
    c.hp = 0;
    c.dead = 0;
    this._solid(c, false);
    this.g.audio.play('coverFall', { position: c.pos });
  }

  tick() {
    // ein Panzer fährt sie einfach um
    for (const c of this.list) {
      if (c.hp <= 0) continue;
      for (const t of this.g.tanks.list) {
        if (Math.abs(t.speed) > 0.3 && this.g.tanks._box(t, c.pos) < 0.9) {
          this._fall(c);
          break;
        }
      }
    }
  }

  update(dt) {
    const g = this.g;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (c.t < 1) {
        // aufklappen
        c.t = Math.min(1, c.t + dt / 0.22);
        const k = smooth(c.t);
        c.root.scale.set(0.2 + 0.8 * k, 0.7 + 0.3 * k, 1);
      }
      if (c.dead < 0) continue;
      // umfallen, kurz liegen, im Boden verschwinden
      c.dead += dt;
      const k = Math.min(1, c.dead / 0.45);
      c.root.rotation.x = c.tilt * 1.45 * k * k;
      if (c.dead > 4) c.root.position.y = c.pos.y - (c.dead - 4) * 0.3;
      if (c.dead > 5) {
        this._drop(c);
        this.list.splice(i, 1);
      }
    }
    // Vorschau
    const p = g.player;
    const w = g.weapons.inv.active;
    const show = w?.def.use === 'cover' && p.alive && !g.piloting && g.match.phase === 'live';
    this.ghost.visible = show;
    if (!show) return;
    const ok = !!this.place(p);
    // steht dort schon eine, gibt es nichts zu zeigen (rot über der fertigen Deckung sah nach einem Fehler aus)
    if (!ok && this.list.some((c) => c.hp > 0 && c.pos.distanceTo(this.spot.pos) < 1.5)) {
      this.ghost.visible = false;
      return;
    }
    this.ghostMat.color.setHex(ok ? 0x4aa8ff : 0xff4a3a);
    this.ghost.position.copy(this.spot.pos);
    this.ghost.rotation.y = this.spot.yaw;
  }
}
