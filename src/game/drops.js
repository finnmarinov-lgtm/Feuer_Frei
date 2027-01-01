import * as THREE from 'three';
import { ARMOR, RARITY, ROYALE, WEAPONS, itemDef, rarityOf } from '../config.js';
import { flattenParts, worldMaterial } from '../engine/merge.js';
import { WERFER_HAUT, nurGrob } from '../weapons/fassung.js';
import { RING_FS, RING_VS } from './ammo.js';
import { PAINT } from './cosmetics.js';
import { itemMesh } from '../weapons/items.js';

// Beute am Boden im Battle Royale (seit 14.12.2026). Finns Wunsch vom 13.12.2026: „Die Waffen sollen außerdem beim
// Battle Royale aus den Kisten nur rausdroppen, und die anderen Sachen auch. Man kann sie sich nur rausnehmen“, und
// das Ganze mehr wie in Warzone und Fortnite. Eine geöffnete Kiste (loot.js) wirft ihren Inhalt vor sich auf den
// Boden, besiegte KI-Spieler lassen ihre Waffen und Munition fallen (royale.js). Jedes Stück liegt einzeln da: das
// echte Modell, darunter ein Leuchtring in der Farbe seiner Seltenheit (RARITY in config.js), seltene Stücke dazu mit
// einem Lichtstrahl, den man von weitem sieht. Mit E (am Handy dem Knopf „Aufheben“) nimmt man das Stück, auf das man
// schaut. Waffen und Granaten kommen auf einen der fünf Plätze (inventory.js). Sind alle voll, tauscht man gegen das,
// was man in der Hand hält, und das alte fällt hin. Munition und Westen nimmt man sofort.
// Das Battle Royale läuft nur im eigenen Browser (royale.js): Nichts hiervon geht übers Netz.

// so lange fliegt ein Stück aus der Kiste (s), so hoch ist der Bogen (m)
const FLY = 0.6;
const ARC = 0.55;
// so nah (m) zeigen: Modell, Leuchtring, Lichtstrahl (weiter weg sieht man sie kaum, und es spart Aufrufe).
// Schatten werfen die Stücke nicht: Flach am Boden sähe man ihn kaum, und schwache PCs sparen je Stück einen Aufruf.
const MODEL_NEAR = 60;
const RING_NEAR = 36;
const BEAM_NEAR = 240;
const BEAM_H = 8;
// so hoch über dem Boden der Physik liegen Stück und Leuchtring: Der sichtbare Fußboden der Häuser ist 2,5 cm
// dick (insel.js), darunter verschwand der Ring
const LIFT = 0.012;
const RING_Y = 0.035;
// höchstens so viele Stücke auf der Insel (sonst verschwinden die ältesten)
const LIMIT = 160;
// so weit (Bogenmaß) neben der gewünschten Richtung sucht spill nach Platz, wenn eine Wand im Weg ist
const TRY = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];

const NAMES = { ammo: 'Munition', vest: 'Schutzweste', helmet: 'Weste + Helm' };
/** Name eines Stücks (Waffen und Granaten aus WEAPONS) */
export const nameOf = (id) => NAMES[id] || itemDef(id)?.name || id;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

// Lichtstrahl: unten kräftig, nach oben ausgeblendet (wird aufaddiert)
const BEAM_VS = /* glsl */ `
varying float vY;
void main() {
  vY = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const BEAM_FS = /* glsl */ `
uniform vec3 color;
uniform float alpha;
varying float vY;
void main() {
  float a = pow(1.0 - vY, 1.7) * alpha;
  gl_FragColor = vec4(color * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const box = (w, h, d, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};

// Munitionsdose nach dem Vorbild der M2A1 (olivgrün, Deckel mit Griff, gelbe Beschriftung), etwa 29 x 19 x 15 cm
function ammoCan() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x4a5232, roughness: 0.55, metalness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x30351f, roughness: 0.6, metalness: 0.4 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.75 });
  g.add(
    box(0.29, 0.17, 0.15, body, 0, 0.085, 0),
    box(0.3, 0.025, 0.16, dark, 0, 0.18, 0),
    box(0.12, 0.014, 0.022, dark, 0, 0.2, 0),
    box(0.13, 0.035, 0.003, paint, 0, 0.1, 0.077),
  );
  return g;
}

// Schutzweste (Plattenträger), flach hingelegt: Vorderteil mit Schlaufenreihen, Seitenteile, Schulterträger;
// mit Helm liegt ein Gefechtshelm daneben
function vestModel(helmet) {
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x5e5a3b, roughness: 0.95 });
  const strap = new THREE.MeshStandardMaterial({ color: 0x45422b, roughness: 0.95 });
  g.add(box(0.3, 0.05, 0.36, cloth, 0, 0.025, 0));
  for (const z of [-0.07, 0, 0.07]) g.add(box(0.27, 0.008, 0.022, strap, 0, 0.054, z));
  for (const s of [-1, 1]) {
    g.add(box(0.12, 0.03, 0.2, cloth, s * 0.2, 0.015, 0.03));
    g.add(box(0.06, 0.03, 0.13, strap, s * 0.09, 0.02, -0.23));
  }
  if (helmet) {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4d5236, roughness: 0.8 }));
    shell.scale.set(1, 0.85, 1.12);
    shell.position.set(0.34, 0.012, 0.04);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.126, 0.012, 6, 20), strap);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1, 1.12, 1);
    rim.position.set(0.34, 0.012, 0.04);
    g.add(shell, rim);
  }
  return g;
}

export class Drops {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    this.group.name = 'Beute am Boden';
    game.scene.add(this.group);
    this.list = [];
    this.near = null;
    this.prompt = null;
    this.time = 0;
    this.templates = new Map();
    this.ringMats = new Map();
    this.beamMats = new Map();
    this.ringGeo = new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2);
    this.beamGeo = new THREE.CylinderGeometry(0.045, 0.045, BEAM_H, 6, 1, true).translate(0, BEAM_H / 2, 0);
  }

  clear() {
    for (const it of this.list) this._unmount(it);
    this.list = [];
    this.near = null;
    this.prompt = null;
  }

  // ---------- Aussehen ----------
  _ringMat(rarity) {
    let m = this.ringMats.get(rarity);
    if (!m) {
      const c = new THREE.Color(RARITY[rarity].color);
      m = new THREE.ShaderMaterial({
        uniforms: { color: { value: c.multiplyScalar(1.3) }, dim: { value: new THREE.Color(0, 0, 0) }, progress: { value: 1 }, pulse: { value: 1 } },
        vertexShader: RING_VS,
        fragmentShader: RING_FS,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.ringMats.set(rarity, m);
    }
    return m;
  }

  _beamMat(rarity) {
    let m = this.beamMats.get(rarity);
    if (!m) {
      m = new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color(RARITY[rarity].color) }, alpha: { value: 0.75 } },
        vertexShader: BEAM_VS,
        fragmentShader: BEAM_FS,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.beamMats.set(rarity, m);
    }
    return m;
  }

  /** Vorlage eines Stücks (einmal gebaut, danach nur geklont): liegt flach, unterste Stelle bei y = 0 */
  _template(id) {
    let t = this.templates.get(id);
    if (t) return t;
    t = new THREE.Group();
    // Dose und Weste bestehen aus vielen Kästen: zu einem Teil zusammengefasst, ein Aufruf je Stück
    if (id === 'ammo') t.add(flattenParts(ammoCan()));
    else if (id === 'vest' || id === 'helmet') t.add(flattenParts(vestModel(id === 'helmet')));
    else if (itemDef(id)?.item) t.add(this._lay(flattenParts(itemMesh(id)), true));
    else t.add(this._lay(this._weapon(id)));
    this.templates.set(id, t);
    return t;
  }

  // Waffe oder Granate aus dem Modell der Ich-Ansicht, ohne Hände, ganz zusammengefasst (wie in fremder Hand)
  _weapon(id) {
    const def = WEAPONS[id];
    const src = this.g.assets.models[def.model];
    const w = src ? src.clone() : box(0.3, 0.06, 0.06, new THREE.MeshStandardMaterial({ color: 0x333333 }), 0, 0, 0);
    const remove = [];
    w.traverse((o) => {
      if (/^(Hand|Wrist|Sleeve)/.test(o.name)) remove.push(o);
      else if (o.isMesh) {
        o.castShadow = false;
        o.material = worldMaterial(o.material);
      }
    });
    for (const o of remove) o.removeFromParent();
    nurGrob(w);
    // dieselbe Aufteilung wie in remote.js (_weaponModel): Das Ergebnis liegt dort schon im Zwischenspeicher
    flattenParts(w, PAINT[id] || [WERFER_HAUT[id]], ['Muzzle']);
    w.getObjectByName('Muzzle')?.removeFromParent();
    return w;
  }

  // hinlegen: Stehendes (Granaten) kippt um, Längliches (Waffen) rollt auf die Seite; mittig und auf den Boden
  _lay(obj, faceUp = false) {
    obj.updateMatrixWorld(true);
    _box.setFromObject(obj).getSize(_size);
    // Heilitems und Platten: Vorderseite (+z, mit Erste-Hilfe-Zeichen oder Etikett) nach oben, sonst lagen sie
    // mit dem Zeichen nach unten und waren auf dem Gras kaum zu sehen
    if (faceUp) obj.rotation.x = -Math.PI / 2;
    else if (_size.y >= _size.x && _size.y >= _size.z) obj.rotation.x = Math.PI / 2;
    else if (_size.z >= _size.x) obj.rotation.z = Math.PI / 2;
    else obj.rotation.x = Math.PI / 2;
    obj.updateMatrixWorld(true);
    _box.setFromObject(obj);
    _box.getCenter(_v);
    obj.position.set(-_v.x, -_box.min.y, -_v.z);
    return obj;
  }

  _mount(it) {
    it.root = this._template(it.id).clone();
    it.root.visible = false;
    it.ring = new THREE.Mesh(this.ringGeo, this._ringMat(it.rarity));
    it.ring.renderOrder = 2;
    it.ring.visible = false;
    this.group.add(it.root, it.ring);
    if (RARITY[it.rarity].beam) {
      it.beam = new THREE.Mesh(this.beamGeo, this._beamMat(it.rarity));
      it.beam.visible = false;
      this.group.add(it.beam);
    }
  }

  _unmount(it) {
    this.group.remove(it.root, it.ring);
    if (it.beam) this.group.remove(it.beam);
  }

  // ---------- hinwerfen ----------
  /**
   * Stücke verteilen: list = [{ id, count, mag, reserve }] (id: Waffe, Granate, 'ammo', 'vest' oder 'helmet'),
   * from = Ort, aus dem sie fliegen; toward = dorthin bevorzugt (die Seite, auf der man steht), sonst rundherum
   */
  spill(list, from, toward = null, near = 0.85) {
    const n = list.length;
    if (!n) return;
    const base = toward ? Math.atan2(toward.x - from.x, toward.z - from.z) : Math.random() * Math.PI * 2;
    const spread = toward ? Math.PI * 0.95 : Math.PI * 2;
    list.forEach((spec, i) => {
      const t = n > 1 ? (toward ? i / (n - 1) : i / n) - 0.5 : 0;
      const a = base + t * spread + (Math.random() - 0.5) * 0.25;
      this._add(spec, from, a, near + Math.random() * 0.6, i * 0.07);
    });
  }

  _add(spec, from, a, dist, delay) {
    const g = this.g;
    // nicht durch Wände: erst die gewünschte Richtung, sonst immer weiter daneben, bis eine frei genug ist
    // (sonst die mit dem meisten Platz). Die Kisten selbst haben keinen Körper, daher der Mindestabstand in spill.
    let best = a, room = -1;
    for (const off of TRY) {
      _d.set(Math.sin(a + off), 0, Math.cos(a + off));
      const wall = g.physics.raycast(from, _d, dist + 0.35);
      const free = wall ? wall.distance - 0.35 : dist;
      if (free > room) {
        room = free;
        best = a + off;
      }
      if (free >= dist) break;
    }
    dist = Math.max(0.1, Math.min(dist, room));
    _d.set(Math.sin(best), 0, Math.cos(best));
    const x = from.x + _d.x * dist, z = from.z + _d.z * dist;
    // darunter der Boden (auch ein Stockwerk oder eine Kiste)
    _w.set(x, from.y + 0.6, z);
    const hit = g.physics.raycast(_w, DOWN, 40);
    const y = hit ? _w.y - hit.distance : from.y - 0.9;
    const def = itemDef(spec.id);
    const it = {
      id: spec.id, def, count: spec.count ?? 1, rarity: rarityOf(spec.id),
      mag: spec.mag ?? def?.mag ?? 0, reserve: spec.reserve ?? def?.reserve ?? 0,
      from: from.clone(), pos: new THREE.Vector3(x, y + LIFT, z), yaw: Math.random() * Math.PI * 2,
      t: -delay, landed: false, root: null, ring: null, beam: null,
    };
    this._mount(it);
    it.ring.position.set(x, y + RING_Y, z);
    if (it.beam) it.beam.position.set(x, y, z);
    this.list.push(it);
    // zu viel auf der Insel: das älteste liegende verschwindet
    if (this.list.length > LIMIT) {
      const old = this.list.findIndex((o) => o.landed && o !== this.near);
      if (old >= 0) this._unmount(this.list.splice(old, 1)[0]);
    }
    return it;
  }

  /** Sachen aus der Hand fallen lassen (beim Tauschen): vor die Füße, in Blickrichtung */
  drop(w) {
    const p = this.g.player;
    _v.set(p.feet.x, p.feet.y + 0.9, p.feet.z);
    _w.set(p.feet.x - Math.sin(p.yaw) * 2, p.feet.y, p.feet.z - Math.cos(p.yaw) * 2);
    this.spill([{ id: w.id, count: w.count ?? 1, mag: w.mag, reserve: w.reserve }], _v, _w);
  }

  /** Stück woanders hinlegen (was darunter stand, ist umgefallen: umfahren.js) */
  move(it, x, y, z) {
    it.pos.set(x, y, z);
    if (it.landed) it.root.position.copy(it.pos);
    it.ring.position.set(x, y - LIFT + RING_Y, z);
    it.beam?.position.set(x, y - LIFT, z);
  }

  _remove(it) {
    const i = this.list.indexOf(it);
    if (i >= 0) this.list.splice(i, 1);
    this._unmount(it);
    if (this.near === it) this.near = null;
  }

  // ---------- aufheben ----------
  /** pro Simulationsschritt: auf welches Stück man schaut, Taste E (vor den Kisten, loot.js) */
  tick() {
    const g = this.g;
    const p = g.player;
    const m = g.match;
    this.near = null;
    if (!this.list.length || !p.alive || p.busy || g.piloting || g.nuke.cine || m.spectator || m.phase !== 'live') return;
    p.eyePosition(_eye);
    _dir.set(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch));
    let best = null, bestScore = Infinity;
    for (const it of this.list) {
      if (!it.landed) continue;
      const dy = it.pos.y - p.feet.y;
      if (dy < -0.9 || dy > 1.5) continue;
      const flat = Math.hypot(it.pos.x - p.feet.x, it.pos.z - p.feet.z);
      if (flat > ROYALE.pick) continue;
      // vor allem, wie genau man hinschaut, dazu ein wenig die Entfernung
      _v.set(it.pos.x - _eye.x, it.pos.y + 0.08 - _eye.y, it.pos.z - _eye.z);
      const cos = _v.dot(_dir) / Math.max(0.01, _v.length());
      const score = (1 - cos) * 6 + flat * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = it;
      }
    }
    this.near = best;
    if (best && g.input.consume('use')) this._pick(best);
  }

  _needAmmo() {
    const inv = this.g.weapons.inv;
    return inv.keys.some((k) => {
      const w = inv.slots[k];
      return w?.def.mag && w.reserve < w.def.reserve;
    });
  }

  _pick(it) {
    const g = this.g;
    const p = g.player;
    const inv = g.weapons.inv;
    if (it.id === 'ammo') {
      if (!this._needAmmo()) return g.audio.play('deny');
      for (const k of inv.keys) {
        const w = inv.slots[k];
        if (w?.def.mag) w.reserve = w.def.reserve;
      }
    } else if (it.id === 'vest' || it.id === 'helmet') {
      const helmet = it.id === 'helmet';
      if (p.armor >= ARMOR.points && (!helmet || p.helmet)) return g.audio.play('deny');
      p.armor = ARMOR.points;
      if (helmet) p.helmet = true;
    } else {
      const how = inv.fit(it);
      if (how.full || how.maxed) return g.audio.play('deny');
      const old = inv.put(it, how);
      if (old) this.drop(old);
      g.weapons.onPicked(how.slot, !how.ammo && !how.stack);
      g.audio.play('ammoPickup');
      g.hud.onAmmo?.();
      // ein Rest vom Stapel bleibt liegen
      if (it.count <= 0) this._remove(it);
      return;
    }
    this._remove(it);
    g.audio.play('ammoPickup');
    g.hud.onAmmo?.();
    g.hud.onWeaponChange();
  }

  /** Hinweis für die Anzeige (hud.pickup): Text, ob es geht, Farbe und Name der Seltenheit */
  _prompt(it) {
    const g = this.g;
    const p = g.player;
    const inv = g.weapons.inv;
    const name = nameOf(it.id);
    const r = RARITY[it.rarity];
    let text, ok = true;
    if (it.id === 'ammo') {
      ok = this._needAmmo();
      text = ok ? 'Munition aufnehmen' : 'Munition ist voll';
    } else if (it.id === 'vest' || it.id === 'helmet') {
      ok = p.armor < ARMOR.points || (it.id === 'helmet' && !p.helmet);
      text = ok ? `${name} anziehen` : `${name} hast du schon`;
    } else {
      const how = inv.fit(it);
      if (how.full) {
        ok = false;
        text = `${name}: alle Plätze voll, zum Tauschen etwas in die Hand nehmen`;
      } else if (how.maxed) {
        ok = false;
        text = `Munition für ${name} ist voll`;
      } else if (how.ammo) text = `Munition aus ${name} nehmen`;
      else if (how.swap) text = `${name} gegen ${inv.slots[how.slot].def.name} tauschen`;
      else text = `${name} aufheben`;
    }
    return { text, ok, color: r.color, tag: r.name, count: it.count };
  }

  /** pro Bild: Flug aus der Kiste, was man in welcher Entfernung sieht, Hinweis */
  update(dt) {
    if (!this.list.length) {
      this.prompt = null;
      return;
    }
    const g = this.g;
    this.time += dt;
    const cam = g.camera.position;
    for (const it of this.list) {
      if (!it.landed) {
        it.t += dt;
        if (it.t < 0) continue;
        const k = Math.min(1, it.t / FLY);
        it.root.visible = true;
        it.root.position.lerpVectors(it.from, it.pos, k);
        it.root.position.y += Math.sin(k * Math.PI) * ARC;
        it.root.rotation.y = it.yaw + (1 - k) * 6;
        if (k >= 1) {
          it.landed = true;
          it.root.position.copy(it.pos);
          it.root.rotation.y = it.yaw;
        }
        continue;
      }
      const d = cam.distanceTo(it.pos);
      const model = d < MODEL_NEAR;
      if (it.root.visible !== model) it.root.visible = model;
      const ring = d < RING_NEAR;
      if (it.ring.visible !== ring) it.ring.visible = ring;
      if (it.beam) {
        const beam = d < BEAM_NEAR && d > 3;
        if (it.beam.visible !== beam) it.beam.visible = beam;
      }
      // das Stück, auf das man schaut, leuchtet größer
      const s = it === this.near ? 1.3 : 1;
      if (it.ring.scale.x !== s) it.ring.scale.setScalar(s);
    }
    const pulse = 0.6 + 0.4 * Math.sin(this.time * 3.2);
    for (const m of this.ringMats.values()) m.uniforms.pulse.value = pulse;
    for (const m of this.beamMats.values()) m.uniforms.alpha.value = 0.6 + 0.15 * pulse;
    this.prompt = g.state === 'playing' && this.near ? this._prompt(this.near) : null;
  }
}
