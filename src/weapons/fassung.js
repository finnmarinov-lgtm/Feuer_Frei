import * as THREE from 'three';
import { mergeByMaterial, worldMaterial } from '../engine/merge.js';
import { skinDetail } from '../engine/haut.js';

// Waffen in zwei Fassungen (seit 01.01.2027): Teile, deren Name auf Fein endet, sieht nur der Schütze selbst (ab Mittel), Teile auf
// Grob alle anderen: fremde Hand, Boden, schwache Rechner. Was keine der beiden Endungen hat, gehört zu beiden. Gebaut in
// blender/werfer.py (Nashorn, Habicht) und blender/waffen_fein.py (Wolf, Luchs, Keiler). Die Werfer tragen dazu eine gemalte Haut,
// ein einziges Material und damit ein Zeichenaufruf, und bringen die Rakete für den Flug mit (Knoten Flug).

/** Material der gemalten Haut: Beim Zusammenfassen (flattenParts) behält es seine Bilder */
export const WERFER_HAUT = { nashorn: 'NashornHaut', habicht: 'HabichtHaut' };

function ohne(model, endung) {
  const weg = [];
  model.traverse((o) => { if ((o.isMesh && o.name.endsWith(endung)) || o.name === 'Flug') weg.push(o); });
  for (const o of weg) o.removeFromParent();
  return model;
}

/** fremde Hand und Boden: nur die grobe Fassung bleibt im Modell */
export const nurGrob = (model) => ohne(model, 'Fein');
/** Vorschau in Waffenkammer und Kisten: nur die feine */
export const nurFein = (model) => ohne(model, 'Grob');

/** Ich-Ansicht: trennt die grobe Fassung als eigenes, schon zusammengefasstes Modell ab; null, wenn es nur eine gibt */
export function grobAbtrennen(model) {
  let zwei = false;
  model.traverse((o) => { zwei ||= o.isMesh && o.name.endsWith('Fein'); });
  if (!zwei) return null;
  const grob = nurGrob(model.clone());
  nurFein(model);
  return mergeByMaterial(grob);
}

/**
 * Nach dem Zusammenfassen: Jedes Netz der feinen Fassung merkt sich in formen die grobe Form mit demselben Material am
 * selben Gelenk (setzeStufe in haende.js schaltet um, null = Teil ausblenden). So bleibt es bei einem Aufruf je Material.
 */
export function paaren(model, grob) {
  if (!grob) return [];
  const sammeln = (wurzel) => {
    const m = new Map();
    wurzel.traverse((o) => { if (o.isMesh && !o.formen) m.set(`${o.parent === wurzel ? '' : o.parent.name}|${o.material.uuid}`, o); });
    return m;
  };
  const fein = sammeln(model), liste = [];
  const lage = (o) => o.updateMatrix() ?? o.matrix;
  for (const [key, g] of sammeln(grob)) {
    // Hände und Ärmel (Platzhalter aus dem Modell) hat die feine Fassung schon ersetzt
    if (/^(Glove|Sleeve)$/.test(g.material.name)) continue;
    let f = fein.get(key);
    fein.delete(key);
    if (!f) {
      f = new THREE.Mesh(g.geometry, g.material);
      f.name = g.name;
      f.position.copy(g.position);
      f.quaternion.copy(g.quaternion);
      f.scale.copy(g.scale);
      f.frustumCulled = f.castShadow = f.receiveShadow = false;
      const knoten = g.parent === grob ? model : model.getObjectByName(g.parent.name);
      knoten.add(f);
      f.formen = [null, g.geometry];
    } else {
      // einzelne Teile stehen an ihrem eigenen Drehpunkt: grobe Form in den Raum der feinen umrechnen
      const gleich = lage(f).equals(lage(g));
      f.formen = [f.geometry, gleich ? g.geometry : g.geometry.clone().applyMatrix4(f.matrix.clone().invert().multiply(g.matrix))];
    }
    liste.push(f);
  }
  for (const f of fein.values()) {
    if (/^(Glove|Sleeve)$/.test(f.material.name)) continue;
    f.formen = [f.geometry, null];
    liste.push(f);
  }
  return liste;
}

/** Rakete im Flug, Spitze nach -Z, auf die Größe aus config.js gebracht (size). null, wenn das Modell fehlt */
export function flugRakete(models, id, size) {
  const src = models?.[id]?.getObjectByName('Flug');
  if (!src) return null;
  const rakete = new THREE.Group();
  src.traverse((o) => {
    if (!o.isMesh) return;
    const m = new THREE.Mesh(o.geometry, worldMaterial(o.material));
    m.scale.setScalar(size);
    rakete.add(m);
  });
  return rakete;
}

/** Haut der Werfer: unter Mittel kleinere Bilder ohne Relief, in der Welt dieselben Bilder wie in der Hand */
export function hautStufe(models, level) {
  for (const [id, name] of Object.entries(WERFER_HAUT)) {
    let haut = null;
    models[id]?.traverse((o) => { if (o.isMesh && o.material.name === name) haut = o.material; });
    if (!haut) continue;
    skinDetail(haut, level);
    const welt = worldMaterial(haut);
    if (welt.map === haut.map) continue;
    for (const k of ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'aoMap']) welt[k] = haut[k];
    welt.needsUpdate = true;
  }
}
