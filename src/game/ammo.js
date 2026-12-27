import * as THREE from 'three';
import { AMMO } from '../config.js';
import { MAP } from '../world/map.js';

// Munitionskisten (Finn 11.12.2026: „dass man sieht, dass man die aufheben kann, so ein bisschen
// interaktiv"). Olivgrüne Blechkisten stehen an festen Stellen jeder Karte (MAP.ammo, gespiegelt in die
// andere Hälfte wie die Requisiten), meist oben auf einer Holzkiste in Hüft- bis Brusthöhe. Ein
// leuchtender Ring und ein schwebendes Symbol zeigen sie von weitem, auf dem Radar sind sie gelbe
// Kästchen. Kommt man heran, klappt der Deckel auf (Patronen darin) und unter dem Fadenkreuz steht
// „E Munition aufnehmen" (am Handy der Knopf „Munition"). Aufnehmen füllt Magazin und Vorrat aller
// Waffen; danach ist die Kiste weg, der Ring füllt sich, bis eine neue da ist (Partie 30 s, Training 10 s).
// Jeder hat seine eigenen Kisten, übers Netz geht dabei nichts: Wer neu startet, findet alle voll.

export const RING_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Ring am Boden: voll leuchtend (bereit) oder als Kreisbogen, der sich bis zur nächsten Kiste füllt
export const RING_FS = /* glsl */ `
uniform vec3 color;
uniform vec3 dim;
uniform float progress;
uniform float pulse;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float band = smoothstep(0.74, 0.8, r) * (1.0 - smoothstep(0.9, 0.97, r));
  float glow = (1.0 - smoothstep(0.15, 0.95, r)) * 0.22 * pulse;
  float a = fract(atan(p.x, -p.y) / 6.2831853 + 0.5);
  float on = step(a, progress);
  vec3 c = mix(dim * band, color * (band * (0.75 + 0.25 * pulse) + glow), on);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Symbol über der Kiste: drei Patronen in einem Kreis (einmal gezeichnet) */
function iconTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.beginPath();
  x.arc(64, 64, 56, 0, Math.PI * 2);
  x.fillStyle = 'rgba(16, 18, 12, 0.8)';
  x.fill();
  x.lineWidth = 7;
  x.strokeStyle = '#ffbf45';
  x.stroke();
  for (const dx of [-23, 0, 23]) {
    const cx = 64 + dx;
    // Geschoss (Kupfer), Hülse (Messing) mit Rand unten
    x.fillStyle = '#ef9a52';
    x.beginPath();
    x.moveTo(cx - 8, 52);
    x.lineTo(cx - 8, 46);
    x.quadraticCurveTo(cx - 7, 30, cx, 24);
    x.quadraticCurveTo(cx + 7, 30, cx + 8, 46);
    x.lineTo(cx + 8, 52);
    x.closePath();
    x.fill();
    x.fillStyle = '#ffd36b';
    x.fillRect(cx - 8, 54, 16, 36);
    x.fillRect(cx - 9.5, 90, 19, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _v = new THREE.Vector3();
const _vel = new THREE.Vector3();
const TAKE = 0.32;
const POP = 0.4;
const LID_OPEN = 1.85;
// Deckel: Scharnier hinten, die Vorderkante liegt 0,31 m davor. Steht man hinter der Kiste, klappt er
// stattdessen um die Vorderkante auf (immer vom Spieler weg, sonst stünde er vor dem Inhalt)
const LID_DEPTH = 0.31;
// so weit sinken die Patronen bei geschlossenem Deckel (beim Öffnen kommen sie hoch)
const ROUNDS_DROP = 0.04;

export class AmmoCrates {
  constructor(game, model) {
    this.g = game;
    this.template = model?.getObjectByName('AmmoBox') || null;
    this.group = new THREE.Group();
    this.group.name = 'Munitionskisten';
    game.scene.add(this.group);
    this.icon = iconTexture();
    this.ringGeo = new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2);
    this.list = [];
    this.near = null;
    this.need = 0;
    this.time = 0;
    this.spawns = -1;
  }

  /** Kisten der aktuellen Karte aufstellen (beim Laden einer Karte) */
  build() {
    this.clear();
    if (!this.template) return;
    const spots = [];
    for (const [x, z, yaw, y = 0] of MAP.ammo || []) {
      spots.push([x, z, yaw, y]);
      if (!MAP.noMirror) spots.push([-x, -z, yaw + Math.PI, y]);
    }
    spots.forEach(([x, z, yaw, y], i) => {
      const root = new THREE.Group();
      root.position.set(x, y, z);
      root.rotation.y = yaw;
      const box = this.template.clone();
      box.traverse((o) => {
        if (o.isMesh) o.castShadow = o.receiveShadow = true;
      });
      const lid = box.getObjectByName('AmmoLid');
      const rounds = box.getObjectByName('AmmoRounds');
      rounds.visible = false;
      const hinge = lid.position.clone();
      const ring = new THREE.Mesh(this.ringGeo, new THREE.ShaderMaterial({
        uniforms: {
          color: { value: new THREE.Color(1.0, 0.7, 0.22) },
          dim: { value: new THREE.Color(0.22, 0.22, 0.2) },
          progress: { value: 1 },
          pulse: { value: 1 },
        },
        vertexShader: RING_VS,
        fragmentShader: RING_FS,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      ring.position.y = 0.012;
      ring.renderOrder = 2;
      const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.icon, transparent: true, depthWrite: false }));
      icon.scale.setScalar(0.44);
      icon.position.y = 0.86;
      root.add(box, ring, icon);
      this.group.add(root);
      this.list.push({
        root, box, lid, rounds, ring, icon, hinge, side: 1,
        pos: new THREE.Vector3(x, y, z),
        ready: true, t: 0, cool: AMMO.cooldown, open: 0, wantOpen: false,
        takeT: -1, popT: -1, iconFade: 1, phase: i * 1.7,
      });
    });
  }

  clear() {
    for (const c of this.list) {
      c.ring.material.dispose();
      c.icon.material.dispose();
    }
    this.group.clear();
    this.list = [];
    this.near = null;
  }

  /** alle Kisten wieder voll (neues Leben, neue Runde) */
  reset() {
    for (const c of this.list) {
      c.ready = true;
      c.t = 0;
      c.takeT = c.popT = -1;
      c.box.visible = true;
      c.box.position.set(0, 0, 0);
      c.box.rotation.set(0, 0, 0);
      c.box.scale.setScalar(1);
    }
  }

  /** Kiste woanders hinstellen (der Panzer schiebt sie weg, umfahren.js) */
  move(c, x, y, z) {
    c.heim ||= c.pos.clone();
    c.pos.set(x, y, z);
    c.root.position.copy(c.pos);
  }

  /** wie viele Schuss allen Waffen fehlen (Magazin und Vorrat) */
  _missing() {
    const inv = this.g.weapons.inv;
    let n = 0;
    for (const k of inv.keys) {
      const w = inv.slots[k];
      if (w?.def.mag) n += Math.max(0, w.def.mag - w.mag) + Math.max(0, (w.def.reserve ?? 0) - w.reserve);
    }
    return n;
  }

  /** pro Simulationsschritt: Wartezeiten, welche Kiste nah ist, Taste E */
  tick(dt) {
    const g = this.g;
    const p = g.player;
    // neues Leben (auch neue Runde): alle Kisten voll
    if (p.spawns !== this.spawns) {
      this.spawns = p.spawns;
      this.reset();
    }
    for (const c of this.list) {
      if (c.ready) continue;
      c.t -= dt;
      if (c.t <= 0) this._back(c);
    }
    this.near = null;
    const m = g.match;
    if (!p.alive || p.busy || g.piloting || g.nuke.cine || m.spectator || m.waiting) return;
    let best = AMMO.reach;
    for (const c of this.list) {
      const dy = c.pos.y - p.feet.y;
      if (dy < -0.7 || dy > 1.6) continue;
      const d = Math.hypot(c.pos.x - p.feet.x, c.pos.z - p.feet.z);
      if (d < best) {
        best = d;
        this.near = c;
      }
    }
    const c = this.near;
    if (!c) return;
    this.need = this._missing();
    // die Bombe geht vor (auch sie liegt auf der Taste E)
    if (!c.ready || m.useAction) return;
    if (g.input.consume('use')) this.take(c);
  }

  /** Munition aus der Kiste nehmen: alle Waffen voll, Kiste weg, nach der Wartezeit kommt eine neue */
  take(c) {
    const g = this.g;
    const added = this._missing();
    if (!added) {
      g.audio.play('deny');
      return false;
    }
    for (const k of g.weapons.inv.keys) {
      const w = g.weapons.inv.slots[k];
      if (!w?.def.mag) continue;
      w.mag = w.def.mag;
      w.reserve = w.def.reserve ?? 0;
    }
    this.need = 0;
    c.ready = false;
    c.cool = c.t = g.mode === 'training' ? AMMO.training : AMMO.cooldown;
    c.takeT = 0;
    c.popT = -1;
    g.hud.onAmmo();
    g.hud.ammoGain(added);
    g.audio.play('ammoPickup');
    // ein paar Messing-Funken, wo der Deckel war
    _v.copy(c.pos).add(_vel.set(0, 0.3, 0));
    for (let i = 0; i < 14; i++) {
      _vel.set(Math.random() - 0.5, 0.6 + Math.random() * 0.6, Math.random() - 0.5).normalize().multiplyScalar(1.5 + Math.random() * 2);
      g.effects.sparks.spawn(_v, _vel, { color: [3.2, 2.2, 0.7], life: 0.3 + Math.random() * 0.3, size0: 0.04, size1: 0.01, gravity: 6, drag: 1.5 });
    }
    return true;
  }

  _back(c) {
    c.ready = true;
    c.t = 0;
    c.takeT = -1;
    c.popT = 0;
    c.box.visible = true;
    c.box.position.set(0, 0, 0);
    c.box.rotation.set(0, 0, 0);
    // nur zu hören, wer in der Nähe ist
    const p = this.g.player;
    if (p.alive && p.feet.distanceTo(c.pos) < 18) this.g.audio.play('ammoBack', { position: c.pos });
  }

  /** pro Bild: Deckel, Aufnehmen und Auftauchen, Ring, Symbol und der Hinweis unter dem Fadenkreuz */
  update(dt) {
    const g = this.g;
    this.time += dt;
    for (const c of this.list) {
      const near = c === this.near;
      const want = c.ready && near;
      if (want && !c.wantOpen) {
        g.audio.play('ammoLid', { position: c.pos });
        // vor oder hinter der Kiste? (vorne = +z im Modell, dort steht "MUNITION" mit dem Kaliber)
        if (c.open < 0.05) c.side = c.root.worldToLocal(_v.copy(g.player.feet)).z >= 0 ? 1 : -1;
      }
      c.wantOpen = want;
      c.open += ((want ? 1 : 0) - c.open) * Math.min(1, dt * 9);
      if (c.takeT >= 0) {
        // Aufnehmen: Kiste hebt sich, dreht sich und wird kleiner
        c.takeT += dt;
        const k = Math.min(1, c.takeT / TAKE);
        c.open = 1;
        c.box.position.y = k * 0.35;
        c.box.rotation.y = k * 1.4;
        c.box.scale.setScalar(Math.max(0.001, (1 - k) * (1 - k)));
        if (k >= 1) {
          c.takeT = -1;
          c.box.visible = false;
          c.open = 0;
        }
      } else if (c.popT >= 0) {
        // neue Kiste: kurz aufploppen
        c.popT += dt;
        const k = Math.min(1, c.popT / POP);
        c.box.scale.setScalar(k < 1 ? 0.3 + 0.7 * k + Math.sin(k * Math.PI) * 0.22 : 1);
        if (k >= 1) c.popT = -1;
      }
      const ang = c.open * LID_OPEN * c.side;
      const q = c.side > 0 ? 0 : LID_DEPTH;
      c.lid.rotation.x = -ang;
      c.lid.position.set(c.hinge.x, c.hinge.y + q * Math.sin(-ang), c.hinge.z + q - q * Math.cos(ang));
      c.rounds.visible = c.box.visible && c.open > 0.02;
      c.rounds.position.y = (c.open - 1) * ROUNDS_DROP;
      // Symbol: schwebt über vollen Kisten, nah dran blendet es aus (dann geht der Deckel auf)
      c.iconFade += ((c.ready && !near ? 1 : 0) - c.iconFade) * Math.min(1, dt * 6);
      c.icon.visible = c.iconFade > 0.01;
      c.icon.material.opacity = c.iconFade * (0.85 + 0.15 * Math.sin(this.time * 3 + c.phase));
      c.icon.position.y = 0.86 + Math.sin(this.time * 2.2 + c.phase) * 0.05;
      const u = c.ring.material.uniforms;
      u.progress.value = c.ready ? 1 : 1 - Math.max(0, c.t) / c.cool;
      u.pulse.value = c.ready ? 0.55 + 0.45 * Math.sin(this.time * 3.2 + c.phase) : 0;
    }
    let kind = null;
    let secs = 0;
    let item = null;
    const c = this.near;
    if (g.state === 'playing' && g.loot?.prompt) {
      // Battle Royale: eine Beutekiste geht vor (loot.js)
      kind = 'loot';
    } else if (g.state === 'playing' && g.drops?.prompt) {
      // Battle Royale: Beute am Boden (drops.js)
      kind = 'item';
      item = g.drops.prompt;
    } else if (g.state === 'playing' && g.tanks?.prompt) {
      // Panzer (game/tank.js), vor der Munitionskiste
      kind = 'tank';
    } else if (g.state === 'playing' && c && !g.match.useAction) {
      if (!c.ready) {
        kind = 'wait';
        secs = Math.max(1, Math.ceil(c.t));
      } else {
        kind = this.need > 0 ? 'ready' : 'full';
      }
    }
    g.hud.pickup(kind, secs, item);
  }
}
