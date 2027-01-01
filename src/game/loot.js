import * as THREE from 'three';
import { ROYALE } from '../config.js';
import { MAP } from '../world/map.js';
import { RING_FS, RING_VS } from './ammo.js';

// Beutekisten im Battle Royale (Finn 11.12.2026). Statt zu kaufen findet man alles in olivgrünen Kisten mit
// einem weißen Stern, die in den Häusern und draußen auf der Insel stehen (MAP.loot). Ein goldener Ring und ein
// schwebender Stern zeigen sie von weitem, auf dem Radar sind sie goldene Kästchen. Kommt man heran, hebt sich
// der Deckel einen Spalt und es leuchtet heraus; mit E (am Handy dem Knopf "Kiste") geht sie ganz auf. Darin:
// eine Waffe, oft eine Weste, manchmal eine Pistole oder eine Granate, und eine Munitionsdose. Seit 14.12.2026
// fliegt das alles vor die Kiste auf den Boden, und man hebt es einzeln auf (drops.js, Finns Wunsch: „Man kann
// sie sich nur rausnehmen“). Offen ist sie leer, für alle: Auch die KI plündert sie (bot.js).
// Gezeichnet werden alle Kisten zusammen in wenigen Aufrufen (InstancedMesh), Ring und Stern nur in der Nähe.

const W = 0.95, H = 0.5, D = 0.6;
const LID = 0.08;
// Deckel ganz offen (Bogenmaß) und der Spalt, wenn man davor steht
const OPEN = 1.9;
const PEEK = 0.22;
// Ring und Stern nur so nah (m) zeigen: weiter weg sieht man sie ohnehin kaum, und es spart Aufrufe
const RING_NEAR = 42;
const ICON_NEAR = 70;

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _x = new THREE.Vector3(1, 0, 0);
const _y = new THREE.Vector3(0, 1, 0);

/** zufällig aus [[id, Gewicht], …] */
export function pickWeighted(list) {
  let sum = 0;
  for (const [, w] of list) sum += w;
  let r = Math.random() * sum;
  for (const [id, w] of list) {
    r -= w;
    if (r <= 0) return id;
  }
  return list[list.length - 1][0];
}

// Raketenwerfer kann die KI nicht bedienen: In ihren Kisten liegen sie nie
const ROCKET_IDS = ['nashorn', 'habicht'];

/** Inhalt einer Kiste (gewürfelt beim Öffnen): Waffe immer, Pistole, Weste/Helm, Granate und Heilitem vielleicht */
export function rollLoot(rockets = true) {
  const c = ROYALE.chance;
  const list = rockets ? ROYALE.weapons : ROYALE.weapons.filter(([id]) => !ROCKET_IDS.includes(id));
  const out = { weapon: pickWeighted(list) };
  if (Math.random() < c.pistol) out.pistol = pickWeighted(ROYALE.pistols);
  if (Math.random() < c.vest) out.armor = Math.random() < c.helmet ? 'helmet' : 'vest';
  if (Math.random() < c.grenade) out.grenade = pickWeighted(ROYALE.grenades);
  if (Math.random() < c.heal) out.heal = pickWeighted(ROYALE.heals);
  if (Math.random() < c.plate) out.plate = 'platte';
  if (rockets && Math.random() < c.cover) out.cover = 'barriere';
  return out;
}

/** Inhalt des Versorgungsabwurfs (supply.js): nur das Beste; bot: für die KI (ohne Raketenwerfer) */
export function rollSupply(bot = false) {
  const best = bot ? ['adler', 'wolf'] : ['adler', 'wolf', 'luchs', 'nashorn'];
  return { weapon: best[Math.floor(Math.random() * best.length)], pistol: 'kobra', armor: 'helmet' };
}

/** dasselbe für den Boden: dazu eine zweite Waffe, Schutzplatten, ein Erste-Hilfe-Set und Granaten */
function supplyList() {
  const a = rollSupply();
  const second = a.weapon === 'wolf' ? 'habicht' : 'wolf';
  return [
    { id: a.weapon }, { id: second }, { id: 'helmet' }, { id: 'platte', count: 3 }, { id: 'ifak', count: 1 },
    { id: Math.random() < 0.5 ? 'he' : 'brand', count: 2 }, { id: 'barriere', count: 2 }, { id: 'ammo' },
  ];
}

/** Inhalt als einzelne Stücke für den Boden (drops.js): Waffe, Pistole, Weste, Granaten, Heilitem, Platten, Munitionsdose */
function lootList(items) {
  const out = [];
  if (items.weapon) out.push({ id: items.weapon });
  if (items.pistol) out.push({ id: items.pistol });
  if (items.armor) out.push({ id: items.armor });
  if (items.grenade) out.push({ id: items.grenade, count: Math.random() < 0.4 ? 2 : 1 });
  if (items.heal) out.push({ id: items.heal, count: items.heal === 'ifak' ? 1 : Math.random() < 0.5 ? 2 : 1 });
  if (items.plate) out.push({ id: 'platte', count: Math.random() < 0.4 ? 2 : 1 });
  if (items.cover) out.push({ id: items.cover, count: 1 });
  out.push({ id: 'ammo' });
  return out;
}

/** Holz mit Beschlägen und einem weißen Stern im Kreis (einmal gezeichnet, für alle Kisten) */
function crateTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#56663a');
  g.addColorStop(1, '#3f4c26');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 128);
  // Bretter
  x.fillStyle = 'rgba(0, 0, 0, 0.28)';
  for (const y of [31, 63, 95]) x.fillRect(0, y, 256, 3);
  x.fillStyle = 'rgba(255, 255, 255, 0.06)';
  for (const y of [34, 66, 98]) x.fillRect(0, y, 256, 2);
  // Rahmen und Eckbeschläge
  x.strokeStyle = '#2f3a1b';
  x.lineWidth = 8;
  x.strokeRect(4, 4, 248, 120);
  x.fillStyle = '#23261d';
  for (const [px, py] of [[0, 0], [234, 0], [0, 106], [234, 106]]) x.fillRect(px, py, 22, 22);
  x.fillStyle = '#8c8f86';
  for (const [px, py] of [[7, 7], [245, 7], [7, 117], [245, 117]]) x.fillRect(px - 2, py - 2, 4, 4);
  // Stern im Kreis
  x.strokeStyle = 'rgba(236, 233, 216, 0.9)';
  x.lineWidth = 5;
  x.beginPath();
  x.arc(128, 64, 40, 0, Math.PI * 2);
  x.stroke();
  star(x, 128, 65, 32, 13, 'rgba(236, 233, 216, 0.92)');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function star(x, cx, cy, r1, r2, fill) {
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (i) x.lineTo(px, py);
    else x.moveTo(px, py);
  }
  x.closePath();
  x.fillStyle = fill;
  x.fill();
}

/** Symbol über der Kiste: goldener Stern im dunklen Kreis */
function iconTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.beginPath();
  x.arc(64, 64, 56, 0, Math.PI * 2);
  x.fillStyle = 'rgba(16, 18, 12, 0.8)';
  x.fill();
  x.lineWidth = 7;
  x.strokeStyle = '#ffd451';
  x.stroke();
  star(x, 64, 67, 38, 16, '#ffd451');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class LootCrates {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    this.group.name = 'Beutekisten';
    game.scene.add(this.group);
    this.list = [];
    this.near = null;
    this.time = 0;
    this.bodies = this.lids = this.glows = null;
  }

  /** gemeinsame Teile (erst beim ersten Battle Royale) */
  _ensure() {
    if (this.bodyGeo) return;
    this.tex = crateTexture();
    this.bodyGeo = new THREE.BoxGeometry(W, H, D).translate(0, H / 2, 0);
    // Deckel: Scharnier an der hinteren Oberkante (dort liegt der Ursprung), er reicht nach vorne (+z)
    this.lidGeo = new THREE.BoxGeometry(W + 0.04, LID, D + 0.04).translate(0, LID / 2, (D + 0.04) / 2);
    this.glowGeo = new THREE.BoxGeometry(W - 0.12, 0.05, D - 0.12).translate(0, H - 0.07, 0);
    this.bodyMat = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.82, metalness: 0.05 });
    this.lidMat = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.78, metalness: 0.05, color: 0xe2e6d6 });
    // Leuchten im Inneren: hell und ohne Licht berechnet, damit es aus dem Spalt strahlt
    this.glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.75, 0.55), toneMapped: false });
    this.ringGeo = new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2);
    this.ringMat = new THREE.ShaderMaterial({
      uniforms: {
        color: { value: new THREE.Color(1.0, 0.8, 0.28) },
        dim: { value: new THREE.Color(0.2, 0.2, 0.18) },
        progress: { value: 1 },
        pulse: { value: 1 },
      },
      vertexShader: RING_VS,
      fragmentShader: RING_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.iconMat = new THREE.SpriteMaterial({ map: iconTexture(), transparent: true, depthWrite: false });
  }

  /** Kisten der Karte aufstellen (Battle Royale); nav: Wegenetz, damit keine in einer Wand steht */
  build(nav = null) {
    this.clear();
    const spots = MAP.loot || [];
    if (!spots.length) return;
    this._ensure();
    const n = spots.length;
    this.bodies = new THREE.InstancedMesh(this.bodyGeo, this.bodyMat, n);
    this.lids = new THREE.InstancedMesh(this.lidGeo, this.lidMat, n);
    this.glows = new THREE.InstancedMesh(this.glowGeo, this.glowMat, n);
    for (const im of [this.bodies, this.lids]) {
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.glows.frustumCulled = false;
    spots.forEach(([x0, z0, y = 0], i) => {
      let x = x0, z = z0;
      // am Boden: auf ein begehbares Feld rücken (Hausmitte in einer Innenwand o. Ä.)
      if (nav && y < 0.3 && !nav.walkableAt(x, z)) {
        const s = nav.snap(x, z);
        if (s) {
          x = s.x;
          z = s.z;
        }
      }
      const yaw = ((i * 2.399) % (Math.PI * 2)) - Math.PI;
      const pos = new THREE.Vector3(x, y, z);
      const base = new THREE.Matrix4().compose(pos, _q.setFromAxisAngle(_y, yaw), _s.set(1, 1, 1));
      this.bodies.setMatrixAt(i, base);
      this.glows.setMatrixAt(i, base);
      const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
      // über dem 2,5 cm dicken Fußboden der Häuser (insel.js), sonst ist der Ring drinnen unsichtbar
      ring.position.set(x, y + 0.035, z);
      ring.renderOrder = 2;
      ring.visible = false;
      const icon = new THREE.Sprite(this.iconMat);
      icon.scale.setScalar(0.5);
      icon.position.set(x, y + 1.15, z);
      icon.visible = false;
      this.group.add(ring, icon);
      const c = { i, pos, yaw, base, ring, icon, looted: false, open: 0, shown: -1, phase: i * 1.3 };
      this.list.push(c);
      this._lid(c);
    });
    this.group.add(this.bodies, this.lids, this.glows);
    this.bodies.instanceMatrix.needsUpdate = true;
    this.glows.instanceMatrix.needsUpdate = true;
  }

  /** gelandeter Versorgungsabwurf (supply.js): eine Kiste mit eigenem Modell, Ring und Stern wie die anderen */
  addSupply(drop) {
    this._ensure();
    const pos = drop.pos.clone();
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    ring.scale.setScalar(1.6);
    ring.position.set(pos.x, pos.y + 0.035, pos.z);
    ring.renderOrder = 2;
    ring.visible = false;
    const icon = new THREE.Sprite(this.iconMat);
    icon.scale.setScalar(0.7);
    icon.visible = false;
    icon.position.set(pos.x, pos.y + 1.75, pos.z);
    this.group.add(ring, icon);
    const c = { i: -1, pos, yaw: drop.yaw, ring, icon, looted: false, open: 0, shown: -1, phase: 0, supply: drop, high: 1.75 };
    this.list.push(c);
    return c;
  }

  clear() {
    this.group.clear();
    for (const im of [this.bodies, this.lids, this.glows]) im?.dispose();
    this.bodies = this.lids = this.glows = null;
    this.list = [];
    this.near = null;
  }

  get active() {
    return this.list.length > 0;
  }

  /** Deckel einer Kiste nach c.open stellen (nur wenn er sich bewegt hat) */
  _lid(c) {
    if (c.supply || Math.abs(c.shown - c.open) < 0.001) return;
    c.shown = c.open;
    _m.makeTranslation(0, H, -D / 2 - 0.02);
    _m2.makeRotationAxis(_x, -c.open * OPEN);
    _m.multiply(_m2);
    this.lids.setMatrixAt(c.i, _m.premultiply(c.base));
    this.lids.instanceMatrix.needsUpdate = true;
  }

  /** Kiste woanders hinstellen (der Panzer schiebt sie weg, umfahren.js) */
  move(c, x, y, z) {
    c.heim ||= c.pos.clone();
    c.pos.set(x, y, z);
    c.ring.position.set(x, y + 0.035, z);
    c.icon.position.set(x, y + (c.high || 1.15), z);
    if (c.supply) {
      this.g.supply.move(c.supply, x, y, z);
      return;
    }
    c.base.setPosition(x, y, z);
    this.bodies.setMatrixAt(c.i, c.base);
    this.bodies.instanceMatrix.needsUpdate = true;
    if (!c.looted) {
      this.glows.setMatrixAt(c.i, c.base);
      this.glows.instanceMatrix.needsUpdate = true;
    }
    c.shown = -1;
    this._lid(c);
  }

  /** nächste volle Kiste im Umkreis maxD (filter(c) muss passen), für die KI */
  nearest(pos, maxD, filter = null) {
    let best = null, bestD = maxD;
    for (const c of this.list) {
      if (c.looted || Math.abs(c.pos.y - pos.y) > 2.5) continue;
      const d = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z);
      if (d < bestD && (!filter || filter(c))) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  /** Kiste ist auf: leer für alle; liefert den Inhalt (rockets: auch Raketenwerfer, die KI kann sie nicht) */
  _take(c, rockets) {
    c.looted = true;
    if (c.supply) this.g.supply.opened(c.supply);
    else {
      this.glows.setMatrixAt(c.i, _m.makeScale(0, 0, 0));
      this.glows.instanceMatrix.needsUpdate = true;
    }
    const p = this.g.player;
    const d = p.feet.distanceTo(c.pos);
    if (d < 26) this.g.audio.play('ammoLid', { position: c.pos });
    return c.supply ? rollSupply(!rockets) : rollLoot(rockets);
  }

  /** eine KI öffnet die Kiste (bot.js): Inhalt für sie; beim Versorgungsabwurf erfährt man, wer ihn hat */
  openBy(c, key = null) {
    if (c.looted) return null;
    if (c.supply && key) this.g.match.onSupplyLost?.(key);
    return this._take(c, false);
  }

  /** pro Simulationsschritt: welche Kiste nah ist, Taste E */
  tick() {
    const g = this.g;
    const p = g.player;
    const m = g.match;
    this.near = null;
    if (!this.list.length || !p.alive || p.busy || g.piloting || g.nuke.cine || m.spectator || m.phase !== 'live') return;
    let best = ROYALE.reach;
    for (const c of this.list) {
      if (c.looted) continue;
      const dy = c.pos.y - p.feet.y;
      if (dy < -0.8 || dy > 1.4) continue;
      const d = Math.hypot(c.pos.x - p.feet.x, c.pos.z - p.feet.z);
      if (d < best) {
        best = d;
        this.near = c;
      }
    }
    if (this.near && g.input.consume('use')) this._open(this.near);
  }

  /** selbst geöffnet: Der Inhalt fliegt zu einem hin vor die Kiste (drops.js), aufheben muss man ihn selbst */
  _open(c) {
    const g = this.g;
    const items = this._take(c, true);
    this.near = null;
    g.match.onLoot?.(c);
    _p.set(c.pos.x, c.pos.y + H + 0.1, c.pos.z);
    if (c.supply) {
      // aus dem großen Block heraus: höher und weiter weg, sonst läge alles in der Palette
      _p.y = c.pos.y + 1.2;
      g.drops.spill(supplyList(), _p, g.player.feet, 1.25);
    } else g.drops.spill(lootList(items), _p, g.player.feet);
  }

  /** pro Bild: Deckel, Ring, Stern */
  update(dt) {
    if (!this.list.length) {
      this.prompt = false;
      return;
    }
    const g = this.g;
    this.time += dt;
    const cam = g.camera.position;
    const k = Math.min(1, dt * 7);
    for (const c of this.list) {
      const want = c.looted ? 1 : c === this.near ? PEEK : 0;
      if (c.open !== want) {
        c.open += (want - c.open) * (c.looted ? Math.min(1, dt * 5) : k);
        if (Math.abs(want - c.open) < 0.002) c.open = want;
        this._lid(c);
      }
      const d = cam.distanceTo(c.pos);
      const ring = !c.looted && d < RING_NEAR;
      if (c.ring.visible !== ring) c.ring.visible = ring;
      const icon = !c.looted && d < ICON_NEAR && d > 3;
      if (c.icon.visible !== icon) c.icon.visible = icon;
      if (icon) c.icon.position.y = c.pos.y + (c.high || 1.15) + Math.sin(this.time * 2.2 + c.phase) * 0.06;
    }
    const u = this.ringMat.uniforms;
    u.pulse.value = 0.6 + 0.4 * Math.sin(this.time * 3.2);
    this.iconMat.opacity = 0.88 + 0.12 * Math.sin(this.time * 3);
    this.prompt = g.state === 'playing' && !!this.near;
  }
}
