import * as THREE from 'three';
import { baumStoffe, baumVorlagen } from './baumvorlagen.js';
import { LIGHT } from './simple.js';

// Bäume der Insel: Olivenbaum, Schirmpinie, Zypresse (Modelle: blender/baeume.py, Aufbau: baumvorlagen.js). Nur der
// Stamm hält auf (Zylinder), die Krone nicht.
//
// Jede Art hat zwei Vorlagen, jede Vorlage fünf Feinheitsstufen; je Vorlage, Stufe und Material gibt es ein
// InstancedMesh. Welcher Baum in welcher Stufe steht, entscheidet die Entfernung. Neu verteilt wird nur, wenn sich die
// Kamera merklich bewegt hat, und dabei fällt auch weg, was weder selbst noch mit seinem Schatten im Bild ist.

// Entfernung (m), bis zu der die Stufen nah, mittel, Büschel und einfach gelten (dahinter: fern), je Grafikstufe
const GRENZEN = [
  [0, 0, 18, 55],
  [0, 0, 18, 60],
  [0, 26, 42, 90],
  [21, 55, 75, 140],
  [34, 90, 110, 200],
];
// Kollision je Meter Größe (Radius, Höhe des Zylinders), Höhe der Krone, und wo ungefähr ihre Mitte sitzt (Höhe, Radius)
const MASSE = {
  olive: { r: 0.24, h: 1.7, hoch: 4, mitte: 2.2, umkreis: 3 },
  pinie: { r: 0.26, h: 6, hoch: 8.6, mitte: 5, umkreis: 6.2 },
  zypresse: { r: 0.18, h: 1.2, hoch: 8.6, mitte: 4.2, umkreis: 4.4 },
};
// Farbe der Kronen (Faktor auf das Blätterbild): Grundton und wie weit einzelne Bäume davon abweichen
const TON = {
  olive: [[1.3, 1.32, 1.22], 0.1],
  pinie: [[1.3, 1.34, 1.25], 0.1],
  zypresse: [[1.45, 1.42, 1.3], 0.08],
};
const DEG = Math.PI / 180;
const TAN0 = Math.tan(37 * DEG);
const BLENDE = 0.35;

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const _e = new THREE.Euler();

class Wald {
  constructor(arena) {
    this.arena = arena;
    this.stoffe = baumStoffe(arena.assets);
    this.vorlagen = baumVorlagen(arena.assets).arten;
    this.gruppen = new Map();
    this.neu = true;
    this.level = -1;
    this.ort = new THREE.Vector3(1e9, 0, 0);
    this.blick = new THREE.Vector3();
    this.vorn = new THREE.Vector3();
    this.fov = 0;
    this.kamera = null;
    this.blendet = 0;
  }

  dazu(x, z, s, art, r) {
    const M = MASSE[art], [grund, streu] = TON[art];
    const variante = Math.floor(r() * this.vorlagen[art].length) % this.vorlagen[art].length;
    const key = art + variante;
    let g = this.gruppen.get(key);
    if (!g) this.gruppen.set(key, (g = { key, vorlage: this.vorlagen[art][variante], liste: [] }));
    const hell = 1 + (r() - 0.5) * 2 * streu, warm = (r() - 0.5) * streu;
    const b = {
      x, z, s, M, yaw: r() * Math.PI * 2, neigung: art === 'zypresse' ? 0.012 : 0.03, wohin: r() * Math.PI * 2,
      farbe: [grund[0] * hell * (1 + warm), grund[1] * hell, grund[2] * hell * (1 - warm)], stamm: 0.88 + 0.24 * r(),
      m: new THREE.Matrix4(), mitte: new THREE.Vector3(), schatten: new THREE.Vector3(), q: null,
      nr: g.liste.length + 1, stufe: -1, alt: -1, f: 0, d: 0,
    };
    // breiter oder schlanker als die Vorlage, die Höhe bleibt
    b.weit = 0.94 + 0.12 * r();
    this.lage(b);
    g.liste.push(b);
    return b;
  }

  /** Lage aus Standort, Drehung, Neigung und (umgefahren) der Fallrichtung */
  lage(b) {
    _q.setFromEuler(_e.set(Math.cos(b.wohin) * b.neigung, 0, Math.sin(b.wohin) * b.neigung)).multiply(_q2.setFromAxisAngle(UP, b.yaw));
    if (b.q) _q.premultiply(b.q);
    b.m.compose(_p.set(b.x, 0, b.z), _q, _s.set(b.s * b.weit, b.s, b.s * b.weit));
    b.mitte.set(0, b.M.mitte * b.s, 0).applyQuaternion(_q).add(_p);
    // Mitte des Schattens auf dem Boden: Auch er muss im Bild bleiben, wenn der Baum hinter der Kamera steht
    const sonne = LIGHT.uSunDir.value;
    b.schatten.copy(b.mitte).addScaledVector(sonne, -b.mitte.y / Math.max(0.3, sonne.y));
  }

  bauen() {
    const { arena, stoffe } = this;
    const netz = (geo, stoff, n, name, tiefe) => {
      const m = new THREE.InstancedMesh(geo, stoff, n);
      m.name = name;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      if (tiefe) {
        m.customDepthMaterial = tiefe;
        geo.setAttribute('aBlende', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      }
      arena.group.add(m);
      return m;
    };
    for (const g of this.gruppen.values()) {
      const n = g.liste.length;
      g.stufen = g.vorlage.stufen.map((s, i) => ({
        rinde: netz(s.rinde, stoffe.rinde, n, `Insel_rinde_${g.key}_${i}`),
        laub: netz(s.laub, stoffe.laub, n, `Insel_laub_${g.key}_${i}`, stoffe.laubSchatten),
      }));
      g.stufen.push({ rinde: null, laub: netz(g.vorlage.fern, stoffe.fern, n, `Insel_fern_${g.key}`, stoffe.fernSchatten) });
      g.netze = g.stufen.flatMap((s) => [s.rinde, s.laub]).filter(Boolean);
    }
    arena.onDetail((level) => {
      this.level = level;
      stoffe.stufe(level);
      // alle Netze zeigen, damit ihre Shader vor dem ersten Bild übersetzt werden
      for (const g of this.gruppen.values()) for (const m of g.netze) m.visible = true;
      this.neu = true;
    });
    arena.onFrame((dt, camera) => this.bild(dt, camera));
    // feste Schatten: überall die mittlere Stufe mit einzelnen Zweigen, sonst hätte die Ferne klobige Schatten
    arena.onBake((an) => {
      if (an) this.verteilen(() => 1);
      else if (this.kamera) this.zuteilen(this.kamera);
      else this.neu = true;
    });
  }

  bild(dt, camera) {
    this.kamera = camera;
    if (this.blendet) {
      for (const g of this.gruppen.values()) {
        for (const b of g.liste) {
          if (b.alt < 0) continue;
          b.f += dt / BLENDE;
          if (b.f >= 1) b.alt = -1;
        }
      }
    }
    camera.getWorldDirection(this.vorn);
    // 0,7 m oder gut 4 Grad: So viel Reserve hat der Bildausschnitt in zuteilen()
    if (this.neu || this.blendet || camera.position.distanceToSquared(this.ort) > 0.5 || this.vorn.dot(this.blick) < 0.997 || Math.abs(camera.fov - this.fov) > 0.5) this.zuteilen(camera);
  }

  zuteilen(camera) {
    const G = GRENZEN[this.level];
    const tan = Math.tan((camera.fov * DEG) / 2);
    camera.getWorldDirection(this.vorn);
    this.ort.copy(camera.position);
    this.blick.copy(this.vorn);
    this.fov = camera.fov;
    // durchs Zielfernrohr sieht man ferne Bäume so groß wie nahe: feinere Stufe (auf schwachen Stufen weniger)
    const zoom = Math.max(1, TAN0 / tan) ** (this.level < 2 ? 0.6 : 1);
    const kegel = Math.atan(tan * Math.hypot(1, camera.aspect)) + 9 * DEG;
    const imBild = (p, r) => {
      const d = _v.copy(p).sub(this.ort).length();
      return d < r + 2 || _v.dot(this.vorn) > d * Math.cos(Math.min(Math.PI, kegel + Math.asin(r / d)));
    };
    const weich = !this.neu;
    if (this.neu) for (const g of this.gruppen.values()) g.stand = '';
    this.neu = false;
    this.blendet = 0;
    this.verteilen((b) => {
      b.d = this.ort.distanceTo(b.mitte) / zoom;
      const r = b.M.umkreis * b.s + 1;
      if (!imBild(b.mitte, r) && !imBild(b.schatten, r)) {
        b.alt = -1;
        b.stufe = -1;
        return -1;
      }
      let s = 0;
      while (s < 4 && b.d > G[s]) s++;
      if (b.stufe >= 0 && s !== b.stufe) {
        // Reserve gegen Hin- und Herspringen an der Grenze
        if (s > b.stufe ? b.d < G[s - 1] * 1.06 : b.d > G[s] * 0.94) s = b.stufe;
        else if (weich) {
          b.alt = b.stufe;
          b.f = 0.02;
        }
      }
      b.stufe = s;
      if (b.alt >= 0) this.blendet++;
      return s;
    });
  }

  /** Bäume in ihre Netze schreiben: stufe(b) liefert 0 bis 4 oder -1 (nicht zeichnen) */
  verteilen(stufe) {
    for (const g of this.gruppen.values()) {
      let stand = '';
      for (const b of g.liste) {
        b.jetzt = stufe(b);
        b.rang = Math.round(b.d / 6) + b.nr / 1000;
      }
      // ungefähr von vorn nach hinten: Was verdeckt ist, wird dann gar nicht erst gerechnet
      g.liste.sort((a, b) => a.rang - b.rang);
      for (const b of g.liste) if (b.jetzt >= 0) stand += `${b.nr}.${b.jetzt}${b.alt >= 0 ? `>${b.alt}.${b.f}` : ''},`;
      // meist ändert eine Drehung gar nichts, dann muss auch nichts zur Grafikkarte
      if (stand === g.stand) continue;
      g.stand = stand;
      for (const m of g.netze) m.count = 0;
      for (const b of g.liste) {
        if (b.jetzt < 0) continue;
        const { rinde, laub } = g.stufen[b.jetzt];
        const geht = b.alt >= 0 && b.alt !== b.jetzt && b.jetzt === b.stufe;
        this.schreiben(laub, b, b.farbe, geht ? b.f : 0);
        if (rinde) this.schreiben(rinde, b, [b.stamm, b.stamm, b.stamm]);
        if (geht) this.schreiben(g.stufen[b.alt].laub, b, b.farbe, -b.f);
      }
      for (const m of g.netze) {
        m.visible = m.count > 0;
        if (!m.count) continue;
        for (const a of [m.instanceMatrix, m.instanceColor, m.geometry.attributes.aBlende]) {
          if (!a) continue;
          a.clearUpdateRanges();
          a.addUpdateRange(0, m.count * a.itemSize);
          a.needsUpdate = true;
        }
      }
    }
  }

  schreiben(m, b, [r, g, bl], blende = 0) {
    const i = m.count++;
    b.m.toArray(m.instanceMatrix.array, i * 16);
    m.instanceColor.setXYZ(i, r, g, bl);
    if (m.geometry.attributes.aBlende) m.geometry.attributes.aBlende.array[i] = blende;
  }
}

/** list: [[x, z, Größe, 'olive' | 'pinie' | 'zypresse']], r: Zufall */
export function buildTrees(arena, list, r) {
  if (!list.length) return;
  const wald = new Wald(arena);
  for (const [x, z, s = 1, kind = 'olive'] of list) {
    const b = wald.dazu(x, z, s, kind, r);
    const { r: rr, h, hoch } = b.M;
    const c = arena._collider(arena.physics.addCylinder({ x, y: (h * s) / 2, z }, (h * s) / 2, rr * s, 'wood'));
    if (!arena.map?.tanks) continue;
    arena.breakables.add({
      kind: 'tree', tree: kind, x, z, hx: rr * s, hz: rr * s, h: hoch * s, colliders: [c],
      pose: (q) => {
        b.q = q ? q.clone() : null;
        wald.lage(b);
        wald.neu = true;
      },
    });
  }
  wald.bauen();
  const { laub, fern, rinde, laubSchatten, fernSchatten } = wald.stoffe;
  arena.materials.push(laub, fern, rinde, laubSchatten, fernSchatten);
  arena.wald = wald;
}
