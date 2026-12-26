import * as THREE from 'three';

// Die Spielfigur (assets/models/soldier.glb, gebaut mit blender/soldat.py): drei biegsame Netze an gemeinsamen
// Gelenken (Uniform, Helm und Armbinden, Ausrüstung), also drei Zeichenaufrufe. Dazu Beine und Arme, die von
// Fuß und Hand her gestellt werden: Der Fuß steht flach auf dem Boden, die Hände greifen die Waffe wirklich.
// Gebraucht von remote.js (Gegner und Mitspieler) und von der Vorschau im Menü (game.js).

// Reihenfolge wie in blender/soldat.py (KNOCHEN): Die Nummern je Ecke stehen im Modell
const KNOCHEN = ['Hips', 'Spine', 'Head', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR',
  'OberarmR', 'UnterarmR', 'FaustR', 'OberarmL', 'UnterarmL', 'FaustL'];

// Beine: Hüfte bis Knie, Knie bis Knöchel, Höhe des Knöchels über der Sohle
const OBERSCHENKEL = 0.43;
const UNTERSCHENKEL = 0.405;
const KNOECHEL = 0.095;
const GESTRECKT = OBERSCHENKEL + UNTERSCHENKEL - 0.0005;
// Höhe des Hüftgelenks im Stehen
export const HUEFTE = 0.93;

// ab hier (Meter, auf normales Sichtfeld umgerechnet) reicht auch auf den hohen Stufen das grobe Netz
const FEIN_BIS = 15;

// Abstand Handgelenk zu Griff: entlang der Hand und zur Handfläche hin (wie in soldat.py)
const HAND_WEIT = 0.068;
const HAND_TIEF = 0.036;
// linke Hand am Pistolengriff (um die rechte gelegt) und frei vor der Brust (Messer, Granate): Richtung
// Handgelenk -> Knöchel und Richtung der Handfläche, im Raum der Waffe bzw. des Oberkörpers (vorne = -z)
const HALTUNG = {
  pistole: { a: [0.42, -0.10, -0.90], n: [0.90, 0.10, 0.42] },
  frei: { a: [0.62, 0.30, -0.72], n: [0.70, 0.05, 0.62], punkt: [-0.05, 1.235, -0.30] },
};
// weiteste Stelle der linken Hand an langen Waffen (Meter vor dem Griff, vorne = -z)
const VORN = -0.255;
// Magazintasche vor dem Bauch: Da holt die linke Hand beim Nachladen das neue Magazin
const TASCHE = [-0.03, 1.19, -0.23];

// wo die linke Hand liegt, wenn die Figur tot auf dem Rücken liegt (im Oberkörper, hinten = Boden)
const LIEGT = [-0.46, 0.10, 0.05];

const formen = new WeakMap();

// alle Figuren (sie werden wiederverwendet, nie weggeworfen) und die Grafikstufe, die für sie gilt
const alle = [];
let stufe = 0;

/** Grafikstufe (0 bis 4) für alle Figuren: feines Netz und Relief nur ab Hoch */
export function figurenStufe(neu) {
  stufe = neu;
  for (const f of alle) f.setDetail(neu);
}

/** Netz aus der Datei (gepackte Zahlen) in eine Geometrie, mit der sich rechnen lässt; einmal je Vorlage */
function form(mesh) {
  let g = formen.get(mesh.geometry);
  if (g) return g;
  const src = mesh.geometry.attributes;
  const p = src.position;
  const k = mesh.scale.x;
  const pos = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    pos[i * 3] = p.getX(i) * k;
    pos[i * 3 + 1] = p.getY(i) * k;
    pos[i * 3 + 2] = p.getZ(i) * k;
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  for (const a of ['normal', 'uv', 'skinIndex', 'skinWeight']) g.setAttribute(a, src[a]);
  g.setIndex(mesh.geometry.index);
  // Kugel fürs Ausblenden außerhalb des Bilds: ganze Figur plus Spielraum für die Bewegungen
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, -0.1), 1.45);
  formen.set(mesh.geometry, g);
  return g;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _e = new THREE.Vector3();
const _w = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _s = new THREE.Quaternion();

/** Drehung, die das Achsenpaar (a, n) auf die Hauptachsen legt (n nur ungefähr senkrecht) */
function achsen(a, n, out) {
  _a.copy(a).normalize();
  _c.crossVectors(_a, n).normalize();
  _b.crossVectors(_c, _a);
  return out.setFromRotationMatrix(_m.makeBasis(_a, _b, _c));
}

/** Arm aus Oberarm, Unterarm und Faust: stellt sich so, dass das Handgelenk an einer Stelle liegt */
class Arm {
  constructor(ober, unter, faust) {
    Object.assign(this, { ober, unter, faust });
    this.schulter = ober.position.clone();
    this.l1 = unter.position.length();
    this.l2 = faust.position.length();
    const n = new THREE.Vector3().crossVectors(unter.position, faust.position);
    // Ruhelage umgekehrt, damit nur noch die Drehung dazwischen bleibt
    this.ruhe1 = achsen(unter.position, n, new THREE.Quaternion()).invert();
    this.ruhe2 = achsen(faust.position, n, new THREE.Quaternion()).invert();
    this.hand = this.schulter.clone().add(unter.position).add(faust.position);
    this.reich = (this.l1 + this.l2) * 0.985;
  }

  /** ziel: Handgelenk, hand: Drehung der Hand gegen die Ruhelage, pol: wohin der Ellbogen zeigt (alles im Oberkörper) */
  stellen(ziel, hand, pol) {
    const d = _w.subVectors(ziel, this.schulter);
    const c = Math.min(d.length(), this.reich);
    d.normalize();
    const x = (this.l1 * this.l1 - this.l2 * this.l2 + c * c) / (2 * c);
    _e.copy(pol).addScaledVector(d, -pol.dot(d)).normalize();
    // Ellbogen, von der Schulter aus
    _e.multiplyScalar(Math.sqrt(Math.max(0, this.l1 * this.l1 - x * x))).addScaledVector(d, x);
    d.multiplyScalar(c).sub(_e);
    const n = _hilf.crossVectors(_e, d);
    achsen(_e, n, _q).multiply(this.ruhe1);
    achsen(d, n, _r).multiply(this.ruhe2);
    this.ober.quaternion.copy(_q);
    this.unter.quaternion.copy(_q.invert()).multiply(_r);
    this.faust.quaternion.copy(_r.invert()).multiply(hand);
  }
}
const _hilf = new THREE.Vector3();
const _ziel = new THREE.Vector3();
const _pol = new THREE.Vector3();
const _eins = new THREE.Quaternion();
const _y = new THREE.Vector3();

export class Figur {
  /** vorlage: assets.models.soldier, schau: Vorschau im Menü (auf jeder Stufe die feine Fassung) */
  constructor(vorlage, { schau = false } = {}) {
    const root = (this.root = vorlage.clone());
    root.updateMatrixWorld(true);
    const node = (n) => root.getObjectByName(n);
    this.n = {
      hips: node('Hips'), spine: node('Spine'), head: node('Head'), anchor: node('WeaponAnchor'),
      thighL: node('ThighL'), thighR: node('ThighR'), shinL: node('ShinL'), shinR: node('ShinR'), footL: node('FootL'), footR: node('FootR'),
    };
    this.armR = new Arm(node('OberarmR'), node('UnterarmR'), node('FaustR'));
    this.armL = new Arm(node('OberarmL'), node('UnterarmL'), node('FaustL'));
    this.ankerRuhe = this.n.anchor.position.clone();
    // Handgelenk der rechten Hand, von der Waffe aus gesehen
    this.griffR = this.armR.hand.clone().sub(this.ankerRuhe);
    // Achsen der linken Hand in Ruhelage (am Handschutz)
    const { a, n } = node('FaustL').userData;
    this.handL = { a: new THREE.Vector3(...a), n: new THREE.Vector3(...n) };
    this.ruheL = achsen(this.handL.a, this.handL.n, new THREE.Quaternion()).invert();
    this.griff('frei');

    // Netze: jede Figur hat eigene Materialien (Teamfarbe, Skin, Schimmern beim Spawn-Schutz), alle teilen
    // sich die Formen und Bilder. fein nur auf den hohen Stufen in der Nähe, sonst grob.
    const skeleton = new THREE.Skeleton(KNOCHEN.map(node));
    this.stoffe = {};
    this.fein = [];
    this.grob = [];
    const netze = [];
    root.traverse((o) => { if (o.isMesh) netze.push(o); });
    for (const m of netze) {
      const [name, art] = m.name.split('_');
      const stoff = (this.stoffe[name] ||= m.material.clone());
      this.nor ||= stoff.normalMap;
      this.orm ||= stoff.roughnessMap;
      const mesh = new THREE.SkinnedMesh(form(m), stoff);
      mesh.name = m.name;
      mesh.castShadow = mesh.receiveShadow = true;
      m.removeFromParent();
      root.add(mesh);
      mesh.updateMatrixWorld(true);
      mesh.bind(skeleton, mesh.matrixWorld);
      mesh.boundingSphere = mesh.geometry.boundingSphere;
      this[art].push(mesh);
    }
    for (const m of Object.values(this.stoffe)) {
      m.userData.falten = true;
      m.metalness = 0;
    }
    this.meshes = [...this.fein, ...this.grob];
    this.schau = schau;
    this.nah(schau);
    this.setDetail(stufe);
    alle.push(this);
  }

  /** Grafikstufe: ab Hoch feines Netz und Relief, darunter nur die Bemalung (die Falten sind darin schon zu sehen) */
  setDetail(neu) {
    this.stufe = this.schau ? 4 : neu;
    this.auffrischen();
    if (this.stufe < 3) this.nah(false);
  }

  /** Waffe wieder in die normale Haltung (nach dem Tod) */
  aufstehen() {
    this.n.anchor.position.copy(this.ankerRuhe);
    this.n.anchor.rotation.set(0, 0, 0);
  }

  /** nach jedem Wechsel von Skin oder Stufe: Bilder passend an die gerade benutzten Materialien hängen */
  auffrischen() {
    const hoch = this.stufe >= 3;
    for (const mesh of this.meshes) {
      const m = mesh.material;
      const skin = !m.map;
      const zusatz = !skin && (hoch || m.name === 'Ausruestung') ? this.orm : null;
      const nor = hoch ? this.nor : null;
      // Verdeckung der Falten: bei Skins trägt sie die Form (das Muster hat keine Bemalung)
      const ao = hoch || skin ? this.orm : null;
      if (m.normalMap === nor && m.roughnessMap === zusatz && m.aoMap === ao) continue;
      m.normalMap = nor;
      m.aoMap = ao;
      m.roughnessMap = zusatz;
      if (!skin) m.roughness = zusatz ? 1 : 0.92;
      m.needsUpdate = true;
    }
  }

  /** feines oder grobes Netz zeigen */
  nah(ja) {
    if (this.istNah === ja) return;
    this.istNah = ja;
    for (const m of this.fein) m.visible = ja;
    for (const m of this.grob) m.visible = !ja;
  }

  /** Netz nach Abstand zur Kamera wählen; ein Zielfernrohr holt die Figur heran */
  abstand(kamera, punkt) {
    if (this.stufe < 3) return;
    const d = kamera.position.distanceTo(punkt) * Math.tan((kamera.fov * Math.PI) / 360) / 0.75;
    this.nah(d < (this.istNah ? FEIN_BIS * 1.12 : FEIN_BIS));
  }

  /**
   * Was die linke Hand hält: 'lang' = Handschutz an der Stelle punkt (im Raum der Waffe), 'pistole' = um die
   * rechte Hand gelegt, 'frei' = locker vor der Brust.
   */
  griff(art, punkt = null) {
    const h = HALTUNG[art];
    const a = h ? new THREE.Vector3(...h.a).normalize() : this.handL.a;
    const n = h ? new THREE.Vector3(...h.n) : this.handL.n;
    if (h) n.addScaledVector(a, -n.dot(a)).normalize();
    const hand = new THREE.Vector3().fromArray(punkt || h.punkt);
    // nicht weiter vorn als VORN: Die Trefferzone der Arme endet dort, und wer die Hand sieht, soll sie auch treffen
    if (art === 'lang') hand.z = Math.max(hand.z, VORN);
    this.links = {
      frei: art === 'frei',
      punkt: hand.addScaledVector(a, -HAND_WEIT).addScaledVector(n, -HAND_TIEF),
      dreh: achsen(a, n, new THREE.Quaternion()).multiply(this.ruheL),
    };
    if (art === 'frei') this.links.punkt.y -= this.n.spine.position.y + this.n.hips.position.y;
  }

  /**
   * Hände an die Waffe legen (nach jeder Bewegung des Ankers). laden: 0..1, wie sehr gerade nachgeladen wird,
   * zeit: Sekunden seit dem Beginn (die linke Hand geht zur Tasche und zurück zum Magazin). tot: 0..1, die linke
   * Hand lässt los und fällt neben den Körper.
   */
  arme(laden = 0, zeit = 0, tot = 0) {
    const anker = this.n.anchor;
    // rechts: fest am Griff
    _ziel.copy(this.griffR).applyQuaternion(anker.quaternion).add(anker.position);
    this.armR.stellen(_ziel, anker.quaternion, _pol.set(0.38, -1, 0.3));
    // links
    const l = this.links;
    if (l.frei) {
      _ziel.copy(l.punkt);
      _s.copy(l.dreh);
    } else {
      _ziel.copy(l.punkt).applyQuaternion(anker.quaternion).add(anker.position);
      _s.copy(anker.quaternion).multiply(l.dreh);
    }
    if (laden > 0.01) {
      // zwischen Magazinschacht und Tasche hin und her
      const t = 0.5 - 0.5 * Math.cos(Math.min(zeit, 2.4) * (Math.PI / 0.6));
      _y.set(-0.045, -0.17, 0.02).applyQuaternion(anker.quaternion).add(anker.position);
      _hilf.fromArray(TASCHE);
      _hilf.y -= this.n.spine.position.y + this.n.hips.position.y;
      _y.lerp(_hilf, t);
      _ziel.lerp(_y, laden);
      _s.slerp(_eins, laden * 0.5);
    }
    if (tot > 0) {
      _ziel.lerp(_y.fromArray(LIEGT), tot);
      _s.slerp(_eins, tot);
    }
    // zu weit weg (langer Handschutz): die Hand rutscht am Lauf zurück
    for (let i = 0; i < 3; i++) {
      const weit = _ziel.distanceTo(this.armL.schulter) - this.armL.reich;
      if (weit <= 0) break;
      _ziel.add(_y.set(0, 0, weit * 1.12).applyQuaternion(anker.quaternion));
    }
    this.armL.stellen(_ziel, _s, _pol.set(l.frei ? -0.2 : -0.35, -1, 0.1));
  }

  /**
   * Bein stellen: seite 'L' oder 'R', hoehe = Hüftgelenk über dem Boden, vor/quer = Fuß gegen die Hüfte (Meter),
   * heben = Knöchel über seiner Höhe im Stand, kipp = Fuß gegen den Boden (positiv: Spitze hoch).
   */
  bein(seite, hoehe, vor, quer = 0, heben = 0, kipp = 0) {
    const n = this.n;
    const thigh = n[`thigh${seite}`], shin = n[`shin${seite}`], foot = n[`foot${seite}`];
    const runter = hoehe - KNOECHEL - heben;
    const d = Math.min(GESTRECKT, Math.max(0.2, Math.hypot(runter, vor, quer)));
    const a = Math.acos(Math.min(1, (OBERSCHENKEL * OBERSCHENKEL + d * d - UNTERSCHENKEL * UNTERSCHENKEL) / (2 * OBERSCHENKEL * d)));
    const b = Math.acos(Math.min(1, (UNTERSCHENKEL * UNTERSCHENKEL + d * d - OBERSCHENKEL * OBERSCHENKEL) / (2 * UNTERSCHENKEL * d)));
    const w = Math.atan2(vor, runter);
    const z = Math.atan2(quer, runter);
    thigh.rotation.set(a + w, 0, z);
    shin.rotation.x = -(a + b);
    foot.rotation.set(kipp + b - w, 0, -z);
  }

  /** Bein ohne Bodenkontakt (Sprung, Fallschirm): nur Winkel */
  haengen(seite, thigh, shin, foot, anteil = 1) {
    const n = this.n;
    const mix = (o, k, v) => { o.rotation[k] += (v - o.rotation[k]) * anteil; };
    mix(n[`thigh${seite}`], 'x', thigh);
    mix(n[`thigh${seite}`], 'z', 0);
    mix(n[`shin${seite}`], 'x', shin);
    mix(n[`foot${seite}`], 'x', foot);
    mix(n[`foot${seite}`], 'z', 0);
  }
}

/**
 * Weg eines Fußes im Lauf: phase 0..1 (0 = setzt vorn auf), weit = halbe Schrittlänge, stand = Anteil am Boden.
 * Liefert [vor, heben, kipp]: am Boden wandert er gleichmäßig nach hinten, dann in einem Bogen wieder nach vorn.
 */
export function schritt(phase, weit, hub, stand, out) {
  const p = phase - Math.floor(phase);
  if (p < stand) {
    const t = p / stand;
    out[0] = weit * (1 - 2 * t);
    out[1] = 0;
    // Ferse setzt auf, am Ende stößt der Ballen ab
    out[2] = 0.28 * Math.max(0, 1 - t * 5) - 0.55 * Math.max(0, t - 0.62) / 0.38;
    if (out[2] < 0) out[1] = -out[2] * 0.13;
  } else {
    const t = (p - stand) / (1 - stand);
    out[0] = -weit * Math.cos(Math.PI * t);
    out[1] = hub * Math.sin(Math.PI * t) * (1.25 - 0.5 * t) + 0.0715 * (1 - t) ** 3;
    out[2] = -0.55 * (1 - t) ** 2 - 0.75 * hub * 4 * Math.sin(Math.PI * Math.min(1, t * 1.3)) * 0.5 + 0.28 * t ** 4;
  }
  return out;
}

/** Vorschau im Menü: Haltung mit gesenkter Waffe, Gewicht auf dem rechten Bein, ruhiges Atmen. t in Sekunden */
export function menuHaltung(f, t) {
  const n = f.n;
  const atem = Math.sin(t * 1.35);
  const wiege = Math.sin(t * 0.42);
  // Becken über dem Standbein, Schultern dagegen gekippt
  n.hips.position.set(0.022 + wiege * 0.004, 0.95 - 0.012, 0);
  n.hips.rotation.set(0, 0.10, 0.035);
  n.spine.rotation.set(-0.02 + atem * 0.007, -0.05 + wiege * 0.015, -0.055);
  n.head.rotation.set(-0.03 - atem * 0.004, -0.16 + Math.sin(t * 0.23) * 0.16 + Math.sin(t * 0.61) * 0.04, 0.03);
  const h = HUEFTE - 0.012;
  f.bein('R', h - 0.003, -0.012, 0.012);
  f.bein('L', h + 0.003, 0.085, -0.075, 0, 0);
  n.thighL.rotation.y = 0.30;
  n.thighR.rotation.y = -0.10;
  // Waffe schräg vor dem Körper, Lauf nach unten links
  n.anchor.position.set(0.125, 1.215 - 1.03 + atem * 0.004, -0.262 - atem * 0.002);
  n.anchor.rotation.set(-0.50, 0.98, -0.12, 'YXZ');
  f.arme();
}
