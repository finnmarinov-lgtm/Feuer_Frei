import * as THREE from 'three';

// Gemalte Haut (große Flugzeuge, Hände der Ich-Ansicht): je Grafikstufe die passenden Bilder

/** Bild halb so groß (schwache Rechner: ein Viertel des Grafikspeichers) */
function half(t) {
  const { width, height } = t.image;
  const c = document.createElement('canvas');
  c.width = width / 2;
  c.height = height / 2;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(t.image, 0, 0, c.width, c.height);
  const s = new THREE.CanvasTexture(c);
  s.colorSpace = t.colorSpace;
  s.flipY = t.flipY;
  s.wrapS = t.wrapS;
  s.wrapT = t.wrapT;
  return s;
}

const SKIN_MAPS = ['map', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'normalMap', 'aoMap'];
const sets = new WeakMap();

/** unter Mittel (level < 2) die Haut halb so groß und ohne Relief, das spart Speicher und Rechenzeit */
export function skinDetail(m, level) {
  if (!m) return;
  let set = sets.get(m);
  if (!set) {
    set = { big: Object.fromEntries(SKIN_MAPS.map((k) => [k, m[k]])), small: null };
    for (const t of Object.values(set.big)) if (t) t.anisotropy = 8;
    sets.set(m, set);
  }
  const low = level < 2;
  if (low && !set.small) {
    const done = new Map();
    set.small = Object.fromEntries(SKIN_MAPS.map((k) => {
      const t = k === 'normalMap' ? null : set.big[k];
      if (t && !done.has(t)) done.set(t, half(t));
      return [k, t ? done.get(t) : null];
    }));
  }
  const maps = low ? set.small : set.big;
  if (m.map === maps.map) return;
  Object.assign(m, maps);
  m.needsUpdate = true;
}
