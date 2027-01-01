import * as THREE from 'three';
import { ITEMS, KNIFE_SKINS, WEAPONS } from '../config.js';
import { sparkTexture } from '../effects/textures.js';
import { muendungsfeuer } from '../effects/muendung.js';
import { mergeByMaterial } from '../engine/merge.js';
import { applyFinish } from './finishes.js';
import { itemMesh } from './items.js';
import { PAINT, SLEEVE, emptyLooks, skinOf } from '../game/cosmetics.js';
import { armeAnlegen, haendeVorbereiten, setzeStufe } from './haende.js';
import { grobAbtrennen, hautStufe, paaren } from './fassung.js';

const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
// 0 -> 1 -> 0 mit weichen Übergängen am Anfang (a) und Ende (b)
const bell = (t, a, b) => (t < a ? smooth(t / a) : t > 1 - b ? smooth((1 - t) / b) : 1);
const seg = (t, a, b) => smooth((t - a) / (b - a));

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _off = new THREE.Vector3();
const _offRot = new THREE.Euler();
const _hand = new THREE.Vector3();
const _low = new THREE.Vector3();
const _m = new THREE.Matrix4();
const FORWARD = new THREE.Vector3(0, 0, -1);
const ZERO = new THREE.Vector3();
// Hand weg nach unten (aus dem Bild), um ein neues Magazin zu holen
const HAND_AWAY = new THREE.Vector3(0, -0.26, 0.1);
// so weit unter dem Schacht setzt die Hand das neue Magazin an
const MAG_INSERT = 0.07;
// Nachziehen bei Mausbewegung: so lang ist ein Schritt der Feder höchstens (Sekunden). Mit einem
// Schritt pro Bild schaukelte sie sich unter 30 Bildern pro Sekunde auf: die Waffe sprang von
// Bild zu Bild auf und ab und verschwand am Ende ganz (Schul-Laptop).
const SWAY_STEP = 1 / 120;
// Haltung beim Nachladen (Drehung in Radiant, Verschiebung in Metern)
const RELOAD_TILT = { rz: -0.55, rx: 0.4, ry: 0.12, px: -0.06, py: 0.075, pz: 0.02 };
const RELOAD_TILT_PLAIN = { rz: 0.5, rx: 0.2, ry: 0, px: -0.02, py: -0.035, pz: 0 };
// Messer hochwerfen (Begutachten, F): Dauer, Abwurf und Fangen (Anteil der Dauer), Wurfhöhe in
// Metern, Umdrehungen in der Luft und die Drehachse (in Blickrichtung gesehen, x rechts, y oben)
const TOSS = { dur: 1.5, up: 0.22, catch: 0.72, height: 0.15, turns: 2, axis: new THREE.Vector3(0.3, 0.12, 1).normalize() };
const _ta = new THREE.Vector3();
const _tb = new THREE.Vector3();
const _tc = new THREE.Vector3();
const _tq = new THREE.Quaternion();
const _tm = new THREE.Matrix4();

// Anschlagshaltung aus den Visierpunkten im Modell: die Linie Kimme -> Korn liegt genau
// auf der Blickachse, die Kimme sitzt "eye" Meter vor dem Auge.
function adsPose(model, eye) {
  const rear = model.getObjectByName('SightRear');
  const front = model.getObjectByName('SightFront');
  if (!rear || !front) return null;
  model.updateMatrixWorld(true);
  const r = rear.getWorldPosition(new THREE.Vector3());
  const f = front.getWorldPosition(new THREE.Vector3());
  const quat = new THREE.Quaternion().setFromUnitVectors(f.sub(r).normalize(), FORWARD);
  const pos = new THREE.Vector3(0, 0, -eye).sub(r.applyQuaternion(quat));
  return { pos, quat };
}

// Messer: alles außer Hand und Arm in eine eigene Gruppe "Toss" (zum Hochwerfen). Sie sitzt genau
// dort, wo vorher die Teile hingen, an der Haltung ändert sich nichts.
function tossGroup(model) {
  const ARM = /^(Hand|Wrist|Sleeve)R/;
  let root = null;
  model.traverse((o) => { if (!root && ARM.test(o.name)) root = o.parent; });
  if (!root) return null;
  const toss = new THREE.Group();
  toss.name = 'Toss';
  for (const c of [...root.children]) if (!ARM.test(c.name)) toss.add(c);
  root.add(toss);
  return toss;
}

// Mitte aller Teile einer Gruppe, in ihren eigenen Koordinaten
function centerOf(group) {
  group.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const box = new THREE.Box3();
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
  });
  return box.getCenter(new THREE.Vector3());
}

// Okularglas der Raketenwerfer-Optik: getöntes Glas, dunkler zum Rand, darauf das Absehen der Optik
// (Nashorn: Winkel mit Entfernungsstrichen wie in ui/optik.js, Habicht: Kreis) und eine Spiegelung
const EYEPIECE = {};
function eyepieceTexture(kind) {
  if (EYEPIECE[kind]) return EYEPIECE[kind];
  const S = 256, r = S / 2;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  let gr = x.createRadialGradient(r * 0.92, r * 0.88, 0, r, r, r);
  gr.addColorStop(0, '#c26a22');
  gr.addColorStop(0.5, '#74360f');
  gr.addColorStop(0.86, '#2a1005');
  gr.addColorStop(1, '#0d0502');
  x.fillStyle = gr;
  x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(18, 7, 1, 0.9)';
  x.lineWidth = S * 0.024;
  x.lineCap = 'round';
  x.beginPath();
  if (kind === 'lenk') {
    x.arc(r, r, r * 0.38, 0, Math.PI * 2);
    x.moveTo(r + S * 0.018, r);
    x.arc(r, r, S * 0.018, 0, Math.PI * 2);
  } else {
    x.moveTo(r - r * 0.32, r + r * 0.22);
    x.lineTo(r, r);
    x.lineTo(r + r * 0.32, r + r * 0.22);
    for (let i = 1; i <= 3; i++) {
      const y = r + r * (0.22 + 0.15 * i), w = r * (0.17 - 0.035 * i);
      x.moveTo(r - w, y);
      x.lineTo(r + w, y);
    }
  }
  x.stroke();
  // Spiegelung: weicher heller Bogen oben links, kleiner Lichtpunkt unten rechts
  x.save();
  x.translate(r * 0.66, r * 0.6);
  x.rotate(-0.65);
  x.scale(1, 0.42);
  gr = x.createRadialGradient(0, 0, 0, 0, 0, r * 0.46);
  gr.addColorStop(0, 'rgba(255, 238, 210, 0.6)');
  gr.addColorStop(1, 'rgba(255, 238, 210, 0)');
  x.fillStyle = gr;
  x.beginPath();
  x.arc(0, 0, r * 0.46, 0, Math.PI * 2);
  x.fill();
  x.restore();
  gr = x.createRadialGradient(r * 1.36, r * 1.38, 0, r * 1.36, r * 1.38, r * 0.09);
  gr.addColorStop(0, 'rgba(255, 245, 225, 0.55)');
  gr.addColorStop(1, 'rgba(255, 245, 225, 0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, S, S);
  // Fassung: dunkler Ring am Rand
  x.strokeStyle = 'rgba(0, 0, 0, 0.75)';
  x.lineWidth = S * 0.05;
  x.beginPath();
  x.arc(r, r, r - S * 0.025, 0, Math.PI * 2);
  x.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return (EYEPIECE[kind] = tex);
}

// Die Waffe in der Hand, in einer eigenen Szene und Kamera gezeichnet.
export class Viewmodel {
  constructor(assets, scene, camera) {
    this.scene = scene;
    this.camera = camera;
    scene.add(camera);
    this.root = new THREE.Group();
    camera.add(this.root);
    this.models = {};
    // Handschuhe und Ärmel an allen Waffen (weapons/haende.js)
    this.haende = assets.models.haende;
    this.arme = [];
    this.vorlagen = assets.models;
    haendeVorbereiten(this.haende);
    for (const [id, def] of Object.entries(WEAPONS)) {
      // das Messer gibt es in zwei Ausführungen (je Team eine), jede mit eigener Haltung
      const variants = def.slot === 'knife'
        ? Object.entries(KNIFE_SKINS).map(([skin, s]) => ({ key: `${id}:${skin}`, model: s.model, view: s.view }))
        : [{ key: id, model: def.model, view: def.view }];
      for (const v of variants) {
        const model = assets.models[v.model].clone();
        const grob = grobAbtrennen(model);
        this.arme.push(...armeAnlegen(model, v.model, assets.models.haende));
        model.traverse((o) => {
          if (o.isMesh) {
            o.frustumCulled = false;
            o.castShadow = o.receiveShadow = false;
          }
        });
        // 30 bis 40 Einzelteile pro Waffe: gleiche Materialien am selben Gelenk zusammenfassen
        mergeByMaterial(model);
        this.arme.push(...paaren(model, grob));
        model.visible = false;
        const toss = def.slot === 'knife' ? tossGroup(model) : null;
        const find = (n) => model.getObjectByName(n) || null;
        const parts = {
          mag: find('Mag'), slide: find('Slide'), bolt: find('Bolt'), pin: find('Pin'), pump: find('Pump'),
          muzzle: find('Muzzle'), eject: find('Eject'), armL: find('ArmL'), round: find('Round'),
          // Messer: Karambit dreht um den Ring, beim Butterfly klappen Klinge und zweite Griffhälfte
          spin: find('Spin'), blade: find('BladePivot'), bite: find('BitePivot'), toss,
        };
        const rest = {};
        for (const [k, o] of Object.entries(parts)) {
          if (o) rest[k] = { p: o.position.clone(), r: o.rotation.clone() };
        }
        const hip = {
          pos: new THREE.Vector3(...v.view.pos),
          quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...v.view.rot)),
        };
        const ads = def.ads ? adsPose(model, def.ads.eye) : null;
        const dot = def.reddot ? this._setupRedDot(model) : null;
        if (def.optic) this._setupEyepiece(model, def.rocket);
        const reload = parts.mag && parts.armL ? this._reloadSetup(parts) : null;
        this.models[v.key] = { model, parts, rest, hip, ads, dot, reload, tossCenter: toss ? centerOf(toss) : null };
      }
    }
    // Heilitems und Schutzplatten (Battle Royale): Hand aus dem Modell der Splittergranate, darin das Stück
    for (const [id, def] of Object.entries(ITEMS)) this.models[id] = this._itemModel(assets, id, def);
    // welches Messer man hat (im Duell je Team, im Training zufällig, siehe Game)
    this.knifeSkin = Math.random() < 0.5 ? 'karambit' : 'butterfly';
    // getragene Skins (Waffen, Messer, Ärmel = Spieler-Skin), siehe game/cosmetics.js
    this.looks = emptyLooks();
    this.flipT = -1;
    this.tossT = -1;
    this.onMagDrop = null;
    // Messer hochwerfen: 'up' beim Abwurf, 'catch' beim Fangen (für die Klänge)
    this.onToss = null;
    this.reloadTilt = { ...RELOAD_TILT };

    this.flash = muendungsfeuer(2.1);
    // gleich einhängen (die Waffe holt es sich in equip): so ist sein Shader schon beim Laden übersetzt
    scene.add(this.flash);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 1.2, 2);
    scene.add(this.flashLight);

    // Hülsen
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9953f, metalness: 1, roughness: 0.3 });
    const casingGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.03, 8).rotateZ(Math.PI / 2);
    this.casings = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(casingGeo, brass);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.casings.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 });
    }
    this.casingIndex = 0;
    // rote Schrothülsen mit Messingboden
    const shellGeo = new THREE.CylinderGeometry(0.0105, 0.0105, 0.066, 10).rotateZ(Math.PI / 2);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0x9c1a14, metalness: 0, roughness: 0.55 });
    this.shells = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(shellGeo, shellMat);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.shells.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 });
    }
    this.shellIndex = 0;

    this.current = null;
    this.def = null;
    this.t = 0;
    this.drawT = 1;
    this.drawDur = 0.5;
    this.kickZ = 0;
    this.kickRot = 0;
    this.slideBack = 0;
    this.reloadT = -1;
    this.reloadDur = 1;
    this.knifeT = -1;
    this.knifeKind = 'slash';
    this.knifeSide = 1;
    this.grenadeT = -1;
    this.throwT = -1;
    this.inspectT = -1;
    this.boltT = -1;
    this.flashT = 0;
    this.bobPhase = 0;
    this.bobAmp = 0;
    this.sprintT = 0;
    this.lowerT = 0;
    this.sway = new THREE.Vector2();
    this.swayVel = new THREE.Vector2();
    this.airOffset = 0;
    this.slideLocked = false;
    // Heilitem oder Schutzplatte: Fortschritt (0 bis 1, null = nicht in Benutzung) und wie weit die Bewegung ist
    this.useP = null;
    this.useK = 0;
  }

  /** Grafikstufe: ab Mittel feine Hände und Werfer, darunter die groben */
  setDetail(level) {
    setzeStufe(this.arme, this.haende, level);
    hautStufe(this.vorlagen, level);
  }

  // Heilitems und Schutzplatten (seit 14.12.2026): Hand, Handgelenk und Ärmel aus dem Modell der Splittergranate,
  // statt der Granate liegt das Stück in der Hand (Modelle in items.js, Lage in ITEMS[…].hold)
  _itemModel(assets, id, def) {
    const model = assets.models.he.clone();
    this.arme.push(...armeAnlegen(model, 'he', assets.models.haende));
    const drop = [];
    model.traverse((o) => {
      if ((o.isMesh && !/^(HandR|WristR|SleeveR)$/.test(o.name)) || o.name === 'Pin') drop.push(o);
    });
    for (const o of drop) o.removeFromParent();
    const held = itemMesh(id);
    held.name = 'Item';
    held.position.set(...def.hold.pos);
    held.rotation.set(...def.hold.rot);
    (model.getObjectByName('HE') || model).add(held);
    model.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = o.receiveShadow = false;
      }
    });
    mergeByMaterial(model);
    model.visible = false;
    const hip = {
      pos: new THREE.Vector3(...def.view.pos),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...def.view.rot)),
    };
    const parts = { mag: null, slide: null, bolt: null, pin: null, pump: null, muzzle: null, eject: null, armL: null, round: null, spin: null, blade: null, bite: null, toss: null };
    return { model, parts, rest: {}, hip, ads: null, dot: null, reload: null, tossCenter: null };
  }

  // Magazinwechsel vorbereiten: wo die linke Hand das neue Magazin hält (unteres Viertel des
  // Magazins, relativ zu ihrer Ruhelage) und eine Kopie des Magazins, die beim Auswerfen wegfällt
  _reloadSetup(parts) {
    const { mag, armL } = parts;
    armL.updateWorldMatrix(true, false);
    mag.updateWorldMatrix(true, true);
    const toArmSpace = new THREE.Matrix4().copy(armL.parent.matrixWorld).invert();
    const box = new THREE.Box3();
    mag.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
    });
    box.applyMatrix4(toArmSpace);
    const center = box.getCenter(new THREE.Vector3());
    const grip = new THREE.Vector3(center.x, box.min.y + 0.25 * (box.max.y - box.min.y), center.z);
    const drop = mag.clone();
    drop.visible = false;
    drop.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    this.camera.add(drop);
    return {
      hold: grip.sub(armL.position), drop,
      vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, dropped: false,
    };
  }

  // Rotpunkt: leuchtender Punkt auf der Frontlinse, nur von hinten und nur beim Zielen sichtbar.
  // Dazu wird die Linse durchsichtig getönt.
  _setupRedDot(model) {
    model.traverse((o) => {
      if (o.isMesh && o.material.name === 'RedDotGlass') {
        o.material = new THREE.MeshPhysicalMaterial({
          color: 0x9cc4dc, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0,
          depthWrite: false, name: 'RedDotGlassClear',
        });
      }
    });
    const anchor = model.getObjectByName('RedDot');
    if (!anchor) return null;
    const core = new THREE.MeshBasicMaterial({
      color: new THREE.Color(9, 0.35, 0.25), transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.MeshBasicMaterial({
      map: sparkTexture(), color: new THREE.Color(3, 0.15, 0.1), transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const dotMesh = new THREE.Mesh(new THREE.CircleGeometry(0.0006, 16), core);
    const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.004, 0.004), glow);
    glowMesh.position.z = 0.0002;
    for (const m of [dotMesh, glowMesh]) {
      m.frustumCulled = false;
      m.renderOrder = 10;
      anchor.add(m);
    }
    return { core, glow };
  }

  // Optik der Raketenwerfer: Im Modell ist die Gummimuschel hinten geschlossen, ohne Zielen sah man nur
  // eine schwarze Scheibe. Auf ihre Rückseite (dort sitzt der Visierpunkt SightRear) kommt das Okularglas.
  _setupEyepiece(model, kind) {
    const anchor = model.getObjectByName('SightRear');
    if (!anchor) return;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0148, 40), new THREE.MeshBasicMaterial({ map: eyepieceTexture(kind) }));
    lens.position.z = 0.0008;
    lens.frustumCulled = false;
    anchor.add(lens);
  }

  equip(def) {
    const id = def.item ? def.id : Object.keys(WEAPONS).find((k) => WEAPONS[k] === def);
    const knife = def.slot === 'knife';
    // an der Kamera hängt immer nur die Waffe in der Hand: die anderen kosteten sonst in jedem Bild
    // Rechenzeit, obwohl man sie nicht sieht (gut 200 Knoten)
    if (this.current) {
      this.current.model.visible = false;
      this.current.model.removeFromParent();
    }
    this.current = this.models[knife ? `${id}:${this.knifeSkin}` : id];
    this.root.add(this.current.model);
    // Messer ziehen: Karambit einmal um den Finger drehen, Butterfly aufklappen
    this.flipT = knife ? 0 : -1;
    this.def = def;
    this._paint();
    this.current.model.visible = true;
    this._resetParts();
    if (this.current.parts.muzzle) this.current.parts.muzzle.add(this.flash);
    this.flash.visible = false;
    const size = { pistol: 0.1, sniper: 0.2, shotgun: 0.24, launcher: 0.34 }[def.anim] ?? 0.15;
    this.flash.scale.setScalar(size);
    this.drawT = 0;
    this.drawDur = def.draw;
    this.reloadT = this.knifeT = this.grenadeT = this.throwT = this.inspectT = this.boltT = this.tossT = -1;
    this.pumpT = -1;
    this.pumpWait = 0;
    this.shellHold = false;
    this.shellTilt = 0;
    this.shellBump = 0;
    this.slideLocked = false;
    this.useP = null;
  }

  /** Raketenwerfer: Rakete vorne im Rohr zeigen (geladen) oder nicht (leer) */
  setRound(on) {
    const r = this.current?.parts.round;
    if (r) r.visible = on;
  }

  /** Heilitem oder Schutzplatte in Benutzung (weapons.js): Fortschritt 0 bis 1, null = vorbei oder abgebrochen */
  setUse(p) {
    this.useP = p;
  }

  /** andere Skins (Waffenkammer, Kill-Cam): gelten sofort für die Waffe in der Hand */
  setLooks(looks) {
    this.looks = looks;
    if (this.current) this._paint();
  }

  // Skin der Waffe (beim Messer das des Messer-Modells) und Ärmel im Spieler-Skin
  _paint() {
    const def = this.def;
    const knife = def.slot === 'knife';
    const target = knife ? this.knifeSkin : Object.keys(WEAPONS).find((k) => WEAPONS[k] === def);
    applyFinish(this.current.model, PAINT[target] || [], skinOf(this.looks, knife ? 'messer' : target), knife ? 40 : 22);
    applyFinish(this.current.model, SLEEVE, skinOf(this.looks, 'spieler'), 9);
  }

  /** Pumpschaft zurück und vor, nach einer kurzen Wartezeit (Sekunden) */
  pump(wait = 0) {
    this.pumpWait = wait;
    this.pumpT = 0;
  }

  /** Schrotflinte zum Nachladen schräg halten (Patrone für Patrone) */
  shellReload(active) {
    this.shellHold = active;
    if (active) this.inspectT = -1;
  }

  shellIn() {
    this.shellBump = 1;
  }

  _resetParts() {
    const { parts, rest } = this.current;
    for (const [k, r] of Object.entries(rest)) {
      parts[k].position.copy(r.p);
      parts[k].rotation.copy(r.r);
      parts[k].visible = true;
    }
  }

  fire(def) {
    const kick = def.kick ?? { pistol: [0.045, 0.09], sniper: [0.07, 0.12], shotgun: [0.08, 0.16], launcher: [0.09, 0.1] }[def.anim] ?? [0.028, 0.035];
    this.kickZ += kick[0];
    this.kickRot += kick[1];
    this.flashT = def.anim === 'shotgun' ? 0.06 : 0.045;
    this.flash.visible = true;
    this.flash.userData.wurf();
    this.inspectT = -1;
    if (def.slide) this.slideBack = 1;
    if (def.rocket) this.setRound(false);
    if (def.anim !== 'shotgun') this._eject(def);
  }

  reload(def, duration) {
    this.reloadT = 0;
    this.reloadDur = duration;
    this.inspectT = -1;
    if (this.current.reload) this.current.reload.dropped = false;
  }

  bolt() {
    this.boltT = 0;
  }

  knife(kind) {
    this.knifeT = 0;
    this.knifeKind = kind;
    this.knifeSide = -this.knifeSide;
    this.inspectT = -1;
    // zustechen geht sofort: Kunststück abbrechen, Messer steht offen in der Hand
    this._endFlip();
    this._endToss();
  }

  _endToss() {
    if (this.tossT < 0 || !this.current) return;
    this.tossT = -1;
    const { parts } = this.current;
    parts.toss?.position.set(0, 0, 0);
    parts.toss?.quaternion.identity();
  }

  _endFlip() {
    if (this.flipT < 0 || !this.current) return;
    this.flipT = -1;
    const { parts, rest } = this.current;
    for (const k of ['spin', 'blade', 'bite']) if (parts[k]) parts[k].rotation.copy(rest[k].r);
  }

  grenadePull() {
    this.grenadeT = 0;
  }

  grenadeThrow() {
    this.throwT = 0;
  }

  inspect() {
    if (this.reloadT >= 0 || this.knifeT >= 0 || this.grenadeT >= 0) return;
    // Messer: hochwerfen und wieder fangen (wie in CS:GO); nochmal F, während es fliegt, zählt nicht
    if (this.current?.parts.toss) {
      if (this.tossT >= 0) return;
      this._endFlip();
      this.tossT = 0;
      this.tossUp = false;
      this.tossCaught = false;
      return;
    }
    this.inspectT = 0;
  }

  _eject(def) {
    const eject = this.current.parts.eject;
    if (!eject || def.anim === 'sniper') return;
    let c;
    if (def.anim === 'shotgun') {
      c = this.shells[this.shellIndex];
      this.shellIndex = (this.shellIndex + 1) % this.shells.length;
    } else {
      c = this.casings[this.casingIndex];
      this.casingIndex = (this.casingIndex + 1) % this.casings.length;
    }
    eject.getWorldPosition(c.mesh.position);
    _q.copy(this.camera.quaternion);
    c.vel.set(1.3 + Math.random() * 0.6, 1.4 + Math.random() * 0.6, 0.3 + Math.random() * 0.3).applyQuaternion(_q);
    c.spin.set(Math.random() * 20, Math.random() * 20, Math.random() * 20);
    c.mesh.quaternion.copy(_q);
    c.life = 0.8;
    c.mesh.visible = true;
  }

  /** Mündung in Weltkoordinaten (für Leuchtspur und Mündungslicht) */
  muzzleWorld(out, eye, worldCamera) {
    const m = this.current?.parts.muzzle;
    if (!m) return out.copy(eye);
    this.root.updateMatrixWorld(true);
    m.getWorldPosition(_v);
    const d = _v.length();
    _v.project(this.camera);
    const cam = worldCamera || this.worldCamera;
    out.set(_v.x, _v.y, 0.5).unproject(cam).sub(cam.position).normalize().multiplyScalar(d).add(eye);
    return out;
  }

  /**
   * ads: 0 = aus der Hüfte, 1 = im Anschlag.
   * aim: Teil des Rückstoßes (Radiant), den die Kamera nicht zeigt; im Anschlag wandert das Korn
   * mit, damit es immer dort steht, wo die Kugeln hingehen.
   */
  update(dt, player, mouse, scoped, ads = 0, aim = null) {
    this.t += dt;
    if (!this.current) return;
    const def = this.def;
    const { parts, rest, hip } = this.current;
    const adsPoseData = this.current.ads;
    const e = adsPoseData ? smooth(ads) : 0;
    const calm = 1 - 0.85 * e;
    const pos = _off.set(0, 0, 0);
    const rot = _offRot.set(0, 0, 0);

    // Ziehen
    this.drawT = Math.min(1, this.drawT + dt / this.drawDur);
    const d = 1 - ease(this.drawT);
    pos.y -= 0.16 * d;
    rot.x -= 0.9 * d;
    rot.z += 0.2 * d;

    // Atmen und Laufen (im Anschlag fast ruhig)
    pos.y += Math.sin(this.t * 1.7) * 0.0018 * calm;
    rot.x += Math.sin(this.t * 1.7) * 0.004 * calm;
    const speed = player.horizontalSpeed;
    const targetAmp = player.onGround ? Math.min(1, speed / 5.5) : 0;
    this.bobAmp += (targetAmp - this.bobAmp) * Math.min(1, dt * 8);
    this.bobPhase += dt * (4 + speed * 1.35);
    const bob = this.bobAmp * calm;
    pos.x += Math.sin(this.bobPhase) * 0.009 * bob;
    pos.y -= Math.abs(Math.cos(this.bobPhase)) * 0.011 * bob;
    rot.z += Math.sin(this.bobPhase) * 0.012 * bob;
    // Sprinten: Waffe gesenkt und zur Seite gedreht, kräftigeres Wippen
    this.sprintT += ((player.sprinting ? 1 : 0) - this.sprintT) * Math.min(1, dt * 10);
    const sp = smooth(this.sprintT);
    if (sp > 0.001) {
      rot.x -= 0.32 * sp;
      rot.y += 0.5 * sp;
      rot.z += 0.22 * sp;
      pos.x -= 0.02 * sp;
      pos.y -= 0.05 * sp;
      pos.z += 0.02 * sp;
      pos.y -= Math.abs(Math.sin(this.bobPhase)) * 0.012 * sp;
      rot.z += Math.sin(this.bobPhase) * 0.03 * sp;
    }
    // Bombe legen, entschärfen, Luftschlag anfordern: Waffe nach unten aus dem Bild
    this.lowerT += ((player.busy || player.mantle ? 1 : 0) - this.lowerT) * Math.min(1, dt * (player.mantle ? 16 : 9));
    if (this.lowerT > 0.001) {
      const lw = smooth(this.lowerT);
      pos.y -= 0.24 * lw;
      pos.z += 0.06 * lw;
      rot.x -= 0.7 * lw;
      rot.z += 0.25 * lw;
    }
    const airTarget = player.onGround ? 0 : Math.max(-0.02, Math.min(0.02, player.vel.y * 0.003));
    this.airOffset += (airTarget - this.airOffset) * Math.min(1, dt * 10);
    pos.y += (this.airOffset - player.landImpact * 0.035) * calm;
    pos.y -= player.duckAmount * 0.008 * calm;

    // Nur ein Hauch Nachziehen bei Mausbewegung, straff gefedert (sonst wirkt die Steuerung träge)
    const tx = Math.max(-0.01, Math.min(0.01, -mouse.x * 0.00005));
    const ty = Math.max(-0.01, Math.min(0.01, mouse.y * 0.00005));
    const steps = Math.ceil(dt / SWAY_STEP);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.swayVel.x += ((tx - this.sway.x) * 700 - this.swayVel.x * 50) * h;
      this.swayVel.y += ((ty - this.sway.y) * 700 - this.swayVel.y * 50) * h;
      this.sway.x += this.swayVel.x * h;
      this.sway.y += this.swayVel.y * h;
    }
    pos.x += this.sway.x * calm;
    pos.y += this.sway.y * calm;
    rot.y += this.sway.x * 1.2 * calm;
    rot.x += this.sway.y * 1.0 * calm;

    // Rückstoß
    this.kickZ *= Math.exp(-dt * 16);
    this.kickRot *= Math.exp(-dt * 13);
    // im Anschlag springt die Waffe weniger, damit Kimme und Korn beim Dauerfeuer ruhiger bleiben
    const kick = 1 - 0.65 * e;
    pos.z += this.kickZ * kick;
    rot.x += this.kickRot * kick;
    if (aim && e > 0) {
      rot.x += aim.pitch * e;
      rot.y += aim.yaw * e;
    }

    // Nachladen
    if (this.reloadT >= 0) {
      this.reloadT += dt / this.reloadDur;
      const r = this.reloadT;
      const b = bell(r, 0.12, 0.2);
      // mit Magazinwechsel: Schacht zur Bildmitte drehen, damit man den Wechsel sieht
      const t = this.current.reload ? this.reloadTilt : RELOAD_TILT_PLAIN;
      rot.z += t.rz * b;
      rot.x += t.rx * b;
      rot.y += t.ry * b;
      pos.x += t.px * b;
      pos.y += t.py * b;
      pos.z += t.pz * b;
      if (this.current.reload) {
        this._magChange(r, parts, rest, this.current.reload, pos, rot);
      } else if (parts.mag) {
        const out = seg(r, 0.15, 0.35) - seg(r, 0.5, 0.7);
        parts.mag.position.copy(rest.mag.p);
        parts.mag.position.y -= 0.28 * out;
        parts.mag.rotation.x = rest.mag.r.x - 0.3 * out;
        parts.mag.visible = r < 0.35 || r > 0.5;
      }
      // Raketenwerfer: die neue Rakete steckt ab der Mitte des Nachladens im Rohr
      if (parts.round && r > 0.55) parts.round.visible = true;
      if (r > 0.8) this.slideLocked = false;
      if (parts.slide && r > 0.8 && r < 0.95) this.slideBack = Math.max(this.slideBack, 1 - Math.abs(r - 0.87) * 14);
      if (parts.bolt && r > 0.78) this._boltPose(parts, rest, (r - 0.78) / 0.22);
      if (r >= 1) {
        this.reloadT = -1;
        this._resetParts();
      }
    }

    // Schlitten der Pistole
    if (parts.slide) {
      if (!this.slideLocked) this.slideBack *= Math.exp(-dt * 30);
      parts.slide.position.z = rest.slide.p.z + (def.slide || 0.025) * this.slideBack;
    }

    // Verschluss des Scharfschützengewehrs
    if (this.boltT >= 0 && parts.bolt) {
      this.boltT += dt / 1.05;
      const bt = this.boltT;
      if (bt > 0.25) this._boltPose(parts, rest, (bt - 0.25) / 0.7);
      const b = bell(Math.max(0, (bt - 0.2) / 0.8), 0.2, 0.25);
      rot.z += 0.18 * b;
      pos.y -= 0.02 * b;
      if (bt >= 1) {
        this.boltT = -1;
        parts.bolt.position.copy(rest.bolt.p);
        parts.bolt.rotation.copy(rest.bolt.r);
      }
    }

    // Pumpschaft der Schrotflinte: zurück (Hülse fliegt raus) und wieder vor
    if (this.pumpT >= 0 && parts.pump) {
      if (this.pumpWait > 0) {
        this.pumpWait -= dt;
      } else {
        const before = this.pumpT;
        this.pumpT += dt / 0.42;
        const t = this.pumpT;
        const back = seg(t, 0, 0.42) - seg(t, 0.55, 1);
        parts.pump.position.copy(rest.pump.p);
        parts.pump.position.z += 0.085 * back;
        rot.z += 0.07 * back;
        rot.x += 0.04 * back;
        if (before < 0.42 && t >= 0.42) this._eject(def);
        if (t >= 1) {
          this.pumpT = -1;
          parts.pump.position.copy(rest.pump.p);
        }
      }
    }

    // Schrotflinte nachladen: schräg halten, jede Patrone ein kleiner Stoß
    this.shellTilt += ((this.shellHold ? 1 : 0) - this.shellTilt) * Math.min(1, dt * 9);
    if (this.shellTilt > 0.001) {
      this.shellBump = Math.max(0, this.shellBump - dt * 6);
      const s = this.shellTilt;
      rot.z += 0.42 * s;
      rot.x += 0.16 * s;
      pos.y -= 0.035 * s;
      pos.x -= 0.02 * s;
      pos.z += 0.012 * this.shellBump;
      rot.z -= 0.05 * this.shellBump;
    }

    // Messer
    if (this.knifeT >= 0) {
      const dur = this.knifeKind === 'stab' ? 0.55 : 0.34;
      this.knifeT += dt / dur;
      const k = this.knifeT;
      if (this.knifeKind === 'stab') {
        const f = bell(k, 0.25, 0.5);
        pos.z -= 0.16 * f;
        pos.x -= 0.05 * f;
        rot.x -= 0.25 * f;
        rot.y -= 0.35 * f;
      } else {
        const s = this.knifeSide;
        const f = Math.sin(Math.min(1, k) * Math.PI);
        const sweep = (k - 0.5) * 2;
        pos.x -= 0.1 * sweep * s;
        pos.z -= 0.08 * f;
        pos.y += 0.03 * f;
        rot.y += (0.8 * sweep * s) * f;
        rot.z -= 0.6 * s * f;
      }
      if (k >= 1) this.knifeT = -1;
    }

    // Messer ziehen oder begutachten: Karambit kreist einmal um den Zeigefinger (Ring als Achse),
    // beim Butterfly schwingen Klinge und zweite Griffhälfte über die Faust nach vorne, dann klappt
    // die Griffhälfte unten herum zurück in die Hand
    if (this.flipT >= 0) {
      this.flipT = Math.min(1, this.flipT + dt / (parts.spin ? 0.75 : 0.95));
      const f = this.flipT;
      if (parts.spin) {
        const k = 1 - Math.pow(1 - f, 2.4);
        parts.spin.rotation.x = rest.spin.r.x + k * Math.PI * 2;
        const w = Math.sin(f * Math.PI);
        rot.x += 0.12 * w;
        pos.y += 0.012 * w;
      }
      if (parts.blade && parts.bite) {
        const a = smooth(f / 0.42);
        const b = smooth((f - 0.36) / 0.42);
        parts.blade.rotation.x = rest.blade.r.x + Math.PI * (1 - a);
        parts.bite.rotation.x = rest.bite.r.x - Math.PI - Math.PI * b;
        const w = Math.sin(Math.min(1, f / 0.85) * Math.PI);
        rot.z += 0.3 * w;
        rot.y -= 0.15 * w;
        pos.y += 0.02 * w;
      }
      if (f >= 1) this._endFlip();
    }
    if (this.tossT >= 0 && parts.toss) this._toss(dt, parts.toss, pos, rot);

    // Granate: Stift ziehen, ausholen, werfen
    if (this.grenadeT >= 0 && this.throwT < 0) {
      this.grenadeT += dt;
      const g = smooth(this.grenadeT / 0.3);
      pos.y += 0.03 * g;
      pos.z += 0.05 * g;
      rot.x += 0.35 * g;
      if (parts.pin) {
        parts.pin.position.x = rest.pin.p.x + 0.12 * g;
        parts.pin.visible = g < 0.95;
      }
    }
    if (this.throwT >= 0) {
      this.throwT += dt / 0.3;
      const k = smooth(this.throwT);
      pos.z -= 0.35 * k;
      pos.y += 0.06 * Math.sin(k * Math.PI) - 0.2 * k;
      rot.x -= 1.2 * k;
      if (this.throwT >= 1) this.current.model.visible = false;
    }

    // Begutachten (F)
    // Heilitems: Verband und Erste Hilfe zur Mitte vor den Körper holen und dort kreisen lassen (Wickeln); die
    // Schutzplatte zur Brust führen und nach unten in die Weste schieben
    this.useK += ((this.useP != null ? 1 : 0) - this.useK) * Math.min(1, dt * 8);
    if (this.useK > 0.001 && def.item) {
      const k = smooth(this.useK);
      if (def.use === 'cover') {
        // nach vorn auf den Boden stellen
        const push = smooth(this.useP ?? 1);
        pos.x -= 0.16 * k * push;
        pos.y -= 0.16 * k * push;
        pos.z -= 0.18 * k * push;
        rot.y -= 0.6 * k * push;
      } else if (def.use === 'armor') {
        const push = smooth(this.useP ?? 1);
        pos.x -= 0.05 * k;
        pos.y -= (0.02 + 0.14 * push) * k;
        pos.z += 0.03 * k;
        rot.x += 0.25 * k;
        rot.y -= 0.2 * k;
      } else {
        const w = this.t * 7;
        pos.x += (-0.07 + Math.sin(w) * 0.012) * k;
        pos.y += (-0.02 + Math.cos(w) * 0.008) * k;
        pos.z += 0.04 * k;
        rot.y += 0.3 * k;
        rot.z += (0.25 + Math.sin(w) * 0.07) * k;
      }
    }

    if (this.inspectT >= 0) {
      this.inspectT += dt / 2.6;
      const b = bell(this.inspectT, 0.25, 0.25);
      rot.y -= 0.9 * b;
      rot.z += 0.35 * b;
      rot.x += 0.15 * b;
      pos.x -= 0.03 * b;
      if (this.inspectT >= 1) this.inspectT = -1;
    }

    // Grundhaltung zwischen Hüfte und Anschlag, darauf die Bewegungen von oben
    if (adsPoseData && e > 0) {
      this.root.position.lerpVectors(hip.pos, adsPoseData.pos, e).add(pos);
      _q.slerpQuaternions(hip.quat, adsPoseData.quat, e);
    } else {
      this.root.position.copy(hip.pos).add(pos);
      _q.copy(hip.quat);
    }
    this.root.quaternion.copy(_q).multiply(_q2.setFromEuler(rot));
    this.root.visible = !scoped;

    // Mündungsfeuer und Hülsen
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0;
    if (this.flash.visible && parts.muzzle) {
      parts.muzzle.getWorldPosition(this.flashLight.position);
      this.flashLight.intensity = 3;
    } else {
      this.flashLight.intensity = 0;
    }
    this._fly(this.casings, dt);
    this._fly(this.shells, dt);
    this._flyDrops(dt);

    // Rotpunkt leuchtet nur im Anschlag (kurz vor Erreichen der Visierlinie)
    const dot = this.current.dot;
    if (dot) {
      const k = Math.max(0, (e - 0.6) / 0.4);
      dot.core.opacity = k;
      dot.glow.opacity = 0.55 * k;
    }
  }

  /**
   * Messer hochwerfen und fangen: Die Hand holt kurz nach unten aus und schnippt hoch, das Messer
   * fliegt sich drehend nach oben (in Blickrichtung gesehen senkrecht) und fällt zurück in die
   * Hand, die beim Fangen kurz nachgibt. Gedreht wird um die Mitte des Messers. Nur ein paar
   * Rechnungen pro Bild, kostet auch auf schwachen Rechnern nichts.
   */
  _toss(dt, node, pos, rot) {
    this.tossT = Math.min(1, this.tossT + dt / TOSS.dur);
    const f = this.tossT;
    // ganze Hand: ausholen, hochschnippen, zurück; beim Fangen nachgeben und wieder hoch
    pos.y += -0.025 * seg(f, 0, 0.14) + 0.045 * seg(f, 0.14, TOSS.up + 0.02) - 0.02 * seg(f, TOSS.up + 0.02, 0.42)
      - 0.022 * seg(f, TOSS.catch, TOSS.catch + 0.07) + 0.022 * seg(f, TOSS.catch + 0.07, 1);
    rot.x += -0.16 * seg(f, 0, 0.14) + 0.36 * seg(f, 0.14, TOSS.up + 0.02) - 0.2 * seg(f, TOSS.up + 0.02, 0.42)
      - 0.12 * seg(f, TOSS.catch, TOSS.catch + 0.07) + 0.12 * seg(f, TOSS.catch + 0.07, 1);
    const u = (f - TOSS.up) / (TOSS.catch - TOSS.up);
    if (u > 0 && !this.tossUp) {
      this.tossUp = true;
      this.onToss?.('up');
    }
    if (u >= 1 && !this.tossCaught) {
      this.tossCaught = true;
      this.onToss?.('catch');
    }
    if (u <= 0 || u >= 1) {
      node.position.set(0, 0, 0);
      node.quaternion.identity();
    } else {
      // Blickrichtung -> Koordinaten des Messers (Stand vom letzten Bild, das reicht)
      _tm.copy(node.parent.matrixWorld).invert().multiply(this.camera.matrixWorld);
      _ta.set(0, 0, 0).applyMatrix4(_tm);
      // Flugbahn: hoch und etwas zur Bildmitte hin (sonst fliegt es am Rand aus dem Bild)
      _tb.set(-0.03 * Math.sin(u * Math.PI), TOSS.height * 4 * u * (1 - u), 0).applyMatrix4(_tm).sub(_ta);
      _tc.copy(TOSS.axis).transformDirection(_tm);
      _tq.setFromAxisAngle(_tc, -u * TOSS.turns * Math.PI * 2);
      const c = this.current.tossCenter;
      node.quaternion.copy(_tq);
      node.position.copy(c).sub(_ta.copy(c).applyQuaternion(_tq)).add(_tb);
    }
    if (f >= 1) this._endToss();
  }

  /**
   * Magazinwechsel über den Ablauf r (0 bis 1): altes Magazin rutscht raus (0,1–0,2) und fällt
   * weg, die linke Hand holt ein neues (0,2–0,6), schiebt es ein (0,6–0,68, kurzer Ruck) und
   * greift wieder den Handschutz (0,68–0,84).
   */
  _magChange(r, parts, rest, rl, pos, rot) {
    const { mag, armL } = parts;
    if (r < 0.2) {
      const s = seg(r, 0.1, 0.2);
      mag.position.copy(rest.mag.p);
      mag.position.y -= 0.05 * s;
      mag.rotation.copy(rest.mag.r);
      mag.rotation.x -= 0.1 * s;
    } else if (!rl.dropped) {
      rl.dropped = true;
      this._dropMag(rl, mag);
    }
    _low.copy(rl.hold);
    _low.y -= MAG_INSERT;
    if (r < 0.18) _hand.set(0, 0, 0);
    else if (r < 0.4) _hand.lerpVectors(ZERO, HAND_AWAY, smooth((r - 0.18) / 0.22));
    else if (r < 0.6) _hand.lerpVectors(HAND_AWAY, _low, smooth((r - 0.4) / 0.2));
    else if (r < 0.68) _hand.lerpVectors(_low, rl.hold, smooth((r - 0.6) / 0.08));
    else if (r < 0.84) _hand.lerpVectors(rl.hold, ZERO, smooth((r - 0.68) / 0.16));
    else _hand.set(0, 0, 0);
    armL.position.copy(rest.armL.p).add(_hand);
    if (r >= 0.2 && r < 0.4) {
      mag.visible = false;
    } else if (r >= 0.4 && r < 0.68) {
      // neues Magazin in der Hand
      mag.visible = true;
      mag.rotation.copy(rest.mag.r);
      mag.position.copy(rest.mag.p).add(_hand).sub(rl.hold);
    } else if (r >= 0.68) {
      mag.visible = true;
      mag.position.copy(rest.mag.p);
      mag.rotation.copy(rest.mag.r);
    }
    // Einrasten: kurzer Ruck der ganzen Waffe
    const clack = Math.max(0, 1 - Math.abs(r - 0.685) * 30);
    pos.y += 0.008 * clack;
    rot.x -= 0.05 * clack;
  }

  // Altes Magazin fällt aus dem Bild: Kopie an seiner Stelle, dann Schwerkraft im Kameraraum
  _dropMag(rl, mag) {
    this.root.updateMatrixWorld(true);
    _m.copy(this.camera.matrixWorld).invert().multiply(mag.matrixWorld);
    _m.decompose(rl.drop.position, rl.drop.quaternion, rl.drop.scale);
    rl.drop.visible = true;
    // taumelt nach links unten aus dem Bild, anfangs langsam, damit man es kurz sieht
    rl.vel.set(-0.5 - Math.random() * 0.15, -0.08, 0.06);
    rl.spin.set(3 + Math.random() * 2, 0, 4 + Math.random() * 2);
    rl.life = 0.9;
    mag.visible = false;
    this.onMagDrop?.();
  }

  /**
   * Herausfallende Magazine und Hülsen sofort weg. Nötig, wenn die Waffe nicht mehr bewegt wird
   * (Menü): sonst blieben sie mitten im Flug vor der Kamera hängen.
   */
  clearDrops() {
    for (const m of Object.values(this.models)) {
      if (!m.reload) continue;
      m.reload.life = 0;
      m.reload.drop.visible = false;
    }
    for (const c of [...this.casings, ...this.shells]) {
      c.life = 0;
      c.mesh.visible = false;
    }
  }

  _flyDrops(dt) {
    for (const m of Object.values(this.models)) {
      const rl = m.reload;
      if (!rl || rl.life <= 0) continue;
      rl.life -= dt;
      rl.vel.y -= 7 * dt;
      rl.drop.position.addScaledVector(rl.vel, dt);
      rl.drop.rotateX(rl.spin.x * dt);
      rl.drop.rotateZ(rl.spin.z * dt);
      if (rl.life <= 0) rl.drop.visible = false;
    }
  }

  _fly(list, dt) {
    for (const c of list) {
      if (c.life <= 0) continue;
      c.life -= dt;
      c.vel.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      if (c.life <= 0) c.mesh.visible = false;
    }
  }

  // Verschluss: hochdrehen, zurück, vor, runter
  _boltPose(parts, rest, t) {
    const b = parts.bolt;
    const lift = seg(t, 0, 0.2) - seg(t, 0.8, 1);
    const back = seg(t, 0.2, 0.45) - seg(t, 0.5, 0.75);
    b.rotation.copy(rest.bolt.r);
    b.rotation.z -= 1.0 * lift;
    b.position.copy(rest.bolt.p);
    b.position.z += 0.07 * back;
  }

  onMagEmpty() {
    if (this.def?.slide) {
      this.slideLocked = true;
      this.slideBack = 1;
    }
  }
}
