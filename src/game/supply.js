import * as THREE from 'three';
import { DROP, ROYALE } from '../config.js';
import { mergeByMaterial } from '../engine/merge.js';

// Versorgungsabwurf im Battle Royale (22.12.2026): Zweimal in der Partie kommt die C-130 noch einmal tief über die
// Insel und wirft eine Lastenpalette am Fallschirm ab, wie es das Militär wirklich macht: ein mit Plane und Gurten
// verschnürter Block auf einer Holzpalette. Sie landet immer im nächsten sicheren Kreis, wird von orangem Signalrauch
// markiert und steht auf dem Radar. Darin liegt das Beste, was es gibt. Den Rauch sieht aber jeder: Ein Teil der KI
// macht sich auch auf den Weg (bot.js), wer sie holt, muss also damit rechnen, dort nicht allein zu sein.
//
// Gelandet ist sie eine Beutekiste wie die anderen (loot.js, _open und openBy), nur mit eigenem Modell und Inhalt.

const S = ROYALE.supply;
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

// halbe Breite und Höhe der Last mit Palette
const HALF = 0.58;
const TALL = 1.12;

const part = (mat, w, h, d, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};

/** Last auf der Palette: zu (Plane mit Gurten) und offen (Kisten ohne Plane) */
function cargoModel() {
  const root = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9 });
  const tarp = new THREE.MeshStandardMaterial({ color: 0x5a5d42, roughness: 0.95 });
  const strap = new THREE.MeshStandardMaterial({ color: 0xa08a5c, roughness: 0.85 });
  const box = new THREE.MeshStandardMaterial({ color: 0x6b5a3c, roughness: 0.85 });
  const base = new THREE.Group();
  base.add(part(wood, 1.16, 0.05, 1.16, 0, 0.145, 0));
  for (const x of [-0.48, 0, 0.48]) base.add(part(wood, 0.12, 0.12, 1.16, x, 0.06, 0));
  const shut = new THREE.Group();
  shut.name = 'Zu';
  shut.add(part(tarp, 1.04, 0.9, 1.04, 0, 0.62, 0), part(tarp, 0.9, 0.06, 0.9, 0, 1.09, 0));
  for (const o of [-0.28, 0.28]) {
    shut.add(part(strap, 0.06, 0.96, 1.07, o, 0.65, 0), part(strap, 1.07, 0.96, 0.06, 0, 0.65, o));
  }
  shut.add(part(strap, 1.07, 0.06, 1.07, 0, 0.62, 0));
  const open = new THREE.Group();
  open.name = 'Offen';
  open.visible = false;
  open.add(part(box, 0.98, 0.36, 0.46, 0, 0.35, -0.25), part(box, 0.46, 0.3, 0.46, -0.25, 0.32, 0.26));
  // die Plane liegt über die Kante heruntergezogen da
  open.add(part(tarp, 1.1, 0.03, 0.5, 0.02, 0.19, 0.6), part(tarp, 0.4, 0.05, 0.42, 0.3, 0.2, 0.28));
  root.add(base, shut, open);
  for (const g of [base, shut, open]) mergeByMaterial(g);
  return root;
}

/**
 * Lastenschirm: rund wie der echte G-12 (Personen springen im Spiel am rechteckigen Gleitschirm), aus 20 Bahnen, die
 * sich zwischen den Leinen nach außen wölben; Ursprung am Haken über der Last
 */
function cargoChute() {
  const GORES = 20, RINGS = 7, R = 4.6, UPTO = 1.42, LINES = 6.2;
  const pos = [], col = [], idx = [];
  const seg = GORES * 4;
  for (let i = 0; i <= RINGS; i++) {
    const a = 0.07 + (UPTO - 0.07) * (i / RINGS);
    for (let j = 0; j <= seg; j++) {
      const b = (j / seg) * Math.PI * 2;
      const bulge = Math.abs(Math.sin((b * GORES) / 2));
      const r = R * Math.sin(a) * (0.93 + 0.07 * bulge);
      pos.push(Math.cos(b) * r, LINES + R * 0.8 * Math.cos(a) + 0.18 * bulge * (i / RINGS), Math.sin(b) * r);
      const k = (Math.floor((j % seg) / 4) % 2 ? 0.9 : 1) * (0.72 + 0.28 * bulge);
      col.push(0.56 * k, 0.55 * k, 0.4 * k);
      if (i < RINGS && j < seg) {
        const p = i * (seg + 1) + j, q = p + seg + 1;
        idx.push(p, p + 1, q, p + 1, q + 1, q);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const cap = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
  const ends = [];
  for (let i = 0; i < GORES; i++) {
    const b = (i / GORES) * Math.PI * 2;
    const r = R * Math.sin(UPTO) * 0.93;
    ends.push(0, 0, 0, Math.cos(b) * r, LINES + R * 0.8 * Math.cos(UPTO), Math.sin(b) * r);
  }
  const lines = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ends, 3)),
    new THREE.LineBasicMaterial({ color: 0x4a4636 }),
  );
  const root = new THREE.Group();
  root.add(cap, lines);
  return root;
}

export class SupplyDrops {
  constructor(game) {
    this.g = game;
    this.template = cargoModel();
    this.chute = cargoChute();
    // laufende und gelandete Abwürfe
    this.list = [];
    this.next = 0;
    this.plane = null;
  }

  /** neue Partie oder Ende: alles weg */
  clear() {
    for (const d of this.list) this._remove(d);
    this.list = [];
    this.next = 0;
    this._planeOff();
  }

  _remove(d) {
    d.root.removeFromParent();
    d.chute.removeFromParent();
    if (d.collider) {
      this.g.physics.surfaces.delete(d.collider.handle);
      this.g.physics.world.removeCollider(d.collider, false);
      d.collider = null;
    }
  }

  _planeOff() {
    const p = this.plane;
    if (!p) return;
    p.root.removeFromParent();
    p.engine?.stop();
    this.plane = null;
  }

  /** volle, für die KI und die Wegmarke interessante Abwürfe (auch die noch am Schirm) */
  get open() {
    return this.list.filter((d) => !d.crate?.looted);
  }

  // ---------- Simulation ----------
  tick(dt, zone) {
    if (this.next < S.at.length && zone.time >= S.at[this.next] && !this.plane) {
      this.next++;
      this._call(zone);
    }
    this._tickPlane(dt);
    for (const d of this.list) this._tickLoad(d, dt);
  }

  /** freier Platz im nächsten Kreis: begehbar und mit offenem Himmel darüber */
  _spot(zone) {
    const g = this.g;
    const nav = zone.nav;
    const c = zone.safe;
    for (let k = 0; k < 24 && nav; k++) {
      const p = nav.randomNear(c.x, c.z, Math.max(3, c.r * 0.7), 10);
      if (!p || Math.hypot(p.x, p.z) > DROP.edge - 4 || Math.hypot(p.x - c.x, p.z - c.z) > c.r - 2) continue;
      // auch die Ecken der Palette müssen auf dem Boden stehen
      let free = true;
      for (const [x, z] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const y = g.drop._ground(_w.set(p.x + x * 0.9, S.alt, p.z + z * 0.9));
        if (y > 0.35 || y < -0.35) free = false;
      }
      if (free) return new THREE.Vector3(p.x, Math.max(0, g.drop._ground(_w.set(p.x, S.alt, p.z))), p.z);
    }
    return null;
  }

  _call(zone) {
    const g = this.g;
    const target = this._spot(zone);
    if (!target) return;
    const a = Math.random() * Math.PI * 2;
    const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const root = g.drop.template.clone();
    root.visible = true;
    root.rotation.set(0, Math.atan2(-dir.x, -dir.z), 0);
    g.scene.add(root);
    const props = ['Prop0', 'Prop1', 'Prop2', 'Prop3'].map((n) => root.getObjectByName(n)).filter(Boolean);
    const pos = new THREE.Vector3().copy(target).addScaledVector(dir, -S.lead).setY(S.alt);
    this.plane = { root, props, dir, target, s: -S.lead, dropped: false, pos, engine: g.audio.loop('transport', { position: pos, ref: 45 }) };
    root.position.copy(pos);
    g.audio.play('radio');
    g.hud.message('Versorgungsabwurf', 'Ein Flugzeug bringt die besten Waffen · oranger Rauch', 3);
  }

  _tickPlane(dt) {
    const p = this.plane;
    if (!p) return;
    p.s += S.speed * dt;
    p.pos.copy(p.target).addScaledVector(p.dir, p.s).setY(S.alt);
    if (!p.dropped && p.s >= -S.carry) {
      p.dropped = true;
      this._release(p);
    }
    if (p.s > S.after) this._planeOff();
  }

  _release(p) {
    const g = this.g;
    const root = this.template.clone();
    const chute = this.chute.clone();
    chute.visible = false;
    g.scene.add(root, chute);
    const pos = new THREE.Vector3().copy(p.target).addScaledVector(p.dir, -S.carry).setY(S.alt - 3);
    this.list.push({
      root, chute, pos, target: p.target, dir: p.dir.clone(), yaw: Math.random() * Math.PI, vy: 0, t: 0,
      open: 0, landed: false, crate: null, collider: null, smokeT: 0, wanted: new Set(), asked: new Set(),
    });
  }

  _tickLoad(d, dt) {
    const g = this.g;
    d.t += dt;
    if (d.landed) {
      if (!d.collider) this._solid(d);
      return;
    }
    if (d.t > 0.9 && !d.open) g.audio.play('chute', { position: d.pos });
    if (d.t > 0.9) d.open = Math.min(1, d.open + dt / 0.9);
    // erst fällt sie, dann bremst der Schirm; der Schwung des Flugzeugs läuft genau über dem Ziel aus
    const want = d.open > 0 ? -(S.sink + (1 - d.open) * 12) : -30;
    d.vy += (want - d.vy) * (1 - Math.exp(-dt * (d.open > 0 ? 3 : 0.9)));
    d.pos.y += d.vy * dt;
    const rest = S.carry * Math.exp(-d.t * (S.speed / S.carry));
    d.pos.x = d.target.x - d.dir.x * rest;
    d.pos.z = d.target.z - d.dir.z * rest;
    if (d.pos.y > d.target.y) return;
    d.pos.copy(d.target);
    d.landed = true;
    d.landT = d.t;
    d.crate = g.loot.addSupply(d);
    g.audio.play('treeLand', { position: d.pos });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      _v.set(d.pos.x + Math.cos(a) * 0.6, d.pos.y + 0.1, d.pos.z + Math.sin(a) * 0.6);
      g.effects.dust.spawn(_v, _w.set(Math.cos(a) * 2.4, 0.5, Math.sin(a) * 2.4), { color: [0.62, 0.54, 0.42], life: 1.3, size0: 0.5, size1: 1.9, alpha: 0.5, drag: 2 });
    }
  }

  /** Körper erst, wenn niemand (auch kein Panzer) mehr dort steht, wo sie gelandet ist: Sonst steckte man in ihr fest */
  _solid(d) {
    const g = this.g;
    const near = (p, r) => Math.abs(p.y - d.pos.y) < 2 && Math.hypot(p.x - d.pos.x, p.z - d.pos.z) < r;
    if (near(g.player.feet, 1.25)) return;
    for (const b of g.match.squad?.bots.values() || []) if (b.body.alive && near(b.body.feet, 1.25)) return;
    for (const t of g.tanks.list || []) if (near(t.pos, 6)) return;
    d.collider = g.physics.addBox(
      { x: d.pos.x, y: d.pos.y + TALL / 2, z: d.pos.z }, { x: HALF, y: TALL / 2, z: HALF }, 'wood',
      new THREE.Quaternion().setFromAxisAngle(UP, d.yaw),
    );
  }

  /** der Panzer schiebt sie weg (umfahren.js) */
  move(d, x, y, z) {
    d.pos.set(x, y, z);
    d.collider?.setTranslationWrtParent({ x, y: y + TALL / 2, z });
  }

  /** geöffnet (loot.js): Plane herunter */
  opened(d) {
    d.root.getObjectByName('Zu').visible = false;
    d.root.getObjectByName('Offen').visible = true;
  }

  // ---------- Anzeige ----------
  update(dt) {
    const p = this.plane;
    if (p) {
      p.root.position.copy(p.pos);
      for (const n of p.props) n.rotation.z -= dt * 11;
      p.engine?.move(p.pos);
    }
    const g = this.g;
    for (const d of this.list) {
      const sway = d.landed ? 0 : Math.sin(d.t * 1.7) * 0.09 * d.open;
      d.root.position.copy(d.pos);
      d.root.rotation.set(sway, d.yaw, sway * 0.6);
      // Schirm: füllt sich, sinkt nach der Landung zur Seite weg und ist nach zwei Sekunden verschwunden
      const down = d.landed ? Math.min(1, (d.t - d.landT) / 2) : 0;
      d.chute.visible = d.open > 0 && down < 1;
      if (d.chute.visible) {
        const o = (0.2 + 0.8 * d.open) * (1 - down * 0.25);
        d.chute.scale.set(o, (0.7 + 0.3 * d.open) * (1 - down * 0.94), o);
        d.chute.position.set(d.pos.x + d.dir.x * down * 3, d.pos.y + TALL, d.pos.z + d.dir.z * down * 3);
        d.chute.rotation.set(sway, d.yaw, sway * 0.6);
      }
      // Signalrauch: ab der Landung, bis sie jemand geöffnet hat (höchstens S.smoke Sekunden)
      if (!d.landed || d.crate?.looted || d.t - d.landT > S.smoke) continue;
      d.smokeT -= dt;
      if (d.smokeT > 0) continue;
      d.smokeT = 0.13;
      _v.set(d.pos.x + (Math.random() - 0.5) * 0.3, d.pos.y + TALL, d.pos.z + (Math.random() - 0.5) * 0.3);
      _w.set(0.5 + Math.random() * 0.4, 2.6 + Math.random() * 0.7, 0.2 + Math.random() * 0.3);
      const k = 0.85 + Math.random() * 0.25;
      g.effects.dust.spawn(_v, _w, { color: [0.95 * k, 0.36 * k, 0.07 * k], life: 4.4, size0: 0.45, size1: 3.4, alpha: 0.6, drag: 0.12 });
    }
  }
}
