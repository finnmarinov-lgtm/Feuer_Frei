import * as THREE from 'three';
import { Truemmer } from './truemmer.js';

// Was ein Panzer umfahren und eine Granate wegsprengen kann (Insel, seit 22.12.2026, Finns Wunsch vom 14.12.:
// „mit dem Panzer Gebäude oder zumindest Bäume und Mauern gleich umfahren können, und auf jeden Fall Bäume“;
// seit 27.12.2026 „alles umfährst“: dazu Felsbrocken, Brunnen, Treppen, Masten, Container, Schuppen und Hütten).
//
// Alles steckt in wenigen großen Meshes (map.js, flora.js). Beim Bauen merkt sich jedes Ding, welche Ecken ihm darin
// gehören. Umfahren heißt dann nur: genau diese Ecken verschieben. Heil kostet das nichts, auch keinen Zeichenaufruf.
// - Baum: Er kippt als eigenes Mesh in Fahrtrichtung um; liegt er, wandern seine Ecken liegend zurück ins große
//   Mesh. So kostet ein Wald aus gefällten Bäumen beim Zeichnen nicht mehr als ein stehender.
// - Mauerstück, Sandsäcke, Heuballen, Treppe, Brunnen, Felsbrocken: fällt zu einem flachen Schutthaufen zusammen.
// - Mauerplatte, Torpfosten, Zaunfeld, Poller, Funkmast, Wachturm: kippt in Fahrtrichtung um und liegt platt da. Lehnt er
//   an einem Haus, bleibt er dort hängen.
// - Schuppen, Hütte, Baracke, Scheune: Von der getroffenen Seite aus stürzen Wände und Dach ein.
// - Seecontainer: wird geschoben (schieben), und platt gedrückt, wenn er nicht weiterkann.
// - Kiste, Fass (Instanzen): platt gedrückt.
// - Busch: niedergewalzt, danach versteckt er niemanden mehr.
// Dazu kommen Trümmer (truemmer.js). Große gemauerte Häuser, Türme und Hallen bleiben stehen: Man kann hineingehen,
// und die Wege der KI führen hindurch.
//
// restore() stellt vor jeder Partie alles wieder hin.

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const klemm = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** fester Zufall je Ort: Ecken am selben Punkt bleiben zusammen */
const streu = (x, z, k = 0) => { const e = Math.sin(x * 12.9 + z * 78.2 + k * 37.7) * 43758.5; return e - Math.floor(e); };

// Endlage der Bäume (Grad aus der Senkrechten, die Krone hält sie etwas hoch) und Fallzeit (s)
const FALL = { olive: [74, 0.85], pinie: [79, 1.35], zypresse: [86, 1.0] };
// was als Ganzes umkippt: wie platt es am Ende liegt (Anteil seiner Dicke)
const KIPPT = { tafel: 0.45, pfosten: 0.28, fence: 0.7, poller: 0.6, mast: 0.28, turm: 0.13 };
// Kantenlänge des Rasters (m)
const ZELLE = 8;
const schluessel = (i, j) => (i + 512) * 1024 + j + 512;

export class Breakables {
  constructor(arena) {
    this.list = [];
    this.falling = [];
    this.group = new THREE.Group();
    this.group.name = 'Umgefahren';
    // für game.js: feste Schatten neu zeichnen
    this.shadowDirty = false;
    // Raster von oben: Zelle -> Dinge, die hineinragen. So sucht der Panzer nur in seiner Nähe.
    this.raster = new Map();
    this.nr = 0;
    this._um = [];
    this.truemmer = arena ? new Truemmer(arena) : null;
    // laufende Bewegungen außer den Bäumen: { b, t, zeit, schritt(t), ende() }
    this.laufend = [];
    // Container, die gerade geschoben werden: Ding -> Sekunden, seit sie stehen
    this.geschoben = new Map();
    // Flächen [x0, x1, z0, z1], in denen sich etwas geändert hat (Wegenetz, Karte): holt sich game/tank.js
    this.neu = [];
    // Höhe des Festen an einer Stelle (setzt game/tank.js): Fällt ein Mast auf ein Haus, bleibt er darauf liegen
    this.hoehe = null;
  }

  /**
   * kind: 'tree' | 'bush' | 'wall' | 'fence' | 'sand' | 'straw' | 'prop' | 'tafel' | 'pfosten' | 'poller' | 'mast' | 'turm' |
   * 'treppe' | 'brunnen' | 'schutt' | 'fels' | 'haus' | 'kasten' | 'markise'; x, z Mitte, hx, hz halbe Maße, h Höhe;
   * parts: [{ mesh, from, to }] (Ecken) oder [{ mesh, index }] (Instanzen); colliders: Kollisionskörper;
   * fuss: [[x, z, hx, hz]], wenn nur Teile des Grundrisses im Weg stehen (Wände, Stützen); boxes: Kästen für die Karte;
   * bund: Dinge mit derselben Nummer fallen zusammen. Beim Haus dazu stoff, farbe, dachfarbe (Trümmer).
   * Statt parts geht auch pose(q, k): Das Ding stellt sich selbst (Instanzen mit mehreren Feinheitsstufen). Bäume
   * bekommen in jedem Bild ihre Neigung um den Fuß des Stamms (Quaternion), Büsche die Fallrichtung { x, z } und sind
   * platt; pose(null) stellt alles wieder hin.
   */
  add(o) {
    const b = { down: false, saved: null, colliders: [], parts: [], boxes: null, fuss: null, yaw: 0, nr: 0, r: Math.hypot(o.hx, o.hz), ...o };
    this.list.push(b);
    this._ins(b);
    return b;
  }

  _ins(b) {
    const w = b.yaw ? b.r : b.hx, d = b.yaw ? b.r : b.hz;
    b.zellen = [];
    for (let i = Math.floor((b.x - w) / ZELLE); i <= Math.floor((b.x + w) / ZELLE); i++) {
      for (let j = Math.floor((b.z - d) / ZELLE); j <= Math.floor((b.z + d) / ZELLE); j++) {
        const k = schluessel(i, j);
        b.zellen.push(k);
        const l = this.raster.get(k);
        if (l) l.push(b);
        else this.raster.set(k, [b]);
      }
    }
  }

  _aus(b) {
    for (const k of b.zellen) {
      const l = this.raster.get(k);
      l.splice(l.indexOf(b), 1);
    }
  }

  // alles noch Heile, dessen Zellen der Kreis berührt
  _suche(x, z, r) {
    const out = this._um;
    out.length = 0;
    const n = ++this.nr;
    for (let i = Math.floor((x - r) / ZELLE); i <= Math.floor((x + r) / ZELLE); i++) {
      for (let j = Math.floor((z - r) / ZELLE); j <= Math.floor((z + r) / ZELLE); j++) {
        for (const b of this.raster.get(schluessel(i, j)) || []) {
          if (b.nr === n || b.down) continue;
          b.nr = n;
          out.push(b);
        }
      }
    }
    return out;
  }

  /** alles, was der gedrehte Kasten (Mitte x, z, Gierwinkel yaw, halbe Maße hw quer, hl längs) berührt */
  touching(x, z, yaw, hw, hl, out = []) {
    out.length = 0;
    const R = Math.hypot(hw, hl);
    for (const b of this._suche(x, z, R)) {
      const dx = b.x - x, dz = b.z - z;
      if (dx * dx + dz * dz > (R + b.r) * (R + b.r)) continue;
      if (b.fuss) {
        for (const f of b.fuss) if (this._trifft(f[0] - x, f[1] - z, yaw, hw, hl, f[2], f[3])) { out.push(b); break; }
      } else if (this._trifft(dx, dz, yaw, hw, hl, b.hx, b.hz, b.yaw)) out.push(b);
    }
    return out;
  }

  // Trennachsen zweier Rechtecke: beide Achsen des Panzers (quer: c, -s; längs: s, c), dann die des Dings (Drehung w)
  _trifft(dx, dz, yaw, hw, hl, hx, hz, w = 0) {
    if (w) {
      const c = Math.cos(w), s = Math.sin(w);
      [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
      yaw -= w;
    }
    const s = Math.sin(yaw), c = Math.cos(yaw), ac = Math.abs(c), as = Math.abs(s);
    if (Math.abs(dx * c - dz * s) > hw + hx * ac + hz * as || Math.abs(dx * s + dz * c) > hl + hx * as + hz * ac) return false;
    return Math.abs(dx) <= hx + hw * ac + hl * as && Math.abs(dz) <= hz + hw * as + hl * ac;
  }

  /** alles im Umkreis r (Explosion); Büsche und Bäume nur, wenn sie nah genug dran sind */
  near(p, r, out = []) {
    out.length = 0;
    for (const b of this._suche(p.x, p.z, r)) {
      if (p.y > (b.y || 0) + b.h + r) continue;
      for (const [x, z, hx, hz] of b.fuss || [[b.x, b.z, b.yaw ? b.r : b.hx, b.yaw ? b.r : b.hz]]) {
        const dx = Math.max(0, Math.abs(p.x - x) - hx), dz = Math.max(0, Math.abs(p.z - z) - hz);
        if (dx * dx + dz * dz >= r * r) continue;
        out.push(b);
        break;
      }
    }
    return out;
  }

  /** umwerfen in Richtung (dx, dz), muss nicht normiert sein; von: wo der Stoß herkommt { x, z } */
  knock(b, dx, dz, von = null) {
    if (b.down) return;
    b.down = true;
    for (const c of b.colliders) c.setEnabled(false);
    for (const k of b.boxes || []) k.weg = true;
    if (b.bush) for (const k of b.bush) k.flat = true;
    this._geaendert(b);
    if (!b.saved) this._save(b);
    if (this.geschoben.delete(b)) this._nachziehen(b);
    // Mauerplatte, Zaun: fällt quer zu ihrer Länge, auch wenn der Panzer an ihr entlangstreift
    if (b.kind === 'tafel' || b.kind === 'fence') {
      const quer = b.hx < b.hz;
      let v = quer ? dx : dz;
      if (von && Math.abs(v) < 0.2 * Math.hypot(dx, dz)) v = quer ? b.x - von.x : b.z - von.z;
      dx = quer ? Math.sign(v) || 1 : 0;
      dz = quer ? 0 : Math.sign(v) || 1;
    }
    const l = Math.hypot(dx, dz) || 1;
    b.dx = dx / l;
    b.dz = dz / l;
    if (b.pose) {
      if (b.kind === 'tree') this._startFall(b);
      else b.pose({ x: b.dx, z: b.dz });
    } else if (b.kind === 'tree') this._startFall(b);
    else if (b.kind === 'prop') this._crushProp(b);
    else if (b.kind === 'bush') this._map(b, (p) => {
      p.x = b.x + (p.x - b.x) * 1.2 + b.dx * p.y * 0.5;
      p.z = b.z + (p.z - b.z) * 1.2 + b.dz * p.y * 0.5;
      p.y *= 0.2;
    });
    else if (KIPPT[b.kind]) this._kippen(b, KIPPT[b.kind]);
    else if (b.kind === 'haus') this._einsturz(b, von);
    else this._rubble(b);
    if (b.kind !== 'haus' && b.kind !== 'tree' && b.kind !== 'bush') this._truemmer(b, 0.3, b.kind === 'turm' || b.kind === 'pfosten' || b.kind === 'tafel' ? 0.3 : 0);
    this.shadowDirty = true;
  }

  /** alles, was mit b zusammenhängt und noch steht (Wachturm und seine Treppe) */
  bund(b) {
    return b.bund ? this.list.filter((o) => o !== b && !o.down && o.bund === b.bund) : [];
  }

  update(dt) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t = Math.min(1, f.t + dt / f.time);
      // erst langsam, dann immer schneller, am Boden federt er einmal leicht nach
      const k = f.t < 0.86 ? Math.pow(f.t / 0.86, 2.3) : 1 - 0.035 * Math.sin(((f.t - 0.86) / 0.14) * Math.PI);
      if (f.t >= 0.86 && !f.hit) {
        f.hit = true;
        this.onLand?.(f.b);
      }
      if (f.pivot) f.pivot.quaternion.setFromAxisAngle(f.axis, f.angle * k);
      else f.b.pose(_q.setFromAxisAngle(f.axis, f.t < 1 ? f.angle * k : f.angle));
      if (f.t < 1) continue;
      if (f.pivot) this._endFall(f);
      else this.shadowDirty = true;
      this.falling.splice(i, 1);
    }
    for (let i = this.laufend.length - 1; i >= 0; i--) {
      const f = this.laufend[i];
      f.t += dt / f.zeit;
      if (f.t < 0) continue;
      if (f.t >= 0.86 && !f.hit) {
        f.hit = true;
        if (f.laut) this.onLand?.(f.b);
      }
      f.schritt(Math.min(1, f.t));
      if (f.t < 1) continue;
      f.ende?.();
      this.laufend.splice(i, 1);
      this.shadowDirty = true;
    }
    // geschobene Container: Ecken nachziehen; stehen sie, Schatten und Karte neu
    for (const [b, t] of this.geschoben) {
      if (!t) this._nachziehen(b);
      if (t > 0.35) {
        this.geschoben.delete(b);
        this._geaendert(b);
        this.shadowDirty = true;
      } else this.geschoben.set(b, t + dt);
    }
  }

  /** alles wieder heil hinstellen (neue Partie) */
  restore() {
    for (const f of this.falling) this._drop(f);
    this.falling.length = 0;
    this.laufend.length = 0;
    this.geschoben.clear();
    this.truemmer?.leeren();
    for (const b of this.list) {
      if (!b.down && !b.heim) continue;
      this._geaendert(b);
      b.down = false;
      for (const k of b.boxes || []) k.weg = false;
      if (b.heim) {
        // Container zurück an seinen Platz
        this._aus(b);
        Object.assign(b, { x: b.heim.x, z: b.heim.z, yaw: 0 });
        this._ins(b);
        this._koerper(b);
        b.heim = null;
        this._geaendert(b);
      }
      for (const c of b.colliders) c.setEnabled(true);
      if (b.bush) for (const k of b.bush) k.flat = false;
      b.pose?.(null);
      for (const s of b.saved || []) {
        if (s.matrix) {
          s.part.mesh.setMatrixAt(s.part.index, s.matrix);
          s.part.mesh.instanceMatrix.needsUpdate = true;
          continue;
        }
        const { mesh, from } = s.part;
        const { position, normal } = mesh.geometry.attributes;
        position.array.set(s.pos, from * 3);
        normal.array.set(s.nrm, from * 3);
        this._upload(s.part);
      }
      b.saved = b.form = null;
      this.shadowDirty = true;
    }
  }

  // ---------- Container ----------
  /**
   * Container schieben: so weit wie nötig, damit der Kasten (Panzer: x, z, yaw, hw, hl) frei wird; passt(b) sagt, ob er an
   * der neuen Stelle stehen kann. Greift der Panzer außermittig an, dreht er sich mit. Liefert false, wenn er nicht weiterkann.
   */
  schieben(b, x, z, yaw, hw, hl, passt) {
    const alt = [b.x, b.z, b.yaw];
    if (!this._druck(b, x, z, yaw, hw, hl)) return true;
    if (!b.saved) this._save(b);
    b.heim ||= { x: b.x, z: b.z, koerper: b.colliders.map((c) => { const t = c.translation(); return [t.x - b.x, t.y, t.z - b.z]; }) };
    for (let k = 0; k < 4; k++) {
      const n = this._druck(b, x, z, yaw, hw, hl);
      if (!n) break;
      if (!k) {
        // Angriffspunkt: die Stelle des Containers, die der Mitte des Panzers am nächsten ist, in Stoßrichtung
        const c = Math.cos(b.yaw), s = Math.sin(b.yaw), px = x + n.x * hl - b.x, pz = z + n.z * hl - b.z;
        const lx = klemm(px * c - pz * s, -b.hx, b.hx), lz = klemm(px * s + pz * c, -b.hz, b.hz);
        const rx = lx * c + lz * s, rz = lz * c - lx * s, kk = (b.hx * b.hx + b.hz * b.hz) / 3;
        b.yaw += klemm(((rz * n.x - rx * n.z) * n.tief) / (kk + rx * rx + rz * rz), -0.03, 0.03);
      }
      b.x += n.x * (n.tief + 0.005);
      b.z += n.z * (n.tief + 0.005);
    }
    if (!passt(b)) {
      [b.x, b.z, b.yaw] = alt;
      return false;
    }
    const neu = [b.x, b.z, b.yaw];
    [b.x, b.z, b.yaw] = alt;
    this._aus(b);
    [b.x, b.z, b.yaw] = neu;
    this._ins(b);
    this._koerper(b);
    for (const k of b.boxes || []) k.weg = true;
    // auch dort, wo er eben noch stand, ist jetzt frei
    if (!this.geschoben.has(b)) this.neu.push([alt[0] - b.r, alt[0] + b.r, alt[1] - b.r, alt[1] + b.r]);
    this.geschoben.set(b, 0);
    return true;
  }

  // kürzester Weg, auf dem b aus dem Kasten heraus ist: { x, z, tief } oder null
  _druck(b, x, z, yaw, hw, hl) {
    const s = Math.sin(yaw), c = Math.cos(yaw), t = Math.sin(b.yaw), d = Math.cos(b.yaw), dx = b.x - x, dz = b.z - z;
    let best = null;
    for (const [nx, nz] of [[c, -s], [s, c], [d, -t], [t, d]]) {
      const w = dx * nx + dz * nz;
      const tief = hw * Math.abs(c * nx - s * nz) + hl * Math.abs(s * nx + c * nz) + b.hx * Math.abs(d * nx - t * nz) + b.hz * Math.abs(t * nx + d * nz) - Math.abs(w);
      if (tief <= 0) return null;
      const v = w < 0 ? -1 : 1;
      if (!best || tief < best.tief) best = { x: nx * v, z: nz * v, tief };
    }
    return best;
  }

  _koerper(b) {
    _q.setFromAxisAngle(UP, b.yaw);
    b.colliders.forEach((c, i) => {
      const [x, y, z] = b.heim.koerper[i];
      _v.set(x, 0, z).applyQuaternion(_q);
      c.setTranslationWrtParent({ x: b.x + _v.x, y, z: b.z + _v.z });
      c.setRotationWrtParent({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
    });
  }

  _nachziehen(b) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), { x, z } = b.heim;
    this._aendern(b, (p, n) => {
      const dx = p.x - x, dz = p.z - z;
      p.x = b.x + dx * c + dz * s;
      p.z = b.z + dz * c - dx * s;
      [n.x, n.z] = [n.x * c + n.z * s, n.z * c - n.x * s];
    });
    this._weiter(b, b.r + 1);
  }

  // ---------- intern ----------
  _geaendert(b) {
    if (!b.colliders.length) return;
    const w = b.yaw ? b.r : b.hx, d = b.yaw ? b.r : b.hz;
    this.neu.push([b.x - w, b.x + w, b.z - d, b.z + d]);
  }

  /** ein Teil, das erst jetzt gebaut wurde (Felsen in einer feineren Grafikstufe), übernimmt den Zustand des Dings */
  nachtragen(b, part) {
    b.parts.push(part);
    if (!b.saved) return;
    b.saved.push(this._bild(part));
    if (b.form) this._map({ parts: [part] }, b.form);
  }

  _bild(part) {
    const { position, normal } = part.mesh.geometry.attributes;
    return { part, pos: position.array.slice(part.from * 3, part.to * 3), nrm: normal.array.slice(part.from * 3, part.to * 3) };
  }

  _save(b) {
    b.saved = b.parts.map((part) => {
      if (part.index === undefined) return this._bild(part);
      const matrix = new THREE.Matrix4();
      part.mesh.getMatrixAt(part.index, matrix);
      return { part, matrix };
    });
  }

  /** jede Ecke aus dem heilen Zustand neu berechnen: fn(p, n) ändert Lage und Normale */
  _aendern(b, fn) {
    for (const { part, pos, nrm } of b.saved) {
      const P = part.mesh.geometry.attributes.position.array, N = part.mesh.geometry.attributes.normal.array, o = part.from * 3;
      for (let i = 0; i < pos.length; i += 3) {
        _p.set(pos[i], pos[i + 1], pos[i + 2]);
        _v.set(nrm[i], nrm[i + 1], nrm[i + 2]);
        fn(_p, _v);
        P[o + i] = _p.x; P[o + i + 1] = _p.y; P[o + i + 2] = _p.z;
        N[o + i] = _v.x; N[o + i + 1] = _v.y; N[o + i + 2] = _v.z;
      }
      this._upload(part);
    }
  }

  // was umgefallen ist, liegt weiter weg als vorher: Hüllen für die Kamera vergrößern
  _weiter(b, r) {
    for (const { mesh } of b.parts) {
      const g = mesh.geometry;
      _s.set(b.x, 0, b.z);
      if (g.boundingSphere) g.boundingSphere.radius = Math.max(g.boundingSphere.radius, g.boundingSphere.center.distanceTo(_s) + r);
      g.boundingBox?.expandByPoint(_s.set(b.x - r, 0, b.z - r)).expandByPoint(_s.set(b.x + r, 0, b.z + r));
    }
  }

  // Trümmer hinlegen; sie wachsen in zeit Sekunden aus dem Boden, während oben alles zusammenfällt
  _truemmer(b, zeit, warte = 0) {
    const tief = 0.75, teil = this.truemmer?.legen(b, -tief);
    if (!teil) return;
    const P = teil.mesh.geometry.attributes.position, a = P.array.slice(teil.from * 3, teil.to * 3);
    this.laufend.push({
      b, t: -warte / zeit, zeit, laut: false,
      schritt: (t) => {
        const h = tief * (1 - (1 - t) * (1 - t));
        for (let i = 1; i < a.length; i += 3) P.array[teil.from * 3 + i] = a[i] + h;
        P.addUpdateRange(teil.from * 3, a.length);
        P.needsUpdate = true;
      },
    });
  }

  // nur die geänderten Ecken an die Grafikkarte schicken
  _upload({ mesh, from, to }) {
    for (const a of [mesh.geometry.attributes.position, mesh.geometry.attributes.normal]) {
      a.addUpdateRange(from * 3, (to - from) * 3);
      a.needsUpdate = true;
    }
  }

  /** jede Ecke eines Dings verschieben: fn(p, n, mesh) ändert Lage und Normale */
  _map(b, fn) {
    for (const part of b.parts) {
      const P = part.mesh.geometry.attributes.position.array, N = part.mesh.geometry.attributes.normal.array;
      for (let i = part.from * 3; i < part.to * 3; i += 3) {
        _p.set(P[i], P[i + 1], P[i + 2]);
        _v.set(N[i], N[i + 1], N[i + 2]);
        fn(_p, _v, part.mesh);
        P[i] = _p.x; P[i + 1] = _p.y; P[i + 2] = _p.z;
        N[i] = _v.x; N[i + 1] = _v.y; N[i + 2] = _v.z;
      }
      this._upload(part);
    }
  }

  /** jede Ecke in zeit Sekunden dorthin, wo fn(p, n) sie hinlegt, immer schneller wie im freien Fall */
  _haufen(b, fn, zeit) {
    b.form = fn;
    const von = b.parts.filter((p) => p.index === undefined).map((p) => this._bild(p));
    this._map(b, fn);
    const nach = von.map(({ part }) => this._bild(part));
    const schritt = (t) => {
      const k = t * t;
      von.forEach(({ part, pos }, i) => {
        const P = part.mesh.geometry.attributes.position.array, o = part.from * 3, z = nach[i].pos;
        for (let j = 0; j < pos.length; j++) P[o + j] = pos[j] + (z[j] - pos[j]) * k;
        this._upload(part);
      });
    };
    schritt(0);
    this.laufend.push({ b, t: 0, zeit, schritt, laut: b.h > 2.2 });
  }

  // Mauerstück: ein flacher, etwas breiterer Haufen, an den Ecken verschieden hoch
  _rubble(b) {
    if (b.kind === 'kasten') {
      // Container: zusammengedrückt, die Seiten beulen aus
      this._haufen(b, (p) => {
        const j = streu(p.x, p.z), k = 1 + 0.1 * Math.sin(p.y * 1.7 + j);
        p.x = b.x + (p.x - b.x) * k + (j - 0.5) * 0.15;
        p.z = b.z + (p.z - b.z) * k + (j - 0.5) * 0.15;
        p.y = p.y * 0.045 + (p.y > 0.4 ? j * 0.1 : 0);
      }, 0.45);
      return;
    }
    if (b.kind === 'fels') {
      // Felsbrocken: zerdrückt und in Fahrtrichtung verschoben, die großen Stücke liegen darum (truemmer.js)
      this._haufen(b, (p) => {
        const j = streu(p.x * 0.7, p.z * 0.7);
        p.x += (p.x - b.x) * 0.28 + b.dx * (0.25 + j * 0.2);
        p.z += (p.z - b.z) * 0.28 + b.dz * (0.25 + j * 0.2);
        p.y = Math.min(p.y, 0) + Math.max(0, p.y) * (0.07 + 0.1 * j);
      }, 0.22);
      return;
    }
    if (b.kind === 'markise') {
      this._haufen(b, (p) => {
        p.x += b.dx * 0.5;
        p.z += b.dz * 0.5;
        p.y = 0.05 + (p.y - b.y) * 0.12 + 0.05 * streu(p.x, p.z);
      }, 0.4);
      return;
    }
    if (b.kind === 'wall' && b.h > 2.6) {
      // hohe Ruinenmauer: sackt in sich zusammen und verschwindet unter ihrem Haufen aus Quadern (truemmer.js)
      this._haufen(b, (p) => {
        const top = Math.max(0, p.y) / b.h;
        p.x += b.dx * 0.8 * top;
        p.z += b.dz * 0.8 * top;
        p.y = -0.3 + 0.2 * top;
      }, 0.2 + 0.17 * Math.sqrt(b.h));
      return;
    }
    const low = b.kind === 'straw' ? 0.16 : b.kind === 'treppe' ? 0.2 : 0.13;
    const wide = Math.min(1.1, 0.35 + Math.max(0, b.h - 1.2) * 0.2);
    // Treppe und Brunnen haben viele Teile: Jedes fällt für sich, sonst wanderte alles von der Mitte weg
    const einzeln = b.kind === 'treppe' || b.kind === 'brunnen' || b.kind === 'schutt';
    this._haufen(b, (p, n, mesh) => {
      // das Wasser im Brunnen läuft aus
      if (mesh.name === 'Arena_water') {
        p.y = -0.4;
        return;
      }
      const j = streu(p.x, p.z);
      const top = Math.min(1, p.y / Math.max(0.1, b.h));
      const sx = Math.sign(p.x - b.x), sz = Math.sign(p.z - b.z);
      // unten breiter als oben, in Fahrtrichtung verstreut
      const out = wide * (1.1 - top) * (0.5 + j * 0.8);
      p.x += (b.hx < b.hz || einzeln ? sx * out : 0) + b.dx * wide * top;
      p.z += (b.hz <= b.hx || einzeln ? sz * out : 0) + b.dz * wide * top;
      p.y = top * (low + low * 1.3 * j);
    }, 0.16 + 0.17 * Math.sqrt(b.h));
  }

  /** als Ganzes umkippen, um die Unterkante auf der abgewandten Seite; am Ende auf den Anteil platt der Dicke gedrückt */
  _kippen(b, platt) {
    const weg = Math.abs(b.dx) * b.hx + Math.abs(b.dz) * b.hz;
    const px = b.x + b.dx * weg, pz = b.z + b.dz * weg;
    // Haus in der Fallrichtung? Dann bleibt der Mast darauf liegen
    let steil = 0;
    if (this.hoehe && b.h > 4) for (let s = 2; s < b.h; s += 1.5) steil = Math.max(steil, Math.atan2(this.hoehe(px + b.dx * s, pz + b.dz * s) - 0.1, s));
    const ende = Math.PI / 2 - steil;
    if (steil > 0.06) platt = 1;
    const axis = new THREE.Vector3(b.dz, 0, -b.dx);
    const drehe = (w, k) => {
      _q.setFromAxisAngle(axis, w);
      this._aendern(b, (p, n) => {
        const j = streu(p.x * 3 + p.y, p.z * 3);
        p.set(p.x - px, p.y, p.z - pz).applyQuaternion(_q);
        n.applyQuaternion(_q);
        p.set(p.x + px, Math.max(0.015 + j * 0.03, p.y * (1 - (1 - platt) * k)), p.z + pz);
      });
    };
    this._weiter(b, b.h + 3);
    this.laufend.push({
      b, t: 0, zeit: 0.1 + 0.45 * Math.sqrt(b.h), laut: b.h > 1.5,
      schritt: (t) => drehe(ende * (t < 0.86 ? Math.pow(t / 0.86, 2.3) : 1 - 0.02 * Math.sin(((t - 0.86) / 0.14) * Math.PI)), klemm((t - 0.6) / 0.35)),
    });
  }

  /**
   * Schuppen, Hütte, Baracke, Scheune: Die Wände fallen um (Blech und Bretter) oder in sich zusammen (Mauerwerk), das Dach
   * kommt herunter. Es beginnt bei der getroffenen Stelle (von) und läuft durch das Haus. Am Ende ersetzen Trümmer das Dach.
   */
  _einsturz(b, von) {
    const H = b.h, weit = 2 * Math.hypot(b.hx, b.hz), lauf = 0.75;
    const ox = von ? klemm(von.x, b.x - b.hx, b.x + b.hx) : b.x - b.dx * b.hx, oz = von ? klemm(von.z, b.z - b.hz, b.z + b.hz) : b.z - b.dz * b.hz;
    const mauer = b.stoff === 'kalk';
    const zeit = 0.45 + 0.36 * Math.sqrt(H);
    const schritt = (t) => this._aendern(b, (p, n) => {
      const g0 = klemm(t * (1 + lauf) - (lauf * Math.hypot(p.x - ox, p.z - oz)) / weit), g = g0 * g0;
      const j = streu(p.x, p.z), y = p.y;
      if (y > H - 0.03) {
        // Dach: kippt zur getroffenen Seite hin herunter, unter den Trümmern verschwindet es
        p.x += b.dx * 0.6 * g;
        p.z += b.dz * 0.6 * g;
        p.y = t >= 1 ? -3 : y + (0.16 + 0.14 * j + (y - H) * 0.1 - y) * g;
        return;
      }
      // zu welcher Wand gehört die Ecke? Nach ihrer Richtung, sonst die nächste
      const wx = b.hx - Math.abs(p.x - b.x), wz = b.hz - Math.abs(p.z - b.z);
      const X = Math.abs(n.x) > 0.7 ? true : Math.abs(n.z) > 0.7 ? false : wx < wz;
      const s = X ? Math.sign(p.x - b.x) || 1 : Math.sign(p.z - b.z) || 1;
      if (mauer) {
        const top = y / H, breit = (j - 0.4) * 1.1 * top * g + s * 0.25 * (1 - top) * g;
        if (X) p.x += breit;
        else p.z += breit;
        p.x += b.dx * 0.5 * top * g;
        p.z += b.dz * 0.5 * top * g;
        p.y = y + (top * (0.14 + 0.3 * j) - y) * g;
        return;
      }
      // Blech und Bretter: Die Wand klappt um ihre Unterkante, die hintere nach außen, die anderen nach innen
      const w = -(X ? wx : wz), aus = (X ? s * b.dx : s * b.dz) > 0.5, a = (g * Math.PI) / 2, c = Math.cos(a), q = Math.sin(a);
      const w2 = aus ? w * c + y * q : w * c - y * q;
      const y2 = aus ? y * c - w * q : y * c + (w + 0.3) * q;
      const m = X ? n.x * s : n.z * s, m2 = aus ? m * c + n.y * q : m * c - n.y * q;
      n.y = aus ? n.y * c - m * q : n.y * c + m * q;
      if (X) {
        p.x = b.x + s * (b.hx + w2);
        n.x = m2 * s;
      } else {
        p.z = b.z + s * (b.hz + w2);
        n.z = m2 * s;
      }
      // liegend verbeult; jede Wand etwas höher als die andere, sonst flimmerten sie ineinander
      p.y = Math.max(0.03, y2 * (1 - 0.6 * g) + g * (0.02 + (X ? 0.05 : 0) + (s > 0 ? 0.025 : 0) + 0.09 * j * Math.min(1, y / 1.5)));
    });
    this._weiter(b, Math.hypot(b.hx, b.hz) + H + 1);
    this.laufend.push({ b, t: 0, zeit, schritt, laut: true });
    this._truemmer(b, zeit * 0.45, zeit * 0.55);
  }

  _crushProp(b) {
    for (const { mesh, index } of b.parts) {
      mesh.getMatrixAt(index, _m);
      // um den Boden platt drücken und etwas in die Breite
      const k = 0.07;
      const e = _m.elements;
      for (let c = 0; c < 4; c++) {
        e[c * 4 + 1] = c === 3 ? 0.02 + (e[13] - b.y) * k : e[c * 4 + 1] * k;
        if (c < 3) {
          e[c * 4] *= 1.12;
          e[c * 4 + 2] *= 1.12;
        }
      }
      mesh.setMatrixAt(index, _m);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Baum aus den großen Meshes lösen: eigenes Mesh um den Fuß des Stamms, im großen auf einen Punkt zusammengezogen
  _startFall(b) {
    const [deg, time] = FALL[b.tree] || FALL.olive;
    const axis = new THREE.Vector3(b.dz, 0, -b.dx);
    const fall = { b, pivot: null, axis, angle: (deg * Math.PI) / 180, time, t: 0, hit: false };
    this.falling.push(fall);
    if (b.pose) return;
    const pivot = (fall.pivot = new THREE.Group());
    pivot.position.set(b.x, 0, b.z);
    b.saved.forEach(({ part, pos, nrm }) => {
      const src = part.mesh.geometry;
      const g = new THREE.BufferGeometry();
      const local = pos.slice();
      for (let i = 0; i < local.length; i += 3) {
        local[i] -= b.x;
        local[i + 2] -= b.z;
      }
      g.setAttribute('position', new THREE.BufferAttribute(local, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(src.attributes.uv.array.slice(part.from * 2, part.to * 2), 2));
      g.setAttribute('color', new THREE.BufferAttribute(src.attributes.color.array.slice(part.from * 3, part.to * 3), 3));
      const idx = src.index.array.slice(part.i0, part.i1);
      for (let i = 0; i < idx.length; i++) idx[i] -= part.from;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const mesh = new THREE.Mesh(g, part.mesh.material);
      mesh.customDepthMaterial = part.mesh.customDepthMaterial;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      // die Krone kippt weit weg vom Fuß
      mesh.frustumCulled = false;
      pivot.add(mesh);
    });
    this._map(b, (p) => p.set(b.x, -3, b.z));
    this.group.add(pivot);
  }

  _endFall(f) {
    const b = f.b;
    _q.setFromAxisAngle(f.axis, f.angle);
    b.saved.forEach(({ part, pos, nrm }) => {
      const { position, normal } = part.mesh.geometry.attributes;
      for (let i = 0; i < pos.length; i += 3) {
        _p.set(pos[i] - b.x, pos[i + 1], pos[i + 2] - b.z).applyQuaternion(_q);
        // Zweige, die im Boden steckten, liegen platt darauf
        position.array.set([_p.x + b.x, Math.max(0.03 + (i % 7) * 0.012, _p.y), _p.z + b.z], part.from * 3 + i);
        _v.set(nrm[i], nrm[i + 1], nrm[i + 2]).applyQuaternion(_q);
        normal.array.set([_v.x, _v.y, _v.z], part.from * 3 + i);
      }
      this._upload(part);
      // der Baum liegt vielleicht über den Rand seines Gebiets hinaus: Hülle für die Kamera vergrößern
      const s = part.mesh.geometry.boundingSphere;
      _s.set(b.x, 0, b.z);
      if (s) s.radius = Math.max(s.radius, s.center.distanceTo(_s) + b.h + 2);
    });
    this._drop(f);
    this.shadowDirty = true;
  }

  _drop(f) {
    if (!f.pivot) return;
    this.group.remove(f.pivot);
    for (const m of f.pivot.children) m.geometry.dispose();
  }

  clear() {
    for (const f of this.falling) this._drop(f);
    this.falling.length = this.laufend.length = this.list.length = this.neu.length = 0;
    this.raster.clear();
    this.geschoben.clear();
  }
}
