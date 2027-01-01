import * as THREE from 'three';
import { skinDetail } from '../engine/haut.js';
import { GERIPPE, GRIFFE } from './griffe.js';

// Hände der Ich-Ansicht (seit 01.01.2027): eine Hand für alle Waffen (public/assets/models/haende.glb aus blender/hand.py),
// je Waffe nur die Winkel der Finger (griffe.js aus blender/griffe.py). Beim Laden wird daraus je Waffe ein festes Netz
// gerechnet, im Spiel kostet das nichts: je Arm ein Zeichenaufruf für den Handschuh und einer für den Ärmel, so viele wie mit
// den alten Klötzen. Die Platzhalter HandR, WristR, SleeveR (links HandL …) in den Waffenmodellen sagen nur noch, wo der Arm hängt.

// so weit vor dem Handgelenk (zum Ellbogen hin) beginnt der Ärmel
const AERMEL = 0.040;
const LANG = 0.36;
// so weit läuft der linke Ärmel über den Ellbogen hinaus: Beim Nachladen greift die Hand weit vor, sonst sähe man sein offenes Ende
const UEBER = 0.24;
const EINS = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();

/** Abbildung „um den Punkt o drehen“ an die vorige anhängen */
function gelenk(vorher, o, q) {
  const r = vorher.q.clone().multiply(q);
  const t = o.clone().applyQuaternion(vorher.q).add(vorher.t).sub(_a.copy(o).applyQuaternion(r));
  return { q: r, t };
}

/** Knochen einer Haltung: 0 Unterarm, 1 halbes Handgelenk, 2 Hand, dann je Glied erst halb, dann ganz gebeugt (siehe hand.py) */
function knochen(g) {
  const t = new THREE.Vector3(...g.t);
  const hand = new THREE.Quaternion(...g.q).normalize();
  const hinten = new THREE.Vector3(0, 0, 1).applyQuaternion(hand);
  const arm = new THREE.Quaternion().setFromUnitVectors(hinten, _v.set(...g.e).sub(t).normalize()).multiply(hand);
  const liste = [{ q: arm, t }, { q: arm.clone().slerp(hand, 0.5), t }, { q: hand, t }];
  for (let f = 0; f < 5; f++) {
    let k = liste[2];
    for (let j = 0; j < 3; j++) {
      const o = new THREE.Vector3(...GERIPPE[f * 3 + j]);
      const q = new THREE.Quaternion(...g.f[f * 3 + j]).normalize();
      liste.push(gelenk(k, o, EINS.clone().slerp(q, 0.5)));
      k = gelenk(k, o, q);
      liste.push(k);
    }
  }
  return liste;
}

/** Ecken verschieben (form) und die linke Hand spiegeln; nach = vom Modell in den Raum des Knotens, an dem der Arm hängt */
function netz(vorlage, form, links, nach) {
  const P = vorlage.attributes.position, N = vorlage.attributes.normal;
  const pos = new Float32Array(P.count * 3), nor = new Int8Array(P.count * 4);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const drehung = new THREE.Matrix3().setFromMatrix4(nach);
  for (let i = 0; i < P.count; i++) {
    form(p.fromBufferAttribute(P, i), n.fromBufferAttribute(N, i), i);
    if (links) {
      p.x = -p.x;
      n.x = -n.x;
    }
    p.applyMatrix4(nach).toArray(pos, i * 3);
    n.applyMatrix3(drehung).normalize();
    nor[i * 4] = n.x * 127;
    nor[i * 4 + 1] = n.y * 127;
    nor[i * 4 + 2] = n.z * 127;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true));
  g.setAttribute('uv', vorlage.attributes.uv);
  const I = vorlage.index.array.slice();
  if (links) for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]];
  g.setIndex(new THREE.BufferAttribute(I, 1));
  return g;
}

function handForm(vorlage, liste) {
  const J = vorlage.attributes.skinIndex, W = vorlage.attributes.skinWeight;
  const sp = new THREE.Vector3(), sn = new THREE.Vector3();
  return (p, n, i) => {
    sp.set(0, 0, 0);
    sn.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = W.getComponent(i, k);
      if (!w) continue;
      const b = liste[J.getComponent(i, k)];
      sp.addScaledVector(_v.copy(p).applyQuaternion(b.q).add(b.t), w);
      sn.addScaledVector(_v.copy(n).applyQuaternion(b.q), w);
    }
    p.copy(sp);
    n.copy(sn);
  };
}

/** Ärmel: beginnt am Handgelenk und läuft zum Ellbogen, auf dessen Länge gestreckt */
function aermelForm({ q, t }, ellbogen, ueber) {
  const lang = Math.max(1, (new THREE.Vector3(...ellbogen).distanceTo(t) + ueber - AERMEL) / LANG);
  return (p, n) => {
    if (p.z > 0.06) p.z = 0.06 + (p.z - 0.06) * lang;
    p.z += AERMEL;
    p.applyQuaternion(q).add(t);
    n.applyQuaternion(q);
  };
}

const fertig = new Map();

/**
 * Arme an ein Waffenmodell anlegen (model = eigene Kopie, id = Name des Modells). Gibt die Netze zurück; setzeStufe wählt
 * später die feine oder grobe Fassung. Ohne Haltung oder Handdatei bleiben die einfachen Platzhalter.
 */
export function armeAnlegen(model, id, haende) {
  const arme = [];
  if (!haende || !GRIFFE[id]) return arme;
  model.updateWorldMatrix(true, true);
  const zuModell = model.matrixWorld.clone().invert();
  for (const s of ['R', 'L']) {
    const g = GRIFFE[id][s];
    const hand = model.getObjectByName(`Hand${s}`);
    if (!g || !hand) continue;
    const haengt = hand.parent;
    const nach = zuModell.clone().multiply(haengt.matrixWorld).invert();
    const liste = knochen(g);
    for (const [name, vorlage, form] of [
      ['Hand', 'Hand', (v) => handForm(v, liste)],
      ['Sleeve', 'Sleeve', () => aermelForm(liste[0], g.e, s === 'L' ? UEBER : 0)],
    ]) {
      const key = `${id}|${s}|${name}`;
      let paar = fertig.get(key);
      if (!paar) {
        paar = ['Fein', 'Grob'].map((art) => {
          const v = haende.getObjectByName(vorlage + art).geometry;
          return netz(v, form(v), s === 'L', nach);
        });
        fertig.set(key, paar);
      }
      const mesh = new THREE.Mesh(paar[0], haende.getObjectByName(`${vorlage}Fein`).material);
      mesh.name = name + s;
      mesh.formen = paar;
      haengt.add(mesh);
      arme.push(mesh);
    }
    for (const n of [hand, haengt.getObjectByName(`Wrist${s}`), haengt.getObjectByName(`Sleeve${s}`)]) n?.removeFromParent();
  }
  return arme;
}

/** Skins ersetzen die Farbe des Ärmels; Falten und Nähte holen sie aus dem Verdeckungsbild (finishes.js) */
export function haendeVorbereiten(haende) {
  const m = haende?.getObjectByName('SleeveFein')?.material;
  if (!m) return;
  m.userData.falten = true;
  m.aoMap = m.roughnessMap;
  m.aoMapIntensity = 0.6;
}

/** ab Mittel die feinen Netze und Bilder, darunter die groben (so viele Dreiecke wie früher) */
export function setzeStufe(netze, haende, level) {
  for (const m of netze) {
    const form = m.formen[level >= 2 ? 0 : 1];
    m.visible = !!form;
    if (form) m.geometry = form;
  }
  for (const n of ['HandFein', 'SleeveFein']) skinDetail(haende?.getObjectByName(n)?.material, level);
}
