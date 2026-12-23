import * as THREE from 'three';

// Modelle der Heilitems und Schutzplatten (Battle Royale, seit 14.12.2026), nach echten Vorbildern (Finns
// Wunsch vom 13.12.2026: „dich immer an echten Sachen orientieren“). Gebaut aus einfachen Körpern, je Stück einmal;
// in der Hand (viewmodel.js) und am Boden (drops.js) werden die Teile zusammengefasst.
// - Verbandpäckchen: vakuumverpackte Notfallbandage wie das Verbandpäckchen der Bundeswehr oder die israelische
//   Notfallbandage, olivgrüne Folie mit Aufreißkerbe, etwa handgroß.
// - Erste-Hilfe-Set: Tasche wie das IFAK (Individual First Aid Kit) der US-Armee, olivgrünes Gewebe mit
//   Schnellzieh-Lasche oben und Klett-Abzeichen.
// - Schutzplatte: ballistische Keramikplatte wie die ESAPI (Größe M: 24,1 x 31,8 cm, gut 2 cm dick, leicht
//   gewölbt, oben die schrägen Ecken für den Anschlag der Waffe), schwarzer Bezug mit Etikett.
// Das Abzeichen ist das Erste-Hilfe-Zeichen (weißes Kreuz auf Grün, ISO 7010), nicht das Rote Kreuz: Das ist ein
// Schutzzeichen und darf nicht einfach verwendet werden.

// gleiche Farbe = dasselbe Material: In der Hand fasst mergeByMaterial die Teile dann zu wenigen Aufrufen zusammen
const MATS = new Map();
function mat(color, roughness = 0.8, metalness = 0) {
  const key = `${color}/${roughness}/${metalness}`;
  if (!MATS.has(key)) MATS.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  return MATS.get(key);
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  return m;
}

/** Erste-Hilfe-Zeichen: grünes Quadrat mit weißem Kreuz, Kantenlänge s, flach vor der Fläche (Richtung +z) */
function aidSign(s, x, y, z) {
  const g = new THREE.Group();
  g.add(box(s, s, 0.002, mat(0x1d8a4a, 0.6)));
  const white = mat(0xf2f2ee, 0.6);
  g.add(box(s * 0.62, s * 0.2, 0.003, white, 0, 0, 0.001), box(s * 0.2, s * 0.62, 0.003, white, 0, 0, 0.001));
  g.position.set(x, y, z);
  return g;
}

function bandage() {
  const g = new THREE.Group();
  const foil = mat(0x59603a, 0.42, 0.18);
  // Folie: etwas flacher an den Rändern (eingeschweißt)
  g.add(box(0.074, 0.112, 0.026, foil));
  g.add(box(0.08, 0.118, 0.012, foil));
  // Schweißnaht und Aufreißkerbe oben
  g.add(box(0.08, 0.008, 0.014, mat(0x4a5030, 0.5, 0.15), 0, 0.058, 0));
  // Aufdruck: Streifen und das Erste-Hilfe-Zeichen
  g.add(box(0.05, 0.006, 0.002, mat(0x1e1f18, 0.7), 0, -0.03, 0.0135));
  g.add(box(0.036, 0.005, 0.002, mat(0x1e1f18, 0.7), 0, -0.041, 0.0135));
  g.add(aidSign(0.032, 0, 0.014, 0.0135));
  return g;
}

function ifak() {
  const g = new THREE.Group();
  const cloth = mat(0x5b5e3c, 0.95);
  const dark = mat(0x45472d, 0.95);
  // Tasche mit gerundetem Deckel, seitliche Gurtbänder (MOLLE)
  g.add(box(0.13, 0.16, 0.07, cloth));
  g.add(box(0.134, 0.035, 0.074, dark, 0, 0.068, 0));
  for (const y of [-0.045, 0, 0.045]) g.add(box(0.136, 0.012, 0.004, dark, 0, y, -0.036));
  // Reißverschluss rundherum und die rote Schnellzieh-Lasche oben (wie am echten Set)
  g.add(box(0.132, 0.004, 0.072, mat(0x2a2b22, 0.6, 0.2), 0, 0.05, 0));
  g.add(box(0.03, 0.03, 0.012, mat(0x8c2f25, 0.85), 0, 0.093, 0));
  // Klett-Abzeichen vorne
  g.add(box(0.07, 0.07, 0.004, dark, 0, -0.012, 0.036));
  g.add(aidSign(0.058, 0, -0.012, 0.0385));
  return g;
}

// Umriss der Platte (von vorne): oben die beiden schrägen Ecken, unten gerade
function plateShape(w, h, cut) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h / 2 - cut);
  s.lineTo(w / 2 - cut, h / 2);
  s.lineTo(-w / 2 + cut, h / 2);
  s.lineTo(-w / 2, h / 2 - cut);
  s.closePath();
  return s;
}

function plate() {
  const g = new THREE.Group();
  const W = 0.241, H = 0.318, T = 0.021;
  const geo = new THREE.ExtrudeGeometry(plateShape(W, H, 0.06), { depth: T, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
  geo.translate(0, 0, -T / 2);
  // leicht gewölbt wie die echte Platte (Mitte vorne, Ränder hinten)
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (W / 2);
    p.setZ(i, p.getZ(i) - 0.018 * x * x);
  }
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, mat(0x26282a, 0.75, 0.05)));
  // Etikett mit Schriftzeilen
  g.add(box(0.11, 0.07, 0.002, mat(0xd9d6cc, 0.8), 0, -0.07, T / 2 + 0.004));
  for (const [y, w] of [[-0.05, 0.08], [-0.065, 0.06], [-0.08, 0.07], [-0.095, 0.05]]) g.add(box(w, 0.005, 0.002, mat(0x2b2b2b, 0.8), 0, y, T / 2 + 0.0055));
  return g;
}

// Mobile Deckung zusammengeklappt: flaches Paket mit Tragegriff und Gurten (aufgestellt: game/deckung.js)
function coverPack() {
  const g = new THREE.Group();
  const steel = mat(0x23272b, 0.5, 0.6);
  g.add(box(0.27, 0.4, 0.05, mat(0x3d4236, 0.92)));
  for (const s of [-1, 1]) g.add(box(0.014, 0.41, 0.056, steel, s * 0.133, 0, 0), box(0.28, 0.014, 0.056, steel, 0, s * 0.2, 0));
  for (const y of [-0.07, 0.06]) g.add(box(0.272, 0.022, 0.054, steel, 0, y, 0));
  g.add(box(0.1, 0.014, 0.02, steel, 0, 0.232, 0));
  for (const s of [-1, 1]) g.add(box(0.012, 0.03, 0.02, steel, s * 0.046, 0.215, 0));
  g.add(box(0.12, 0.024, 0.002, mat(0xc9ccc4, 0.8), 0, 0.125, 0.0275));
  return g;
}

const BUILD = { verband: bandage, ifak, platte: plate, barriere: coverPack };

/** Modell eines Stücks (Gruppe aus einzelnen Teilen, Mitte etwa im Ursprung, Vorderseite nach +z) */
export function itemMesh(id) {
  return BUILD[id]();
}
